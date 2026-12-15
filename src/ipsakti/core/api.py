"""Public API for M1 (Plan.md §7): POST /api/query, POST /api/classify,
GET /api/health.

A valid abstention is HTTP 200 with abstention=true, never an error. Validation
failures map to 400 VALIDATION_ERROR; unexpected internal failures map to
502 PROCESSING_ERROR; an unavailable downstream service maps to 503
SERVICE_UNAVAILABLE (Plan.md §7 ErrorResponse).

/api/classify (added at integration, M6 Phase 2 — finding F-02) serves the
real M2 classifier through the specialist-handler seam: it never duplicates
classification logic. Without a registered classification handler it returns
503 SERVICE_UNAVAILABLE.
"""
from __future__ import annotations

import logging
import os
import threading
import time
import uuid
from typing import Union
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import __version__
from .assistant import (
    ProcessingError,
    handle_query,
    registered_specialist_handler,
)
from .config import get_config
from .models import ClassifyRequest, ErrorBody, QueryRequest, QueryResponse
from .routing import DOMAIN_LABELS, Domain, registered_specialist

logger = logging.getLogger("ipsakti.api")

app = FastAPI(
    title="IP-SAKTI Sahayak — M1 Main Legal AI Assistant",
    version=__version__,
    description=(
        "Central conversational assistant. Standalone mode answers from M1's "
        "own corpus; with specialists wired in (integration.app) the routed "
        "specialist domains M2–M5 serve the answer."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:8000", "http://127.0.0.1:8000", "http://localhost:5500", "http://127.0.0.1:5500"],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.exception_handler(RequestValidationError)
async def _validation_error_handler(_: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=400,
        content=ErrorBody(
            error="VALIDATION_ERROR",
            message="Request body failed validation.",
            detail=[
                {
                    "loc": [str(p) for p in err.get("loc", [])],
                    "msg": err.get("msg", ""),
                }
                for err in exc.errors()
            ],
        ).model_dump(),
    )


# ---------------------------------------------------------------------------
# Optional per-IP rate limiting (env-gated; off by default)
#
# Set IPSAKTI_RATE_LIMIT_PER_MIN to a positive integer to cap POST requests
# per client IP per minute (429 RATE_LIMITED beyond that). Disabled by default
# so local demos and the test suite are unaffected.
# ---------------------------------------------------------------------------

def _rate_limit_per_min() -> int:
    """Read per call (not at import) so tests can monkeypatch the env."""
    try:
        return int(os.environ.get("IPSAKTI_RATE_LIMIT_PER_MIN", "0") or "0")
    except ValueError:
        return 0


_rate_lock = threading.Lock()
_rate_buckets: dict[str, list[float]] = {}


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


@app.middleware("http")
async def _security_headers_middleware(request: Request, call_next):
    """Baseline browser hardening on every response.

    CSP: scripts and styles load from this origin only. 'unsafe-inline' for
    styles because the stylesheet and JS set inline style attributes (progress
    bars, confidence meters); scripts need no inline allowance since all
    handlers are addEventListener-bound."""
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Permissions-Policy"] = "camera=(), geolocation=(), microphone=(self)"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self'; "
        "style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data:; "
        "connect-src 'self'; "
        "font-src 'self'; "
        "frame-ancestors 'none'; "
        "base-uri 'self'; "
        "form-action 'self'"
    )
    return response


@app.middleware("http")
async def _rate_limit_middleware(request: Request, call_next):
    limit = _rate_limit_per_min()
    if limit <= 0 or request.method != "POST":
        return await call_next(request)
    now = time.monotonic()
    window_start = now - 60.0
    ip = _client_ip(request)
    with _rate_lock:
        hits = [t for t in _rate_buckets.get(ip, []) if t > window_start]
        if len(hits) >= limit:
            retry_after = max(1, int(60.0 - (now - hits[0])))
            # Plain body: RATE_LIMITED is intentionally outside the Plan.md §7
            # error contract (ErrorBody's Literal), so it must not use ErrorBody.
            return JSONResponse(
                status_code=429,
                content={
                    "error": "RATE_LIMITED",
                    "message": "Too many requests. Please retry shortly.",
                },
                headers={"Retry-After": str(retry_after)},
            )
        hits.append(now)
        _rate_buckets[ip] = hits
        # Opportunistic cleanup of stale buckets.
        if len(_rate_buckets) > 1024:
            for stale_ip in [k for k, v in _rate_buckets.items() if not v or v[-1] <= window_start][:512]:
                _rate_buckets.pop(stale_ip, None)
    return await call_next(request)


@app.get("/api/health")
def health() -> dict:
    cfg = get_config()
    specialists = {
        domain.value: registered_specialist(domain)
        for domain in Domain
        if registered_specialist(domain) is not None
    }
    return {
        "status": "ok",
        "service": "m1-assistant",
        "version": __version__,
        "generator_mode": cfg.generator_mode,
        "specialists_wired": cfg.specialists_wired,
        "specialists": specialists,
    }


@app.post("/api/query", response_model=QueryResponse)
def query(query_request: QueryRequest) -> QueryResponse:
    try:
        result = handle_query(query_request)
    except ProcessingError as exc:
        # Full detail goes to server logs only; the client gets a generic
        # message plus a correlation id (no internal exception text leakage).
        ref = uuid.uuid4().hex[:8]
        logger.error("query processing error [%s]: %s", ref, exc, exc_info=True)
        return JSONResponse(
            status_code=502,
            content=ErrorBody(
                error="PROCESSING_ERROR",
                message="The assistant could not complete processing for this request. Please retry.",
                detail=[{"ref": ref}],
            ).model_dump(),
        )
    except Exception:
        ref = uuid.uuid4().hex[:8]
        logger.exception("query internal failure [%s]", ref)
        return JSONResponse(
            status_code=500,
            content=ErrorBody(
                error="PROCESSING_ERROR",
                message="An unexpected internal failure occurred. Please retry.",
                detail=[{"ref": ref}],
            ).model_dump(),
        )
    # "abstained" is a valid outcome: HTTP 200, abstention=true.
    return result.response



@app.post("/api/classify")
def classify(classify_request: ClassifyRequest) -> JSONResponse:
    """Classify a formulation with the real M2 classifier (F-02 resolution).

    Returns the ClassificationResult on 200. 503 when no classification
    capability is registered (standalone M1); 502 when the classifier fails;
    400 is produced by request validation above."""
    handler = registered_specialist_handler(Domain.CLASSIFICATION)
    if handler is None:
        return JSONResponse(
            status_code=503,
            content=ErrorBody(
                error="SERVICE_UNAVAILABLE",
                message=(
                    "no classification capability is registered in this build "
                    "(run the integrated app: integration.adapters:app)"
                ),
            ).model_dump(),
        )
    try:
        result = handler(classify_request.model_dump())
    except ValueError as exc:
        # Input problems surfaced by the classifier (M2's ValidationError is
        # a ValueError: unknown question ids, disallowed answer values).
        return JSONResponse(
            status_code=400,
            content=ErrorBody(
                error="VALIDATION_ERROR",
                message=f"classification payload rejected: {exc}",
            ).model_dump(),
        )
    except Exception:
        ref = uuid.uuid4().hex[:8]
        logger.exception("classification failure [%s]", ref)
        return JSONResponse(
            status_code=502,
            content=ErrorBody(
                error="PROCESSING_ERROR",
                message="Classification could not be completed. Please retry.",
                detail=[{"ref": ref}],
            ).model_dump(),
        )
    if not isinstance(result, dict) or "formulation_class" not in result:
        return JSONResponse(
            status_code=502,
            content=ErrorBody(
                error="PROCESSING_ERROR",
                message="classifier returned an invalid ClassificationResult.",
            ).model_dump(),
        )
    # "abstained"-style outcomes do not exist for classification: an
    # Uncertain result with a clarification prompt is a valid HTTP 200 body.
    return JSONResponse(status_code=200, content=result)


from pathlib import Path
from fastapi.staticfiles import StaticFiles

_FRONTEND_DIR = Path(__file__).resolve().parents[3] / "frontend"
if _FRONTEND_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(_FRONTEND_DIR), html=True), name="frontend")
