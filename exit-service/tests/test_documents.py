import uuid
import unittest
from io import BytesIO
import os
import re

from docx import Document

os.environ.setdefault("DATABASE_URL", "sqlite:///:memory:")

from app.documents import render_docx, render_pdf
from app.models import ExitCase


class DocumentTests(unittest.TestCase):
    def setUp(self) -> None:
        self.case = ExitCase(
            id=uuid.uuid4(),
            organization_id=uuid.uuid4(),
            reference="EXIT-2026-0001",
            status="hr_verification",
            employee_code="MSI-001",
            employee_name="Example Employee",
            employee_data={
                "employee_name": "Example Employee",
                "employee_code": "MSI-001",
                "designation": "Analyst",
                "department": "Operations",
                "date_of_joining": "2021-01-01",
                "resignation_date": "2026-02-01",
                "last_working_date": "2026-03-01",
                "personal_email": "personal@example.com",
                "personal_mobile": "+15555550123",
                "reason_for_leaving": "Career change",
            },
            sections={
                "hrver": {"verified": "yes"},
                "store": {
                    "assets": [{
                        "name": "Laptop",
                        "code": "L-1",
                        "quantity": "1",
                        "condition_issued": "Good",
                        "condition_returned": "Good",
                        "remarks": "",
                    }],
                    "asset_reason": "Resignation",
                    "asset_return_date": "2026-03-01",
                    "asset_acknowledged": "yes",
                },
            },
        )

    def test_pdf_download_is_a_pdf_document(self) -> None:
        content = render_pdf(self.case)
        self.assertTrue(content.startswith(b"%PDF-"))
        self.assertGreater(len(content), 1000)
        self.assertEqual(len(re.findall(rb"/Type\s*/Page\b", content)), 4)

    def test_docx_contains_the_official_form_codes_and_case_reference(self) -> None:
        document = Document(BytesIO(render_docx(self.case)))
        text = "\n".join(
            [paragraph.text for paragraph in document.paragraphs]
            + [cell.text for table in document.tables for row in table.rows for cell in row.cells]
        )
        header_text = "\n".join(
            cell.text
            for section in document.sections
            for table in section.header.tables
            for row in table.rows
            for cell in row.cells
        )
        self.assertIn("EXIT-2026-0001", text)
        self.assertIn("MSIPL/OPS/020/1", header_text)
        self.assertIn("MSIPL/OPS/019/1", header_text)
        self.assertIn("MSIPL/OPS/064/1", header_text)
        self.assertIn("Exit & No Dues Form", text)
        self.assertIn("Duties Handover Form", text)
        self.assertIn("Asset Handover Form", text)
        self.assertIn("Condition While Returning", text)
        self.assertIn("Laptop", text)
        self.assertIn("L-1", text)


if __name__ == "__main__":
    unittest.main()
