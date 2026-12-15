import os
import re
import smtplib
from datetime import datetime, timezone
from email.message import EmailMessage
from email.utils import parseaddr

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models import ExitCase, ExitEmailDelivery, ExitEmailTemplate

DEFAULT_TEMPLATES = {
    "submitted": (
        "Exit request received: {reference}",
        "Hello {employee_name},\n\nYour exit request {reference} has been received. Current status: {status}.\n\nYou can track progress using your reference and tracking PIN.",
    ),
    "updated": (
        "Exit request update: {reference}",
        "Hello {employee_name},\n\nYour exit request {reference} was updated. Current status: {status}.\n\nNext step: {next_action}",
    ),
    "completed": (
        "Exit clearance completed: {reference}",
        "Hello {employee_name},\n\nYour exit clearance {reference} is complete.",
    ),
}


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
    return list(existing.values())


def _format(template: str, case: ExitCase) -> str:
    values = {
        "reference": case.reference,
        "employee_name": case.employee_name,
        "employee_code": case.employee_code,
        "status": case.status.replace("_", " ").title(),
        "next_action": case.status.replace("_", " ").title(),
    }
    return re.sub(
        r"\{([a-z_]+)\}",
        lambda match: values.get(match.group(1), match.group(0)),
        template,
    )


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
                (d.code = 'HRA' and (r.permissions @> ARRAY['hr.tasks.read']::text[]
                  or r.permissions @> ARRAY['department.tasks.read']::text[]))
                or (ur.department_id is null and r.permissions @> ARRAY['platform.manage']::text[])
              )
            """
        ),
        {"organization_id": str(case.organization_id)},
    )
    recipients.update(str(row.email).strip().lower() for row in rows if row.email)
    return sorted(email for email in recipients if parseaddr(email)[1] == email)


def send_event(db: Session, case: ExitCase, event: str) -> None:
    templates = ensure_templates(db, case.organization_id)
    template = next((item for item in templates if item.event == event), None)
    if template is None:
        subject, body = DEFAULT_TEMPLATES.get(event, (f"Exit request {case.reference}", "Exit request updated."))
    else:
        subject, body = template.subject, template.body
    subject = _format(subject, case)[:190]
    body = _format(body, case)
    host = os.environ.get("EXIT_SMTP_HOST", "").strip()
    sender = os.environ.get("EXIT_SMTP_FROM", "").strip()
    recipients = _recipients(db, case)
    for recipient in recipients:
        delivery = ExitEmailDelivery(
            case_id=case.id,
            organization_id=case.organization_id,
            event=event,
            recipient=recipient,
            subject=subject,
        )
        if not host or not sender:
            delivery.status = "skipped"
            delivery.last_error = "SMTP is not configured."
            db.add(delivery)
            continue
        message = EmailMessage()
        message["Subject"] = subject
        message["From"] = sender
        message["To"] = recipient
        message.set_content(body)
        delivery.attempts = 1
        try:
            with smtplib.SMTP(host, int(os.environ.get("EXIT_SMTP_PORT", "587")), timeout=10) as smtp:
                smtp.starttls()
                username = os.environ.get("EXIT_SMTP_USER", "")
                password = os.environ.get("EXIT_SMTP_PASSWORD", "")
                if username:
                    smtp.login(username, password)
                smtp.send_message(message)
            delivery.status = "sent"
            delivery.sent_at = datetime.now(timezone.utc)
        except (OSError, smtplib.SMTPException) as error:
            delivery.status = "failed"
            delivery.last_error = str(error)[:1000]
        db.add(delivery)
    db.commit()
