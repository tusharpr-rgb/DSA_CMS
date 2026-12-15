from typing import Any
from datetime import date

from pydantic import BaseModel, ConfigDict, EmailStr, Field, ValidationInfo, field_validator, model_validator


class EmployeeSubmission(BaseModel):
    model_config = ConfigDict(extra="forbid")

    employee_code: str = Field(min_length=1, max_length=32)
    employee_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    mobile: str = Field(default="", max_length=40)
    department: str = Field(min_length=1, max_length=80)
    designation: str = Field(min_length=1, max_length=120)
    exit_type: str = Field(min_length=1, max_length=80)
    date_of_joining: str = Field(min_length=10, max_length=10)
    reporting_manager: str = Field(min_length=1, max_length=160)
    resignation_date: str = Field(min_length=10, max_length=10)
    last_working_date: str = Field(min_length=10, max_length=10)
    last_working_time: str = Field(default="", max_length=20)
    reason_for_leaving: str = Field(min_length=1, max_length=80)
    personal_email: EmailStr
    personal_mobile: str = Field(min_length=1, max_length=40)
    contact_address: str = Field(default="", max_length=240)
    feedback: str = Field(default="", max_length=5000)
    roles_brief: str = Field(default="", max_length=5000)
    suggestions: str = Field(default="", max_length=5000)
    emp_handover_to: str = Field(default="", max_length=160)
    emp_client_informed: str = Field(default="", max_length=20)
    emp_fwd_email: EmailStr | None = None
    declared: bool

    @field_validator("employee_code")
    @classmethod
    def normalize_employee_code(cls, value: str) -> str:
        return value.strip().upper()

    @field_validator("emp_fwd_email", mode="before")
    @classmethod
    def empty_forwarding_email(cls, value: object) -> object:
        return None if value == "" else value

    @field_validator("date_of_joining", "resignation_date", "last_working_date")
    @classmethod
    def valid_iso_date(cls, value: str, info: ValidationInfo) -> str:
        if not value and info.field_name != "last_working_date":
            return value
        try:
            date.fromisoformat(value)
        except ValueError as error:
            raise ValueError("Enter a valid calendar date.") from error
        return value

    @field_validator("declared")
    @classmethod
    def require_declaration(cls, value: bool) -> bool:
        if not value:
            raise ValueError("Confirm the declaration before submitting.")
        return value

    @model_validator(mode="after")
    def validate_employment_dates(self) -> "EmployeeSubmission":
        joining = date.fromisoformat(self.date_of_joining)
        resignation = date.fromisoformat(self.resignation_date)
        last_day = date.fromisoformat(self.last_working_date)
        if joining > resignation or resignation > last_day:
            raise ValueError("Employment dates must be in joining, resignation, and last-working-day order.")
        return self


class TrackRequest(BaseModel):
    reference: str = Field(min_length=8, max_length=32)
    pin: str = Field(min_length=6, max_length=12)


class ResubmitRequest(TrackRequest):
    data: EmployeeSubmission


class CaseCreate(BaseModel):
    employee: EmployeeSubmission


class SectionUpdate(BaseModel):
    data: dict[str, Any]
    submit: bool = False


class WorkflowAction(BaseModel):
    action: str = Field(pattern="^(approve|return|reject|hold|resume)$")
    reason: str = Field(default="", max_length=2000)


class EmailTemplateUpdate(BaseModel):
    subject: str = Field(min_length=3, max_length=190)
    body: str = Field(min_length=3, max_length=8000)


class AttachmentPin(BaseModel):
    pin: str = Field(min_length=6, max_length=12)
