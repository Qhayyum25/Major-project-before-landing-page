from app.db.database import SessionLocal
from app.models import Document, Entity, Relation
from app.services.pdf_export_service import generate_clinical_pdf
import io
from pypdf import PdfReader

db = SessionLocal()
for doc in db.query(Document).filter(Document.processing_status == "completed").all():
    entities = db.query(Entity).filter(Entity.document_id == doc.id).all()
    relations = db.query(Relation).filter(Relation.document_id == doc.id).all()
    pdf_bytes = generate_clinical_pdf(doc, entities, relations, include_text=True)
    reader = PdfReader(io.BytesIO(pdf_bytes))
    print(f"{doc.filename} (id={doc.id}): {len(reader.pages)} pages, entities={len(entities)}, relations={len(relations)}")
