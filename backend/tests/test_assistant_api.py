"""Tests for AI Diagnosis Assistant API."""
import pytest


def test_assistant_status(client, auth_headers):
    r = client.get("/api/assistant/status", headers=auth_headers)
    assert r.status_code == 200
    data = r.json()
    assert "evidence_mode_available" in data
    assert "drug_search_available" in data
    assert data["evidence_mode_available"] is True


def test_assistant_ask_general(client, auth_headers):
    payload = {
        "message": "What are common treatments for type 2 diabetes?",
    }
    r = client.post("/api/assistant/ask", json=payload, headers=auth_headers)
    assert r.status_code == 200
    data = r.json()
    assert "answer" in data
    assert len(data["answer"]) > 0
    assert "disclaimer" in data


def test_assistant_ask_with_patient_context(processed_doc, nlp_client, auth_headers):
    doc_id, _ = processed_doc
    doc_detail = nlp_client.get(f"/api/documents/{doc_id}", headers=auth_headers).json()
    patient_id = doc_detail["patient_id"]
    payload = {
        "message": "What medications is this patient taking?",
        "patient_id": patient_id,
    }
    r = nlp_client.post("/api/assistant/ask", json=payload, headers=auth_headers)
    assert r.status_code == 200
    data = r.json()
    assert "answer" in data
    assert len(data["sources"]) >= 0


def test_assistant_unauthorized(client):
    r = client.post("/api/assistant/ask", json={"message": "Hello"})
    assert r.status_code == 401
