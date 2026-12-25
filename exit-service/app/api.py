import copy
import csv
import hashlib
import os
import hmac
import io
import secrets
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from fastapi.responses import Response
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.attachments import DOCX_MIME, attachment_path, store_upload
from app.database import get_db
from app.documents import render_docx, render_pdf
from app.models import (
    ACTIVE_STATUSES,
    ExitAttachment,
    ExitAuditEntry,
    ExitCase,
    ExitEmailDelivery,
    ExitEmailSettings,
    ExitEmailTemplate,
    ExitInvitation,
    ExitWorkflowConfig,
)
from app.notifications import (
    DEFAULT_TEMPLATES,
    EVENT_LABELS,
    LEGACY_TEMPLATES,
    app_url,
    ensure_templates,
    resend_delivery,
    send_event,
    send_invitation_email,
    smtp_send,
    template_label,
    _smtp_settings,
)
from app.schemas import (
    CaseAdminUpdate,
    CaseCreate,
    EmailSettingsUpdate,
    EmailTemplateCreate,
    EmailTemplateUpdate,
    EmailTestIn,
    EmployeeSubmission,
    InvitationCreate,
    PublicCaseViewIn,
    ResubmitRequest,
    SectionUpdate,
    TrackRequest,
    WorkflowAction,
    WorkflowConfigurationIn,
)
from app.security import Actor, public_limiter, require_actor
from app.workflow import (
    DEFAULT_WORKFLOW,
    SECTION_ORDER,
    STAGE_LABELS,
    apply_action,
    mark_section_submitted,
    merge_section,
    next_action,
    submit_section,
)

router = APIRouter()
PIN_ITERATIONS = 210_000
CLOSED_STATUSES = {"completed", "rejected", "cancelled"}
ALL_STATUSES = CLOSED_STATUSES | {
    "draft",
    "hr_verification",
    "manager_clearance",
    "departmental",
    "hr_clearance",
    "final_approval",
    "returned",
    "on_hold",
}
INVITATION_TTL_HOURS = 72


def _uuid(value: str, label: str) -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except ValueError as error:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, f"The DSA {label} is invalid.") from error


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _pin_hash(pin: str, salt: str = "") -> str:
    # Deterministic server-peppered hash so a case can be found from the PIN alone.
    pepper = ("exit-pin:" + os.environ.get("EXIT_SERVICE_SECRET", "dsa-exit-service")).encode("utf-8")
    return hmac.new(pepper, pin.strip().encode("utf-8"), hashlib.sha256).hexdigest()


def _verify_pin(case: ExitCase, pin: str) -> bool:
    return bool(case.tracking_pin_salt and case.tracking_pin_hash) and hmac.compare_digest(
        _pin_hash(pin, case.tracking_pin_salt), case.tracking_pin_hash
    )


def _request_key(request: Request, reference: str = "") -> str:
    peer = request.client.host if request.client else "unknown"
    return f"{peer}:{reference}"


def _new_reference(db: Session) -> str:
    year = datetime.now(timezone.utc).year
    counter = db.execute(
        text(
            """
            insert into exit_reference_counters(year, value) values (:year, 1)
            on conflict(year) do update set value = exit_reference_counters.value + 1
            returning value
            """
        ),
        {"year": year},
    ).scalar_one()
    return f"EXIT-{year}-{counter:04d}"


def _write_audit(
    db: Session,
    case: ExitCase | None,
    organization_id: uuid.UUID,
    actor_id: uuid.UUID | None,
    actor_name: str,
    action: str,
    detail: dict[str, Any] | None = None,
) -> None:
    db.add(
        ExitAuditEntry(
            case_id=case.id if case else None,
            organization_id=organization_id,
            actor_id=actor_id,
            actor_name=actor_name[:160],
            action=action[:80],
            detail=detail or {},
        )
    )


def _case_for(db: Session, actor: Actor, reference: str) -> ExitCase:
    case = db.scalar(
        select(ExitCase).where(
            ExitCase.reference == reference.upper(),
            ExitCase.organization_id == _uuid(actor.organization_id, "organization"),
        )
    )
    if case is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Exit case was not found.")
    return case


def _case_dict(case: ExitCase, include_sensitive: bool = True) -> dict[str, Any]:
    result: dict[str, Any] = {
        "id": str(case.id),
        "reference": case.reference,
        "status": case.status,
        "employee_code": case.employee_code,
        "employee_name": case.employee_name,
        "department": case.employee_data.get("department", ""),
        "designation": case.employee_data.get("designation", ""),
        "last_working_date": case.employee_data.get("last_working_date", ""),
        "source": case.source,
        "created_at": case.created_at.isoformat(),
        "updated_at": case.updated_at.isoformat(),
        "next_action": next_action(case.status),
    }
    if include_sensitive:
        result.update(
            {
                "employee": case.employee_data,
                "sections": case.sections,
                "action_reason": case.action_reason,
                "return_reason": case.return_reason,
                "resubmit_count": case.resubmit_count,
                "attachments": [
                    {
                        "id": str(item.id),
                        "name": item.original_name,
                        "size_bytes": item.size_bytes,
                        "mime_type": item.mime_type,
                    }
                    for item in case.attachments
                ],
            }
        )
    return result


def _new_case(
    db: Session,
    organization_id: uuid.UUID,
    employee: EmployeeSubmission,
    source: str,
    created_by: uuid.UUID | None,
    submitter_name: str = "",
    submitter_email: str = "",
    submitter_mobile: str = "",
    tracking_pin: str = "",
) -> ExitCase:
    now = datetime.now(timezone.utc)
    data = employee.model_dump(mode="json")
    data.pop("invitation_token", None)
    salt = "v2" if tracking_pin else ""
    case = ExitCase(
        organization_id=organization_id,
        reference=_new_reference(db),
        source=source,
        status="hr_verification",
        employee_code=employee.employee_code,
        employee_name=employee.employee_name.strip(),
        submitter_name=(submitter_name or employee.employee_name).strip()[:160],
        submitter_email=(submitter_email or str(employee.email)).strip().lower()[:190],
        submitter_mobile=(submitter_mobile or employee.mobile).strip()[:40],
        tracking_pin_salt=salt,
        tracking_pin_hash=_pin_hash(tracking_pin, salt) if tracking_pin else "",
        employee_data=data,
        sections={},
        created_by=created_by,
        updated_by=created_by,
        created_at=now,
        updated_at=now,
    )
    return case


def _workflow_config(db: Session, organization_id: uuid.UUID) -> dict[str, Any]:
    row = db.get(ExitWorkflowConfig, organization_id)
    config = copy.deepcopy(DEFAULT_WORKFLOW)
    if row is not None and isinstance(row.config, dict):
        config.update({key: value for key, value in row.config.items() if value is not None})
        config.setdefault("stage_roles", DEFAULT_WORKFLOW["stage_roles"])
        config.setdefault("form_roles", [])
    return config


def _workflow_payload(db: Session, organization_id: uuid.UUID) -> dict[str, Any]:
    row = db.get(ExitWorkflowConfig, organization_id)
    return {
        "configuration": _workflow_config(db, organization_id),
        "stages": [{"key": key, "label": STAGE_LABELS[key]} for key in SECTION_ORDER],
        "is_default": row is None,
        "updated_at": row.updated_at.isoformat() if row is not None else None,
        "updated_by": row.updated_by_name if row is not None else None,
    }


def _invitation_dict(item: ExitInvitation, reference: str = "") -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    expires_at = _as_utc(item.expires_at)
    if item.used_at is not None:
        state = "used"
    elif item.revoked_at is not None:
        state = "revoked"
    elif expires_at is not None and expires_at <= now:
        state = "expired"
    else:
        state = "active"
    return {
        "id": str(item.id),
        "employee_name": item.employee_name,
        "employee_email": item.employee_email,
        "created_by": item.created_by_name,
        "created_at": item.created_at.isoformat(),
        "expires_at": item.expires_at.isoformat(),
        "used_at": item.used_at.isoformat() if item.used_at else None,
        "revoked_at": item.revoked_at.isoformat() if item.revoked_at else None,
        "case_reference": reference,
        "state": state,
        "email_status": item.email_status,
        "email_attempts": item.email_attempts,
        "email_last_error": item.email_last_error,
    }


def _require_platform_admin(actor: Actor) -> None:
    if not actor.is_platform_admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Super Admin access is required.")


def _status_action(case: ExitCase, action: str, reason: str) -> None:
    if action in {"return", "reject", "hold"} and not reason.strip():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter a reason for this action.")
    status_value, hold_status = apply_action(case.status, case.hold_status, action)
    case.status = status_value
    case.hold_status = hold_status
    case.action_reason = reason.strip()
    if action == "return":
        case.return_reason = reason.strip()
    if action in {"return", "reject", "cancel"}:
        case.completed_at = None
    case.updated_at = datetime.now(timezone.utc)


@router.get("/api/health")
def health(db: Session = Depends(get_db)) -> dict[str, str]:
    db.execute(text("select 1"))
    return {"status": "ok"}


@router.get("/api/public/form-options")
def public_form_options() -> dict[str, list[str]]:
    return {
        "exit_types": ["Resignation", "Retirement", "End of contract", "Other"],
        "reasons": ["Career opportunity", "Personal reasons", "Relocation", "Retirement", "Other"],
    }


@router.get("/api/public/reporting-managers")
def public_reporting_managers(department: str = "", db: Session = Depends(get_db)) -> list[dict[str, object]]:
    """List reporting manager choices for the public exit form (department heads/admins)."""
    rows = db.execute(
        text(
            """
            select distinct u.name, u.email, d.name as department_name, d.code as department_code, r.role_key
            from users u
            join user_roles ur on ur.user_id = u.id
            join roles r on r.id = ur.role_id
            join departments d on d.id = ur.department_id
            where u.status = 'active'
              and r.role_key in ('department_head', 'department_admin', 'manager')
              and (:department = '' or lower(d.name) = lower(:department) or lower(d.code) = lower(:department))
            order by d.name, u.name
            """
        ),
        {"department": department.strip()},
    ).all()
    return [
        {
            "full_name": str(row.name),
            "email": str(row.email),
            "department": str(row.department_name),
            "department_code": str(row.department_code),
            "designation": "Department Head" if row.role_key == "department_head" else "Department Admin" if row.role_key == "department_admin" else "Manager",
            "is_fallback": False,
            "is_super_admin": False,
        }
        for row in rows
    ]


@router.post("/api/public/exit-requests", status_code=status.HTTP_201_CREATED)
def submit_public_request(
    payload: EmployeeSubmission,
    request: Request,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    public_limiter.check(_request_key(request))
    now = datetime.now(timezone.utc)
    token = (payload.invitation_token or "").strip()
    invitation: ExitInvitation | None = None
    if token:
        invitation = db.scalar(
            select(ExitInvitation).where(
                ExitInvitation.token_hash == hashlib.sha256(token.encode("utf-8")).hexdigest()
            )
        )
        expires_at = _as_utc(invitation.expires_at) if invitation is not None else None
        if (
            invitation is None
            or invitation.used_at is not None
            or invitation.revoked_at is not None
            or expires_at is None
            or expires_at <= now
        ):
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "This invitation link is invalid, expired or already used. Ask HR for a new invitation.",
            )
        organization_id = invitation.organization_id
    else:
        org_value = db.execute(text("select id from organizations where slug='msi'")).scalar_one_or_none()
        if org_value is None:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "The DSA organization is not initialized.")
        organization_id = uuid.UUID(str(org_value))
    pin = f"{secrets.randbelow(100_000_000):08d}"
    case = _new_case(
        db,
        organization_id,
        payload,
        "public_form",
        None,
        str(payload.employee_name),
        str(payload.email),
        payload.mobile,
        pin,
    )
    db.add(case)
    try:
        db.flush()
        _write_audit(db, case, organization_id, None, payload.employee_name, "case.submitted", {"source": "public_form"})
        if invitation is not None:
            invitation.used_at = now
            invitation.case_id = case.id
            _write_audit(
                db,
                case,
                organization_id,
                None,
                payload.employee_name,
                "invitation.used",
                {"invitation_id": str(invitation.id)},
            )
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "An active exit case already exists for this employee code.") from error
    db.refresh(case)
    send_event(db, case, "request_submitted")
    return {"reference": case.reference, "tracking_pin": pin, "status": case.status}


STAGE_PROGRESS = [
    ("Submitted", "hrver"),
    ("HR verification", "mgr"),
    ("Reporting manager clearance", "it"),
    ("IT, Store & Finance clearance", "hr"),
    ("HR & Admin clearance", "ap"),
    ("Final approval", "completed"),
]


def _workflow_progress(case: ExitCase) -> list[dict[str, Any]]:
    sections = case.sections if isinstance(case.sections, dict) else {}
    when = case.updated_at.isoformat() if case.updated_at else ""
    progress: list[dict[str, Any]] = [{"stage": "Submitted", "done": True, "on": case.created_at.isoformat() if case.created_at else ""}]
    previous_done = True
    for index, (label, _next_section) in enumerate(STAGE_PROGRESS[1:], start=1):
        if label == "Final approval":
            done = case.status == "completed" or "ap" in sections
        elif label == "IT, Store & Finance clearance":
            done = "ap" in sections or ("hr" in sections)
        else:
            done = previous_done and _next_section in sections
        if case.status == "completed":
            done = True
        progress.append({"stage": label, "done": done, "on": when if done else ""})
        previous_done = done
    return progress


def _authenticate_pin(db: Session, pin: str) -> ExitCase:
    if not pin.strip():
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Tracking PIN is incorrect.")
    case = db.scalar(select(ExitCase).where(ExitCase.tracking_pin_hash == _pin_hash(pin)))
    if case is None or not _verify_pin(case, pin):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Tracking PIN is incorrect.")
    return case


def _track_payload(case: ExitCase) -> dict[str, Any]:
    employee = case.employee_data if isinstance(case.employee_data, dict) else {}
    return {
        "reference": case.reference,
        "status": case.status,
        "pending_with": next_action(case.status),
        "submitted_at": case.created_at.isoformat() if case.created_at else "",
        "updated_at": case.updated_at.isoformat() if case.updated_at else "",
        "last_updated": case.updated_at.isoformat() if case.updated_at else "",
        "completed_at": case.completed_at.isoformat() if case.completed_at else "",
        "next_action": next_action(case.status),
        "return_reason": case.return_reason if case.status == "returned" else "",
        "rejection_reason": getattr(case, "rejection_reason", "") if case.status == "rejected" else "",
        "employee": {
            "name": case.employee_name or "",
            "code": case.employee_code or "",
            "department": str(employee.get("department") or ""),
            "designation": str(employee.get("designation") or ""),
            "date_of_joining": str(employee.get("date_of_joining") or ""),
            "resignation_date": str(employee.get("resignation_date") or ""),
            "last_working_date": str(employee.get("last_working_date") or ""),
            "reason_for_leaving": str(employee.get("reason_for_leaving") or ""),
            "personal_email": str(employee.get("personal_email") or ""),
            "personal_mobile": str(employee.get("personal_mobile") or ""),
        },
        "progress": _workflow_progress(case),
        "attachments": [
            {
                "name": a.original_name or "Attached document",
                "slot": "Attached document",
                "size_bytes": a.size_bytes,
                "uploaded_at": a.created_at.isoformat() if a.created_at else "",
            }
            for a in case.attachments
        ],
    }


@router.post("/api/public/track")
def track_request(
    payload: TrackRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Track a case with the PIN only (reference is optional)."""
    public_limiter.check(_request_key(request, payload.reference.upper()))
    case: ExitCase | None = None
    if payload.reference.strip():
        case = db.scalar(select(ExitCase).where(ExitCase.reference == payload.reference.strip().upper()))
        if case is None or not _verify_pin(case, payload.pin):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Reference or tracking PIN is incorrect.")
    else:
        case = _authenticate_pin(db, payload.pin)
    return _track_payload(case)


@router.post("/api/public/case/view")
def public_case_view(
    payload: PublicCaseViewIn,
    request: Request,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Read-only view of the submitted exit form using reference + PIN."""
    public_limiter.check(_request_key(request, payload.reference.upper()))
    case = db.scalar(select(ExitCase).where(ExitCase.reference == payload.reference.strip().upper()))
    if case is None or not _verify_pin(case, payload.pin):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Reference or tracking PIN is incorrect.")
    data = _track_payload(case)
    data["employee_form"] = case.employee_data if isinstance(case.employee_data, dict) else {}
    data["sections"] = case.sections if isinstance(case.sections, dict) else {}
    return data


@router.post("/api/public/exit-requests/{reference}/resubmit")
def resubmit_request(
    reference: str,
    payload: ResubmitRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    public_limiter.check(_request_key(request, reference.upper()))
    case = db.scalar(select(ExitCase).where(ExitCase.reference == reference.upper()))
    if case is None or not _verify_pin(case, payload.pin):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Reference or tracking PIN is incorrect.")
    if case.status != "returned":
        raise HTTPException(status.HTTP_409_CONFLICT, "This request is not waiting for correction.")
    employee = payload.data
    data = employee.model_dump(mode="json")
    data.pop("invitation_token", None)
    case.employee_data = data
    case.employee_code = employee.employee_code
    case.employee_name = employee.employee_name.strip()
    case.submitter_name = employee.employee_name.strip()
    case.submitter_email = str(employee.email).strip().lower()
    case.submitter_mobile = employee.mobile
    case.status = "hr_verification"
    case.return_reason = ""
    case.action_reason = ""
    case.resubmit_count += 1
    case.updated_at = datetime.now(timezone.utc)
    _write_audit(db, case, case.organization_id, None, case.submitter_name, "case.resubmitted")
    db.commit()
    send_event(db, case, "request_resubmitted")
    return _case_dict(case, include_sensitive=False)


@router.get("/api/public/exit-invitations/{token}/validate")
def validate_invitation(token: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    invitation = db.scalar(
        select(ExitInvitation).where(
            ExitInvitation.token_hash == hashlib.sha256(token.encode("utf-8")).hexdigest()
        )
    )
    if invitation is None:
        return {"valid": False, "reason": "This invitation link is invalid.", "employee_name": "", "employee_email": "", "expires_at": ""}
    now = datetime.now(timezone.utc)
    expires_at = _as_utc(invitation.expires_at)
    if invitation.used_at is not None:
        return {"valid": False, "reason": "This invitation has already been used.", "employee_name": "", "employee_email": "", "expires_at": ""}
    if invitation.revoked_at is not None:
        return {"valid": False, "reason": "This invitation was replaced by a newer invitation.", "employee_name": "", "employee_email": "", "expires_at": ""}
    if expires_at is None or expires_at <= now:
        return {"valid": False, "reason": "This invitation has expired. Ask HR for a new invitation.", "employee_name": "", "employee_email": "", "expires_at": ""}
    return {
        "valid": True,
        "reason": "",
        "employee_name": invitation.employee_name,
        "employee_email": invitation.employee_email,
        "expires_at": invitation.expires_at.isoformat(),
    }


@router.get("/api/invitations")
def list_invitations(
    actor: Actor = Depends(require_actor("read")),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    organization_id = _uuid(actor.organization_id, "organization")
    rows = db.execute(
        select(ExitInvitation, ExitCase.reference)
        .outerjoin(ExitCase, ExitCase.id == ExitInvitation.case_id)
        .where(ExitInvitation.organization_id == organization_id)
        .order_by(ExitInvitation.created_at.desc())
        .limit(200)
    ).all()
    return [_invitation_dict(item, reference or "") for item, reference in rows]


@router.post("/api/invitations", status_code=status.HTTP_201_CREATED)
def create_invitation(
    payload: InvitationCreate,
    request: Request,
    actor: Actor = Depends(require_actor("create")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    organization_id = _uuid(actor.organization_id, "organization")
    user_id = _uuid(actor.user_id, "user")
    now = datetime.now(timezone.utc)
    employee_name = payload.employee_name.strip()
    employee_email = str(payload.employee_email).strip().lower()
    if len(employee_name) < 2:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Employee name is required.")
    previous = db.scalars(
        select(ExitInvitation).where(
            ExitInvitation.organization_id == organization_id,
            func.lower(ExitInvitation.employee_email) == employee_email,
            ExitInvitation.used_at.is_(None),
            ExitInvitation.revoked_at.is_(None),
        )
    ).all()
    for item in previous:
        item.revoked_at = now
    raw_token = secrets.token_urlsafe(32)
    invitation = ExitInvitation(
        organization_id=organization_id,
        token_hash=hashlib.sha256(raw_token.encode("utf-8")).hexdigest(),
        employee_name=employee_name,
        employee_email=employee_email,
        created_by=user_id,
        created_by_name=actor.name,
        created_at=now,
        expires_at=now + timedelta(hours=INVITATION_TTL_HOURS),
    )
    db.add(invitation)
    db.flush()
    _write_audit(
        db,
        None,
        organization_id,
        user_id,
        actor.name,
        "invitation.created",
        {"invitation_id": str(invitation.id), "employee_email": employee_email},
    )
    db.commit()
    db.refresh(invitation)
    forwarded_host = (request.headers.get("x-forwarded-host") or "").split(",")[0].strip()
    forwarded_proto = (request.headers.get("x-forwarded-proto") or "http").split(",")[0].strip()
    public_base = f"{forwarded_proto}://{forwarded_host}" if forwarded_host else str(request.base_url).rstrip("/")
    base_url = (os.environ.get("EXIT_APP_URL") or os.environ.get("APP_URL") or public_base).rstrip("/")
    invitation_url = f"{base_url}/exit-form/{raw_token}"
    email_status, error = send_invitation_email(
        db,
        organization_id,
        invitation.employee_name,
        invitation.employee_email,
        invitation_url,
        _as_utc(invitation.expires_at) or now,
    )
    invitation.email_status = email_status
    invitation.email_attempts = 0 if email_status == "skipped" else 1
    invitation.email_last_error = error[:1000]
    if email_status == "sent":
        invitation.email_sent_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(invitation)
    result = _invitation_dict(invitation)
    result["invitation_url"] = invitation_url if email_status != "sent" else ""
    return result


@router.post("/api/invitations/{invitation_id}/revoke")
def revoke_invitation(
    invitation_id: str,
    actor: Actor = Depends(require_actor("update")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        parsed_id = uuid.UUID(invitation_id)
    except ValueError as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitation was not found.") from error
    organization_id = _uuid(actor.organization_id, "organization")
    invitation = db.scalar(
        select(ExitInvitation).where(
            ExitInvitation.id == parsed_id,
            ExitInvitation.organization_id == organization_id,
        )
    )
    if invitation is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitation was not found.")
    if invitation.used_at is None and invitation.revoked_at is None:
        invitation.revoked_at = datetime.now(timezone.utc)
        _write_audit(
            db,
            None,
            organization_id,
            _uuid(actor.user_id, "user"),
            actor.name,
            "invitation.revoked",
            {"invitation_id": str(invitation.id)},
        )
        db.commit()
    db.refresh(invitation)
    return _invitation_dict(invitation)


@router.get("/api/cases")
def list_cases(
    q: str = "",
    status_filter: str = "",
    actor: Actor = Depends(require_actor("read")),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    query = select(ExitCase).where(
        ExitCase.organization_id == _uuid(actor.organization_id, "organization")
    )
    if status_filter:
        query = query.where(ExitCase.status == status_filter)
    if q.strip():
        pattern = f"%{q.strip()[:100]}%"
        query = query.where(
            ExitCase.reference.ilike(pattern)
            | ExitCase.employee_name.ilike(pattern)
            | ExitCase.employee_code.ilike(pattern)
        )
    cases = db.scalars(query.order_by(ExitCase.updated_at.desc()).limit(500)).all()
    return [_case_dict(case, include_sensitive=False) for case in cases]


@router.post("/api/cases", status_code=status.HTTP_201_CREATED)
def create_staff_case(
    payload: CaseCreate,
    actor: Actor = Depends(require_actor("create")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    organization_id = _uuid(actor.organization_id, "organization")
    user_id = _uuid(actor.user_id, "user")
    case = _new_case(db, organization_id, payload.employee, "staff", user_id)
    db.add(case)
    try:
        db.flush()
        _write_audit(db, case, organization_id, user_id, actor.name, "case.created", {"source": "staff"})
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "An active exit case already exists for this employee code.") from error
    db.refresh(case)
    send_event(db, case, "request_submitted")
    return _case_dict(case)


@router.get("/api/cases/{reference}")
def get_case(
    reference: str,
    actor: Actor = Depends(require_actor("read")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    case = _case_for(db, actor, reference)
    result = _case_dict(case)
    config = _workflow_config(db, case.organization_id)
    result["workflow"] = {
        "disabled_stages": config.get("disabled_stages", []),
        "groups": config.get("groups", []),
        "is_platform_admin": actor.is_platform_admin,
    }
    result["audit"] = [
        {
            "actor": row.actor_name,
            "action": row.action,
            "detail": row.detail,
            "created_at": row.created_at.isoformat(),
        }
        for row in db.scalars(
            select(ExitAuditEntry)
            .where(ExitAuditEntry.case_id == case.id)
            .order_by(ExitAuditEntry.created_at.desc())
            .limit(100)
        ).all()
    ]
    return result


@router.patch("/api/cases/{reference}/admin")
def admin_update_case(
    reference: str,
    payload: CaseAdminUpdate,
    actor: Actor = Depends(require_actor("update")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _require_platform_admin(actor)
    case = _case_for(db, actor, reference)
    previous_status = case.status
    previous_employee = dict(case.employee_data or {})
    previous_sections = dict(case.sections or {})
    if payload.status is not None:
        if payload.status not in ALL_STATUSES:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown workflow status.")
        case.status = payload.status
        case.hold_status = ""
        if payload.status == "completed":
            case.completed_at = datetime.now(timezone.utc)
        elif payload.status in ACTIVE_STATUSES:
            case.completed_at = None
    if payload.employee is not None:
        cleaned = {
            key: ("" if value is None else value)
            for key, value in payload.employee.items()
            if isinstance(value, (str, int, float, bool)) and key not in {"declared", "invitation_token"}
        }
        case.employee_data = {**(case.employee_data or {}), **cleaned}
        if "employee_name" in cleaned:
            case.employee_name = str(cleaned["employee_name"]).strip()[:160] or case.employee_name
        if "employee_code" in cleaned:
            case.employee_code = str(cleaned["employee_code"]).strip().upper()[:32] or case.employee_code
        if "email" in cleaned:
            case.submitter_email = str(cleaned["email"]).strip().lower()[:190]
    if payload.sections is not None:
        if not isinstance(payload.sections, dict) or any(not isinstance(value, dict) for value in payload.sections.values()):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Sections must contain one object per section.")
        case.sections = {**(case.sections or {}), **payload.sections}
    case.updated_by = _uuid(actor.user_id, "user")
    case.updated_at = datetime.now(timezone.utc)
    _write_audit(
        db,
        case,
        case.organization_id,
        case.updated_by,
        actor.name,
        "case.admin_updated",
        {
            "reason": payload.reason.strip(),
            "old_status": previous_status,
            "new_status": case.status,
            "employee_changed": previous_employee != case.employee_data,
            "sections_changed": previous_sections != case.sections,
            "before_employee": previous_employee,
            "after_employee": dict(case.employee_data or {}),
            "before_sections": previous_sections,
            "after_sections": dict(case.sections or {}),
            "changed_fields": sorted(key for key in set(previous_employee) | set(case.employee_data or {}) if previous_employee.get(key) != (case.employee_data or {}).get(key)),
        },
    )
    db.commit()
    db.refresh(case)
    return _case_dict(case)


@router.patch("/api/cases/{reference}/sections/{section}")
def update_section(
    reference: str,
    section: str,
    payload: SectionUpdate,
    actor: Actor = Depends(require_actor("update")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    case = _case_for(db, actor, reference)
    if case.status in CLOSED_STATUSES or case.status == "on_hold":
        raise HTTPException(status.HTTP_409_CONFLICT, "This case is not editable in its current status.")
    config = _workflow_config(db, case.organization_id)
    disabled_stages = list(config.get("disabled_stages", []))
    if section in disabled_stages:
        raise HTTPException(status.HTTP_409_CONFLICT, "This clearance stage is disabled in the workflow configuration.")
    previous_section = dict((case.sections or {}).get(section) or {})
    merged = merge_section(case.sections, section, payload.data)
    next_status = case.status
    if payload.submit:
        stamped = dict(merged.get(section, {}))
        stamped["by"] = actor.name
        stamped["date"] = date.today().isoformat()
        stamped["signed_by"] = actor.name
        stamped["signed_at"] = date.today().isoformat()
        if section == "store":
            stamped["verified_by"] = actor.name
        merged[section] = stamped
        merged = mark_section_submitted(merged, section)
        next_status = submit_section(case.status, section, merged, disabled_stages)
    case.sections = merged
    previous_status = case.status
    case.status = next_status
    case.updated_by = _uuid(actor.user_id, "user")
    case.updated_at = datetime.now(timezone.utc)
    if next_status == "completed":
        case.completed_at = case.updated_at
    _write_audit(
        db,
        case,
        case.organization_id,
        case.updated_by,
        actor.name,
        "section.submitted" if payload.submit else "section.updated",
        {"section": section, "old_status": previous_status, "new_status": next_status, "before_section": previous_section, "after_section": dict((merged or {}).get(section) or {})},
    )
    db.commit()
    db.refresh(case)
    if payload.submit:
        done_event = {
            "hrver": "hr_verified",
            "mgr": "manager_clearance_done",
            "it": "it_clearance_done",
            "store": "store_clearance_done",
            "fin": "finance_clearance_done",
            "hr": "hr_clearance_done",
            "ap": "final_approval_done",
        }.get(section, "request_resubmitted")
        if next_status == "completed":
            done_event = "final_approval_done"
        send_event(db, case, done_event)
    return _case_dict(case)


@router.post("/api/cases/{reference}/actions")
def update_case_action(
    reference: str,
    payload: WorkflowAction,
    actor: Actor = Depends(require_actor("update")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    case = _case_for(db, actor, reference)
    previous = case.status
    _status_action(case, payload.action, payload.reason)
    case.updated_by = _uuid(actor.user_id, "user")
    _write_audit(
        db,
        case,
        case.organization_id,
        case.updated_by,
        actor.name,
        f"case.{payload.action}",
        {"old_status": previous, "new_status": case.status, "reason": payload.reason.strip()},
    )
    db.commit()
    db.refresh(case)
    event_name = {
        "return": "request_returned",
        "reject": "request_rejected",
        "hold": "request_on_hold",
        "resume": "request_resumed",
    }.get(payload.action)
    if event_name:
        send_event(db, case, event_name)
    return _case_dict(case)


@router.get("/api/cases/{reference}/document.pdf")
def download_pdf(
    reference: str,
    actor: Actor = Depends(require_actor("read")),
    db: Session = Depends(get_db),
) -> Response:
    case = _case_for(db, actor, reference)
    _write_audit(db, case, case.organization_id, _uuid(actor.user_id, "user"), actor.name, "document.downloaded", {"format": "pdf"})
    db.commit()
    return Response(
        content=render_pdf(case),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{case.reference}.pdf"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/api/cases/{reference}/document.docx")
def download_docx(
    reference: str,
    actor: Actor = Depends(require_actor("read")),
    db: Session = Depends(get_db),
) -> Response:
    case = _case_for(db, actor, reference)
    _write_audit(db, case, case.organization_id, _uuid(actor.user_id, "user"), actor.name, "document.downloaded", {"format": "docx"})
    db.commit()
    return Response(
        content=render_docx(case),
        media_type=DOCX_MIME,
        headers={
            "Content-Disposition": f'attachment; filename="{case.reference}.docx"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/api/email-templates")
def list_email_templates(
    actor: Actor = Depends(require_actor("read")),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    organization_id = _uuid(actor.organization_id, "organization")
    templates = ensure_templates(db, organization_id)
    db.commit()
    return [_template_dict(item) for item in templates]


def _template_dict(item: ExitEmailTemplate) -> dict[str, Any]:
    return {
        "event": item.event,
        "label": template_label(item.event),
        "subject": item.subject,
        "body": item.body,
        "html_body": item.html_body or "",
        "is_custom": item.event not in DEFAULT_TEMPLATES and item.event not in LEGACY_TEMPLATES,
        "updated_at": item.updated_at.isoformat() if item.updated_at else None,
    }


@router.post("/api/email-templates", status_code=status.HTTP_201_CREATED)
def create_email_template(
    payload: EmailTemplateCreate,
    actor: Actor = Depends(require_actor("update")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    organization_id = _uuid(actor.organization_id, "organization")
    ensure_templates(db, organization_id)
    existing = db.scalar(
        select(ExitEmailTemplate).where(
            ExitEmailTemplate.organization_id == organization_id,
            ExitEmailTemplate.event == payload.event,
        )
    )
    if existing is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "A template with this event key already exists.")
    template = ExitEmailTemplate(
        organization_id=organization_id,
        event=payload.event,
        subject=payload.subject.strip(),
        body=payload.body.strip(),
        html_body=payload.html_body.strip(),
        updated_by=_uuid(actor.user_id, "user"),
    )
    db.add(template)
    _write_audit(db, None, organization_id, template.updated_by, actor.name, "email_template.created", {"event": payload.event})
    db.commit()
    db.refresh(template)
    return _template_dict(template)


@router.patch("/api/email-templates/{event}")
def update_email_template(
    event: str,
    payload: EmailTemplateUpdate,
    actor: Actor = Depends(require_actor("update")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    organization_id = _uuid(actor.organization_id, "organization")
    templates = ensure_templates(db, organization_id)
    template = next((item for item in templates if item.event == event), None)
    if template is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Email template was not found.")
    previous_subject, previous_body = template.subject, template.body
    template.subject = payload.subject.strip()
    template.body = payload.body.strip()
    template.html_body = payload.html_body.strip()
    template.updated_by = _uuid(actor.user_id, "user")
    _write_audit(
        db,
        None,
        organization_id,
        template.updated_by,
        actor.name,
        "email_template.updated",
        {"event": event, "old_subject": previous_subject, "old_body": previous_body[:500]},
    )
    db.commit()
    db.refresh(template)
    return _template_dict(template)


@router.post("/api/email-templates/{event}/reset")
def reset_email_template(
    event: str,
    actor: Actor = Depends(require_actor("update")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    defaults = DEFAULT_TEMPLATES.get(event) or LEGACY_TEMPLATES.get(event)
    if defaults is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown email event.")
    organization_id = _uuid(actor.organization_id, "organization")
    templates = ensure_templates(db, organization_id)
    template = next((item for item in templates if item.event == event), None)
    if template is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Email template was not found.")
    template.subject, template.body, template.html_body = defaults[0], defaults[1], ""
    template.updated_by = _uuid(actor.user_id, "user")
    _write_audit(
        db,
        None,
        organization_id,
        template.updated_by,
        actor.name,
        "email_template.reset",
        {"event": event},
    )
    db.commit()
    db.refresh(template)
    return _template_dict(template)


@router.get("/api/email-settings")
def read_email_settings(
    actor: Actor = Depends(require_actor("read")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    organization_id = _uuid(actor.organization_id, "organization")
    row = db.get(ExitEmailSettings, organization_id)
    if row is None:
        return {
            "enabled": False, "smtp_host": "", "smtp_port": 587, "smtp_secure": False,
            "smtp_user": "", "smtp_password": "", "has_password": False, "mail_from": "",
            "event_recipients": {}, "events_disabled": [], "updated_at": None, "updated_by": None,
        }
    return {
        "enabled": row.enabled, "smtp_host": row.smtp_host, "smtp_port": row.smtp_port,
        "smtp_secure": row.smtp_secure, "smtp_user": row.smtp_user, "smtp_password": "",
        "has_password": bool(row.smtp_password), "mail_from": row.mail_from,
        "event_recipients": row.event_recipients or {}, "events_disabled": row.events_disabled or [],
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
        "updated_by": row.updated_by_name or None,
    }


@router.put("/api/email-settings")
def save_email_settings(
    payload: EmailSettingsUpdate,
    actor: Actor = Depends(require_actor("update")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    organization_id = _uuid(actor.organization_id, "organization")
    row = db.get(ExitEmailSettings, organization_id)
    if row is None:
        row = ExitEmailSettings(organization_id=organization_id)
        db.add(row)
    row.enabled = payload.enabled
    row.smtp_host = payload.smtp_host.strip()
    row.smtp_port = payload.smtp_port
    row.smtp_secure = payload.smtp_secure
    row.smtp_user = payload.smtp_user.strip()
    if payload.smtp_password.strip():
        row.smtp_password = payload.smtp_password
    row.mail_from = payload.mail_from.strip()
    row.event_recipients = {key: value.strip() for key, value in payload.event_recipients.items() if key and value.strip()}
    row.events_disabled = sorted(set(payload.events_disabled))
    row.updated_by = _uuid(actor.user_id, "user")
    row.updated_by_name = actor.name
    row.updated_at = datetime.now(timezone.utc)
    _write_audit(
        db, None, organization_id, row.updated_by, actor.name, "email_settings.updated",
        {"enabled": row.enabled, "smtp_host": row.smtp_host, "smtp_port": row.smtp_port, "smtp_user": row.smtp_user, "mail_from": row.mail_from},
    )
    db.commit()
    return read_email_settings(actor=actor, db=db)


@router.post("/api/email-settings/test")
def test_email_settings(
    payload: EmailTestIn,
    actor: Actor = Depends(require_actor("update")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    organization_id = _uuid(actor.organization_id, "organization")
    config = _smtp_settings(db, organization_id)
    host, _, _, _, _, sender = config
    if not host or not sender:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Email sending is not configured yet. Save SMTP details first.")
    subject = "MSI Exit Process email test"
    body = f"Hello {actor.name},\n\nThis is a test email from the MSI Exit Process email configuration."
    ok, error = smtp_send(str(payload.to), subject, body, "", config)
    if not ok:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"Test email could not be sent: {error}")
    return {"sent": True, "to": str(payload.to)}


@router.get("/api/email-deliveries")
def list_email_deliveries(
    status_filter: str = "",
    actor: Actor = Depends(require_actor("read")),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    query = (
        select(ExitEmailDelivery, ExitCase.reference)
        .outerjoin(ExitCase, ExitCase.id == ExitEmailDelivery.case_id)
        .where(ExitEmailDelivery.organization_id == _uuid(actor.organization_id, "organization"))
        .order_by(ExitEmailDelivery.created_at.desc())
        .limit(300)
    )
    if status_filter:
        query = query.where(ExitEmailDelivery.status == status_filter)
    deliveries = db.execute(query).all()
    return [
        {
            "id": str(item[0].id),
            "reference": item[1] or "",
            "event": item[0].event,
            "event_label": EVENT_LABELS.get(item[0].event, item[0].event.replace("_", " ").capitalize()),
            "recipient": item[0].recipient,
            "subject": item[0].subject,
            "status": item[0].status,
            "attempts": item[0].attempts,
            "last_error": item[0].last_error,
            "created_at": item[0].created_at.isoformat(),
            "sent_at": item[0].sent_at.isoformat() if item[0].sent_at else None,
        }
        for item in deliveries
    ]


@router.get("/api/email-deliveries/summary")
def email_delivery_summary(
    actor: Actor = Depends(require_actor("read")),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    organization_id = _uuid(actor.organization_id, "organization")
    summary = {"sent": 0, "pending": 0, "failed": 0, "skipped": 0}
    rows = db.execute(
        select(ExitEmailDelivery.status, func.count())
        .where(ExitEmailDelivery.organization_id == organization_id)
        .group_by(ExitEmailDelivery.status)
    ).all()
    for status_value, count in rows:
        summary[str(status_value)] = int(count)
    return summary


@router.post("/api/email-deliveries/{delivery_id}/retry")
def retry_email_delivery(
    delivery_id: str,
    actor: Actor = Depends(require_actor("update")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        parsed_id = uuid.UUID(delivery_id)
    except ValueError as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Email delivery was not found.") from error
    organization_id = _uuid(actor.organization_id, "organization")
    delivery = db.scalar(
        select(ExitEmailDelivery).where(
            ExitEmailDelivery.id == parsed_id,
            ExitEmailDelivery.organization_id == organization_id,
        )
    )
    if delivery is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Email delivery was not found.")
    resend_delivery(db, delivery)
    return {
        "id": str(delivery.id),
        "status": delivery.status,
        "attempts": delivery.attempts,
        "last_error": delivery.last_error,
        "sent_at": delivery.sent_at.isoformat() if delivery.sent_at else None,
    }


@router.post("/api/email-deliveries/retry-failed")
def retry_failed_email_deliveries(
    actor: Actor = Depends(require_actor("update")),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    organization_id = _uuid(actor.organization_id, "organization")
    deliveries = db.scalars(
        select(ExitEmailDelivery)
        .where(
            ExitEmailDelivery.organization_id == organization_id,
            ExitEmailDelivery.status.in_(["failed", "pending"]),
        )
        .order_by(ExitEmailDelivery.created_at.asc())
        .limit(100)
    ).all()
    sent = 0
    failed = 0
    for delivery in deliveries:
        resend_delivery(db, delivery)
        if delivery.status == "sent":
            sent += 1
        else:
            failed += 1
    return {"tried": len(deliveries), "sent": sent, "failed": failed}


@router.get("/api/control/workflow")
def read_workflow(
    actor: Actor = Depends(require_actor("read")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return _workflow_payload(db, _uuid(actor.organization_id, "organization"))


@router.put("/api/control/workflow")
def publish_workflow(
    payload: WorkflowConfigurationIn,
    actor: Actor = Depends(require_actor("update")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _require_platform_admin(actor)
    keys = set(SECTION_ORDER)
    group_ids = [group.id for group in payload.groups]
    stages = [stage for group in payload.groups for stage in group.stages]
    if len(set(group_ids)) != len(group_ids):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Workflow group IDs must be unique.")
    if len(stages) != len(keys) or set(stages) != keys:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Every workflow stage must appear exactly once.")
    disabled = list(payload.disabled_stages)
    if len(set(disabled)) != len(disabled) or not set(disabled) <= keys:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unknown or duplicate disabled stage.")
    stage_roles = payload.stage_roles or copy.deepcopy(DEFAULT_WORKFLOW["stage_roles"])
    if set(stage_roles) != keys or any(not isinstance(value, str) or not value.strip() for value in stage_roles.values()):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Select a role for every workflow stage.")
    organization_id = _uuid(actor.organization_id, "organization")
    config = {
        "groups": [group.model_dump() for group in payload.groups],
        "disabled_stages": disabled,
        "stage_roles": {key: value.strip() for key, value in stage_roles.items()},
        "form_roles": sorted(set(payload.form_roles)),
    }
    row = db.get(ExitWorkflowConfig, organization_id)
    if row is None:
        row = ExitWorkflowConfig(organization_id=organization_id, config=config)
        db.add(row)
    else:
        row.config = config
    row.updated_by = _uuid(actor.user_id, "user")
    row.updated_by_name = actor.name
    row.updated_at = datetime.now(timezone.utc)
    _write_audit(
        db,
        None,
        organization_id,
        row.updated_by,
        actor.name,
        "workflow.published",
        {"disabled_stages": disabled, "stage_roles": config["stage_roles"]},
    )
    db.commit()
    return _workflow_payload(db, organization_id)


@router.get("/api/report")
def exit_report(
    actor: Actor = Depends(require_actor("read")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    organization_id = _uuid(actor.organization_id, "organization")
    cases = db.scalars(
        select(ExitCase)
        .where(ExitCase.organization_id == organization_id)
        .order_by(ExitCase.updated_at.desc())
        .limit(2000)
    ).all()
    counts: dict[str, int] = {}
    departments: dict[str, dict[str, int]] = {}
    for case in cases:
        counts[case.status] = counts.get(case.status, 0) + 1
        department = str(case.employee_data.get("department", "") or "Unspecified")
        bucket = departments.setdefault(department, {"total": 0, "active": 0, "completed": 0})
        bucket["total"] += 1
        if case.status == "completed":
            bucket["completed"] += 1
        elif case.status not in CLOSED_STATUSES:
            bucket["active"] += 1
    return {
        "total": len(cases),
        "counts": counts,
        "departments": [
            {"department": name, **values}
            for name, values in sorted(departments.items(), key=lambda item: item[0].lower())
        ],
        "cases": [_case_dict(case, include_sensitive=False) for case in cases[:200]],
    }


@router.get("/api/report.csv")
def exit_report_csv(
    actor: Actor = Depends(require_actor("read")),
    db: Session = Depends(get_db),
) -> Response:
    organization_id = _uuid(actor.organization_id, "organization")
    cases = db.scalars(
        select(ExitCase)
        .where(ExitCase.organization_id == organization_id)
        .order_by(ExitCase.updated_at.desc())
        .limit(5000)
    ).all()
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["Reference", "Employee", "Employee code", "Department", "Designation", "Status", "Last working date", "Created", "Updated"])
    for case in cases:
        writer.writerow(
            [
                case.reference,
                case.employee_name,
                case.employee_code,
                case.employee_data.get("department", ""),
                case.employee_data.get("designation", ""),
                case.status,
                case.employee_data.get("last_working_date", ""),
                case.created_at.isoformat(),
                case.updated_at.isoformat(),
            ]
        )
    return Response(
        content=buffer.getvalue(),
        media_type="text/csv",
        headers={
            "Content-Disposition": 'attachment; filename="exit-report.csv"',
            "Cache-Control": "no-store",
        },
    )


def _public_case(reference: str, pin: str, db: Session, request: Request) -> ExitCase:
    public_limiter.check(_request_key(request, reference.upper()))
    case = db.scalar(select(ExitCase).where(ExitCase.reference == reference.upper()))
    if case is None or not _verify_pin(case, pin):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Reference or tracking PIN is incorrect.")
    return case


@router.post("/api/attachments/case/{reference}")
async def upload_case_attachment(
    reference: str,
    file: UploadFile = File(...),
    actor: Actor = Depends(require_actor("update")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    case = _case_for(db, actor, reference)
    item = await store_upload(db, case, file, _uuid(actor.user_id, "user"))
    _write_audit(db, case, case.organization_id, _uuid(actor.user_id, "user"), actor.name, "attachment.uploaded", {"attachment_id": str(item.id)})
    db.commit()
    return {"id": str(item.id), "name": item.original_name, "size_bytes": item.size_bytes, "mime_type": item.mime_type}


@router.post("/api/public/exit-requests/{reference}/attachments", status_code=status.HTTP_201_CREATED)
async def upload_public_attachment(
    reference: str,
    request: Request,
    pin: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    case = _public_case(reference, pin, db, request)
    item = await store_upload(db, case, file, None)
    _write_audit(db, case, case.organization_id, None, case.submitter_name, "attachment.uploaded")
    db.commit()
    return {"id": str(item.id), "name": item.original_name, "size_bytes": item.size_bytes, "mime_type": item.mime_type}


@router.get("/api/attachments/{attachment_id}/download")
def download_attachment(
    attachment_id: str,
    actor: Actor = Depends(require_actor("read")),
    db: Session = Depends(get_db),
) -> Response:
    try:
        parsed_id = uuid.UUID(attachment_id)
    except ValueError as error:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Attachment was not found.") from error
    item = db.scalar(
        select(ExitAttachment)
        .join(ExitCase, ExitCase.id == ExitAttachment.case_id)
        .where(
            ExitAttachment.id == parsed_id,
            ExitCase.organization_id == _uuid(actor.organization_id, "organization"),
        )
    )
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Attachment was not found.")
    path = attachment_path(item)
    content = path.read_bytes()
    safe_name = quote(item.original_name, safe="")
    return Response(
        content=content,
        media_type=item.mime_type,
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{safe_name}",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
