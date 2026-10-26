"""Tests for Clinical Recommendations API."""
import uuid
import pytest


def test_recommendations_for_patient(processed_doc, nlp_client, auth_headers):
    doc_id, _ = processed_doc
    doc_detail = nlp_client.get(f"/api/documents/{doc_id}", headers=auth_headers).json()
    patient_id = doc_detail["patient_id"]

    # Test GET endpoint
    r = nlp_client.get(f"/api/recommendations/{patient_id}", headers=auth_headers)
    assert r.status_code == 200
    data = r.json()
    assert data["patient_id"] == str(patient_id)
    assert "recommendations" in data
    assert "disclaimer" in data
    assert "data_summary" in data

    # Test POST endpoint
    r_post = nlp_client.post("/api/recommendations", json={"patient_id": str(patient_id)}, headers=auth_headers)
    assert r_post.status_code == 200
    post_data = r_post.json()
    assert post_data["patient_id"] == str(patient_id)


def test_recommendations_patient_not_found(nlp_client, auth_headers):
    random_id = uuid.uuid4()
    r = nlp_client.get(f"/api/recommendations/{random_id}", headers=auth_headers)
    assert r.status_code == 404
