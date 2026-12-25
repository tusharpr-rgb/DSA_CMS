from collections.abc import Mapping

from fastapi import HTTPException, status

SECTION_FIELDS: dict[str, frozenset[str]] = {
    "hrver": frozenset({"verified", "remarks"}),
    "mgr": frozenset({
        "status", "pending_duties", "tasks_completed", "knowledge_transfer", "handover_completed",
        "handover_to", "fwd_name", "fwd_email", "client_informed", "details", "remarks", "tasks",
        "hod_name", "hod_designation", "hod_company", "hod_email", "hod_mobile",
    }),
    "it": frozenset({
        "status", "reviewed", "email_revoked", "system_revoked", "drive_revoked",
        "licences_released", "vpn_revoked", "backup_taken", "remarks",
    }),
    "store": frozenset({
        "status", "assets_returned", "tools_returned_choice", "goods_returned_choice",
        "consumption_sheet_choice", "computer_returned_choice", "handover_by",
        "handover_to", "verified_by", "remarks", "assets", "asset_return_date",
        "asset_reason", "asset_reason_other", "asset_handover_to_employee", "asset_acknowledged",
    }),
    "fin": frozenset({
        "status", "loan_cleared", "advance_cleared", "reimbursement_cleared",
        "bank_informed", "insurer_informed", "remarks",
    }),
    "hr": frozenset({
        "status", "id_card_choice", "sim_card_choice", "mobile_phone_choice",
        "vehicle_choice", "business_card_choice", "pf_cit_letter_choice",
        "gratuity_letter_choice", "experience_letter_choice", "remarks",
    }),
    "ap": frozenset({"decision", "final_status", "remarks"}),
}

SECTION_REQUIRED_FIELDS = {
    "hrver": frozenset({"verified"}),
    "mgr": frozenset({"status", "pending_duties", "tasks_completed", "handover_completed"}),
    "it": frozenset({"status", "reviewed"}),
    "store": frozenset({
        "status", "assets_returned", "tools_returned_choice", "goods_returned_choice",
        "consumption_sheet_choice", "computer_returned_choice",
        "asset_return_date", "asset_reason", "asset_acknowledged",
    }),
    "fin": frozenset({
        "status", "loan_cleared", "advance_cleared", "reimbursement_cleared",
        "bank_informed", "insurer_informed",
    }),
    "hr": frozenset({
        "status", "id_card_choice", "sim_card_choice", "mobile_phone_choice",
        "vehicle_choice", "business_card_choice", "pf_cit_letter_choice",
        "gratuity_letter_choice", "experience_letter_choice",
    }),
    "ap": frozenset({"decision", "final_status"}),
}

SECTION_STAGE = {
    "hrver": "hr_verification",
    "mgr": "manager_clearance",
    "it": "departmental",
    "store": "departmental",
    "fin": "departmental",
    "hr": "hr_clearance",
    "ap": "final_approval",
}


def merge_section(
    sections: Mapping[str, object],
    section: str,
    data: Mapping[str, object],
) -> dict[str, dict[str, object]]:
    allowed = SECTION_FIELDS.get(section)
    if allowed is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown clearance section.")
    if not data or any(key not in allowed for key in data):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "The section contains an unsupported field.")
    if len(data) > len(allowed):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "The section contains too many fields.")
    clean: dict[str, object] = {}
    for key, value in data.items():
        if isinstance(value, str):
            if len(value) > 5000:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "A section value is too long.")
            clean[key] = value.strip()
        elif isinstance(value, bool):
            clean[key] = value
        elif isinstance(value, list):
            if len(value) > 100 or any(not isinstance(item, Mapping) for item in value):
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "List values must contain at most 100 records.")
            records: list[dict[str, str]] = []
            for item in value:
                record: dict[str, str] = {}
                for field, cell in item.items():
                    if not isinstance(field, str) or not isinstance(cell, (str, int, float, bool)):
                        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "List records must contain simple values.")
                    value_text = str(cell).strip()
                    if len(value_text) > 500:
                        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "A list value is too long.")
                    record[field[:80]] = value_text
                records.append(record)
            clean[key] = records
        elif value is None:
            clean[key] = ""
        else:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Section values must be text or boolean.")
    result = {key: dict(value) for key, value in sections.items() if isinstance(value, Mapping)}
    result[section] = {**result.get(section, {}), **clean}
    return result


SECTION_ORDER = ["hrver", "mgr", "it", "store", "fin", "hr", "ap"]
STAGE_LABELS = {
    "hrver": "Employee verification",
    "mgr": "Reporting manager clearance",
    "it": "IT clearance",
    "store": "Store / asset clearance",
    "fin": "Finance clearance",
    "hr": "HR & Admin clearance",
    "ap": "Final approval",
}
STATUS_FOR_STAGE = {
    "hrver": "hr_verification",
    "mgr": "manager_clearance",
    "it": "departmental",
    "store": "departmental",
    "fin": "departmental",
    "hr": "hr_clearance",
    "ap": "final_approval",
}
DEFAULT_WORKFLOW = {
    "groups": [
        {"id": "g1", "label": "HR verification", "stages": ["hrver"]},
        {"id": "g2", "label": "Manager clearance", "stages": ["mgr"]},
        {"id": "g3", "label": "Departmental clearances", "stages": ["it", "store", "fin"]},
        {"id": "g4", "label": "HR & Admin clearance", "stages": ["hr"]},
        {"id": "g5", "label": "Final approval", "stages": ["ap"]},
    ],
    "disabled_stages": [],
    "stage_roles": {
        "hrver": "hr_admin",
        "mgr": "department_head",
        "it": "department_admin",
        "store": "department_admin",
        "fin": "department_admin",
        "hr": "hr_admin",
        "ap": "hr_admin",
    },
    "form_roles": [],
}


def next_stage_status(after_stage: str, disabled_stages=()) -> str:
    disabled = set(disabled_stages or ())
    start = SECTION_ORDER.index(after_stage) + 1
    for stage in SECTION_ORDER[start:]:
        if stage in {"it", "store", "fin"}:
            if {"it", "store", "fin"} <= disabled:
                continue
            return "departmental"
        if stage in disabled:
            continue
        return STATUS_FOR_STAGE[stage]
    return "completed"


def submit_section(
    status_value: str,
    section: str,
    sections: Mapping[str, object],
    disabled_stages=(),
) -> str:
    expected_stage = SECTION_STAGE.get(section)
    if not expected_stage:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown clearance section.")
    if section in set(disabled_stages or ()):
        raise HTTPException(status.HTTP_409_CONFLICT, "This clearance stage is disabled in the workflow configuration.")
    if status_value != expected_stage:
        raise HTTPException(status.HTTP_409_CONFLICT, "This section is not the active workflow step.")
    section_data = sections.get(section)
    if not isinstance(section_data, Mapping) or not section_data:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Save section details before submitting.")
    missing = [
        key
        for key in SECTION_REQUIRED_FIELDS[section]
        if key not in section_data or section_data[key] is None or section_data[key] == ""
    ]
    if missing:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"Complete all required fields before submitting: {', '.join(sorted(missing))}.",
        )
    verified = section_data.get("verified")
    if section == "hrver" and verified is not True and verified != "yes":
        if verified == "no":
            raise HTTPException(status.HTTP_409_CONFLICT, "Return the request for correction when HR cannot verify it.")
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Record the HR verification decision.")
    if section == "ap" and section_data.get("decision") not in ("approved", "rejected"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Record the final approval decision.")
    if section == "ap" and section_data.get("decision") == "rejected":
        raise HTTPException(status.HTTP_409_CONFLICT, "Use the reject action to record a final rejection reason.")
    if section in {"mgr", "it", "store", "fin", "hr"} and str(section_data.get("status", "")).lower() != "cleared":
        raise HTTPException(status.HTTP_409_CONFLICT, "Complete the required follow-up before submitting this clearance.")
    if section == "store":
        if section_data.get("asset_acknowledged") not in (True, "yes"):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Confirm the asset handover acknowledgement.")
        if section_data.get("asset_reason") == "Other" and not section_data.get("asset_reason_other"):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Describe the other asset handover reason.")
        if (
            section_data.get("asset_reason") == "Handover from one employee to another"
            and not section_data.get("asset_handover_to_employee")
        ):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Name the employee receiving the assets.")
    if section in {"it", "store", "fin"}:
        disabled = set(disabled_stages or ())
        dept_sections = [item for item in ("it", "store", "fin") if item not in disabled]
        all_cleared = True
        for required in dept_sections:
            item = sections.get(required)
            if not isinstance(item, Mapping) or item.get("cleared") is not True:
                all_cleared = False
                break
        return next_stage_status("fin", disabled) if all_cleared else "departmental"
    return next_stage_status(section, disabled_stages)


def mark_section_submitted(sections: Mapping[str, object], section: str) -> dict[str, dict[str, object]]:
    updated = {key: dict(value) for key, value in sections.items() if isinstance(value, Mapping)}
    section_data = updated.get(section, {})
    decision = section_data.get("status", section_data.get("verified", ""))
    updated[section] = {
        **section_data,
        "cleared": str(decision).lower() in {"cleared", "yes", "true"},
    }
    return updated


def next_action(status_value: str) -> str:
    return {
        "hr_verification": "HR verification",
        "manager_clearance": "Manager clearance",
        "departmental": "IT, Store and Finance clearance",
        "hr_clearance": "HR & Admin clearance",
        "final_approval": "Final approval",
        "returned": "Employee correction and resubmission",
        "on_hold": "Resume held case",
        "completed": "No action pending",
        "rejected": "No action pending",
        "cancelled": "No action pending",
    }.get(status_value, "Review case")


def apply_action(status_value: str, hold_status: str, action: str) -> tuple[str, str]:
    if action == "hold":
        if status_value in {"completed", "rejected", "cancelled", "on_hold"}:
            raise HTTPException(status.HTTP_409_CONFLICT, "This case cannot be put on hold.")
        return "on_hold", status_value
    if action == "resume":
        if status_value != "on_hold" or not hold_status:
            raise HTTPException(status.HTTP_409_CONFLICT, "This case is not on hold.")
        return hold_status, ""
    if action == "return":
        if status_value in {"completed", "rejected", "cancelled"}:
            raise HTTPException(status.HTTP_409_CONFLICT, "A closed case cannot be returned.")
        return "returned", ""
    if action == "reject":
        if status_value in {"completed", "rejected", "cancelled"}:
            raise HTTPException(status.HTTP_409_CONFLICT, "This case is already closed.")
        return "rejected", ""
    if action == "cancel":
        if status_value in {"completed", "rejected", "cancelled"}:
            raise HTTPException(status.HTTP_409_CONFLICT, "This case is already closed.")
        return "cancelled", ""
    if action == "approve":
        raise HTTPException(status.HTTP_409_CONFLICT, "Submit the active clearance section to advance the workflow.")
    raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Unsupported workflow action.")
