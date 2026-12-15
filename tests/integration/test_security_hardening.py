"""API-level tests for the security hardening added at integration.

Covers: security headers, env-gated rate limiting (429), non-leaking error
bodies, and escalation email validation via the HTTP boundary."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from ipsakti.core import api as core_api
from ipsakti.core.assistant import _SPECIALIST_HANDLERS
from ipsakti.core.routing import Domain
from ipsakti.integration.adapters import app


@pytest.fixture()
def client():
    return TestClient(app)


# ---------------------------------------------------------------------------
# Security headers
# ---------------------------------------------------------------------------

def test_security_headers_present(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.headers["X-Content-Type-Options"] == "nosniff"
    assert resp.headers["Referrer-Policy"] == "no-referrer"
    assert resp.headers["X-Frame-Options"] == "DENY"
    csp = resp.headers["Content-Security-Policy"]
    assert "script-src 'self'" in csp
    assert "frame-ancestors 'none'" in csp


# ---------------------------------------------------------------------------
# Rate limiting (env-gated, per-IP, POST only)
# ---------------------------------------------------------------------------

def test_rate_limit_disabled_by_default(client, monkeypatch):
    monkeypatch.delenv("IPSAKTI_RATE_LIMIT_PER_MIN", raising=False)
    for _ in range(5):
        resp = client.post(
            "/api/query",
            json={"id": "rl", "query": "q", "jurisdiction": "India", "language": "en"},
        )
        assert resp.status_code != 429


def test_rate_limit_returns_429_with_retry_after(client, monkeypatch):
    monkeypatch.setenv("IPSAKTI_RATE_LIMIT_PER_MIN", "2")
    core_api._rate_buckets.clear()
    try:
        codes = []
        for _ in range(3):
            resp = client.post(
                "/api/query",
                json={"id": "rl", "query": "q", "jurisdiction": "India", "language": "en"},
            )
            codes.append(resp.status_code)
        assert codes[:2] == [200, 200]
        assert codes[2] == 429
        assert "Retry-After" in client.post(
            "/api/query",
            json={"id": "rl", "query": "q", "jurisdiction": "India", "language": "en"},
        ).headers
        assert client.get("/api/health").status_code == 200  # GETs unaffected
    finally:
        core_api._rate_buckets.clear()


# ---------------------------------------------------------------------------
# Error bodies must not leak internal exception text
# ---------------------------------------------------------------------------

def test_processing_error_body_is_generic(client, monkeypatch):
    def boom(request):
        raise RuntimeError("SECRET-INTERNAL-DETAIL-42 database path leaked")

    monkeypatch.setitem(_SPECIALIST_HANDLERS, Domain.INDIA_IP, boom)
    resp = client.post(
        "/api/query",
        json={"id": "err", "query": "Can I patent a classical Ayurvedic formulation from an authoritative text?", "jurisdiction": "India", "language": "en"},
    )
    assert resp.status_code == 502
    body = resp.json()
    assert body["error"] == "PROCESSING_ERROR"
    assert "SECRET-INTERNAL-DETAIL-42" not in resp.text
    assert body["message"]  # non-empty per the error contract


# ---------------------------------------------------------------------------
# Escalation email validation at the HTTP boundary
# ---------------------------------------------------------------------------

def test_escalation_rejects_malformed_email(client):
    resp = client.post(
        "/api/escalate",
        json={"query": "email validation probe", "user_email": "definitely-not-an-email"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["user_email"] == ""
    assert body["email_status"] == "invalid_email_ignored"
    assert "malformed" in body["facilitator_notes"].lower()


def test_escalation_accepts_wellformed_email(client):
    resp = client.post(
        "/api/escalate",
        json={"query": "email validation probe", "user_email": "inventor@example.com"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["user_email"] == "inventor@example.com"
    assert body["email_status"] == "provided"
