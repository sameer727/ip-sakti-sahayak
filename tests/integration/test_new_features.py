"""Tests for new backend features (SIH-26045):
- Section 3(p) & TKDL Patentability Pre-Screener (/api/patent-screener)
- Regulatory & IP Regime Comparison Matrix (/api/regimes/compare)
- Enhanced Statutory Forms with ₹ fees, numeric_fees, documents_checklist, and bundles (/api/forms)
- Bhashini Batch Translation endpoint (/api/bhashini/translate-batch)
"""
from __future__ import annotations

import re
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from integration.adapters import app


@pytest.fixture(scope="module")
def client():
    return TestClient(app)


# ---------------------------------------------------------------------------
# 1. Patentability Pre-Screener (/api/patent-screener)
# ---------------------------------------------------------------------------


def test_patent_screener_classical_high_risk(client):
    payload = {
        "ingredients": "Triphala (Amalaki, Bibhitaki, Haritaki)",
        "classical_reference": "Charaka Samhita",
        "extraction_method": "Traditional decoction (Kwatha)",
        "novelty_claim": "Digestive and rejuvenating tonic",
        "bio_origin_india": True,
    }
    resp = client.post("/api/patent-screener", json=payload)
    assert resp.status_code == 200
    data = resp.json()

    assert data["risk_level"] == "HIGH"
    assert data["section_3p_triggered"] is True
    assert data["tkdl_overlap_risk"] == "HIGH"
    assert "§3(p)" in data["recommended_route"] or "Classical" in data["recommended_route"]

    sections = [b["section"] for b in data["statutory_bars"]]
    assert any("3(p)" in s for s in sections)
    assert any("3(e)" in s for s in sections)
    assert any("10(4)(d)" in s for s in sections)

    assert data["nba_abs_required"] is True
    assert "NBA" in data["nba_abs_explanation"]
    assert len(data["actionable_steps"]) >= 2
    assert len(data["citations"]) >= 3
    for c in data["citations"]:
        assert c["title"] and c["citation"] and c["url"].startswith("http")

    # Verify anonymized audit event logged
    audit_resp = client.get("/api/audit-trail?limit=5")
    assert audit_resp.status_code == 200
    events = [e for e in audit_resp.json()["logs"] if e.get("event_type") == "patent_screener_checked"]
    assert len(events) >= 1
    assert events[0]["risk_level"] == "HIGH"
    assert "input_hash" in events[0]
    assert "Triphala" not in str(events[0])


def test_patent_screener_standardized_synergistic_extract(client):
    payload = {
        "ingredients": "Standardized Withanolide & Curcuminoid fraction",
        "classical_reference": "None",
        "extraction_method": "Supercritical CO2 extraction with liposomal encapsulation",
        "novelty_claim": "Synergistic anti-inflammatory composition with 4x oral bioavailability",
        "bio_origin_india": True,
    }
    resp = client.post("/api/patent-screener", json=payload)
    assert resp.status_code == 200
    data = resp.json()

    assert data["risk_level"] in ("LOW", "MEDIUM")
    assert data["section_3p_triggered"] is False
    assert "Process Patent" in data["recommended_route"]
    assert data["nba_abs_required"] is True


def test_patent_screener_tk_adjacent_with_technical_advance(client):
    payload = {
        "ingredients": "Ashwagandha and Brahmi",
        "classical_reference": "Charaka Samhita",
        "extraction_method": "Ultrasonic standardized extraction",
        "novelty_claim": "Synergistic bioavailability improvement via novel process",
        "bio_origin_india": True,
    }
    resp = client.post("/api/patent-screener", json=payload)
    assert resp.status_code == 200
    data = resp.json()

    assert data["risk_level"] == "MEDIUM"
    assert data["section_3p_triggered"] is False
    assert data["tkdl_overlap_risk"] == "MEDIUM"


def test_patent_screener_nba_bio_origin_toggle(client):
    indian_payload = {
        "ingredients": "Standardized Bacoside fraction",
        "classical_reference": "None",
        "extraction_method": "HPLC purified fraction",
        "novelty_claim": "Novel neuroprotective synergistic ratio",
        "bio_origin_india": True,
    }
    foreign_payload = dict(indian_payload, bio_origin_india=False)

    res_in = client.post("/api/patent-screener", json=indian_payload).json()
    res_out = client.post("/api/patent-screener", json=foreign_payload).json()

    assert res_in["nba_abs_required"] is True
    assert any("10(4)(d)" in b["section"] for b in res_in["statutory_bars"])

    assert res_out["nba_abs_required"] is False
    assert not any("10(4)(d)" in b["section"] for b in res_out["statutory_bars"])


def test_patent_screener_frontend_payload_shape(client):
    payload = {
        "ingredients": "Ashwagandha, Curcumin",
        "ingredients_list": ["Ashwagandha", "Curcumin"],
        "classical_reference": "unsure",
        "extraction_method": "supercritical_co2",
        "novelty_claim": "Synergistic bioavailability improvement",
        "biological_origin": "Outside India",
        "sourced_from_india": False,
    }
    resp = client.post("/api/patent-screener", json=payload)
    assert resp.status_code == 200
    data = resp.json()
    assert data["risk_level"] == "LOW"
    assert data["section_3p_triggered"] is False
    assert data["nba_abs_required"] is False


# ---------------------------------------------------------------------------
# 2. Regime Comparison Matrix (/api/regimes/compare)
# ---------------------------------------------------------------------------


def test_regimes_compare_structure(client):
    resp = client.get("/api/regimes/compare")
    assert resp.status_code == 200
    data = resp.json()

    assert "indian_tracks" in data
    assert "international_routes" in data

    expected_indian_tracks = {
        "Classical Medicine",
        "Proprietary Ayurvedic Medicine",
        "Phytopharmaceutical",
        "Ayurveda-Aahar",
        "Ayurvedic Cosmetic",
        "Patentable Novel Formulation",
    }
    actual_tracks = {row["track"] for row in data["indian_tracks"]}
    assert actual_tracks == expected_indian_tracks

    indian_fields = {
        "track",
        "legal_basis",
        "authority",
        "patentability_3p",
        "clinical_safety_data",
        "abs_trigger",
        "timeline",
        "typical_fee",
    }
    for row in data["indian_tracks"]:
        assert set(row.keys()) >= indian_fields
        for k in indian_fields:
            assert row[k], f"Empty field {k} in {row['track']}"
        assert not re.search(r"\?\d", row["typical_fee"])

    expected_intl_routes = {
        "PCT (Patents)",
        "Madrid System (Trademarks)",
        "Hague System (Designs)",
        "WIPO GRATK Treaty & Nagoya Protocol",
    }
    actual_routes = {row["route"] for row in data["international_routes"]}
    assert actual_routes == expected_intl_routes

    intl_fields = {"route", "scope", "admin_body", "filing_requirement", "timeline", "key_rule"}
    for row in data["international_routes"]:
        assert set(row.keys()) >= intl_fields
        for k in intl_fields:
            assert row[k], f"Empty field {k} in {row['route']}"


# ---------------------------------------------------------------------------
# 3. Statutory Forms: ₹ symbols, numeric_fees, documents_checklist & bundles
# ---------------------------------------------------------------------------


def test_forms_rupee_symbols_numeric_fees_checklists_and_bundles(client):
    resp = client.get("/api/forms")
    assert resp.status_code == 200
    data = resp.json()

    forms = data["forms"]
    form_ids = {f["id"] for f in forms}
    assert len(forms) >= 9

    for form in forms:
        # No corrupted ?<digit> anywhere in fees
        for fee_str in form["fees"].values():
            assert not re.search(r"\?\d", fee_str), f"Corrupted rupee symbol in {form['id']}: {fee_str}"
            if "CHF" not in fee_str or "₹" in fee_str:
                assert "₹" in fee_str

        # numeric_fees validation
        assert "numeric_fees" in form and isinstance(form["numeric_fees"], dict)
        for key in ("natural_person_startup", "small_entity", "others_large_entity"):
            assert key in form["numeric_fees"]
            assert isinstance(form["numeric_fees"][key], int)

        # documents_checklist validation
        assert "documents_checklist" in form
        assert isinstance(form["documents_checklist"], list)
        assert len(form["documents_checklist"]) >= 3
        assert all(isinstance(item, str) and item.strip() for item in form["documents_checklist"])

    # Bundles validation
    assert "bundles" in data
    bundles = data["bundles"]
    bundle_names = {b["name"] for b in bundles}
    assert bundle_names >= {
        "Ayurvedic Patent + NBA IPR Bundle",
        "Ayurveda-Aahar Commercial Launch Bundle",
        "GI + Trademark Brand Protection Bundle",
        "International PCT + Madrid Export Bundle",
    }
    for bundle in bundles:
        assert bundle["form_ids"], f"Bundle {bundle['name']} has no form_ids"
        for fid in bundle["form_ids"]:
            assert fid in form_ids, f"Unknown form_id {fid} in bundle {bundle['name']}"

    # Knowledge graph must also have clean ₹7,500 symbol (no ?7500)
    kg = client.get("/api/knowledge-graph").json()
    for node in kg["nodes"]:
        assert not re.search(r"\?\d", node["desc"]), f"Corrupted rupee symbol in KG node {node['id']}"


# ---------------------------------------------------------------------------
# 4. Bhashini Batch Translation (/api/bhashini/translate-batch)
# ---------------------------------------------------------------------------


def test_bhashini_translate_batch_english_identity(client):
    texts = ["Classical Patent", "Section 3(p) Traditional Knowledge"]
    resp = client.post(
        "/api/bhashini/translate-batch",
        json={"texts": texts, "source_language": "en", "target_language": "en"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body == {
        "status": "ok",
        "translations": texts,
        "source_language": "en",
        "target_language": "en",
        "provider": "bhashini",
    }


def test_bhashini_translate_batch_empty(client):
    resp = client.post(
        "/api/bhashini/translate-batch",
        json={"texts": [], "source_language": "en", "target_language": "hi"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["translations"] == []
    assert body["provider"] == "bhashini"


def test_bhashini_translate_batch_mocked_hindi_and_konkani(client):
    mock_client = MagicMock()
    mock_client.translate_batch.side_effect = [
        ["पेटेंट अधिनियम", "जैव विविधता"],
        ["कोंकणी अनुवाद"],
    ]

    with patch("ipsakti.core.bhashini.get_bhashini_client", return_value=mock_client):
        resp_hi = client.post(
            "/api/bhashini/translate-batch",
            json={
                "texts": ["Patents Act", "Biodiversity"],
                "source_language": "en",
                "target_language": "hi",
            },
        )
        assert resp_hi.status_code == 200
        body_hi = resp_hi.json()
        assert body_hi["status"] == "ok"
        assert body_hi["translations"] == ["पेटेंट अधिनियम", "जैव विविधता"]
        assert body_hi["source_language"] == "en"
        assert body_hi["target_language"] == "hi"
        assert body_hi["provider"] == "bhashini"

        resp_kok = client.post(
            "/api/bhashini/translate-batch",
            json={
                "texts": ["Konkani translation"],
                "source_language": "en",
                "target_language": "kok",
            },
        )
        assert resp_kok.status_code == 200
        body_kok = resp_kok.json()
        assert body_kok["status"] == "ok"
        assert body_kok["translations"] == ["कोंकणी अनुवाद"]
        assert body_kok["target_language"] == "kok"

    mock_client.translate_batch.assert_any_call(
        ["Patents Act", "Biodiversity"], source_lang="en", target_lang="hi"
    )
    mock_client.translate_batch.assert_any_call(
        ["Konkani translation"], source_lang="en", target_lang="gom"
    )


# ---------------------------------------------------------------------------
# 5. Hardening & Boundary Tests
# ---------------------------------------------------------------------------


def test_normalize_language_code_and_translate_endpoint(client):
    from ipsakti.core.bhashini import normalize_language_code

    assert normalize_language_code("kok") == "gom"
    assert normalize_language_code("  KOK ") == "gom"
    assert normalize_language_code("HI") == "hi"
    assert normalize_language_code(None) == ""

    mock_client = MagicMock()
    mock_client.translate.return_value = "कोंकणी मजकूर"
    with patch("ipsakti.core.bhashini.get_bhashini_client", return_value=mock_client):
        resp = client.post(
            "/api/bhashini/translate",
            json={
                "text": "Konkani text",
                "source_language": " EN ",
                "target_language": "kok",
            },
        )
    assert resp.status_code == 200
    body = resp.json()
    assert body["source_language"] == "en"
    assert body["target_language"] == "gom"
    assert body["translated_text"] == "कोंकणी मजकूर"
    mock_client.translate.assert_called_once_with(
        "Konkani text", source_lang="en", target_lang="gom"
    )


def test_bhashini_translate_batch_chunking_alignment_and_limit(client):
    from ipsakti.core.bhashini import BhashiniClient

    # > 25 items with empty & whitespace strings interspersed -> exact index alignment
    items = [f"Term {i}" for i in range(30)]
    items[3] = ""
    items[17] = "   "
    items[27] = ""

    bhashini_client = BhashiniClient(
        user_id="u", api_key="k", inference_key="inf"
    )
    seen_chunk_sizes = []

    def fake_chunk(chunk_texts, source_lang, target_lang, pipeline):
        seen_chunk_sizes.append(len(chunk_texts))
        assert source_lang == "en"
        assert target_lang == "gom"
        return [f"gom:{t}" for t in chunk_texts]

    with patch.object(bhashini_client, "resolve_pipeline", return_value={"service_id": "s", "callback_url": "http://x", "header_name": "h", "header_value": "v"}):
        with patch.object(bhashini_client, "_translate_chunk", side_effect=fake_chunk):
            out = bhashini_client.translate_batch(items, source_lang="en", target_lang="kok")

    assert len(out) == 30
    assert seen_chunk_sizes == [25, 2]  # 27 non-empty items chunked as 25 + 2
    assert out[0] == "gom:Term 0"
    assert out[3] == ""
    assert out[17] == "   "
    assert out[27] == ""
    assert out[29] == "gom:Term 29"

    # API endpoint preserves order/count across > 25 items
    payload_30 = [f"Text {i}" for i in range(30)]
    with patch("ipsakti.core.bhashini.get_bhashini_client", return_value=bhashini_client):
        with patch.object(bhashini_client, "resolve_pipeline", return_value={"service_id": "s", "callback_url": "http://x", "header_name": "h", "header_value": "v"}):
            with patch.object(bhashini_client, "_translate_chunk", side_effect=fake_chunk):
                resp = client.post(
                    "/api/bhashini/translate-batch",
                    json={"texts": payload_30, "source_language": "en", "target_language": "kok"},
                )
    assert resp.status_code == 200
    assert len(resp.json()["translations"]) == 30
    assert resp.json()["translations"][29] == "gom:Text 29"

    # > 100 items rejected with HTTP 400
    resp_too_many = client.post(
        "/api/bhashini/translate-batch",
        json={"texts": ["x"] * 101, "source_language": "en", "target_language": "hi"},
    )
    assert resp_too_many.status_code == 400


def test_patentability_empty_input_boundary():
    from ipsakti.integration.enhanced_features import analyze_patentability

    res = analyze_patentability({})
    assert res["risk_level"] == "MEDIUM"
    assert any("botanical ingredients" in step.lower() for step in res["actionable_steps"])

    res_blank = analyze_patentability({
        "ingredients": "   ",
        "classical_reference": "Charaka Samhita",
        "extraction_method": "",
        "novelty_claim": None,
    })
    assert res_blank["risk_level"] == "MEDIUM"
    assert any("botanical ingredients" in step.lower() for step in res_blank["actionable_steps"])


def test_escalation_tickets_fifo_cap_and_sanitization():
    from ipsakti.integration import enhanced_features

    snapshot = dict(enhanced_features._ESCALATION_TICKETS)
    audit_snapshot = list(enhanced_features._AUDIT_LOGS)
    try:
        enhanced_features._ESCALATION_TICKETS.clear()
        first_ticket = enhanced_features.submit_escalation({
            "query": "  First query  ",
            "user_name": None,
            "citations": None,
        })
        assert first_ticket["query"] == "First query"
        assert first_ticket["user_name"] == ""
        assert first_ticket["citations_count"] == 0

        for i in range(1005):
            enhanced_features.submit_escalation({"query": f"Query {i}"})

        assert len(enhanced_features._ESCALATION_TICKETS) == 1000
        assert enhanced_features.get_escalation_ticket(first_ticket["ticket_id"]) is None
    finally:
        enhanced_features._ESCALATION_TICKETS.clear()
        enhanced_features._ESCALATION_TICKETS.update(snapshot)
        enhanced_features._AUDIT_LOGS[:] = audit_snapshot

