from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint, Uuid, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.types import JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

JSON_DOCUMENT = JSON().with_variant(JSONB, "postgresql")
ACTIVE_STATUSES = (
    "draft",
    "hr_verification",
    "manager_clearance",
    "departmental",
    "hr_clearance",
    "final_approval",
    "returned",
    "on_hold",
)


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


class ExitCase(Base):
    __tablename__ = "exit_cases"
    __table_args__ = (
        Index(
            "exit_cases_active_employee_idx",
            "organization_id",
            "employee_code",
            unique=True,
            postgresql_where=text(
                "status NOT IN ('completed','rejected','cancelled') AND employee_code <> ''"
            ),
            sqlite_where=text(
                "status NOT IN ('completed','rejected','cancelled') AND employee_code <> ''"
            ),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), nullable=False, index=True)
    reference: Mapped[str] = mapped_column(String(32), nullable=False, unique=True, index=True)
    source: Mapped[str] = mapped_column(String(24), nullable=False, default="public_form")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="hr_verification", index=True)
    employee_code: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    employee_name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    submitter_name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    submitter_email: Mapped[str] = mapped_column(String(190), nullable=False, default="")
    submitter_mobile: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    tracking_pin_salt: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    tracking_pin_hash: Mapped[str] = mapped_column(String(128), nullable=False, default="")
    employee_data: Mapped[dict[str, Any]] = mapped_column(JSON_DOCUMENT, nullable=False, default=dict)
    sections: Mapped[dict[str, Any]] = mapped_column(JSON_DOCUMENT, nullable=False, default=dict)
    hold_status: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    action_reason: Mapped[str] = mapped_column(Text, nullable=False, default="")
    return_reason: Mapped[str] = mapped_column(Text, nullable=False, default="")
    resubmit_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    updated_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now_utc)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now_utc, onupdate=now_utc)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    attachments: Mapped[list[ExitAttachment]] = relationship(
        back_populates="case", cascade="all, delete-orphan", order_by="ExitAttachment.created_at"
    )


class ExitReferenceCounter(Base):
    __tablename__ = "exit_reference_counters"

    year: Mapped[int] = mapped_column(Integer, primary_key=True)
    value: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class ExitAuditEntry(Base):
    __tablename__ = "exit_audit_entries"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    case_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("exit_cases.id", ondelete="SET NULL"), nullable=True, index=True
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), nullable=False, index=True)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    actor_name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    action: Mapped[str] = mapped_column(String(80), nullable=False)
    detail: Mapped[dict[str, Any]] = mapped_column(JSON_DOCUMENT, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now_utc)


class ExitAttachment(Base):
    __tablename__ = "exit_attachments"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    case_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("exit_cases.id", ondelete="CASCADE"), nullable=False, index=True
    )
    original_name: Mapped[str] = mapped_column(String(190), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    mime_type: Mapped[str] = mapped_column(String(120), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    uploaded_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now_utc)
    case: Mapped[ExitCase] = relationship(back_populates="attachments")


class ExitEmailTemplate(Base):
    __tablename__ = "exit_email_templates"
    __table_args__ = (
        UniqueConstraint("organization_id", "event", name="exit_email_templates_org_event_uq"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), nullable=False, index=True)
    event: Mapped[str] = mapped_column(String(48), nullable=False)
    subject: Mapped[str] = mapped_column(String(190), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    html_body: Mapped[str] = mapped_column(Text, nullable=False, default="")
    updated_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now_utc, onupdate=now_utc)


class ExitEmailDelivery(Base):
    __tablename__ = "exit_email_deliveries"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    case_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("exit_cases.id", ondelete="SET NULL"), nullable=True, index=True
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), nullable=False, index=True)
    event: Mapped[str] = mapped_column(String(48), nullable=False)
    recipient: Mapped[str] = mapped_column(String(190), nullable=False)
    subject: Mapped[str] = mapped_column(String(190), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending")
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_error: Mapped[str] = mapped_column(Text, nullable=False, default="")
    body: Mapped[str] = mapped_column(Text, nullable=False, default="")
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now_utc)


class ExitInvitation(Base):
    __tablename__ = "exit_invitations"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), nullable=False, index=True)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    employee_name: Mapped[str] = mapped_column(String(160), nullable=False)
    employee_email: Mapped[str] = mapped_column(String(190), nullable=False, index=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    created_by_name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now_utc)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    case_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("exit_cases.id", ondelete="SET NULL"), nullable=True, index=True
    )
    email_status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending")
    email_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    email_last_error: Mapped[str] = mapped_column(Text, nullable=False, default="")
    email_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ExitEmailSettings(Base):
    __tablename__ = "exit_email_settings"

    organization_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True)
    enabled: Mapped[bool] = mapped_column(default=False)
    smtp_host: Mapped[str] = mapped_column(String(190), nullable=False, default="")
    smtp_port: Mapped[int] = mapped_column(Integer, nullable=False, default=587)
    smtp_secure: Mapped[bool] = mapped_column(default=False)
    smtp_user: Mapped[str] = mapped_column(String(190), nullable=False, default="")
    smtp_password: Mapped[str] = mapped_column(Text, nullable=False, default="")
    mail_from: Mapped[str] = mapped_column(String(190), nullable=False, default="")
    event_recipients: Mapped[dict[str, Any]] = mapped_column(JSON_DOCUMENT, nullable=False, default=dict)
    events_disabled: Mapped[list[str]] = mapped_column(JSON_DOCUMENT, nullable=False, default=list)
    updated_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    updated_by_name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now_utc, onupdate=now_utc)


class ExitWorkflowConfig(Base):
    __tablename__ = "exit_workflow_config"

    organization_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True)
    config: Mapped[dict[str, Any]] = mapped_column(JSON_DOCUMENT, nullable=False, default=dict)
    updated_by: Mapped[uuid.UUID | None] = mapped_column(Uuid(as_uuid=True), nullable=True)
    updated_by_name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now_utc, onupdate=now_utc)
