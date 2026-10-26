"""Generate a clinical-data PDF report from extracted entities and relations.

The report is clearly marked as an automatically generated clinical-data export
and is NOT a verified medical diagnosis. Empty/missing data is handled gracefully
and nothing is invented.

Designed to produce a concise, professional, human-readable clinical report
(typically 10-15 pages, max ~20 pages) structured into clear clinical sections
with noise filtering, deduplication, and compact multi-column tables.
"""
from __future__ import annotations

import io
import logging
import re
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from fpdf import FPDF
from fpdf.enums import XPos, YPos

from app.models.document import Document
from app.models.entity import Entity
from app.models.relation import Relation

logger = logging.getLogger("app.pdf_export")

# --- colours --------------------------------------------------------
_BRAND          = (20, 90, 170)    # heading blue
_BRAND_LIGHT    = (230, 238, 248)
_MUTED          = (100, 100, 100)
_INK            = (30, 30, 30)
_TABLE_HDR      = (20, 90, 170)    # header row background
_TABLE_HDR_TEXT = (255, 255, 255)
_TABLE_ALT      = (245, 248, 252)
_BORDER         = (200, 210, 220)
_WHITE          = (255, 255, 255)
_CAUTION        = (180, 60, 30)

# --- Human-readable entity category names ---------------------------
_ENTITY_CATEGORY_MAP: dict[str, str] = {
    "B-Biological_structure": "Body Structure",
    "I-Biological_structure": "Body Structure",
    "B-Disease_disorder": "Disease / Disorder",
    "I-Disease_disorder": "Disease / Disorder",
    "B-Sign_symptom": "Sign / Symptom",
    "I-Sign_symptom": "Sign / Symptom",
    "B-Medication": "Medication",
    "I-Medication": "Medication",
    "B-Diagnostic_procedure": "Diagnostic Procedure",
    "I-Diagnostic_procedure": "Diagnostic Procedure",
    "B-Therapeutic_procedure": "Therapeutic Procedure",
    "I-Therapeutic_procedure": "Therapeutic Procedure",
    "B-Lab_value": "Lab Value",
    "I-Lab_value": "Lab Value",
    "B-Clinical_event": "Clinical Event",
    "I-Clinical_event": "Clinical Event",
    "B-Activity": "Activity",
    "I-Activity": "Activity",
    "B-Qualitative_concept": "Qualitative Concept",
    "I-Qualitative_concept": "Qualitative Concept",
    "B-Quantitative_concept": "Quantitative Concept",
    "I-Quantitative_concept": "Quantitative Concept",
    "B-Detailed_description": "Detailed Description",
    "I-Detailed_description": "Detailed Description",
    "B-Subject": "Subject",
    "I-Subject": "Subject",
    "B-Date": "Date",
    "I-Date": "Date",
    "B-Duration": "Duration",
    "I-Duration": "Duration",
    "B-Frequency": "Frequency",
    "I-Frequency": "Frequency",
    "B-Age": "Age",
    "I-Age": "Age",
    "B-Dosage": "Dosage",
    "I-Dosage": "Dosage",
    "B-Administration": "Administration Route",
    "I-Administration": "Administration Route",
    "B-Family_history": "Family History",
    "I-Family_history": "Family History",
    "B-History": "Medical History",
    "I-History": "Medical History",
    "B-Outcome": "Outcome",
    "I-Outcome": "Outcome",
    "B-Severity": "Severity",
    "I-Severity": "Severity",
    "B-Nonbiological_location": "Location (Non-biological)",
    "I-Nonbiological_location": "Location (Non-biological)",
    "B-Occupation": "Occupation",
    "I-Occupation": "Occupation",
    "B-Shape": "Shape",
    "I-Shape": "Shape",
    "B-Texture": "Texture",
    "I-Texture": "Texture",
    "B-Color": "Color",
    "I-Color": "Color",
    "B-Mass": "Mass",
    "I-Mass": "Mass",
    "B-Volume": "Volume",
    "I-Volume": "Volume",
    "B-Area": "Area",
    "I-Area": "Area",
    "B-Distance": "Distance",
    "I-Distance": "Distance",
    "B-Coreference": "Coreference",
    "I-Coreference": "Coreference",
    # Common short forms
    "Disease": "Disease / Disorder",
    "Medication": "Medication",
    "Symptom": "Sign / Symptom",
    "Procedure": "Procedure",
    "Lab": "Lab Value",
    "LabValue": "Lab Value",
    "Test": "Diagnostic Procedure",
    "Anatomy": "Body Structure",
}

# --- Human-readable relation labels ----------------------------------
_RELATION_LABEL_MAP: dict[str, str] = {
    "treated_by": "Treated by",
    "treats": "Treats",
    "causes": "Causes",
    "caused_by": "Caused by",
    "associated_with": "Associated with",
    "administered_for": "Administered for",
    "diagnoses": "Diagnoses",
    "diagnosed_by": "Diagnosed by",
    "contraindicates": "Contraindicates",
    "interacts_with": "Interacts with",
    "symptom_of": "Symptom of",
    "indicates": "Indicates",
    "located_in": "Located in",
    "located_at": "Located at",
    "part_of": "Part of",
    "manifestation_of": "Manifestation of",
    "prevented_by": "Prevented by",
    "prevents": "Prevents",
    "complicates": "Complicates",
    "complication_of": "Complication of",
    "precedes": "Precedes",
    "follows": "Follows",
    "co_occurs_with": "Co-occurs with",
    "measurement_of": "Measurement of",
    "dosage_of": "Dosage of",
    "dosage": "Dosage",
    "frequency_of": "Frequency of",
    "frequency": "Frequency",
    "duration_of": "Duration of",
    "duration": "Duration",
    "severity_of": "Severity of",
    "route_of": "Route of administration",
    "route": "Route of administration",
    "has_disease": "Diagnosed with",
    "prescribed": "Prescribed",
    "has_value": "Has value",
}

# Obvious noise patterns (malformed tokens, pure punctuation, XML tags, timestamps)
_TIMESTAMP_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?$")
_PUNCT_OR_SYMBOL = re.compile(r"^[\s\-_=+|/\\#@!?:;.,*~`^%&()\[\]{}<>\'\"]+$")
_XML_OR_HTML = re.compile(r"^<[^>]+>$")


def _readable_category(raw: str) -> str:
    """Map a raw entity_type label to a human-readable category name."""
    if raw in _ENTITY_CATEGORY_MAP:
        return _ENTITY_CATEGORY_MAP[raw]
    cleaned = raw
    if cleaned.startswith(("B-", "I-")):
        cleaned = cleaned[2:]
    return cleaned.replace("_", " ").title()


def _readable_relation(raw: str) -> str:
    """Map a raw relation_type to a human-readable label."""
    lower = raw.lower().strip()
    if lower in _RELATION_LABEL_MAP:
        return _RELATION_LABEL_MAP[lower]
    return raw.replace("_", " ").title()


def _safe(text: str | None, fallback: str = "-") -> str:
    """Sanitize strings: normalize common Unicode symbols and strip whitespace."""
    if not text or not str(text).strip():
        return fallback
    s = str(text).strip()
    s = s.replace("\u2014", " - ").replace("\u2013", "-").replace("\u2018", "'").replace("\u2019", "'")
    s = s.replace("\u201c", '"').replace("\u201d", '"').replace("\u2026", "...").replace("\t", " ")
    return s


def _now_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def _find_unicode_font() -> tuple[str, str | None, str | None] | None:
    """Find a Unicode TTF font family (regular, bold, italic) on the system."""
    arial = Path("C:/Windows/Fonts/arial.ttf")
    if arial.is_file():
        arial_bd = Path("C:/Windows/Fonts/arialbd.ttf")
        arial_i = Path("C:/Windows/Fonts/ariali.ttf")
        return (
            "ArialUnicode",
            str(arial),
            str(arial_bd) if arial_bd.is_file() else str(arial),
            str(arial_i) if arial_i.is_file() else str(arial),
        )

    search_paths = [
        (
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Oblique.ttf"),
        ),
        (
            Path("/usr/share/fonts/TTF/DejaVuSans.ttf"),
            Path("/usr/share/fonts/TTF/DejaVuSans-Bold.ttf"),
            Path("/usr/share/fonts/TTF/DejaVuSans-Oblique.ttf"),
        ),
        (
            Path("C:/Windows/Fonts/DejaVuSans.ttf"),
            Path("C:/Windows/Fonts/DejaVuSans-Bold.ttf"),
            Path("C:/Windows/Fonts/DejaVuSans-Oblique.ttf"),
        ),
        (
            Path("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"),
            Path("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"),
            Path("/usr/share/fonts/truetype/liberation/LiberationSans-Italic.ttf"),
        ),
    ]

    for reg, bld, itl in search_paths:
        if reg.is_file():
            return (
                "CustomUnicode",
                str(reg),
                str(bld) if bld.is_file() else str(reg),
                str(itl) if itl.is_file() else str(reg),
            )

    return None


class _ClinicalPDF(FPDF):
    """Custom subclass for header/footer with Unicode support."""

    _font_family: str

    def __init__(self, doc: Document, *, use_unicode: bool = True):
        super().__init__(orientation="P", unit="mm", format="A4")
        self._doc = doc
        self.set_auto_page_break(auto=True, margin=18)
        self.set_margins(left=15, top=14, right=15)
        self._font_family = "Helvetica"

        if use_unicode:
            font_info = _find_unicode_font()
            if font_info:
                name, reg, bld, itl = font_info
                try:
                    self.add_font(name, "", reg)
                    if bld:
                        self.add_font(name, "B", bld)
                    if itl:
                        self.add_font(name, "I", itl)
                    self._font_family = name
                except Exception:
                    logger.debug("Could not load TTF font, falling back to Helvetica", exc_info=True)

    @property
    def font_name(self) -> str:
        return self._font_family

    def header(self):
        self.set_font(self._font_family, "B", 8)
        self.set_text_color(*_MUTED)
        self.cell(0, 5, "MediStruct Clinical Intelligence  |  Structured Clinical Export Report", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        self.set_draw_color(*_BORDER)
        self.line(15, self.get_y(), 195, self.get_y())
        self.ln(3)

    def footer(self):
        self.set_y(-14)
        self.set_font(self._font_family, "I", 7)
        self.set_text_color(*_MUTED)
        self.cell(0, 5, f"Page {self.page_no()}/{{nb}}  |  Generated {_now_str()}  |  Confidential Clinical Intelligence", align="C")


def _section(pdf: _ClinicalPDF, title: str) -> None:
    """Print a section heading with a compact coloured underline."""
    if pdf.get_y() > 255:
        pdf.add_page()
    pdf.ln(3)
    pdf.set_font(pdf.font_name, "B", 11)
    pdf.set_text_color(*_BRAND)
    pdf.cell(0, 6, title, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_draw_color(*_BRAND)
    pdf.line(15, pdf.get_y(), 195, pdf.get_y())
    pdf.ln(2)


def _kv(pdf: _ClinicalPDF, key: str, value: str) -> None:
    """Print a key-value pair."""
    pdf.set_font(pdf.font_name, "B", 8.5)
    pdf.set_text_color(*_INK)
    pdf.cell(48, 5, _safe(key) + ":", new_x=XPos.RIGHT, new_y=YPos.TOP)
    pdf.set_font(pdf.font_name, "", 8.5)
    pdf.multi_cell(0, 5, _safe(value), new_x=XPos.LMARGIN, new_y=YPos.NEXT)


def _paragraph(pdf: _ClinicalPDF, text: str, *, style: str = "", size: float = 8.5) -> None:
    """Print a paragraph of body text."""
    pdf.set_font(pdf.font_name, style, size)
    pdf.set_text_color(*_INK)
    pdf.multi_cell(0, 4.5, text, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.ln(1)


def _draw_table(
    pdf: _ClinicalPDF,
    headers: list[str],
    col_widths: list[int],
    rows: list[list[str]],
) -> None:
    """Draw a compact table with repeating headers, alternating row colours, and word-wrap."""
    effective_width = 180  # 210 - 15 - 15 margins
    total_w = sum(col_widths)
    if total_w != effective_width:
        scale = effective_width / total_w
        col_widths = [round(w * scale) for w in col_widths]
        diff = effective_width - sum(col_widths)
        col_widths[0] += diff

    row_height = 5.2

    def _print_header():
        pdf.set_font(pdf.font_name, "B", 7.5)
        pdf.set_fill_color(*_TABLE_HDR)
        pdf.set_text_color(*_TABLE_HDR_TEXT)
        for w, h in zip(col_widths, headers):
            pdf.cell(w, 5.5, " " + h, border=1, fill=True)
        pdf.ln()

    _print_header()

    pdf.set_font(pdf.font_name, "", 7.5)
    for i, row in enumerate(rows):
        if pdf.get_y() + row_height > pdf.h - pdf.b_margin:
            pdf.add_page()
            _print_header()
            pdf.set_font(pdf.font_name, "", 7.5)

        fill = (i % 2 == 1)
        if fill:
            pdf.set_fill_color(*_TABLE_ALT)
        else:
            pdf.set_fill_color(*_WHITE)
        pdf.set_text_color(*_INK)

        for j, (w, cell_text) in enumerate(zip(col_widths, row)):
            max_chars = max(10, int(w * 0.7))
            display = str(cell_text)
            if len(display) > max_chars:
                display = display[:max_chars - 2] + ".."
            pdf.cell(w, row_height, " " + display, border=1, fill=fill)
        pdf.ln()


# ---------------------------------------------------------------------------
# Noise Filtering & Entity Deduplication
# ---------------------------------------------------------------------------
def _is_noise_entity(text: str, category: str) -> bool:
    """Filter obvious extraction noise without removing valid clinical terms."""
    cleaned = text.strip()
    if not cleaned:
        return True
    # Length filter: single characters that are not digits or clinical abbreviations
    if len(cleaned) <= 1 and not cleaned.isalnum():
        return True
    # Punctuation / symbols
    if _PUNCT_OR_SYMBOL.match(cleaned):
        return True
    # Raw XML/HTML tags
    if _XML_OR_HTML.match(cleaned):
        return True
    # Fragmented timestamps or raw ISO dates mistakenly tagged as diseases/meds
    if _TIMESTAMP_PATTERN.match(cleaned) and category not in ("Date", "Duration"):
        return True
    return False


class DeduplicatedEntity:
    def __init__(self, canonical_text: str, category: str, confidence: float | None, occurrences: int = 1):
        self.canonical_text = canonical_text
        self.category = category
        self.max_confidence = confidence or 0.0
        self.occurrences = occurrences

    def merge(self, confidence: float | None):
        self.occurrences += 1
        if confidence and confidence > self.max_confidence:
            self.max_confidence = confidence


def _clean_and_deduplicate_entities(
    entities: list[Entity]
) -> tuple[dict[str, list[DeduplicatedEntity]], int]:
    """Clean extraction artifacts, filter noise, and deduplicate entities by (category, text.lower())."""
    grouped: dict[str, dict[str, DeduplicatedEntity]] = defaultdict(dict)
    noise_count = 0

    for e in entities:
        text = _safe(e.entity_text, "").strip()
        cat = _readable_category(e.entity_type)
        if _is_noise_entity(text, cat):
            noise_count += 1
            continue

        key = text.lower()
        if key in grouped[cat]:
            grouped[cat][key].merge(e.confidence)
        else:
            grouped[cat][key] = DeduplicatedEntity(
                canonical_text=text,
                category=cat,
                confidence=e.confidence,
                occurrences=1
            )

    result: dict[str, list[DeduplicatedEntity]] = {}
    for cat, item_dict in grouped.items():
        # Sort entities by occurrences (descending) and then confidence
        result[cat] = sorted(item_dict.values(), key=lambda x: (-x.occurrences, -x.max_confidence, x.canonical_text))

    return result, noise_count


class DeduplicatedRelation:
    def __init__(self, subj: str, rel_type: str, obj: str, confidence: float | None, occurrences: int = 1):
        self.subj = subj
        self.rel_type = rel_type
        self.obj = obj
        self.max_confidence = confidence or 0.0
        self.occurrences = occurrences

    def merge(self, confidence: float | None):
        self.occurrences += 1
        if confidence and confidence > self.max_confidence:
            self.max_confidence = confidence


def _clean_and_deduplicate_relations(
    relations: list[Relation]
) -> tuple[list[DeduplicatedRelation], int]:
    """Deduplicate relations and filter malformed edges."""
    dedup: dict[tuple[str, str, str], DeduplicatedRelation] = {}
    noise_count = 0

    for r in relations:
        subj = _safe(r.subject.entity_text if r.subject else None, "").strip()
        obj_ = _safe(r.object.entity_text if r.object else None, "").strip()
        rel_label = _readable_relation(r.relation_type)

        if not subj or not obj_ or subj == "-" or obj_ == "-":
            noise_count += 1
            continue
        if _is_noise_entity(subj, "") or _is_noise_entity(obj_, ""):
            noise_count += 1
            continue
        # Self-relations that are redundant
        if subj.lower() == obj_.lower():
            noise_count += 1
            continue

        key = (subj.lower(), rel_label.lower(), obj_.lower())
        if key in dedup:
            dedup[key].merge(r.confidence)
        else:
            dedup[key] = DeduplicatedRelation(
                subj=subj,
                rel_type=rel_label,
                obj=obj_,
                confidence=r.confidence,
                occurrences=1
            )

    sorted_relations = sorted(dedup.values(), key=lambda x: (-x.occurrences, -x.max_confidence, x.subj))
    return sorted_relations, noise_count


# ---------------------------------------------------------------------------
# Section Builders
# ---------------------------------------------------------------------------
def _build_clinical_summary(
    doc: Document,
    dedup_entities: dict[str, list[DeduplicatedEntity]],
    dedup_relations: list[DeduplicatedRelation],
) -> str:
    """Build a concise, structured clinical narrative summary based strictly on extracted data."""
    if not dedup_entities and not doc.extracted_text:
        return (
            "No clinical summary could be generated. The document has not been processed "
            "through the NLP pipeline, or no clinical entities were identified in the text."
        )

    parts: list[str] = []

    diseases = [e.canonical_text for e in dedup_entities.get("Disease / Disorder", [])]
    if diseases:
        top_d = diseases[:8]
        suffix = f" (and {len(diseases) - 8} additional)" if len(diseases) > 8 else ""
        parts.append(f"Identified Conditions / Disorders ({len(diseases)} total): {', '.join(top_d)}{suffix}.")

    symptoms = [e.canonical_text for e in dedup_entities.get("Sign / Symptom", [])]
    if symptoms:
        top_s = symptoms[:8]
        suffix = f" (and {len(symptoms) - 8} additional)" if len(symptoms) > 8 else ""
        parts.append(f"Signs and Symptoms Documented ({len(symptoms)} total): {', '.join(top_s)}{suffix}.")

    meds = [e.canonical_text for e in dedup_entities.get("Medication", [])]
    if meds:
        top_m = meds[:8]
        suffix = f" (and {len(meds) - 8} additional)" if len(meds) > 8 else ""
        parts.append(f"Pharmacotherapy / Medications ({len(meds)} total): {', '.join(top_m)}{suffix}.")

    procs = [e.canonical_text for e in dedup_entities.get("Diagnostic Procedure", [])] + \
            [e.canonical_text for e in dedup_entities.get("Therapeutic Procedure", [])] + \
            [e.canonical_text for e in dedup_entities.get("Procedure", [])]
    if procs:
        # unique
        seen_p = set()
        uniq_p = [p for p in procs if not (p.lower() in seen_p or seen_p.add(p.lower()))]
        top_p = uniq_p[:6]
        suffix = f" (and {len(uniq_p) - 6} additional)" if len(uniq_p) > 6 else ""
        parts.append(f"Procedures / Interventions ({len(uniq_p)} total): {', '.join(top_p)}{suffix}.")

    labs = [e.canonical_text for e in dedup_entities.get("Lab Value", [])]
    if labs:
        top_l = labs[:6]
        suffix = f" (and {len(labs) - 6} additional)" if len(labs) > 6 else ""
        parts.append(f"Laboratory & Diagnostic Values ({len(labs)} total): {', '.join(top_l)}{suffix}.")

    structures = [e.canonical_text for e in dedup_entities.get("Body Structure", [])]
    if structures:
        top_b = structures[:6]
        suffix = f" (and {len(structures) - 6} additional)" if len(structures) > 6 else ""
        parts.append(f"Anatomical Structures Mentioned: {', '.join(top_b)}{suffix}.")

    if not parts:
        parts.append("Clinical entities were extracted across multiple categories without specific primary diagnoses.")

    if dedup_relations:
        parts.append(
            f"The extraction pipeline identified {len(dedup_relations)} clinically meaningful "
            f"relationships linking symptoms, conditions, therapies, and findings."
        )

    return " ".join(parts)


def _render_entity_table(
    pdf: _ClinicalPDF,
    items: list[DeduplicatedEntity],
    show_category: bool = False,
) -> None:
    """Render a clean, compact entity list table with occurrences and confidence."""
    if show_category:
        headers = ["Clinical Finding / Term", "Category", "Freq", "Confidence"]
        col_widths = [85, 45, 20, 30]
        rows = [
            [
                e.canonical_text,
                e.category,
                str(e.occurrences),
                f"{e.max_confidence:.0%}" if e.max_confidence > 0 else "-",
            ]
            for e in items
        ]
    else:
        headers = ["Clinical Finding / Term", "Mentions", "Confidence Score"]
        col_widths = [115, 30, 35]
        rows = [
            [
                e.canonical_text,
                str(e.occurrences),
                f"{e.max_confidence:.0%}" if e.max_confidence > 0 else "-",
            ]
            for e in items
        ]
    _draw_table(pdf, headers, col_widths, rows)


def _render_deidentified_clinical_narrative(pdf: _ClinicalPDF, text: str) -> None:
    """Render deidentified text cleanly, formatting structured sections if present."""
    _section(pdf, "De-identified Clinical Narrative Text")
    pdf.set_font(pdf.font_name, "I", 7.5)
    pdf.set_text_color(*_MUTED)
    pdf.cell(
        0, 4,
        "(Key clinical text sections from source document. Direct identifiers removed in accordance with HIPAA safe harbor)",
        new_x=XPos.LMARGIN, new_y=YPos.NEXT
    )
    pdf.ln(2)

    # Format text: preserve structured sections (e.g. === SECTION ===) with clean headings
    lines = text.splitlines()
    buffer_lines: list[str] = []

    def flush_buffer():
        if buffer_lines:
            para = "\n".join(buffer_lines)
            _paragraph(pdf, para, size=7.5)
            buffer_lines.clear()

    for line in lines:
        stripped = line.strip()
        if not stripped:
            if buffer_lines:
                flush_buffer()
            continue

        # Check for section headers like === PATIENT DEMOGRAPHICS === or === MEDICATIONS ===
        if stripped.startswith("===") and stripped.endswith("==="):
            flush_buffer()
            sec_title = stripped.replace("=", "").strip().title()
            if pdf.get_y() > 260:
                pdf.add_page()
            pdf.ln(2)
            pdf.set_font(pdf.font_name, "B", 8)
            pdf.set_text_color(*_BRAND)
            pdf.cell(0, 4.5, sec_title, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
            pdf.set_draw_color(*_BORDER)
            pdf.line(15, pdf.get_y(), 195, pdf.get_y())
            pdf.ln(1.5)
        elif stripped.startswith("- "):
            flush_buffer()
            pdf.set_font(pdf.font_name, "", 7.5)
            pdf.set_text_color(*_INK)
            pdf.cell(4, 4, "-", new_x=XPos.RIGHT, new_y=YPos.TOP)
            pdf.multi_cell(0, 4, _safe(stripped[2:]), new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        else:
            buffer_lines.append(_safe(stripped))

    flush_buffer()


# ---------------------------------------------------------------------------
# Main PDF Generation Entry Point
# ---------------------------------------------------------------------------
def generate_clinical_pdf(
    doc: Document,
    entities: list[Entity],
    relations: list[Relation],
    *,
    include_text: bool = False,
) -> bytes:
    """Return the PDF bytes for the concise, human-readable clinical export of *doc*."""

    pdf = _ClinicalPDF(doc)
    pdf.alias_nb_pages()
    pdf.add_page()

    # Deduplicate and filter entities and relations
    dedup_entities, filtered_entities_noise = _clean_and_deduplicate_entities(entities)
    dedup_relations, filtered_relations_noise = _clean_and_deduplicate_relations(relations)

    total_unique_entities = sum(len(v) for v in dedup_entities.values())
    total_unique_relations = len(dedup_relations)

    # ===================================================================
    # 1. Report Title and Document Information
    # ===================================================================
    pdf.set_font(pdf.font_name, "B", 16)
    pdf.set_text_color(*_BRAND)
    pdf.cell(0, 9, "MediStruct Clinical Intelligence", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font(pdf.font_name, "", 11)
    pdf.set_text_color(*_INK)
    pdf.cell(0, 6, "Structured Clinical Data & NLP Extraction Report", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.ln(2)

    # Concise Caution Disclaimer
    pdf.set_fill_color(*_BRAND_LIGHT)
    pdf.set_draw_color(*_BORDER)
    pdf.rect(15, pdf.get_y(), 180, 16, style="DF")
    pdf.set_xy(17, pdf.get_y() + 1.5)
    pdf.set_font(pdf.font_name, "B", 7.5)
    pdf.set_text_color(*_CAUTION)
    pdf.cell(0, 4, "CLINICAL DISCLAIMER & REGULATORY NOTICE", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_x(17)
    pdf.set_font(pdf.font_name, "", 7)
    pdf.set_text_color(*_INK)
    pdf.multi_cell(
        176, 3.2,
        "This report was automatically synthesized by MediStruct using clinical Natural Language Processing (NLP). "
        "The findings reflect algorithmic text extractions and do NOT constitute confirmed medical diagnoses, orders, "
        "or clinical advice. All extracted parameters and relationships must be verified by licensed healthcare professionals.",
        new_x=XPos.LMARGIN, new_y=YPos.NEXT,
    )
    pdf.ln(3)

    # Document Information Section
    _section(pdf, "1. Document & Clinical Metadata")
    _kv(pdf, "Original Filename", _safe(doc.filename))
    _kv(pdf, "File Format", _safe(doc.file_type, "Unknown").upper())
    _kv(pdf, "Processing Status", _safe(doc.processing_status, "Unknown").title())
    _kv(pdf, "Extraction Timestamp",
        doc.updated_at.strftime("%Y-%m-%d %H:%M UTC") if doc.updated_at else _now_str())
    if doc.patient and hasattr(doc.patient, "anonymized_identifier"):
        _kv(pdf, "Patient Identifier", doc.patient.anonymized_identifier)
    elif doc.patient_id:
        _kv(pdf, "Linked Patient ID", str(doc.patient_id))
    if doc.error_message:
        _kv(pdf, "Processing Note", doc.error_message)

    _kv(pdf, "Extraction Totals",
        f"{len(entities)} raw mentions -> {total_unique_entities} unique clinical entities across "
        f"{len(dedup_entities)} categories ({filtered_entities_noise} noise tokens removed)")
    _kv(pdf, "Relationship Totals",
        f"{len(relations)} raw detected -> {total_unique_relations} unique clinical relationships")

    # ===================================================================
    # 2. Clinical Summary
    # ===================================================================
    _section(pdf, "2. Clinical Summary")
    summary = _build_clinical_summary(doc, dedup_entities, dedup_relations)
    _paragraph(pdf, summary)

    # ===================================================================
    # 3. Diseases and Disorders
    # ===================================================================
    diseases = dedup_entities.get("Disease / Disorder", [])
    if diseases:
        _section(pdf, f"3. Diseases & Disorders ({len(diseases)} unique findings)")
        _render_entity_table(pdf, diseases)

    # ===================================================================
    # 4. Symptoms and Clinical Findings
    # ===================================================================
    symptoms = dedup_entities.get("Sign / Symptom", [])
    if symptoms:
        _section(pdf, f"4. Symptoms & Clinical Findings ({len(symptoms)} unique findings)")
        _render_entity_table(pdf, symptoms)

    # ===================================================================
    # 5. Medications and Treatments
    # ===================================================================
    meds = dedup_entities.get("Medication", [])
    if meds:
        _section(pdf, f"5. Medications & Pharmacotherapy ({len(meds)} unique findings)")
        _render_entity_table(pdf, meds)

    # ===================================================================
    # 6. Procedures and Other Relevant Clinical Entities
    # ===================================================================
    diag_procs = dedup_entities.get("Diagnostic Procedure", [])
    ther_procs = dedup_entities.get("Therapeutic Procedure", [])
    gen_procs = dedup_entities.get("Procedure", [])
    all_procedures = diag_procs + ther_procs + gen_procs

    anatomy = dedup_entities.get("Body Structure", [])
    events = dedup_entities.get("Clinical Event", [])
    history = dedup_entities.get("Medical History", []) + dedup_entities.get("Family History", [])

    other_entities: list[DeduplicatedEntity] = []
    other_entities.extend(all_procedures)
    other_entities.extend(anatomy)
    other_entities.extend(events)
    other_entities.extend(history)

    # Also include any remaining medical categories
    already_covered = {
        "Disease / Disorder", "Sign / Symptom", "Medication",
        "Diagnostic Procedure", "Therapeutic Procedure", "Procedure",
        "Body Structure", "Clinical Event", "Medical History", "Family History",
        "Lab Value", "Quantitative Concept", "Dosage", "Frequency", "Duration", "Date"
    }
    for cat_name, items in dedup_entities.items():
        if cat_name not in already_covered and items:
            other_entities.extend(items)

    if other_entities:
        _section(pdf, f"6. Procedures, Anatomy & Other Clinical Entities ({len(other_entities)} total)")
        _render_entity_table(pdf, other_entities, show_category=True)

    # ===================================================================
    # 7. Important Clinical Values (Lab values, dosages, quantitative findings)
    # ===================================================================
    lab_values = dedup_entities.get("Lab Value", [])
    quant_values = dedup_entities.get("Quantitative Concept", [])
    dosages = dedup_entities.get("Dosage", [])
    all_values = lab_values + quant_values + dosages

    if all_values:
        _section(pdf, f"7. Clinical Values & Measurements ({len(all_values)} findings)")
        _render_entity_table(pdf, all_values, show_category=True)

    # ===================================================================
    # 8. Clinically Meaningful Relationships
    # ===================================================================
    if dedup_relations:
        _section(pdf, f"8. Clinically Meaningful Relationships ({len(dedup_relations)} detected)")
        rel_headers = ["Subject (Source)", "Clinical Relationship", "Object (Target)", "Mentions", "Confidence"]
        rel_widths = [55, 38, 55, 14, 18]
        rel_rows = [
            [
                r.subj,
                r.rel_type,
                r.obj,
                str(r.occurrences),
                f"{r.max_confidence:.0%}" if r.max_confidence > 0 else "-",
            ]
            for r in dedup_relations
        ]
        _draw_table(pdf, rel_headers, rel_widths, rel_rows)
    else:
        _section(pdf, "8. Clinically Meaningful Relationships")
        pdf.set_font(pdf.font_name, "I", 8)
        pdf.set_text_color(*_MUTED)
        pdf.cell(0, 5, "No clinical relationships were detected with sufficient confidence.",
                 new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    # ===================================================================
    # De-identified clinical text (optional)
    # ===================================================================
    if include_text and doc.deidentified_text:
        _render_deidentified_clinical_narrative(pdf, doc.deidentified_text)
    elif include_text:
        _section(pdf, "De-identified Clinical Narrative Text")
        pdf.set_font(pdf.font_name, "I", 8)
        pdf.set_text_color(*_MUTED)
        pdf.cell(0, 5, "No de-identified text is available for this document.",
                 new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    # ===================================================================
    # 9. Extraction Statistics and Methodology
    # ===================================================================
    _section(pdf, "9. Extraction Statistics & Brief Methodology")
    pdf.set_font(pdf.font_name, "", 8.5)
    pdf.set_text_color(*_INK)

    methodology = (
        "Extraction Methodology & Architecture:\n"
        "1. Document Ingestion: Documents (PDF, DOCX, TXT, HL7 C-CDA XML, FHIR XML/JSON) are normalized "
        "and converted to structured clinical text.\n"
        "2. De-identification: Protected Health Information (PHI) is sanitized in conformance with HIPAA Safe Harbor.\n"
        "3. Named Entity Recognition: Clinical entities are identified using token-classification biomedical transformers "
        "(MACCROBAT taxonomy), producing calibrated entity confidence scores.\n"
        "4. Relation Extraction: Syntactic and semantic relation rules identify pairwise clinical dependencies "
        "(treated_by, indicates, has_value, dosage, frequency, and anatomical location).\n"
        "5. Normalization & Grouping: Raw extracted tokens are sanitized, filtered for non-clinical artifacts, "
        "and deduplicated into canonical clinical findings."
    )
    _paragraph(pdf, methodology)

    pdf.ln(1)
    _kv(pdf, "Source Document", _safe(doc.filename))
    _kv(pdf, "Source Format / Size",
        f"{_safe(doc.file_type).upper()} ({doc.file_size:,} bytes)" if doc.file_size else _safe(doc.file_type).upper())
    _kv(pdf, "Pipeline Run Status", _safe(doc.processing_status, "Unknown").title())
    _kv(pdf, "Raw Entities Ingested", str(len(entities)))
    _kv(pdf, "Unique Clinical Findings", str(total_unique_entities))
    _kv(pdf, "Identified Relationships", str(total_unique_relations))

    model_names = {e.model_name for e in entities if e.model_name}
    if model_names:
        _kv(pdf, "NER Model(s)", ", ".join(sorted(model_names)))

    pdf.ln(3)
    pdf.set_draw_color(*_BORDER)
    pdf.line(15, pdf.get_y(), 195, pdf.get_y())
    pdf.ln(2)

    pdf.set_font(pdf.font_name, "B", 7.5)
    pdf.set_text_color(*_CAUTION)
    pdf.cell(0, 4, "Regulatory & Validation Statement", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font(pdf.font_name, "I", 7)
    pdf.set_text_color(*_MUTED)
    pdf.multi_cell(
        0, 3.2,
        "All information in this report reflects automated machine learning predictions and has not been clinically "
        "validated. This document does not establish a doctor-patient relationship, replace clinical consultation, "
        "or authorize prescription dispensing. Medical decisions must be made by qualified healthcare practitioners.",
    )

    return bytes(pdf.output())
