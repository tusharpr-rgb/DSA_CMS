import os
import re
import uuid
import zipfile
from io import BytesIO
from pathlib import Path

from fastapi import HTTPException, UploadFile, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models import ExitAttachment, ExitCase

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
STORAGE_PATH = Path(
    os.environ.get("EXIT_STORAGE_PATH") or (Path(__file__).resolve().parents[1] / "uploads")
).resolve()
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


async def store_upload(
    db: Session,
    case: ExitCase,
    upload: UploadFile,
    uploaded_by: uuid.UUID | None,
) -> ExitAttachment:
    content = await upload.read(MAX_UPLOAD_BYTES + 1)
    if not content:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Choose a non-empty PDF or DOCX file.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "Attachments must be 10 MB or smaller.")
    mime_type = _validated_type(content, upload.filename or "")
    safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(upload.filename or "attachment").name)[:190]
    key = uuid.uuid4().hex
    STORAGE_PATH.mkdir(parents=True, exist_ok=True)
    location = (STORAGE_PATH / key).resolve()
    if location.parent != STORAGE_PATH:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid attachment path.")
    location.write_bytes(content)
    attachment = ExitAttachment(
        case_id=case.id,
        original_name=safe_name or "attachment",
        storage_key=key,
        mime_type=mime_type,
        size_bytes=len(content),
        uploaded_by=uploaded_by,
    )
    db.add(attachment)
    try:
        db.commit()
        db.refresh(attachment)
    except SQLAlchemyError:
        db.rollback()
        location.unlink(missing_ok=True)
        raise
    return attachment


def _validated_type(content: bytes, filename: str) -> str:
    extension = Path(filename).suffix.lower()
    if content.startswith(b"%PDF-") and extension == ".pdf":
        return "application/pdf"
    if extension == ".docx" and content.startswith(b"PK\x03\x04"):
        try:
            with zipfile.ZipFile(BytesIO(content)) as archive:
                if "word/document.xml" in archive.namelist():
                    return DOCX_MIME
        except zipfile.BadZipFile:
            pass
    raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Only valid PDF and DOCX attachments are allowed.")


def attachment_path(attachment: ExitAttachment) -> Path:
    path = (STORAGE_PATH / attachment.storage_key).resolve()
    if path.parent != STORAGE_PATH or not path.is_file():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Attachment file is unavailable.")
    return path
