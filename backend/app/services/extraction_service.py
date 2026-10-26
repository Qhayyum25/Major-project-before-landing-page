"""Text extraction pipelines for PDF, DOCX, TXT, XML (Synthea C-CDA and FHIR), and JSON."""
import codecs
import json
import logging
import re
from dataclasses import dataclass
from pathlib import Path
import xml.etree.ElementTree as ET

from app.core.errors import AppError

logger = logging.getLogger("app.extraction")

MAX_PDF_PAGES = 500


@dataclass
class ExtractionResult:
    text: str
    file_type: str
    page_count: int | None = None
    paragraph_count: int | None = None
    table_count: int | None = None
    encoding: str | None = None

    @property
    def character_count(self) -> int:
        return len(self.text)

    @property
    def word_count(self) -> int:
        return len(self.text.split())


def _corrupted(kind: str) -> AppError:
    return AppError(422, "CORRUPTED_DOCUMENT", f"The {kind} file is corrupted or unreadable.")


def _empty() -> AppError:
    return AppError(422, "EMPTY_DOCUMENT",
                    "No readable text was found. Scanned/image-only documents are not "
                    "supported (no OCR).")


# ----------------------------------------------------------------- PDF extraction
def extract_pdf(path: Path) -> ExtractionResult:
    import pymupdf

    try:
        data = path.read_bytes()
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception as exc:
        logger.warning("PDF could not be opened (%s)", type(exc).__name__)
        raise _corrupted("PDF") from exc
    try:
        if doc.needs_pass:
            raise AppError(422, "ENCRYPTED_DOCUMENT", "Password-protected PDFs are not supported.")
        if doc.page_count > MAX_PDF_PAGES:
            raise AppError(422, "DOCUMENT_TOO_LONG",
                           f"PDFs longer than {MAX_PDF_PAGES} pages are not supported.")
        try:
            pages = [page.get_text("text") for page in doc]
        except Exception as exc:
            logger.warning("PDF text extraction failed (%s)", type(exc).__name__)
            raise _corrupted("PDF") from exc
        page_count = doc.page_count
    finally:
        doc.close()

    text = "\n\n".join(p.strip() for p in pages if p.strip())
    if not text.strip():
        raise _empty()
    return ExtractionResult(text=text, file_type="pdf", page_count=page_count)


# ----------------------------------------------------------------- DOCX extraction
def extract_docx(path: Path) -> ExtractionResult:
    from docx import Document as load_docx
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    try:
        doc = load_docx(str(path))
    except Exception as exc:
        logger.warning("DOCX could not be opened (%s)", type(exc).__name__)
        raise _corrupted("DOCX") from exc

    blocks: list[str] = []
    paragraphs = tables = 0
    try:
        for child in doc.element.body.iterchildren():
            tag = child.tag.rsplit("}", 1)[-1]
            if tag == "p":
                line = Paragraph(child, doc).text.strip()
                if line:
                    blocks.append(line)
                    paragraphs += 1
            elif tag == "tbl":
                tables += 1
                for row in Table(child, doc).rows:
                    cells = []
                    for cell in row.cells:
                        value = " ".join(cell.text.split())
                        if value and (not cells or cells[-1] != value):
                            cells.append(value)
                    if cells:
                        blocks.append(" | ".join(cells))
    except Exception as exc:
        logger.warning("DOCX parsing failed (%s)", type(exc).__name__)
        raise _corrupted("DOCX") from exc

    text = "\n".join(blocks)
    if not text.strip():
        raise _empty()
    return ExtractionResult(text=text, file_type="docx",
                            paragraph_count=paragraphs, table_count=tables)


# ----------------------------------------------------------------- TXT extraction
def _decode_text(data: bytes) -> tuple[str, str]:
    if data.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        return data.decode("utf-16"), "utf-16"
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            return data.decode(encoding), encoding
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace"), "utf-8 (lossy)"


def extract_txt(path: Path) -> ExtractionResult:
    try:
        data = path.read_bytes()
    except OSError as exc:
        logger.error("TXT could not be read (%s)", type(exc).__name__)
        raise _corrupted("text") from exc
    text, encoding = _decode_text(data)
    if not text.strip():
        raise _empty()
    return ExtractionResult(text=text, file_type="txt", encoding=encoding,
                            paragraph_count=sum(1 for ln in text.splitlines() if ln.strip()))


# ----------------------------------------------------------------- XML helpers & extractors
def _local_tag(elem: ET.Element) -> str:
    return elem.tag.rsplit("}", 1)[-1] if "}" in elem.tag else elem.tag


def _get_clean_text(elem: ET.Element) -> str:
    return " ".join("".join(elem.itertext()).split())


def _extract_ccda_xml(root: ET.Element) -> tuple[str, int]:
    """Parse Synthea C-CDA (HL7 CDA R2) XML into clinical narrative text."""
    blocks: list[str] = []
    tables = 0

    # 1. Demographics
    demographics: list[str] = []
    for patient in root.iter():
        if _local_tag(patient) == "patient":
            names = []
            for child in patient:
                if _local_tag(child) == "name":
                    givens = [c.text.strip() for c in child if _local_tag(c) == "given" and c.text]
                    families = [c.text.strip() for c in child if _local_tag(c) == "family" and c.text]
                    if givens or families:
                        names.append(" ".join(givens + families))
            if names:
                demographics.append(f"Patient Name: {names[0]}")
            for child in patient:
                tag = _local_tag(child)
                if tag == "administrativeGenderCode":
                    gender = child.attrib.get("displayName") or child.attrib.get("code")
                    if gender:
                        demographics.append(f"Gender: {gender}")
                elif tag == "birthTime":
                    dob = child.attrib.get("value")
                    if dob:
                        # format YYYYMMDD -> YYYY-MM-DD if applicable
                        if len(dob) >= 8 and dob[:8].isdigit():
                            dob = f"{dob[:4]}-{dob[4:6]}-{dob[6:8]}"
                        demographics.append(f"Date of Birth: {dob}")
            break

    if demographics:
        blocks.append("=== PATIENT DEMOGRAPHICS ===\n" + "\n".join(demographics))

    # 2. Structured Body Sections
    for section in root.iter():
        if _local_tag(section) != "section":
            continue

        title_elem = next((c for c in section if _local_tag(c) == "title"), None)
        title = _get_clean_text(title_elem) if title_elem is not None else "Clinical Section"

        section_lines: list[str] = []
        text_elem = next((c for c in section if _local_tag(c) == "text"), None)
        if text_elem is not None:
            # Check for tables
            for tbl in text_elem.iter():
                if _local_tag(tbl) == "table":
                    tables += 1
                    for tr in tbl.iter():
                        if _local_tag(tr) == "tr":
                            cells = [_get_clean_text(td) for td in tr if _local_tag(td) in ("td", "th")]
                            cells = [c for c in cells if c]
                            if cells:
                                section_lines.append(" | ".join(cells))
            # Check for paragraphs / list items if no tables or alongside
            for p in text_elem.iter():
                tag = _local_tag(p)
                if tag in ("paragraph", "content") and p.text:
                    clean = _get_clean_text(p)
                    if clean and clean not in section_lines:
                        section_lines.append(clean)
                elif tag == "item":
                    clean = _get_clean_text(p)
                    if clean:
                        section_lines.append(f"- {clean}")

            # If section lines still empty, get all raw text inside <text>
            if not section_lines:
                raw_sec_text = _get_clean_text(text_elem)
                if raw_sec_text:
                    section_lines.append(raw_sec_text)

        # 3. Entries fallback / enrichment
        if not section_lines:
            for entry in section:
                if _local_tag(entry) == "entry":
                    entry_text = _get_clean_text(entry)
                    if entry_text and len(entry_text) > 3:
                        section_lines.append(entry_text)

        if section_lines:
            blocks.append(f"=== {title.upper()} ===\n" + "\n".join(section_lines))

    return "\n\n".join(blocks), tables


def _extract_fhir_xml(root: ET.Element) -> tuple[str, int]:
    """Parse FHIR XML resources into structured clinical text."""
    blocks: list[str] = []
    root_tag = _local_tag(root)

    # Walk all resource elements
    resources = [root] if root_tag != "Bundle" else [
        c for entry in root for c in entry if _local_tag(c) == "resource"
    ]

    patients = []
    conditions = []
    medications = []
    observations = []
    allergies = []
    narratives = []

    for res in (resources or [root]):
        for elem in res.iter():
            tag = _local_tag(elem)
            if tag == "Patient":
                name_elem = next((c for c in elem.iter() if _local_tag(c) == "name"), None)
                if name_elem is not None:
                    givens = [c.attrib.get("value", "") for c in name_elem if _local_tag(c) == "given"]
                    family = next((c.attrib.get("value", "") for c in name_elem if _local_tag(c) == "family"), "")
                    patients.append(f"Patient Name: {' '.join(g for g in givens if g)} {family}".strip())
                gender = next((c.attrib.get("value") for c in elem if _local_tag(c) == "gender"), None)
                if gender:
                    patients.append(f"Gender: {gender}")
                birth = next((c.attrib.get("value") for c in elem if _local_tag(c) == "birthDate"), None)
                if birth:
                    patients.append(f"Date of Birth: {birth}")
            elif tag == "Condition":
                code_disp = next((c.attrib.get("value") for c in elem.iter() if _local_tag(c) in ("display", "text")), None)
                if code_disp and code_disp not in conditions:
                    conditions.append(code_disp)
            elif tag in ("MedicationRequest", "MedicationStatement"):
                med_disp = next((c.attrib.get("value") for c in elem.iter() if _local_tag(c) in ("display", "text")), None)
                if med_disp and med_disp not in medications:
                    medications.append(med_disp)
            elif tag == "Observation":
                obs_name = next((c.attrib.get("value") for c in elem.iter() if _local_tag(c) in ("display", "text")), None)
                val = next((c.attrib.get("value") for c in elem.iter() if _local_tag(c) == "valueQuantity"), None)
                unit = next((c.attrib.get("unit") for c in elem.iter() if _local_tag(c) == "valueQuantity"), "")
                if obs_name:
                    observations.append(f"{obs_name}: {val or ''} {unit or ''}".strip())
            elif tag == "AllergyIntolerance":
                allergy_disp = next((c.attrib.get("value") for c in elem.iter() if _local_tag(c) in ("display", "text")), None)
                if allergy_disp and allergy_disp not in allergies:
                    allergies.append(allergy_disp)
            elif tag == "div" and elem.text:
                clean = _get_clean_text(elem)
                if clean and clean not in narratives:
                    narratives.append(clean)

    if patients:
        blocks.append("=== PATIENT INFORMATION ===\n" + "\n".join(patients))
    if conditions:
        blocks.append("=== DIAGNOSES & CONDITIONS ===\n" + "\n".join(f"- {c}" for c in conditions))
    if medications:
        blocks.append("=== MEDICATIONS & ORDERS ===\n" + "\n".join(f"- {m}" for m in medications))
    if observations:
        blocks.append("=== OBSERVATIONS & VITAL SIGNS ===\n" + "\n".join(f"- {o}" for o in observations))
    if allergies:
        blocks.append("=== ALLERGIES ===\n" + "\n".join(f"- {a}" for a in allergies))
    if narratives:
        blocks.append("=== CLINICAL NARRATIVES ===\n" + "\n".join(narratives))

    return "\n\n".join(blocks), 0


def extract_xml(path: Path) -> ExtractionResult:
    try:
        data = path.read_bytes()
        parser = ET.XMLParser()
        root = ET.fromstring(data, parser=parser)
    except Exception as exc:
        logger.warning("XML could not be opened (%s)", type(exc).__name__)
        raise _corrupted("XML") from exc

    root_tag = _local_tag(root).lower()
    tables = 0
    # 1. Synthea / HL7 C-CDA
    if "clinicaldocument" in root_tag or any(_local_tag(c).lower() == "recordtarget" for c in root):
        text, tables = _extract_ccda_xml(root)
    # 2. FHIR XML
    elif root_tag in ("bundle", "patient", "observation", "condition", "medicationrequest") or "fhir" in root.tag:
        text, tables = _extract_fhir_xml(root)
    else:
        # Generic Clinical XML: Extract all titled sections and elements with text
        lines: list[str] = []
        for elem in root.iter():
            txt = (elem.text or "").strip()
            if txt and len(txt) > 1 and len(elem) == 0:
                tag = _local_tag(elem).replace("_", " ").title()
                lines.append(f"{tag}: {txt}")
        text = "\n".join(lines)

    if not text.strip():
        # Fallback to general text inside document
        raw_text = _get_clean_text(root)
        if not raw_text.strip():
            raise _empty()
        text = raw_text

    return ExtractionResult(
        text=text,
        file_type="xml",
        paragraph_count=sum(1 for ln in text.splitlines() if ln.strip()),
        table_count=tables,
    )


# ----------------------------------------------------------------- JSON extraction (FHIR & Clinical)
_STRIP_HTML = re.compile(r"<[^>]+>")


def _clean_html(raw: str) -> str:
    return _STRIP_HTML.sub(" ", raw).strip()


def _extract_fhir_resource(res: dict) -> dict[str, list[str]]:
    data: dict[str, list[str]] = {
        "demographics": [],
        "conditions": [],
        "medications": [],
        "observations": [],
        "allergies": [],
        "procedures": [],
        "narratives": [],
    }
    rtype = res.get("resourceType", "")

    # Narrative
    narrative_div = res.get("text", {}).get("div")
    if narrative_div:
        clean_narrative = _clean_html(narrative_div)
        if clean_narrative:
            data["narratives"].append(clean_narrative)

    if rtype == "Patient":
        names = res.get("name", [])
        if names and isinstance(names, list):
            n = names[0]
            givens = " ".join(n.get("given", []))
            family = n.get("family", "")
            data["demographics"].append(f"Patient Name: {givens} {family}".strip())
        gender = res.get("gender")
        if gender:
            data["demographics"].append(f"Gender: {gender}")
        birth = res.get("birthDate")
        if birth:
            data["demographics"].append(f"Date of Birth: {birth}")
    elif rtype == "Condition":
        code = res.get("code", {})
        disp = code.get("text") or next((c.get("display") for c in code.get("coding", []) if c.get("display")), None)
        status = res.get("clinicalStatus", {}).get("coding", [{}])[0].get("code", "")
        if disp:
            line = f"{disp} (Status: {status})" if status else disp
            data["conditions"].append(line)
    elif rtype in ("MedicationRequest", "MedicationStatement"):
        code = res.get("medicationCodeableConcept", {})
        disp = code.get("text") or next((c.get("display") for c in code.get("coding", []) if c.get("display")), None)
        dosage = ""
        dosage_list = res.get("dosageInstruction", [])
        if dosage_list and isinstance(dosage_list, list):
            dosage = dosage_list[0].get("text", "")
        if disp:
            line = f"{disp} - {dosage}" if dosage else disp
            data["medications"].append(line)
    elif rtype == "Observation":
        code = res.get("code", {})
        disp = code.get("text") or next((c.get("display") for c in code.get("coding", []) if c.get("display")), None)
        vq = res.get("valueQuantity", {})
        val = vq.get("value")
        unit = vq.get("unit", "")
        vs = res.get("valueString")
        if disp:
            val_str = f"{val} {unit}".strip() if val is not None else (vs or "")
            data["observations"].append(f"{disp}: {val_str}".strip())
    elif rtype == "AllergyIntolerance":
        substance = res.get("code", {})
        disp = substance.get("text") or next((c.get("display") for c in substance.get("coding", []) if c.get("display")), None)
        if disp:
            data["allergies"].append(disp)
    elif rtype == "Procedure":
        code = res.get("code", {})
        disp = code.get("text") or next((c.get("display") for c in code.get("coding", []) if c.get("display")), None)
        if disp:
            data["procedures"].append(disp)

    return data


def extract_json(path: Path) -> ExtractionResult:
    try:
        raw_text = path.read_text(encoding="utf-8", errors="replace")
        data = json.loads(raw_text)
    except Exception as exc:
        logger.warning("JSON could not be opened (%s)", type(exc).__name__)
        raise _corrupted("JSON") from exc

    blocks: list[str] = []

    # 1. FHIR JSON detection
    is_fhir = False
    resources: list[dict] = []
    if isinstance(data, dict):
        if data.get("resourceType") == "Bundle":
            is_fhir = True
            for entry in data.get("entry", []):
                if isinstance(entry, dict) and "resource" in entry:
                    resources.append(entry["resource"])
        elif "resourceType" in data:
            is_fhir = True
            resources.append(data)

    if is_fhir and resources:
        grouped = {
            "demographics": [],
            "conditions": [],
            "medications": [],
            "observations": [],
            "allergies": [],
            "procedures": [],
            "narratives": [],
        }
        for res in resources:
            res_extracted = _extract_fhir_resource(res)
            for k, items in res_extracted.items():
                for it in items:
                    if it and it not in grouped[k]:
                        grouped[k].append(it)

        if grouped["demographics"]:
            blocks.append("=== PATIENT INFORMATION ===\n" + "\n".join(grouped["demographics"]))
        if grouped["conditions"]:
            blocks.append("=== ACTIVE CONDITIONS & DIAGNOSES ===\n" + "\n".join(f"- {c}" for c in grouped["conditions"]))
        if grouped["medications"]:
            blocks.append("=== MEDICATIONS & PRESCRIPTIONS ===\n" + "\n".join(f"- {m}" for m in grouped["medications"]))
        if grouped["observations"]:
            blocks.append("=== OBSERVATIONS & LAB RESULTS ===\n" + "\n".join(f"- {o}" for o in grouped["observations"]))
        if grouped["allergies"]:
            blocks.append("=== ALLERGIES & INTOLERANCES ===\n" + "\n".join(f"- {a}" for a in grouped["allergies"]))
        if grouped["procedures"]:
            blocks.append("=== PROCEDURES & ENCOUNTERS ===\n" + "\n".join(f"- {p}" for p in grouped["procedures"]))
        if grouped["narratives"]:
            blocks.append("=== CLINICAL NARRATIVES ===\n" + "\n".join(grouped["narratives"]))
    else:
        # 2. Generic Clinical JSON
        def format_clinical_obj(obj, depth=0) -> list[str]:
            lines = []
            if isinstance(obj, dict):
                for k, v in obj.items():
                    k_clean = str(k).replace("_", " ").title()
                    if isinstance(v, (dict, list)):
                        lines.append(f"{k_clean}:")
                        sub_lines = format_clinical_obj(v, depth + 1)
                        lines.extend(f"  {sub}" for sub in sub_lines)
                    else:
                        lines.append(f"{k_clean}: {v}")
            elif isinstance(obj, list):
                for item in obj:
                    if isinstance(item, (dict, list)):
                        sub_lines = format_clinical_obj(item, depth + 1)
                        lines.extend(sub_lines)
                    else:
                        lines.append(f"- {item}")
            else:
                lines.append(str(obj))
            return lines

        formatted_lines = format_clinical_obj(data)
        if formatted_lines:
            blocks.append("\n".join(formatted_lines))

    text = "\n\n".join(blocks).strip()
    if not text:
        raise _empty()

    return ExtractionResult(
        text=text,
        file_type="json",
        paragraph_count=sum(1 for ln in text.splitlines() if ln.strip()),
    )


_EXTRACTORS = {
    "pdf": extract_pdf,
    "docx": extract_docx,
    "txt": extract_txt,
    "xml": extract_xml,
    "json": extract_json,
}


def extract_text(path: Path, file_type: str) -> ExtractionResult:
    try:
        extractor = _EXTRACTORS[file_type]
    except KeyError:
        raise AppError(415, "UNSUPPORTED_FILE_TYPE",
                       f"Uploaded — format not supported for clinical extraction: {file_type}")
    if not path.is_file():
        raise AppError(404, "FILE_MISSING", "The stored file could not be found.")
    return extractor(path)
