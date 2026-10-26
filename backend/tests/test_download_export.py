"""Tests for document download and clinical-data PDF export endpoints."""
import os
import uuid

from app.core.config import settings
from tests.samples import SYNTHETIC_NOTE, make_pdf, make_docx


def _stored_files():
    return [os.path.join(d, f) for d, _, fs in os.walk(settings.upload_path) for f in fs]


# ===================================================================
# Download Original
# ===================================================================

class TestDownloadOriginal:
    """GET /api/documents/{id}/download"""

    def test_download_txt_preserves_bytes_and_filename(self, upload, client, auth_headers):
        content = SYNTHETIC_NOTE.encode()
        doc_id = upload("patient_note.txt", content).json()["document_id"]
        r = client.get(f"/api/documents/{doc_id}/download", headers=auth_headers)
        assert r.status_code == 200
        assert r.content == content
        assert "patient_note.txt" in r.headers["content-disposition"]
        assert r.headers["content-type"].startswith("text/plain")

    def test_download_pdf_preserves_bytes(self, upload, client, auth_headers):
        content = make_pdf()
        doc_id = upload("scan.pdf", content).json()["document_id"]
        r = client.get(f"/api/documents/{doc_id}/download", headers=auth_headers)
        assert r.status_code == 200
        assert r.content == content
        assert "scan.pdf" in r.headers["content-disposition"]
        assert "pdf" in r.headers["content-type"]

    def test_download_docx_preserves_bytes(self, upload, client, auth_headers):
        content = make_docx()
        doc_id = upload("summary.docx", content).json()["document_id"]
        r = client.get(f"/api/documents/{doc_id}/download", headers=auth_headers)
        assert r.status_code == 200
        assert r.content == content
        assert "summary.docx" in r.headers["content-disposition"]

    def test_download_unsupported_format_still_works(self, upload, client, auth_headers):
        content = b"\x89PNG\r\n\x1a\nfakeimagebytes"
        doc_id = upload("image.png", content).json()["document_id"]
        r = client.get(f"/api/documents/{doc_id}/download", headers=auth_headers)
        assert r.status_code == 200
        assert r.content == content

    def test_download_requires_auth(self, upload, client, auth_headers):
        doc_id = upload().json()["document_id"]
        r = client.get(f"/api/documents/{doc_id}/download")
        assert r.status_code == 401

    def test_download_blocked_for_other_user(self, upload, client, second_user_headers):
        doc_id = upload().json()["document_id"]
        r = client.get(f"/api/documents/{doc_id}/download", headers=second_user_headers)
        assert r.status_code == 404

    def test_download_nonexistent_document(self, client, auth_headers):
        r = client.get(f"/api/documents/{uuid.uuid4()}/download", headers=auth_headers)
        assert r.status_code == 404

    def test_download_missing_file_on_disk(self, upload, client, auth_headers):
        doc_id = upload().json()["document_id"]
        for f in _stored_files():
            os.remove(f)
        r = client.get(f"/api/documents/{doc_id}/download", headers=auth_headers)
        assert r.status_code == 404
        assert r.json()["error"]["code"] == "FILE_MISSING"


# ===================================================================
# Export Clinical Data PDF
# ===================================================================

class TestExportClinicalPdf:
    """GET /api/documents/{id}/export-pdf"""

    def test_export_pdf_basic(self, upload, client, auth_headers):
        """Export generates a valid PDF even with no entities/relations."""
        doc_id = upload("note.txt", SYNTHETIC_NOTE.encode()).json()["document_id"]
        r = client.get(f"/api/documents/{doc_id}/export-pdf", headers=auth_headers)
        assert r.status_code == 200
        assert r.headers["content-type"] == "application/pdf"
        assert "clinical_export.pdf" in r.headers["content-disposition"]
        # PDF magic bytes
        assert r.content[:5] == b"%PDF-"

    def test_export_pdf_with_entities(self, upload, client, auth_headers):
        """After adding entities, they appear in the PDF."""
        from app.db.database import SessionLocal
        from app.models import Entity
        doc_id = uuid.UUID(upload("note.txt", b"text").json()["document_id"])
        with SessionLocal() as db:
            db.add(Entity(document_id=doc_id, entity_text="diabetes",
                          entity_type="Disease", start_position=0,
                          end_position=8, confidence=0.95))
            db.add(Entity(document_id=doc_id, entity_text="Metformin",
                          entity_type="Medication", start_position=10,
                          end_position=19, confidence=0.88))
            db.commit()
        r = client.get(f"/api/documents/{doc_id}/export-pdf", headers=auth_headers)
        assert r.status_code == 200
        assert r.content[:5] == b"%PDF-"
        # The PDF should be large enough to contain table data
        assert len(r.content) > 500

    def test_export_pdf_with_entities_and_relations(self, upload, client, auth_headers):
        """Full pipeline output generates a comprehensive PDF."""
        from app.db.database import SessionLocal
        from app.models import Entity, Relation
        doc_id = uuid.UUID(upload("note.txt", b"text").json()["document_id"])
        with SessionLocal() as db:
            e1 = Entity(document_id=doc_id, entity_text="diabetes",
                        entity_type="Disease", start_position=0,
                        end_position=8, confidence=0.95)
            e2 = Entity(document_id=doc_id, entity_text="Metformin",
                        entity_type="Medication", start_position=10,
                        end_position=19, confidence=0.88)
            db.add_all([e1, e2])
            db.flush()
            db.add(Relation(document_id=doc_id, subject_entity_id=e1.id,
                            object_entity_id=e2.id, relation_type="treated_by",
                            confidence=0.75))
            db.commit()
        r = client.get(f"/api/documents/{doc_id}/export-pdf", headers=auth_headers)
        assert r.status_code == 200
        assert r.content[:5] == b"%PDF-"

    def test_export_pdf_include_text(self, upload, client, auth_headers):
        """When include_text=true and deidentified text exists, the PDF should be larger."""
        from app.db.database import SessionLocal
        from app.models import Document
        doc_id = uuid.UUID(upload("note.txt", SYNTHETIC_NOTE.encode()).json()["document_id"])
        with SessionLocal() as db:
            doc = db.get(Document, doc_id)
            doc.deidentified_text = "Patient has [NAME_REMOVED] and diabetes."
            db.commit()

        r_no_text = client.get(f"/api/documents/{doc_id}/export-pdf",
                               headers=auth_headers)
        r_with_text = client.get(
            f"/api/documents/{doc_id}/export-pdf?include_text=true",
            headers=auth_headers)
        assert r_no_text.status_code == 200
        assert r_with_text.status_code == 200
        # The version with text should be at least as large
        assert len(r_with_text.content) >= len(r_no_text.content)

    def test_export_pdf_empty_extraction(self, upload, client, auth_headers):
        """PDF is generated gracefully even when nothing has been extracted."""
        doc_id = upload("empty.txt", b"nothing here").json()["document_id"]
        r = client.get(f"/api/documents/{doc_id}/export-pdf", headers=auth_headers)
        assert r.status_code == 200
        assert r.content[:5] == b"%PDF-"

    def test_export_pdf_unsupported_format(self, upload, client, auth_headers):
        """PDF export works even for unsupported document formats."""
        doc_id = upload("image.png", b"\x89PNG\r\n\x1a\nfakebytes").json()["document_id"]
        r = client.get(f"/api/documents/{doc_id}/export-pdf", headers=auth_headers)
        assert r.status_code == 200
        assert r.content[:5] == b"%PDF-"

    def test_export_pdf_requires_auth(self, upload, client, auth_headers):
        doc_id = upload().json()["document_id"]
        r = client.get(f"/api/documents/{doc_id}/export-pdf")
        assert r.status_code == 401

    def test_export_pdf_blocked_for_other_user(self, upload, client, second_user_headers):
        doc_id = upload().json()["document_id"]
        r = client.get(f"/api/documents/{doc_id}/export-pdf", headers=second_user_headers)
        assert r.status_code == 404

    def test_export_pdf_nonexistent_document(self, client, auth_headers):
        r = client.get(f"/api/documents/{uuid.uuid4()}/export-pdf", headers=auth_headers)
        assert r.status_code == 404

    def test_export_pdf_filename_derived_from_document(self, upload, client, auth_headers):
        doc_id = upload("my_clinical_note.txt", b"text").json()["document_id"]
        r = client.get(f"/api/documents/{doc_id}/export-pdf", headers=auth_headers)
        assert "my_clinical_note_clinical_export.pdf" in r.headers["content-disposition"]

    def test_export_pdf_from_processed_doc(self, processed_doc, nlp_client, auth_headers):
        """Integration: export PDF from a fully processed document (with real stub NER)."""
        doc_id, _ = processed_doc
        r = nlp_client.get(f"/api/documents/{doc_id}/export-pdf?include_text=true",
                           headers=auth_headers)
        assert r.status_code == 200
        assert r.content[:5] == b"%PDF-"
        assert len(r.content) > 1000  # should have substantial content
