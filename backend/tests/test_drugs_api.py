"""Tests for Drug Search and Drug Q&A API."""
from unittest.mock import patch
import pytest

from app.schemas.drugs import DrugSearchResult, DrugSourceInfo


def test_drug_search_local(processed_doc, nlp_client, auth_headers):
    # Processed doc contains Metformin
    r = nlp_client.get("/api/drugs/search?q=metformin", headers=auth_headers)
    assert r.status_code == 200
    data = r.json()
    assert "local_results" in data
    assert data["query"] == "metformin"
    assert len(data["local_results"]) >= 1
    assert any("metformin" in item["drug_name"].lower() for item in data["local_results"])


def test_drug_search_validation(nlp_client, auth_headers):
    # Empty query should fail validation
    r = nlp_client.get("/api/drugs/search?q=", headers=auth_headers)
    assert r.status_code == 422


def test_drug_search_mocked_external(nlp_client, auth_headers):
    mock_results = [
        DrugSearchResult(
            drug_name="Glucophage",
            brand_names=["Glucophage"],
            generic_name="Metformin Hydrochloride",
            source=DrugSourceInfo(source_name="openFDA"),
            description="Antidiabetic medication",
        )
    ]
    with patch("app.services.drug_search_service.search_external_drugs", return_value=(mock_results, ["openFDA"], [])):
        r = nlp_client.get("/api/drugs/search?q=metformin", headers=auth_headers)
        assert r.status_code == 200
        data = r.json()
        assert len(data["external_results"]) >= 1
        assert data["external_results"][0]["drug_name"] == "Glucophage"


def test_drug_info_ask(nlp_client, auth_headers):
    payload = {
        "question": "What is the recommended dosage for Lisinopril?",
    }
    r = nlp_client.post("/api/drugs/info", json=payload, headers=auth_headers)
    assert r.status_code == 200
    data = r.json()
    assert data["question"] == payload["question"]
    assert "answer" in data
    assert "disclaimer" in data


def test_pathway_unauthorized(nlp_client):
    r = nlp_client.get("/api/drugs/pathway?drug=Cetuximab")
    assert r.status_code == 401


def test_pathway_validation(nlp_client, auth_headers):
    # Missing required query param
    r = nlp_client.get("/api/drugs/pathway?drug=", headers=auth_headers)
    assert r.status_code == 422


def test_pathway_empty_result(nlp_client, auth_headers):
    with patch("app.services.pathway_service.search_openfda", return_value=[]):
        r = nlp_client.get("/api/drugs/pathway?drug=NonExistentXYZ999", headers=auth_headers)
        assert r.status_code == 200
        data = r.json()
        assert data["drug_name"] == "NonExistentXYZ999"
        assert data["nodes"] == []
        assert data["edges"] == []
        assert data["total_nodes"] == 0
        assert data["total_edges"] == 0


def test_pathway_with_external_targets(nlp_client, auth_headers):
    mock_drug = DrugSearchResult(
        drug_name="Cetuximab",
        brand_names=["Erbitux"],
        generic_name="Cetuximab",
        drug_class="Epidermal Growth Factor Receptor Antagonist [EPC]",
        source=DrugSourceInfo(
            source_name="openFDA",
            source_url="https://api.fda.gov/drug/label.json?search=openfda.brand_name:Cetuximab",
        ),
    )
    with patch("app.services.pathway_service.search_openfda", return_value=[mock_drug]):
        r = nlp_client.get("/api/drugs/pathway?drug=Cetuximab&target=EGFR", headers=auth_headers)
        assert r.status_code == 200
        data = r.json()
        assert data["drug_name"] == "Cetuximab"
        assert data["target_name"] == "EGFR"
        assert len(data["nodes"]) >= 5
        labels = [n["label"] for n in data["nodes"]]
        assert "Cetuximab" in labels
        assert "EGFR" in labels
        assert "KRAS" in labels
        assert "BRAF" in labels
        assert "PIK3CA" in labels
        assert len(data["edges"]) >= 4
        assert any(e["relation_type"] == "antagonist / inhibits" for e in data["edges"])
        assert len(data["sources"]) >= 1


def test_pathway_patient_ownership_check(nlp_client, auth_headers):
    import uuid
    random_id = str(uuid.uuid4())
    r = nlp_client.get(f"/api/drugs/pathway?drug=Cetuximab&patient_id={random_id}", headers=auth_headers)
    assert r.status_code == 404
    data = r.json()
    assert data["error"]["code"] == "PATIENT_NOT_FOUND"


def test_pathway_local_relations(processed_doc, nlp_client, auth_headers):
    # Processed doc has extracted entities / relations
    r = nlp_client.get("/api/drugs/pathway?drug=Metformin", headers=auth_headers)
    assert r.status_code == 200
    data = r.json()
    assert data["drug_name"] == "Metformin"
    # Even if openFDA is not hit, local relations or empty response is valid
    assert "nodes" in data
    assert "edges" in data
    assert "disclaimer" in data

