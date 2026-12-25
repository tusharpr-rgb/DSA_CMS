import os
import re
import smtplib
from datetime import datetime, timezone
from email.message import EmailMessage
from email.utils import parseaddr

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models import ExitCase, ExitEmailDelivery, ExitEmailSettings, ExitEmailTemplate

EVENT_LABELS: dict[str, str] = {
    "invitation": "Exit form invitation",
    "submitted": "Exit request submitted",
    "request_submitted": "Exit request submitted",
    "hr_verification_required": "Employee verification required",
    "hr_verified": "Employee information verified",
    "manager_clearance_required": "Manager clearance required",
    "manager_clearance_done": "Manager clearance completed",
    "it_clearance_required": "IT clearance required",
    "it_clearance_done": "IT clearance completed",
    "store_clearance_required": "Store / asset clearance required",
    "store_clearance_done": "Store / asset clearance completed",
    "finance_clearance_required": "Finance clearance required",
    "finance_clearance_done": "Finance clearance completed",
    "hr_clearance_required": "HR & Admin clearance required",
    "hr_clearance_done": "HR & Admin clearance completed",
    "final_approval_required": "Final approval required",
    "final_approval_done": "Final approval completed",
    "completed": "Exit clearance completed",
    "request_rejected": "Exit request rejected",
    "request_returned": "Returned for correction",
    "request_on_hold": "Case placed on hold",
    "request_resumed": "Case taken off hold",
    "request_resubmitted": "Request resubmitted",
    "reminder": "Reminder",
    "updated": "Exit request updated",
}

DEFAULT_TEMPLATES: dict[str, tuple[str, str]] = {
    "invitation": (
        "Complete your employee exit form",
        "Hello {{employee_name}},\n\n"
        "You have been invited to complete your employee exit clearance form.\n"
        "Please open the secure invitation link below:\n\n"
        "{{invitation_link}}\n\n"
        "This link is personal, expires on {{expires_at}} and can be used only once.",
    ),
    "request_submitted": (
        "Exit request received: {{reference}}",
        "Hello {{employee_name}},\n\n"
        "Your exit request {{reference}} has been received. Current status: {{status}}.\n\n"
        "You can track progress using your reference and tracking PIN.",
    ),
    "hr_verification_required": (
        "Employee verification required: {{reference}}",
        "Hello,\n\n"
        "Exit request {{reference}} for {{employee_name}} ({{employee_code}}) needs HR verification.\n"
        "Pending action: {{pending_action}}",
    ),
    "hr_verified": (
        "Employee information verified: {{reference}}",
        "Hello {{employee_name}},\n\n"
        "Your employee information for exit request {{reference}} has been verified by HR.\n"
        "Pending action: {{pending_action}}",
    ),
    "manager_clearance_required": (
        "Manager clearance required: {{reference}}",
        "Hello,\n\n"
        "Exit request {{reference}} for {{employee_name}} needs reporting manager clearance.\n"
        "Pending action: {{pending_action}}",
    ),
    "manager_clearance_done": (
        "Manager clearance completed: {{reference}}",
        "Hello {{employee_name}},\n\n"
        "Manager clearance for exit request {{reference}} is complete.\n"
        "Pending action: {{pending_action}}",
    ),
    "it_clearance_required": (
        "IT clearance required: {{reference}}",
        "Hello,\n\n"
        "Exit request {{reference}} for {{employee_name}} needs IT clearance.\n"
        "Pending action: {{pending_action}}",
    ),
    "it_clearance_done": (
        "IT clearance completed: {{reference}}",
        "Hello {{employee_name}},\n\n"
        "IT clearance for exit request {{reference}} is complete.\n"
        "Pending action: {{pending_action}}",
    ),
    "store_clearance_required": (
        "Store / asset clearance required: {{reference}}",
        "Hello,\n\n"
        "Exit request {{reference}} for {{employee_name}} needs Store / asset clearance.\n"
        "Pending action: {{pending_action}}",
    ),
    "store_clearance_done": (
        "Store / asset clearance completed: {{reference}}",
        "Hello {{employee_name}},\n\n"
        "Store / asset clearance for exit request {{reference}} is complete.\n"
        "Pending action: {{pending_action}}",
    ),
    "finance_clearance_required": (
        "Finance clearance required: {{reference}}",
        "Hello,\n\n"
        "Exit request {{reference}} for {{employee_name}} needs Finance clearance.\n"
        "Pending action: {{pending_action}}",
    ),
    "finance_clearance_done": (
        "Finance clearance completed: {{reference}}",
        "Hello {{employee_name}},\n\n"
        "Finance clearance for exit request {{reference}} is complete.\n"
        "Pending action: {{pending_action}}",
    ),
    "hr_clearance_required": (
        "HR & Admin clearance required: {{reference}}",
        "Hello,\n\n"
        "Exit request {{reference}} for {{employee_name}} needs HR & Admin clearance.\n"
        "Pending action: {{pending_action}}",
    ),
    "hr_clearance_done": (
        "HR & Admin clearance completed: {{reference}}",
        "Hello {{employee_name}},\n\n"
        "HR & Admin clearance for exit request {{reference}} is complete.\n"
        "Pending action: {{pending_action}}",
    ),
    "final_approval_required": (
        "Final approval required: {{reference}}",
        "Hello,\n\n"
        "Exit request {{reference}} for {{employee_name}} is ready for final approval.\n"
        "Pending action: {{pending_action}}",
    ),
    "final_approval_done": (
        "Exit clearance completed: {{reference}}",
        "Hello {{employee_name}},\n\n"
        "Your exit clearance {{reference}} is complete.",
    ),
    "request_rejected": (
        "Exit request rejected: {{reference}}",
        "Hello {{employee_name}},\n\n"
        "Your exit request {{reference}} has been rejected.\n"
        "Reason: {{reason}}",
    ),
    "request_returned": (
        "Correction requested: {{reference}}",
        "Hello {{employee_name}},\n\n"
        "Your exit request {{reference}} was returned for correction.\n"
        "Reason: {{reason}}\n\n"
        "Open the tracking page to correct and resubmit the request.",
    ),
    "request_on_hold": (
        "Exit request on hold: {{reference}}",
        "Hello {{employee_name}},\n\n"
        "Your exit request {{reference}} has been placed on hold.\n"
        "Reason: {{reason}}",
    ),
    "request_resumed": (
        "Exit request resumed: {{reference}}",
        "Hello {{employee_name}},\n\n"
        "Your exit request {{reference}} is active again.\n"
        "Pending action: {{pending_action}}",
    ),
    "request_resubmitted": (
        "Exit request resubmitted: {{reference}}",
        "Hello,\n\n"
        "Exit request {{reference}} for {{employee_name}} was resubmitted after correction.\n"
        "Pending action: {{pending_action}}",
    ),
    "reminder": (
        "Reminder: exit request {{reference}}",
        "Hello,\n\n"
        "Exit request {{reference}} for {{employee_name}} is waiting for action.\n"
        "Pending action: {{pending_action}}",
    ),
}

# Old template keys kept so existing saved rows remain usable.
LEGACY_TEMPLATES: dict[str, tuple[str, str]] = {
    "submitted": DEFAULT_TEMPLATES["request_submitted"],
    "updated": (
        "Exit request update: {{reference}}",
        "Hello {{employee_name}},\n\nYour exit request {{reference}} was updated. Current status: {{status}}.\n\nNext step: {{next_action}}",
    ),
    "completed": DEFAULT_TEMPLATES["final_approval_done"],
}

ALL_TEMPLATE_EVENTS = [*DEFAULT_TEMPLATES.keys(), *LEGACY_TEMPLATES.keys()]

_STAGE_LABELS = {
    "hr_verification": "HR verification",
    "manager_clearance": "Manager clearance",
    "departmental": "Departmental clearances",
    "hr_clearance": "HR & Admin clearance",
    "final_approval": "Final approval",
    "returned": "Returned for correction",
    "on_hold": "On hold",
    "completed": "Completed",
    "rejected": "Rejected",
    "cancelled": "Cancelled",
}


def app_url(path: str = "") -> str:
    base = (os.environ.get("EXIT_APP_URL") or os.environ.get("APP_URL") or "").rstrip("/")
    return f"{base}{path}"


def template_label(event: str) -> str:
    return EVENT_LABELS.get(event) or event.replace("_", " ").replace("-", " ").title()


def replace_placeholders(template: str, values: dict[str, str]) -> str:
    return re.sub(
        r"\{\{?\s*([a-z_]+)\s*\}?\}",
        lambda match: str(values.get(match.group(1), match.group(0))),
        template,
    )


def _smtp_settings(db: Session | None = None, organization_id=None) -> tuple[str, int, bool, str, str, str]:
    if db is not None and organization_id is not None:
        row = db.get(ExitEmailSettings, organization_id)
        if row is not None and row.enabled and row.smtp_host.strip():
            return (
                row.smtp_host.strip(),
                int(row.smtp_port or 587),
                bool(row.smtp_secure),
                row.smtp_user.strip(),
                row.smtp_password,
                row.mail_from.strip() or row.smtp_user.strip(),
            )
    host = (os.environ.get("EXIT_SMTP_HOST") or os.environ.get("SMTP_HOST") or "").strip()
    port = int(os.environ.get("EXIT_SMTP_PORT") or os.environ.get("SMTP_PORT") or "587")
    secure = (os.environ.get("EXIT_SMTP_SECURE") or os.environ.get("SMTP_SECURE") or "false").lower() in {"1", "true", "yes"}
    username = (os.environ.get("EXIT_SMTP_USER") or os.environ.get("SMTP_USER") or "").strip()
    password = os.environ.get("EXIT_SMTP_PASSWORD") or os.environ.get("SMTP_PASS") or ""
    sender = (os.environ.get("EXIT_SMTP_FROM") or os.environ.get("MAIL_FROM") or username).strip()
    return host, port, secure, username, password, sender


def smtp_send(recipient: str, subject: str, body: str, html_body: str = "", config: tuple[str, int, bool, str, str, str] | None = None) -> tuple[bool, str]:
    host, port, secure, username, password, sender = config or _smtp_settings()
    if not host or not sender:
        return False, "SMTP is not configured."
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = sender
    message["To"] = recipient
    message.set_content(body)
    if html_body.strip():
        message.add_alternative(html_body, subtype="html")
    try:
        if secure or port == 465:
            with smtplib.SMTP_SSL(host, port, timeout=12) as smtp:
                if username:
                    smtp.login(username, password)
                smtp.send_message(message)
        else:
            with smtplib.SMTP(host, port, timeout=12) as smtp:
                smtp.ehlo()
                try:
                    smtp.starttls()
                    smtp.ehlo()
                except smtplib.SMTPException:
                    pass
                if username:
                    smtp.login(username, password)
                smtp.send_message(message)
        return True, ""
    except (OSError, smtplib.SMTPException) as error:
        return False, str(error)[:1000]


def ensure_templates(db: Session, organization_id) -> list[ExitEmailTemplate]:
    existing = {
        row.event: row
        for row in db.query(ExitEmailTemplate).filter_by(organization_id=organization_id).all()
    }
    for event, (subject, body) in DEFAULT_TEMPLATES.items():
        if event not in existing:
            row = ExitEmailTemplate(
                organization_id=organization_id,
                event=event,
                subject=subject,
                body=body,
            )
            db.add(row)
            existing[event] = row
    db.flush()
    ordered = [existing[event] for event in DEFAULT_TEMPLATES if event in existing]
    ordered.extend(row for event, row in existing.items() if event not in DEFAULT_TEMPLATES)
    return ordered


def _case_values(case: ExitCase, recipient_name: str = "") -> dict[str, str]:
    status_label = _STAGE_LABELS.get(case.status, case.status.replace("_", " ").title())
    return {
        "reference": case.reference,
        "employee_name": case.employee_name,
        "employee_code": case.employee_code,
        "employee_email": case.submitter_email,
        "status": status_label,
        "stage": status_label,
        "next_action": status_label,
        "pending_action": status_label,
        "case_link": app_url("/exit-process"),
        "recipient_name": recipient_name or case.employee_name,
        "reason": case.return_reason or case.action_reason or "",
        "invitation_link": "",
        "expires_at": "",
    }


def format_case_template(template: str, case: ExitCase, recipient_name: str = "") -> str:
    return replace_placeholders(template, _case_values(case, recipient_name))


def _recipients(db: Session, case: ExitCase) -> list[str]:
    recipients = {case.submitter_email.strip().lower()} if case.submitter_email else set()
    rows = db.execute(
        text(
            """
            select distinct u.email
            from users u
            join user_roles ur on ur.user_id = u.id
            join roles r on r.id = ur.role_id
            left join departments d on d.id = ur.department_id
            where ur.organization_id = :organization_id
              and u.status = 'active'
              and (
                d.code = 'HRA'
                or r.permissions @> ARRAY['platform.manage']::text[]
              )
            """
        ),
        {"organization_id": str(case.organization_id)},
    )
    recipients.update(str(row.email).strip().lower() for row in rows if row.email)
    return sorted(email for email in recipients if parseaddr(email)[1] == email)


def send_event(db: Session, case: ExitCase, event: str) -> None:
    templates = ensure_templates(db, case.organization_id)
    settings = db.get(ExitEmailSettings, case.organization_id)
    if settings is not None and event in (settings.events_disabled or []):
        return
    template = next((item for item in templates if item.event == event), None)
    if template is None:
        subject, body = DEFAULT_TEMPLATES.get(event) or LEGACY_TEMPLATES.get(event) or (
            f"Exit request {case.reference}",
            "Exit request updated.",
        )
        html_template = ""
    else:
        subject, body, html_template = template.subject, template.body, (template.html_body or "")
    override = ""
    if settings is not None and isinstance(settings.event_recipients, dict):
        override = str(settings.event_recipients.get(event) or "").strip()
    recipients = [email.strip() for email in override.split(",") if parseaddr(email.strip())[1] == email.strip()] if override else _recipients(db, case)
    config = _smtp_settings(db, case.organization_id)
    host, _, _, _, _, sender = config
    for recipient in recipients:
        subject_text = format_case_template(subject, case, recipient)[:190]
        body_text = format_case_template(body, case, recipient)
        html_text = format_case_template(html_template, case, recipient) if html_template.strip() else ""
        delivery = ExitEmailDelivery(
            case_id=case.id,
            organization_id=case.organization_id,
            event=event,
            recipient=recipient,
            subject=subject_text,
            body=body_text,
        )
        if not host or not sender:
            delivery.status = "skipped"
            delivery.last_error = "SMTP is not configured."
            db.add(delivery)
            continue
        delivery.attempts = 1
        ok, error = smtp_send(recipient, subject_text, body_text, html_text, config)
        if ok:
            delivery.status = "sent"
            delivery.sent_at = datetime.now(timezone.utc)
        else:
            delivery.status = "failed"
            delivery.last_error = error[:1000]
        db.add(delivery)
    db.commit()


def resend_delivery(db: Session, delivery: ExitEmailDelivery) -> ExitEmailDelivery:
    config = _smtp_settings(db, delivery.organization_id)
    host, _, _, _, _, sender = config
    delivery.attempts += 1
    if not host or not sender:
        delivery.status = "skipped"
        delivery.last_error = "SMTP is not configured."
        db.commit()
        return delivery
    body = delivery.body
    if not body and delivery.case_id is not None:
        case = db.get(ExitCase, delivery.case_id)
        if case is not None:
            body = format_case_template(
                DEFAULT_TEMPLATES.get(delivery.event, ("", "Exit request updated."))[1],
                case,
                delivery.recipient,
            )
    ok, error = smtp_send(delivery.recipient, delivery.subject, body or "Exit request update.", "", config)
    if ok:
        delivery.status = "sent"
        delivery.sent_at = datetime.now(timezone.utc)
        delivery.last_error = ""
    else:
        delivery.status = "failed"
        delivery.last_error = error[:1000]
    db.commit()
    db.refresh(delivery)
    return delivery


def send_invitation_email(
    db: Session,
    organization_id,
    employee_name: str,
    employee_email: str,
    invitation_link: str,
    expires_at: datetime,
) -> tuple[str, str]:
    templates = ensure_templates(db, organization_id)
    template = next((item for item in templates if item.event == "invitation"), None)
    subject, body, html_template = (
        (template.subject, template.body, template.html_body or "")
        if template is not None
        else (*DEFAULT_TEMPLATES["invitation"], "")
    )
    values = {
        "employee_name": employee_name,
        "recipient_name": employee_name,
        "invitation_link": invitation_link,
        "case_link": invitation_link,
        "expires_at": expires_at.strftime("%d %b %Y, %H:%M UTC"),
        "reference": "",
        "status": "Invitation",
        "stage": "Exit form",
        "pending_action": "Complete the exit form",
        "next_action": "Complete the exit form",
        "reason": "",
    }
    subject_text = replace_placeholders(subject, values)[:190]
    body_text = replace_placeholders(body, values)
    html_text = replace_placeholders(html_template, values) if html_template.strip() else ""
    config = _smtp_settings(db, organization_id)
    host, _, _, _, _, sender = config
    if not host or not sender:
        return "skipped", "SMTP is not configured."
    ok, error = smtp_send(employee_email, subject_text, body_text, html_text, config)
    if ok:
        return "sent", ""
    return "failed", error[:1000]
