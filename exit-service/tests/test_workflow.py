import unittest

from fastapi import HTTPException
from pydantic import ValidationError

from app.schemas import EmployeeSubmission
from app.workflow import (
    SECTION_REQUIRED_FIELDS,
    apply_action,
    mark_section_submitted,
    merge_section,
    submit_section,
)


class WorkflowTests(unittest.TestCase):
    def test_employee_submission_requires_official_contact_details_and_date_order(self) -> None:
        submission = {
            "employee_code": "MSI-001",
            "employee_name": "Example Employee",
            "email": "employee@example.com",
            "department": "Operations",
            "designation": "Analyst",
            "exit_type": "Resignation",
            "date_of_joining": "2021-01-01",
            "reporting_manager": "Manager",
            "resignation_date": "2026-03-01",
            "last_working_date": "2026-03-31",
            "reason_for_leaving": "Career change",
            "personal_email": "personal@example.com",
            "personal_mobile": "+15555550123",
            "emp_fwd_email": "",
            "declared": True,
        }
        result = EmployeeSubmission.model_validate(submission)
        self.assertIsNone(result.emp_fwd_email)
        with self.assertRaises(ValidationError):
            EmployeeSubmission.model_validate({**submission, "personal_email": None})
        with self.assertRaises(ValidationError):
            EmployeeSubmission.model_validate({
                **submission,
                "resignation_date": "2020-12-31",
            })

    def test_sections_cannot_skip_a_stage(self) -> None:
        with self.assertRaises(HTTPException) as raised:
            submit_section("hr_verification", "mgr", {"mgr": {"tasks_completed": "yes"}})
        self.assertEqual(raised.exception.status_code, 409)

    def test_parallel_department_clearances_advance_only_when_all_submit(self) -> None:
        sections: dict[str, dict[str, object]] = {}
        for section in ("it", "store", "fin"):
            data = {
                key: (
                    "cleared" if key == "status"
                    else "2026-04-01" if key == "asset_return_date"
                    else "Resignation" if key == "asset_reason"
                    else "yes"
                )
                for key in SECTION_REQUIRED_FIELDS[section]
            }
            sections = merge_section(sections, section, data)
            sections = mark_section_submitted(sections, section)
            next_status = submit_section("departmental", section, sections)
        self.assertEqual(next_status, "hr_clearance")

    def test_incomplete_clearance_cannot_be_submitted(self) -> None:
        with self.assertRaises(HTTPException) as raised:
            submit_section("departmental", "it", {"it": {"email_revoked": "yes"}})
        self.assertEqual(raised.exception.status_code, 422)

    def test_not_cleared_department_cannot_advance(self) -> None:
        with self.assertRaises(HTTPException) as raised:
            submit_section("departmental", "it", {
                "it": {"status": "not_cleared", "reviewed": "yes"},
            })
        self.assertEqual(raised.exception.status_code, 409)

    def test_hold_resume_preserves_workflow_stage(self) -> None:
        held, previous = apply_action("departmental", "", "hold")
        self.assertEqual((held, previous), ("on_hold", "departmental"))
        resumed, cleared = apply_action(held, previous, "resume")
        self.assertEqual((resumed, cleared), ("departmental", ""))

    def test_closed_case_cannot_be_reopened_by_hold(self) -> None:
        with self.assertRaises(HTTPException) as raised:
            apply_action("completed", "", "hold")
        self.assertEqual(raised.exception.status_code, 409)


if __name__ == "__main__":
    unittest.main()
