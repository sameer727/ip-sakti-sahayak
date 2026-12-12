---
phase: 01-audit
reviewed: 2026-12-11T19:15:00Z
depth: standard
files_reviewed: 3
files_reviewed_list:
  - frontend/js/app.js
  - src/ipsakti/core/api.py
  - scripts/free_api_server.py
findings:
  critical: 2
  warning: 3
  info: 2
  total: 7
status: issues_found
---

# Code Review Report: IP-SAKTI-Sahayak

**Reviewed:** 2026-12-11T19:15:00Z
**Depth:** standard
**Files Reviewed:** 3
**Status:** issues_found

## Summary

The codebase implements a complex legal AI assistant architecture. While functionality seems aligned with the design specs, the implementation contains significant security vulnerabilities in the frontend, specifically around DOM manipulation. Backend APIs generally follow a sound contract-based approach, although they lack robust input validation on payload contents.

## Critical Issues

### CR-01: Widespread Cross-Site Scripting (XSS) via `innerHTML`
**File:** `frontend/js/app.js` and others (via search)
**Issue:** The frontend extensively uses `innerHTML` to inject content generated from API responses and user input. Although some form of "inline markdown" formatting is applied, this is a dangerous pattern that permits script injection if an attacker can manipulate the response from the backend or spoof API interactions.
**Fix:** Replace all `innerHTML` assignments with `textContent` or use DOM creation methods (e.g., `document.createElement`, `node.appendChild`) to build UI components safely. If HTML rendering is required, use a trusted sanitization library like DOMPurify.

### CR-02: CORS Misconfiguration
**File:** `src/ipsakti/core/api.py:44`
**Issue:** The FastAPI application enables `CORSMiddleware` with `allow_origins=["*"]` and `allow_credentials=True`. This effectively disables CORS protections, allowing any malicious website to make authenticated requests to the API on behalf of the user, potentially exposing sensitive legal consultations.
**Fix:** Restrict `allow_origins` to specific, trusted domains. Remove `allow_credentials=True` unless it is strictly required for the authentication mechanism, and only if origins are restricted.

## Warnings

### WR-01: Insecure Local API Server Logging
**File:** `scripts/free_api_server.py:230`
**Issue:** The local API server logs requests and potential error details, including raw prompt payloads, to `stderr`. In a production-like or shared development environment, this risks leaking sensitive legal query content into system logs.
**Fix:** Implement structured, redacted logging. Ensure that prompt payloads are either truncated or stripped of personally identifiable or sensitive legal information before logging.

### WR-02: Missing Input Validation on API Payloads
**File:** `src/ipsakti/core/api.py:113`
**Issue:** The `/api/classify` endpoint receives a `ClassifyRequest` object, but the internal handler processes the dictionary from `model_dump()` without further sanitization of specific string fields, potentially leading to downstream logic vulnerabilities or injection if the classifier is misused.
**Fix:** Validate the structure and content of string fields in the payload before passing it to the specialist handler.

### WR-03: Broken Test Collection
**File:** All `tests/` directories
**Issue:** The test suite fails to collect due to "import file mismatch" errors caused by cached `.pyc` files or duplicate module names. This prevents reliable verification of the codebase.
**Fix:** Clear `__pycache__` directories and ensure test files use unique naming across the repository.

## Info

### IN-01: Unpinned Dependencies
**File:** `requirements.txt`
**Issue:** Requirements are not explicitly pinned (e.g., `fastapi>=0.x.x` vs `fastapi==0.x.x`). This introduces risks of environment drift and potential supply-chain attacks.
**Fix:** Use a lockfile (`requirements.txt` with specific versions or `poetry.lock`) to pin all dependencies.

### IN-02: TODOs in Codebase
**File:** `frontend/js/app.js`
**Issue:** Several areas contain implied TODO logic or placeholders in UI rendering that should be explicitly tracked.
**Fix:** Use explicit `// TODO:` tags to track necessary refactoring or feature completion.

---
_Reviewed: 2026-12-11T19:15:00Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
