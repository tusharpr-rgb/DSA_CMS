import html
import json
from io import BytesIO
from pathlib import Path
from typing import Any

from docx import Document
from docx.enum.section import WD_SECTION_START
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.shared import Inches, Pt
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Table,
    TableStyle,
)

from app.models import ExitCase

LOGO_PATH = Path(__file__).resolve().parents[1] / "static" / "msi-logo.png"
FORM_CODES = (
    "MSIPL/OPS/020/1",
    "MSIPL/OPS/020/1",
    "MSIPL/OPS/019/1",
    "MSIPL/OPS/064/1",
)

EMPLOYEE_FIELDS = (
    ("employee_name", "Name"),
    ("employee_code", "Employee Code"),
    ("designation", "Designation"),
    ("department", "Department"),
    ("reporting_manager", "Reporting Manager"),
    ("date_of_joining", "Date of Joining"),
    ("resignation_date", "Resignation Date"),
    ("last_working_date", "Last Working Day & Time"),
    ("personal_email", "Personal Mail Id"),
    ("personal_mobile", "Personal Mobile No."),
    ("reason_for_leaving", "Reason for Leaving"),
    ("feedback", "Employee Feedback"),
)

CLEARANCE_FIELDS = {
    "hrver": (
        ("verified", "Verified"),
        ("remarks", "Remarks"),
        ("by", "HR Verified By"),
        ("date", "Date"),
    ),
    "mgr": (
        ("status", "Reporting Manager Clearance"),
        ("pending_duties", "Pending Duties"),
        ("tasks_completed", "Tasks Completed"),
        ("handover_completed", "Handover Completed"),
        ("handover_to", "Handover Given To"),
        ("fwd_email", "Email Forwarding To"),
        ("client_informed", "Informed To The Client"),
        ("details", "Details"),
        ("remarks", "Remarks"),
        ("by", "Cleared By"),
        ("date", "Date"),
    ),
    "store": (
        ("status", "Store Department Clearance"),
        ("tools_returned_choice", "Tools Returned"),
        ("goods_returned_choice", "Goods Returned"),
        ("consumption_sheet_choice", "Consumption Sheet"),
        ("computer_returned_choice", "Computer/Laptop Returned"),
        ("assets_returned", "Assets Returned"),
        ("remarks", "Remarks"),
        ("verified_by", "Store Department Cleared By"),
        ("date", "Date"),
    ),
    "it": (
        ("status", "IT Department Clearance"),
        ("reviewed", "IT Reviewed"),
        ("email_revoked", "Email Access Revoked"),
        ("system_revoked", "System Access Revoked"),
        ("drive_revoked", "Shared Drive Access Revoked"),
        ("licences_released", "Licences Released"),
        ("vpn_revoked", "VPN Revoked"),
        ("backup_taken", "Backup Taken"),
        ("remarks", "Remarks"),
        ("by", "IT Cleared By"),
        ("date", "Date"),
    ),
    "fin": (
        ("status", "Finance Department Clearance"),
        ("loan_cleared", "Loan If Any, Cleared"),
        ("advance_cleared", "Advance If Any, Cleared"),
        ("reimbursement_cleared", "Reimbursement Cleared"),
        ("bank_informed", "Informed To The Bank"),
        ("insurer_informed", "Informed To The Insurer"),
        ("remarks", "Remarks"),
        ("by", "Finance Department Cleared By"),
        ("date", "Date"),
    ),
    "hr": (
        ("status", "HR & Admin Department Clearance"),
        ("id_card_choice", "Identity Card Returned"),
        ("sim_card_choice", "SIM Card Returned"),
        ("mobile_phone_choice", "Mobile Phone Returned"),
        ("vehicle_choice", "Vehicle Returned"),
        ("business_card_choice", "Business Card Returned"),
        ("pf_cit_letter_choice", "PF/CIT Letter Issued"),
        ("gratuity_letter_choice", "Gratuity Letter Issued"),
        ("experience_letter_choice", "Experience Letter Issued"),
        ("remarks", "Remarks"),
        ("by", "HR & Admin Department Cleared By"),
        ("date", "Date"),
    ),
    "ap": (
        ("decision", "Final Approval Decision"),
        ("final_status", "Final Status"),
        ("remarks", "Remarks"),
        ("by", "Final Approval By"),
        ("date", "Date"),
    ),
}

DUTY_FIELDS = (
    ("personal_email", "Email ID"),
    ("personal_mobile", "Contact Number"),
    ("date_of_joining", "Joining Date"),
    ("designation", "Job Title"),
    ("last_working_date", "Last Day Of Work"),
    ("resignation_date", "Resignation Date"),
    ("contact_address", "Contact Address"),
    ("department", "Job Details"),
    ("reason_for_leaving", "Reason For Leaving"),
    ("roles_brief", "Brief Description Of Roles"),
    ("suggestions", "Suggestions/Inputs Not Covered"),
)

ASSET_FIELDS = (
    ("asset_reason", "Reason For Handover"),
    ("asset_reason_other", "Other Reason"),
    ("asset_handover_to_employee", "Handover To Employee"),
    ("handover_by", "Handover By"),
    ("handover_to", "Handover To"),
    ("verified_by", "Verified By"),
    ("date", "Verification Date"),
    ("asset_acknowledged", "Acknowledgement"),
    ("remarks", "Remarks"),
)


def _employee(case: ExitCase, key: str) -> Any:
    if key == "last_working_date":
        date_value = case.employee_data.get(key, "")
        time_value = case.employee_data.get("last_working_time", "")
        return f"{date_value} {time_value}".strip()
    return case.employee_data.get(key, getattr(case, key, ""))


def _display(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "Yes" if value else "No"
    if isinstance(value, (dict, list, tuple)):
        return json.dumps(value, ensure_ascii=False, indent=2)
    if isinstance(value, str) and value in {"yes", "no", "not_applicable", "cleared", "not_cleared"}:
        return {
            "yes": "Yes",
            "no": "No",
            "not_applicable": "Not applicable",
            "cleared": "Cleared",
            "not_cleared": "Not cleared",
        }[value]
    return str(value)


def _section_rows(case: ExitCase, section: str, fields: tuple[tuple[str, str], ...]) -> list[tuple[str, str]]:
    data = case.sections.get(section, {})
    if not isinstance(data, dict):
        data = {}
    return [(label, _display(data.get(key, ""))) for key, label in fields]


def _employee_rows(case: ExitCase, fields: tuple[tuple[str, str], ...] = EMPLOYEE_FIELDS) -> list[tuple[str, str]]:
    return [(label, _display(_employee(case, key))) for key, label in fields]


def _asset_rows(case: ExitCase) -> list[tuple[str, str]]:
    rows = _section_rows(case, "store", ASSET_FIELDS)
    assets = case.sections.get("store", {}).get("assets", [])
    if isinstance(assets, str):
        try:
            assets = json.loads(assets)
        except json.JSONDecodeError:
            assets = []
    if isinstance(assets, list):
        for index, asset in enumerate(assets, start=1):
            if isinstance(asset, dict):
                rows.append((f"Asset {index}", _display(asset)))
    return rows


def _pdf_table(entries: list[tuple[str, str]], styles: Any, widths: tuple[float, float]) -> Table:
    rows = [
        [
            Paragraph("<b>Particulars</b>", styles["Cell"]),
            Paragraph("<b>Details</b>", styles["Cell"]),
        ]
    ]
    rows.extend(
        [
            Paragraph(html.escape(label), styles["Cell"]),
            Paragraph(html.escape(value).replace("\n", "<br/>"), styles["Cell"]),
        ]
        for label, value in entries
    )
    table = Table(rows, colWidths=list(widths), repeatRows=1, hAlign="LEFT")
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e9edf2")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#111827")),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#6b7280")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    return table


def _pdf_grid(entries: list[tuple[str, str]], styles: Any) -> Table:
    rows = []
    for index in range(0, len(entries), 2):
        first_label, first_value = entries[index]
        second_label, second_value = entries[index + 1] if index + 1 < len(entries) else ("", "")
        rows.append([
            Paragraph(f"<b>{html.escape(first_label)}</b>", styles["Cell"]),
            Paragraph(html.escape(first_value).replace("\n", "<br/>"), styles["Cell"]),
            Paragraph(f"<b>{html.escape(second_label)}</b>", styles["Cell"]),
            Paragraph(html.escape(second_value).replace("\n", "<br/>"), styles["Cell"]),
        ])
    table = Table(rows, colWidths=[27 * mm, 60 * mm, 27 * mm, 60 * mm], hAlign="LEFT")
    table.setStyle(TableStyle([
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#6b7280")),
        ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f3f4f6")),
        ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#f3f4f6")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))
    return table


def _page_header(canvas: Any, document: Any) -> None:
    canvas.saveState()
    code = FORM_CODES[min(max(document.page - 1, 0), len(FORM_CODES) - 1)]
    if LOGO_PATH.is_file():
        canvas.drawImage(
            str(LOGO_PATH),
            18 * mm,
            277 * mm,
            width=34 * mm,
            height=12 * mm,
            preserveAspectRatio=True,
            anchor="sw",
            mask="auto",
        )
    canvas.setFont("Helvetica-Bold", 9)
    canvas.drawRightString(192 * mm, 283 * mm, code)
    canvas.setStrokeColor(colors.HexColor("#6b7280"))
    canvas.line(18 * mm, 18 * mm, 192 * mm, 18 * mm)
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(colors.HexColor("#374151"))
    canvas.drawRightString(192 * mm, 12 * mm, f"{document.page} | Page")
    canvas.restoreState()


def render_pdf(case: ExitCase) -> bytes:
    output = BytesIO()
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(
        name="FormTitle",
        parent=styles["Title"],
        fontName="Helvetica-Bold",
        fontSize=15,
        leading=19,
        alignment=TA_CENTER,
        textColor=colors.HexColor("#111827"),
        spaceAfter=8,
    ))
    styles.add(ParagraphStyle(
        name="SubTitle",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=10,
        leading=13,
        textColor=colors.HexColor("#111827"),
        spaceBefore=7,
        spaceAfter=4,
    ))
    styles.add(ParagraphStyle(
        name="Cell",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=8,
        leading=10,
        wordWrap="CJK",
    ))
    document = SimpleDocTemplate(
        output,
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=30 * mm,
        bottomMargin=24 * mm,
        title=f"Exit clearance {case.reference}",
        author="Mahavir Shree International",
    )
    story: list[Any] = [
        Paragraph("Exit &amp; No Dues Form", styles["FormTitle"]),
        Paragraph(f"Reference: {html.escape(case.reference)}", styles["Cell"]),
        _pdf_grid(_employee_rows(case), styles),
        Paragraph("HR Verification", styles["SubTitle"]),
        _pdf_grid(_section_rows(case, "hrver", CLEARANCE_FIELDS["hrver"]), styles),
        Paragraph("Reporting Manager Clearance", styles["SubTitle"]),
        _pdf_grid(_section_rows(case, "mgr", CLEARANCE_FIELDS["mgr"]), styles),
        Paragraph("Store Department Clearance", styles["SubTitle"]),
        _pdf_grid(_section_rows(case, "store", CLEARANCE_FIELDS["store"]), styles),
        PageBreak(),
        Paragraph("Exit &amp; No Dues Form", styles["FormTitle"]),
        Paragraph("Finance, HR &amp; Admin and Final Approval", styles["SubTitle"]),
        _pdf_grid(
            _section_rows(case, "fin", CLEARANCE_FIELDS["fin"])
            + _section_rows(case, "it", CLEARANCE_FIELDS["it"])
            + _section_rows(case, "hr", CLEARANCE_FIELDS["hr"])
            + _section_rows(case, "ap", CLEARANCE_FIELDS["ap"]),
            styles,
        ),
        PageBreak(),
        Paragraph("Duties Handover Form", styles["FormTitle"]),
        _pdf_grid(_employee_rows(case, DUTY_FIELDS), styles),
        Paragraph("Status Of Current Job Responsibilities/Duties", styles["SubTitle"]),
    ]
    duties = case.sections.get("mgr", {}).get("tasks", [])
    if isinstance(duties, str):
        try:
            duties = json.loads(duties)
        except json.JSONDecodeError:
            duties = []
    if isinstance(duties, list) and duties:
        for index, duty in enumerate(duties, start=1):
            if isinstance(duty, dict):
                story.append(Paragraph(f"{index}. {html.escape(_display(duty.get('title', 'Duty')))}", styles["SubTitle"]))
                story.append(_pdf_table(
                    [(key.replace("_", " ").title(), _display(duty.get(key, ""))) for key in ("status", "action", "critical", "remarks")],
                    styles,
                    (48 * mm, 126 * mm),
                ))
    else:
        story.append(_pdf_grid(
            [(label, _display(case.sections.get("mgr", {}).get(key, ""))) for key, label in (
                ("status", "Status"),
                ("pending_duties", "Action Needed"),
                ("details", "Critical Issues/Challenges/Priorities"),
                ("remarks", "Remarks"),
            )],
            styles,
        ))
    story.extend([
        Paragraph("Handover Approved By", styles["SubTitle"]),
        _pdf_grid(
            [(label, _display(case.sections.get("mgr", {}).get(key, ""))) for key, label in (
                ("hod_name", "Name"),
                ("hod_designation", "Designation"),
                ("hod_company", "Company Name"),
                ("hod_email", "Email Address"),
                ("hod_mobile", "Contact No."),
                ("date", "Approval Date"),
            )],
            styles,
        ),
        PageBreak(),
        Paragraph("Asset Handover Form", styles["FormTitle"]),
        _pdf_grid(_employee_rows(case, (
            ("employee_name", "Employee Name"),
            ("employee_code", "Employee ID"),
            ("designation", "Designation"),
            ("department", "Department"),
        ) + (("asset_return_date", "Return Date"),)), styles),
    ])
    asset_data = case.sections.get("store", {}).get("assets", [])
    if isinstance(asset_data, str):
        try:
            asset_data = json.loads(asset_data)
        except json.JSONDecodeError:
            asset_data = []
    asset_rows = [[
        Paragraph("<b>Asset Name</b>", styles["Cell"]),
        Paragraph("<b>Asset Code</b>", styles["Cell"]),
        Paragraph("<b>Quantity</b>", styles["Cell"]),
        Paragraph("<b>Condition Issued</b>", styles["Cell"]),
        Paragraph("<b>Condition Returned</b>", styles["Cell"]),
        Paragraph("<b>Remarks</b>", styles["Cell"]),
    ]]
    if isinstance(asset_data, list):
        for asset in asset_data:
            if isinstance(asset, dict):
                asset_rows.append([
                    Paragraph(html.escape(_display(asset.get("name", ""))), styles["Cell"]),
                    Paragraph(html.escape(_display(asset.get("code", ""))), styles["Cell"]),
                    Paragraph(html.escape(_display(asset.get("quantity", ""))), styles["Cell"]),
                    Paragraph(html.escape(_display(asset.get("condition_issued", ""))), styles["Cell"]),
                    Paragraph(html.escape(_display(asset.get("condition_returned", ""))), styles["Cell"]),
                    Paragraph(html.escape(_display(asset.get("remarks", ""))), styles["Cell"]),
                ])
    for _ in range(max(1, 5 - (len(asset_rows) - 1))):
        asset_rows.append([Paragraph("", styles["Cell"]) for _ in range(6)])
    asset_table = Table(asset_rows, colWidths=[33 * mm, 22 * mm, 18 * mm, 28 * mm, 34 * mm, 39 * mm], repeatRows=1)
    asset_table.setStyle(TableStyle([
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#6b7280")),
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e9edf2")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("MINROWHEIGHT", (0, 1), (-1, -1), 7 * mm),
    ]))
    story.extend([
        asset_table,
        Paragraph("Reason for Handover and Acknowledgement", styles["SubTitle"]),
        _pdf_table(_asset_rows(case), styles, (48 * mm, 126 * mm)),
    ])
    document.build(story, onFirstPage=_page_header, onLaterPages=_page_header)
    return output.getvalue()


def _append_page_number(paragraph: Any) -> None:
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instruction = OxmlElement("w:instrText")
    instruction.set(qn("xml:space"), "preserve")
    instruction.text = " PAGE "
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    text = OxmlElement("w:t")
    text.text = "1"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.extend([begin, instruction, separate, text, end])


def _docx_table(document: Any, entries: list[tuple[str, str]]) -> None:
    table = document.add_table(rows=1, cols=2)
    table.style = "Table Grid"
    table.rows[0].cells[0].text = "Particulars"
    table.rows[0].cells[1].text = "Details"
    for cell in table.rows[0].cells:
        for run in cell.paragraphs[0].runs:
            run.bold = True
    for label, value in entries:
        cells = table.add_row().cells
        cells[0].text = label
        cells[1].text = value
        cells[0].vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.TOP
        cells[1].vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.TOP


def _docx_asset_table(document: Any, assets: Any) -> None:
    headers = (
        "Asset Name",
        "Asset Code",
        "Quantity",
        "Existing Condition",
        "Condition While Returning",
        "Remarks",
    )
    table = document.add_table(rows=1, cols=len(headers))
    table.style = "Table Grid"
    for cell, label in zip(table.rows[0].cells, headers):
        cell.text = label
        for run in cell.paragraphs[0].runs:
            run.bold = True
    valid_assets = [asset for asset in assets if isinstance(asset, dict)] if isinstance(assets, list) else []
    for asset in valid_assets:
        cells = table.add_row().cells
        for cell, key in zip(cells, (
            "name", "code", "quantity", "condition_issued", "condition_returned", "remarks",
        )):
            cell.text = _display(asset.get(key, ""))
    for _ in range(max(1, 5 - len(valid_assets))):
        table.add_row()


def _build_docx_section(section: Any, code: str, reference: str) -> None:
    section.page_width = Inches(8.27)
    section.page_height = Inches(11.69)
    section.top_margin = Inches(1.0)
    section.bottom_margin = Inches(0.75)
    section.left_margin = Inches(0.7)
    section.right_margin = Inches(0.7)
    section.header.is_linked_to_previous = False
    header = section.header
    table = header.add_table(rows=1, cols=2, width=Inches(6.8))
    table.columns[0].width = Inches(2.2)
    table.columns[1].width = Inches(4.6)
    if LOGO_PATH.is_file():
        table.cell(0, 0).paragraphs[0].add_run().add_picture(str(LOGO_PATH), width=Inches(1.65))
    table.cell(0, 1).paragraphs[0].text = code
    table.cell(0, 1).paragraphs[0].alignment = 2
    section.footer.is_linked_to_previous = False
    footer = section.footer.paragraphs[0]
    footer.text = ""
    footer.alignment = 2
    _append_page_number(footer)
    properties = section._sectPr
    page_number = OxmlElement("w:pgNumType")
    page_number.set(qn("w:start"), "1")
    properties.append(page_number)
    if reference:
        section.footer.paragraphs[0].add_run(f" | {reference}")


def render_docx(case: ExitCase) -> bytes:
    document = Document()
    document.styles["Normal"].font.name = "Times New Roman"
    document.styles["Normal"].font.size = Pt(10)

    section = document.sections[0]
    _build_docx_section(section, FORM_CODES[0], case.reference)
    title = document.add_heading("Exit & No Dues Form", level=0)
    title.alignment = 1
    document.add_paragraph(f"Reference: {case.reference}")
    document.add_heading("Personal Details", level=1)
    _docx_table(document, _employee_rows(case))
    document.add_heading("HR Verification", level=1)
    _docx_table(document, _section_rows(case, "hrver", CLEARANCE_FIELDS["hrver"]))
    document.add_heading("Reporting Manager Clearance", level=1)
    _docx_table(document, _section_rows(case, "mgr", CLEARANCE_FIELDS["mgr"]))
    document.add_heading("Store Department Clearance", level=1)
    _docx_table(document, _section_rows(case, "store", CLEARANCE_FIELDS["store"]))
    document.add_page_break()
    document.add_heading("Finance Department Clearance", level=1)
    _docx_table(document, _section_rows(case, "fin", CLEARANCE_FIELDS["fin"]))
    document.add_heading("IT Department Clearance", level=1)
    _docx_table(document, _section_rows(case, "it", CLEARANCE_FIELDS["it"]))
    document.add_heading("HR & Admin Department Clearance", level=1)
    _docx_table(document, _section_rows(case, "hr", CLEARANCE_FIELDS["hr"]))
    document.add_heading("Final Approval", level=1)
    _docx_table(document, _section_rows(case, "ap", CLEARANCE_FIELDS["ap"]))

    section = document.add_section(WD_SECTION_START.NEW_PAGE)
    _build_docx_section(section, FORM_CODES[2], case.reference)
    document.add_heading("Duties Handover Form", level=0).alignment = 1
    _docx_table(document, _employee_rows(case, DUTY_FIELDS))
    document.add_heading("Status Of Current Job Responsibilities/Duties", level=1)
    duties = case.sections.get("mgr", {}).get("tasks", [])
    if isinstance(duties, str):
        try:
            duties = json.loads(duties)
        except json.JSONDecodeError:
            duties = []
    if isinstance(duties, list) and duties:
        for index, duty in enumerate(duties, start=1):
            if isinstance(duty, dict):
                document.add_heading(f"{index}. {_display(duty.get('title', 'Duty'))}", level=2)
                _docx_table(document, [
                    (label, _display(duty.get(key, "")))
                    for key, label in (
                        ("status", "Status"),
                        ("action", "Action Needed"),
                        ("critical", "Critical Issues/Challenges/Priorities"),
                        ("remarks", "Remarks"),
                    )
                ])
    else:
        _docx_table(document, _section_rows(case, "mgr", (
            ("pending_duties", "Action Needed"),
            ("details", "Critical Issues/Challenges/Priorities"),
            ("remarks", "Remarks"),
        )))
    document.add_heading("Handover Approved By", level=1)
    _docx_table(document, _section_rows(case, "mgr", (
        ("handover_to", "Name"),
        ("designation", "Designation"),
        ("company", "Company Name"),
        ("email", "Email Address"),
        ("mobile", "Contact No."),
        ("date", "Approval Date"),
    )))

    section = document.add_section(WD_SECTION_START.NEW_PAGE)
    _build_docx_section(section, FORM_CODES[3], case.reference)
    document.add_heading("Asset Handover Form", level=0).alignment = 1
    _docx_table(document, _employee_rows(case, (
        ("employee_name", "Employee Name"),
        ("employee_code", "Employee ID"),
        ("designation", "Designation"),
        ("department", "Department"),
    )))
    assets = case.sections.get("store", {}).get("assets", [])
    if isinstance(assets, str):
        try:
            assets = json.loads(assets)
        except json.JSONDecodeError:
            assets = []
    _docx_asset_table(document, assets)
    document.add_heading("Reason For Handover and Acknowledgement", level=1)
    _docx_table(document, _section_rows(case, "store", ASSET_FIELDS))

    output = BytesIO()
    document.save(output)
    return output.getvalue()
