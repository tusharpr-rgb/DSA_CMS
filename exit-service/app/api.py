import hashlib
import hmac
import secrets
import uuid
from datetime import date, datetime, timezone
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from fastapi.responses import Response
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.attachments import DOCX_MIME, attachment_path, store_upload
from app.database import get_db
from app.documents import render_docx, render_pdf
from app.models import (
    ExitAttachment,
    ExitAuditEntry,
    ExitCase,
    ExitEmailDelivery,
)
from app.notifications import DEFAULT_TEMPLATES, ensure_templates, send_event
from app.schemas import (
    CaseCreate,
    EmailTemplateUpdate,
    EmployeeSubmission,
    ResubmitRequest,
    SectionUpdate,
    TrackRequest,
    WorkflowAction,
)
from app.security import Actor, public_limiter, require_actor
from app.workflow import (
    apply_action,
    mark_section_submitted,
    merge_section,
    next_action,
    submit_section,
)

router = APIRouter()
PIN_ITERATIONS = 210_000
CLOSED_STATUSES = {"completed", "rejected", "cancelled"}


def _uuid(value: str, label: str) -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except ValueError as error:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, f"The DSA {label} is invalid.") from error


def _pin_hash(pin: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), bytes.fromhex(salt), PIN_ITERATIONS).hex()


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
    salt = secrets.token_hex(16) if tracking_pin else ""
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


def _status_action(case: ExitCase, action: str, reason: str) -> None:
    if action in {"return", "reject", "hold"} and not reason.strip():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Enter a reason for this action.")
    status_value, hold_status = apply_action(case.status, case.hold_status, action)
    case.status = status_value
    case.hold_status = hold_status
    case.action_reason = reason.strip()
    if action == "return":
        case.return_reason = reason.strip()
    if action in {"return", "reject"}:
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


@router.post("/api/public/exit-requests", status_code=status.HTTP_201_CREATED)
def submit_public_request(
    payload: EmployeeSubmission,
    request: Request,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    public_limiter.check(_request_key(request))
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
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "An active exit case already exists for this employee code.") from error
    db.refresh(case)
    send_event(db, case, "submitted")
    return {"reference": case.reference, "tracking_pin": pin, "status": case.status}


@router.post("/api/public/track")
def track_request(
    payload: TrackRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    public_limiter.check(_request_key(request, payload.reference.upper()))
    case = db.scalar(select(ExitCase).where(ExitCase.reference == payload.reference.upper()))
    if case is None or not _verify_pin(case, payload.pin):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Reference or tracking PIN is incorrect.")
    return {
        "reference": case.reference,
        "status": case.status,
        "last_updated": case.updated_at.isoformat(),
        "next_action": next_action(case.status),
        "return_reason": case.return_reason if case.status == "returned" else "",
    }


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
    case.employee_data = employee.model_dump(mode="json")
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
    send_event(db, case, "updated")
    return _case_dict(case, include_sensitive=False)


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
    send_event(db, case, "submitted")
    return _case_dict(case)


@router.get("/api/cases/{reference}")
def get_case(
    reference: str,
    actor: Actor = Depends(require_actor("read")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    case = _case_for(db, actor, reference)
    result = _case_dict(case)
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
        next_status = submit_section(case.status, section, merged)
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
        {"section": section, "old_status": previous_status, "new_status": next_status},
    )
    db.commit()
    db.refresh(case)
    send_event(db, case, "completed" if next_status == "completed" else "updated")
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
    send_event(db, case, "updated")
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
) -> list[dict[str, str]]:
    organization_id = _uuid(actor.organization_id, "organization")
    templates = ensure_templates(db, organization_id)
    db.commit()
    return [{"event": item.event, "subject": item.subject, "body": item.body} for item in templates]


@router.patch("/api/email-templates/{event}")
def update_email_template(
    event: str,
    payload: EmailTemplateUpdate,
    actor: Actor = Depends(require_actor("update")),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    if event not in DEFAULT_TEMPLATES:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown email event.")
    organization_id = _uuid(actor.organization_id, "organization")
    templates = ensure_templates(db, organization_id)
    template = next(item for item in templates if item.event == event)
    template.subject = payload.subject.strip()
    template.body = payload.body.strip()
    template.updated_by = _uuid(actor.user_id, "user")
    db.commit()
    return {"event": event, "subject": template.subject, "body": template.body}


@router.get("/api/email-deliveries")
def list_email_deliveries(
    actor: Actor = Depends(require_actor("read")),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    deliveries = db.execute(
        select(ExitEmailDelivery, ExitCase.reference)
        .outerjoin(ExitCase, ExitCase.id == ExitEmailDelivery.case_id)
        .where(ExitEmailDelivery.organization_id == _uuid(actor.organization_id, "organization"))
        .order_by(ExitEmailDelivery.created_at.desc())
        .limit(200)
    ).all()
    return [
        {
            "id": str(item[0].id),
            "reference": item[1] or "",
            "event": item[0].event,
            "recipient": item[0].recipient,
            "subject": item[0].subject,
            "status": item[0].status,
            "attempts": item[0].attempts,
            "last_error": item[0].last_error,
            "created_at": item[0].created_at.isoformat(),
        }
        for item in deliveries
    ]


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
