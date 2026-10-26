from app.db.database import SessionLocal
from app.models import Patient, Document, Entity, Relation

db = SessionLocal()
print("Total relations in DB:", db.query(Relation).count())

pt = db.query(Patient).filter(Patient.anonymized_identifier == "PT-BD343413E913").first()
print("Patient:", pt.id, pt.anonymized_identifier)
doc_ids = [d.id for d in pt.documents]
print("Doc IDs:", doc_ids)

rels = db.query(Relation).filter(Relation.document_id.in_(doc_ids)).limit(20).all()
for r in rels:
    print(f"[{r.relation_type}] {r.subject.entity_text} ({r.subject.entity_type}) -> {r.object.entity_text} ({r.object.entity_type}) (conf: {r.confidence:.2f})")

# Also check for any mentions of Cetuximab or targets
cet = db.query(Entity).filter(Entity.entity_text.ilike("%cetuximab%")).all()
print("Cetuximab entities in DB:", len(cet))
for e in cet:
    print(f"  Entity: {e.entity_text} in doc {e.document_id}")

db.close()
