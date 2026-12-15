# IP-SAKTI Sahayak — Deep-Dive Audit Report

Date: 2026-12-15 · Scope: backend, frontend, security, UI/UX, tests, live smoke test

## Verdict

Solid, well-engineered project overall: clean multi-agent architecture, defensive
backend (Pydantic validation, citation allow-lists, structured error contracts),
carefully escaped frontend, genuinely responsive UI, and an 837-test suite.
**1 critical functional bug found and fixed**, plus 1 critical secret-hygiene
issue that needs action from you.

---

## CRITICAL — found & fixed

### 1. 13 API endpoints silently dead (route shadowing)
`src/ipsakti/integration/adapters.py::_attach_frontend` registered
`/api/classify/questions`, `/api/gis/data`, `/api/knowledge-graph`, `/api/forms`,
`/api/patent-screener`, `/api/regimes/compare`, `/api/escalate`,
`/api/audit-trail` and all 6 `/api/bhashini/*` routes **after** the catch-all
static-files mount at `/` (added in `core/api.py` at import). Starlette matches
routes in order, so every one of these returned 404 in the live server —
translation, GIS, forms, screener, comparator, escalation and audit-trail
features were all broken in the browser.
**Fix applied:** after registration, routes are reordered so Mount instances sit
last (stable sort). All 21 failing tests now pass (837 passed), verified live
with curl and in a real browser.

## CRITICAL — needs your action

### 2. Real API keys shipped inside the project archive
`.env` at the repo root contains what appear to be live keys:
EXPLABS_API_KEY, GEMINI_API_KEY, OPENROUTER_API_KEY, OPENAI_API_KEY, and all
four BHASHINI_* credentials. If this zip came from GitHub, the keys were
committed publicly. **Rotate every one of these keys immediately** (Groq/OpenAI/
Gemini/OpenRouter/Bhashini dashboards), then keep `.env` out of any archive you
share (`.gitignore` already lists it — the file just shouldn't travel in zips).

## Verified-good (against REVIEW.md's older claims)

- **XSS (old CR-01): remediated.** `formatInlineMarkdown()` escapes *before*
  markdown conversion; user messages render via `textContent`; live injection
  test (`<img onerror>` + `<script>`) rendered inert and fired no alert.
- **CORS (old CR-02): remediated.** Origins restricted to localhost:8000/5500,
  `allow_credentials=False`, methods limited to GET/POST.
- **free_api_server logging (old WR-01): addressed** — bearer tokens redacted;
  it also binds to 127.0.0.1 only.
- Citation URLs are validated (`https://` + authoritative-domain allow-list in
  `core/safety.py`; scheme check in `integration/contracts.py`) — so the
  frontend's `href="${esc(url)}"` cannot become a `javascript:` vector.

## Minor findings (low priority)

1. **Error detail leak:** `core/api.py` returns `Internal processing failure:
   {exc}` to clients. Log the traceback server-side; return a generic message.
2. **Audit trail is memory-only** (`_AUDIT_LOGS` list, capped at 1000, lost on
   restart) while the UI claims a "36-month tamper-evident log". Persist to
   SQLite or soften the copy.
3. **`/api/escalate`** bounds lengths but never validates `user_email` format.
4. **Unpinned dependencies** (`>=` in requirements/pyproject) — pin ranges or
   use a lock file for reproducible builds.
5. **No rate limiting** on `/api/query` & LLM-backed endpoints — fine for a
   demo; add slowapi/limiter before any public deployment.
6. Saved cases and the classifier i18n cache use localStorage unencrypted —
   acceptable, but note DPDP posture in the UI copy.
7. `docs/` mixes specs, member notes and a Research.pptx (~binary) in-repo.

## Tests & live verification performed

- Full suite: **837 passed, 1 skipped** (after the route-order fix; 21 failed
  before).
- Live uvicorn boot + curl: `/api/health`, `/` , `/api/query` (real answer with
  Section 3(p) citations), `/api/classify` (Classical verdict), all previously
  dead endpoints now 200; validation errors correctly 400 with
  VALIDATION_ERROR body.
- Real-browser walk (headless Chrome): chat query end-to-end, all 8 nav views,
  classifier questionnaire (6 questions / 15 options rendered), audit trail
  table rendering. Zero JS console errors, zero 4xx/5xx network failures.
- Layout: no horizontal overflow at 390px; sidebar converts to a top-nav under
  768px; info panel becomes a drawer under 1024px.
