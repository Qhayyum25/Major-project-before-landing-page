"""Safe file format detection, signature validation, and security inspection."""
import json
import re
import zipfile
from pathlib import Path
import xml.etree.ElementTree as ET

from app.core.errors import AppError

SUPPORTED_EXTRACTION_FORMATS = {"pdf", "docx", "txt", "xml", "json"}
MAX_FILENAME_LENGTH = 150
MAX_DOCX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024  # zip-bomb guard
_XXE_PATTERN = re.compile(rb"<!DOCTYPE[^>]*\[.*?<!ENTITY[^>]*>", re.IGNORECASE | re.DOTALL)
_XXE_SYSTEM_PATTERN = re.compile(rb"<!ENTITY\s+[\w.-]+\s+(?:SYSTEM|PUBLIC)\b", re.IGNORECASE)


def validate_extension(filename: str) -> str:
    """Extract lower-case extension from filename, defaulting to 'unknown' if missing."""
    if "." in filename:
        ext = filename.rsplit(".", 1)[-1].lower().strip()
        return ext if ext else "unknown"
    return "unknown"


def _check_xxe_safety(content: bytes) -> None:
    """Reject XML containing external entities or dangerous DTD declarations."""
    if _XXE_SYSTEM_PATTERN.search(content) or _XXE_PATTERN.search(content):
        raise AppError(
            400, "SECURITY_VIOLATION",
            "XML files containing external entities or DTD entity declarations are not permitted.")


def detect_and_validate_format(path: Path, claimed_ext: str, filename: str) -> tuple[str, bool]:
    """Inspect file content safely and return (detected_format, is_supported_for_extraction).

    Raises AppError (400) if content contradicts the claimed format in a corrupt/malicious way
    or contains security threats (like XXE).
    """
    claimed = (claimed_ext or "").lower().strip()
    with open(path, "rb") as fh:
        head = fh.read(16384)

    # 1. Check for XXE in any uploaded content that resembles XML
    if b"<!DOCTYPE" in head or b"<!ENTITY" in head:
        full_sample = head
        if len(head) == 16384:
            with open(path, "rb") as fh2:
                full_sample = fh2.read(65536)
        _check_xxe_safety(full_sample)

    # 2. PDF detection
    if b"%PDF-" in head[:1024]:
        return "pdf", True
    if claimed == "pdf":
        raise AppError(400, "INVALID_FILE_CONTENT",
                       "The file content does not look like a valid .pdf document.")

    # 3. DOCX detection (ZIP with word/document.xml)
    if zipfile.is_zipfile(path):
        try:
            with zipfile.ZipFile(path) as zf:
                names = zf.namelist()
                total = sum(i.file_size for i in zf.infolist())
                if total > MAX_DOCX_UNCOMPRESSED_BYTES:
                    raise AppError(413, "PAYLOAD_TOO_LARGE",
                                   "The document expands to an unreasonable size.")
                if "word/document.xml" in names:
                    return "docx", True
                # It's a valid ZIP archive, but not a DOCX
                return "zip", False
        except zipfile.BadZipFile:
            if claimed == "docx":
                raise AppError(400, "INVALID_FILE_CONTENT",
                               "The file content does not look like a valid .docx document.")
            return "zip", False
    if claimed == "docx":
        raise AppError(400, "INVALID_FILE_CONTENT",
                       "The file content does not look like a valid .docx document.")

    # 4. XML detection
    stripped_head = head.lstrip()
    if (claimed == "xml" or
            stripped_head.startswith(b"<?xml") or
            (stripped_head.startswith(b"<") and any(tag in head for tag in (
                b"<ClinicalDocument", b"<Bundle", b"<Patient", b"<Observation", b"<Condition", b"<recordTarget")))):
        try:
            data = path.read_bytes()
            _check_xxe_safety(data[:65536])
            parser = ET.XMLParser()
            ET.fromstring(data, parser=parser)
            return "xml", True
        except ET.ParseError:
            if claimed == "xml":
                raise AppError(400, "INVALID_FILE_CONTENT",
                               "The file content does not look like a valid .xml document.")
        except AppError:
            raise
        except Exception:
            if claimed == "xml":
                raise AppError(400, "INVALID_FILE_CONTENT",
                               "The file content could not be parsed as valid XML.")

    # 5. JSON detection
    if claimed == "json" or stripped_head.startswith((b"{", b"[")):
        try:
            content_str = path.read_text(encoding="utf-8", errors="strict")
            json.loads(content_str)
            return "json", True
        except (UnicodeDecodeError, json.JSONDecodeError):
            if claimed == "json":
                raise AppError(400, "INVALID_FILE_CONTENT",
                               "The file content does not look like a valid .json document.")

    # 6. TXT / Plain Text detection
    has_null = b"\x00" in head and not head.startswith((b"\xff\xfe", b"\xfe\xff"))
    if not has_null:
        try:
            for enc in ("utf-8", "utf-16", "cp1252"):
                try:
                    head.decode(enc)
                    if claimed in ("txt", "text", "log", "note", "md"):
                        return "txt", True
                    if claimed in SUPPORTED_EXTRACTION_FORMATS:
                        return claimed, True
                    if not claimed or claimed == "unknown":
                        return "txt", True
                    return claimed, False
                except UnicodeDecodeError:
                    continue
        except Exception:
            pass

    if claimed == "txt":
        raise AppError(400, "INVALID_FILE_CONTENT",
                       "The file content does not look like a valid .txt document.")

    # 7. Any other format safely stored (images, dicom, binaries, archives, etc.)
    safe_format = claimed if claimed else "unknown"
    return safe_format, (safe_format in SUPPORTED_EXTRACTION_FORMATS)


def validate_signature(path: Path, ext: str) -> None:
    """Legacy compatibility helper."""
    detect_and_validate_format(path, ext, f"file.{ext}")
