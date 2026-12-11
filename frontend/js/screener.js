/* screener.js — Patents Act §3(p) & TKDL Pre-Screener.
   Evaluates patentability risks under Patents Act §3(p), §3(e), §10(4)(d),
   TKDL prior-art overlap, and Biological Diversity Act ABS obligations.
*/
"use strict";

const Screener = (() => {
  let initialized = false;
  let lastResult = null;
  let lastPayload = null;

  const el = (id) => document.getElementById(id);

  function esc(text) {
    const div = document.createElement("div");
    div.textContent = text == null ? "" : String(text);
    return div.innerHTML;
  }

  async function callScreenerApi(payload) {
    if (typeof API !== "undefined" && typeof API.patentScreener === "function") {
      return API.patentScreener(payload);
    }
    const resp = await fetch("/api/patent-screener", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    let body = null;
    try {
      body = await resp.json();
    } catch (_) {
      /* non-JSON */
    }
    if (!resp.ok) {
      throw new Error((body && (body.message || body.error)) || `HTTP ${resp.status}`);
    }
    return body;
  }

  function normalizeRiskLevel(raw) {
    const upper = String(raw || "MEDIUM").trim().toUpperCase();
    if (upper.includes("HIGH")) return "HIGH";
    if (upper.includes("LOW")) return "LOW";
    return "MEDIUM";
  }

  function formatBoolOrStatus(val) {
    if (typeof val === "boolean") return val ? "Triggered" : "Not Triggered";
    if (val == null || val === "") return "Assessment Pending";
    return String(val);
  }

  function renderCitations(citations) {
    if (!Array.isArray(citations) || !citations.length) return "";
    const items = citations.map((c, idx) => {
      if (typeof c === "string") {
        return `<div class="cite-item"><span class="cite-num">${idx + 1}</span><div class="cite-main"><div class="cite-name">${esc(c)}</div></div></div>`;
      }
      const name = c.source_name || c.title || c.source || "Authoritative Source";
      const sec = c.section || c.citation || "";
      const stype = c.source_type || c.jurisdiction || "";
      const url = c.url ? String(c.url) : "";
      return `
        <div class="cite-item">
          <span class="cite-num">${idx + 1}</span>
          <div class="cite-main">
            <div class="cite-name">${esc(name)}</div>
            ${sec || stype ? `<div class="cite-meta">${sec ? esc(sec) : ""}${sec && stype ? '<span class="sep">|</span>' : ""}${stype ? esc(stype) : ""}</div>` : ""}
            ${url ? `<a class="cite-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url.replace(/^https?:\/\//, "").slice(0, 60))}${url.length > 67 ? "…" : ""} <svg class="icon" aria-hidden="true"><use href="#i-ext"/></svg></a>` : ""}
          </div>
        </div>
      `;
    }).join("");

    return `
      <div class="screener-section">
        <h4><svg class="icon icon-sm" aria-hidden="true"><use href="#i-file"/></svg><span>Statutory &amp; Case Law Citations</span></h4>
        <div class="cite-list">${items}</div>
      </div>
    `;
  }

  function exportReport() {
    if (!lastResult) return;

    if (typeof window.exportComplianceDossier === "function") {
      const risk = normalizeRiskLevel(lastResult.risk_level || lastResult.risk || lastResult.patent_risk);
      const bars = Array.isArray(lastResult.statutory_bars) ? lastResult.statutory_bars : [];
      const steps = Array.isArray(lastResult.actionable_steps) ? lastResult.actionable_steps : [];
      const tkdlRisk = lastResult.tkdl_overlap_risk || lastResult.tkdl_overlap || lastResult.tkdl_alert || "Verify on tkdl.res.in";
      const nbaNote = lastResult.nba_abs_explanation || lastResult.nba_abs_alert || lastResult.abs_alert || "";
      const summaryLines = [
        `Ingredients: ${(lastPayload && lastPayload.ingredients) || "N/A"}`,
        `Classical Reference: ${(lastPayload && lastPayload.classical_reference) || "N/A"}`,
        `Extraction Method: ${(lastPayload && lastPayload.extraction_method) || "N/A"}`,
        `Biological Origin: ${(lastPayload && lastPayload.biological_origin) || "N/A"}`,
        `Overall Patentability Risk: ${risk}`,
        `Section 3(p) Status: ${formatBoolOrStatus(lastResult.section_3p_triggered ?? lastResult.section_3p_status)}`,
        `TKDL Overlap Risk: ${tkdlRisk}`,
        `Recommended Route: ${lastResult.recommended_route || "N/A"}`,
        nbaNote ? `NBA / ABS Compliance: ${nbaNote}` : null,
        bars.length ? `Statutory Bars: ${bars.map((b) => typeof b === "string" ? b : `${b.section || ""}: ${b.reason || b.title || ""}`).join(" | ")}` : null,
        steps.length ? `Actionable Steps: ${steps.join(" | ")}` : null,
      ].filter(Boolean);

      const normalizedCitations = (Array.isArray(lastResult.citations) ? lastResult.citations : []).map((c) => ({
        source_name: c.source_name || c.title || "Authoritative Source",
        section: c.section || c.citation || "",
        source_type: c.source_type || "Statutory / Case Law",
        url: c.url || "",
      }));

      window.exportComplianceDossier({
        title: `§3(p) Pre-Screen Report (${risk} Risk) — ${(lastPayload && lastPayload.ingredients) || "Ayurvedic Formulation"}`,
        jurisdiction: "India",
        formulationClass: lastResult.section_3p_triggered ? "Classical" : "Proprietary",
        confidence: risk,
        summary: summaryLines.join("\n"),
        regimes: [lastResult.recommended_route || "Patents Act 1970 (§3(p))", lastResult.nba_abs_required ? "Biological Diversity Act 2023 (NBA)" : null].filter(Boolean),
        tkdlPointer: `TKDL Prior-Art Risk: ${tkdlRisk} (tkdl.res.in)`,
        citations: normalizedCitations,
      });
      return;
    }

    const risk = normalizeRiskLevel(lastResult.risk_level || lastResult.risk || lastResult.patent_risk);
    const bars = Array.isArray(lastResult.statutory_bars) ? lastResult.statutory_bars : [];
    const steps = Array.isArray(lastResult.actionable_steps) ? lastResult.actionable_steps : [];
    const lines = [
      "# IP-SAKTI Sahayak — §3(p) Patentability Pre-Screen Report",
      `Generated: ${new Date().toISOString()}`,
      "",
      "## Input Summary",
      `- Ingredients: ${(lastPayload && lastPayload.ingredients) || ""}`,
      `- Classical Text Reference: ${(lastPayload && lastPayload.classical_reference) || ""}`,
      `- Extraction Method: ${(lastPayload && lastPayload.extraction_method) || ""}`,
      `- Biological Origin: ${(lastPayload && lastPayload.biological_origin) || ""}`,
      `- Claimed Novelty: ${(lastPayload && lastPayload.novelty_claim) || "None provided"}`,
      "",
      "## Screening Assessment",
      `- Overall Patentability Risk: ${risk}`,
      `- Section 3(p) Status: ${formatBoolOrStatus(lastResult.section_3p_triggered ?? lastResult.section_3p_status)}`,
      `- TKDL Overlap Alert: ${lastResult.tkdl_overlap || lastResult.tkdl_alert || "Verify on tkdl.res.in"}`,
      `- Recommended IP / Regulatory Route: ${lastResult.recommended_route || "Consult IP Facilitator"}`,
      `- NBA / ABS Alert: ${lastResult.nba_abs_alert || lastResult.abs_alert || "Check BDA 2023 applicability"}`,
      "",
      "## Applicable Statutory Bars",
      ...(bars.length ? bars.map((b) => `- ${typeof b === "string" ? b : (b.section || b.title || JSON.stringify(b))}`) : ["- None flagged"]),
      "",
      "## Actionable Next Steps",
      ...(steps.length ? steps.map((s, i) => `${i + 1}. ${s}`) : ["1. Verify prior art and consult AIIA-ICAINE IP Facilitator."]),
      "",
      "_General legal information only — not formal legal advice._",
    ];

    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `IP_SAKTI_3p_PreScreen_${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function renderResult(data) {
    const box = el("screenerResult");
    if (!box) return;
    lastResult = data;

    const risk = normalizeRiskLevel(data.risk_level || data.risk || data.patent_risk);
    const riskSummary = data.summary || data.verdict || data.rationale || "";

    const s3pRaw = data.section_3p_triggered !== undefined
      ? data.section_3p_triggered
      : (data.section_3p_status !== undefined ? data.section_3p_status : data.triggers_3p);
    const s3pTriggered = s3pRaw === true || String(s3pRaw).toLowerCase() === "triggered" || String(s3pRaw).toLowerCase() === "yes";
    const s3pDetail = data.section_3p_detail || data.section_3p_note || (s3pTriggered
      ? "Patents Act §3(p) Traditional Knowledge bar is triggered or at high risk of objection."
      : "No direct §3(p) aggregation bar triggered based on stated novelty; verify novelty/synergy under §3(e) & §2(1)(j).");

    const tkdlRaw = data.tkdl_overlap_risk || data.tkdl_overlap || data.tkdl_alert || data.tkdl_status || "";
    const tkdlAlert = tkdlRaw
      ? (["HIGH", "MEDIUM", "LOW"].includes(String(tkdlRaw).toUpperCase())
          ? `TKDL Prior-Art Overlap Risk: ${String(tkdlRaw).toUpperCase()} — Examiners cross-check CSIR-Ministry of Ayush TKDL (tkdl.res.in) prior to grant.`
          : tkdlRaw)
      : "TKDL prior-art screening is mandatory for AYUSH patent applications (tkdl.res.in pointer).";
    const route = data.recommended_route || data.recommended_ip_route || "Proprietary / Synergistic Patent + Trademark";
    const routeList = Array.isArray(route) ? route : [route];
    const bars = Array.isArray(data.statutory_bars) ? data.statutory_bars : (Array.isArray(data.bars) ? data.bars : []);
    const nbaAlert = data.nba_abs_explanation || data.nba_abs_alert || data.abs_alert || data.nba_alert ||
      (data.nba_abs_required === true
        ? "Indian biological resource detected: Patents Act §10(4)(d) origin disclosure and NBA Form III approval before grant are mandatory."
        : data.nba_abs_required === false
        ? "Non-Indian / synthetic biological origin: NBA ABS Form III is not triggered unless Indian biological material is accessed."
        : "");
    const steps = Array.isArray(data.actionable_steps) ? data.actionable_steps : (Array.isArray(data.next_steps) ? data.next_steps : []);
    const citations = Array.isArray(data.citations) ? data.citations : (Array.isArray(data.sources) ? data.sources : []);

    box.innerHTML = `
      <div class="screener-report animate-fade">
        <div class="screener-report-head">
          <div>
            <span class="screener-kicker">§3(p) Patentability Assessment</span>
            <h3>Pre-Screen Verdict</h3>
          </div>
          <span class="risk-badge risk-${risk}">Risk: ${risk}</span>
        </div>

        ${riskSummary ? `<p class="screener-summary">${esc(riskSummary)}</p>` : ""}

        <div class="screener-metrics-grid">
          <div class="screener-metric ${s3pTriggered ? "metric-warn" : "metric-ok"}">
            <span class="metric-label">Section 3(p) Trigger</span>
            <strong class="metric-value">${esc(formatBoolOrStatus(s3pRaw))}</strong>
            <span class="metric-sub">${esc(s3pDetail)}</span>
          </div>

          <div class="screener-metric metric-info">
            <span class="metric-label">Recommended IP / Regulatory Route</span>
            <div class="route-pills">
              ${routeList.map((r) => `<span class="badge badge-primary">${esc(r)}</span>`).join("")}
            </div>
          </div>
        </div>

        <div class="screener-alerts">
          <div class="screener-alert alert-tkdl">
            <svg class="icon icon-sm" aria-hidden="true"><use href="#i-alert"/></svg>
            <div>
              <strong>TKDL Prior-Art Overlap Alert</strong>
              <p>${esc(typeof tkdlAlert === "object" ? (tkdlAlert.message || tkdlAlert.note || JSON.stringify(tkdlAlert)) : tkdlAlert)}</p>
            </div>
          </div>

          ${nbaAlert ? `
            <div class="screener-alert alert-abs">
              <svg class="icon icon-sm" aria-hidden="true"><use href="#i-leaf"/></svg>
              <div>
                <strong>NBA / Biological Diversity Act ABS Alert</strong>
                <p>${esc(typeof nbaAlert === "object" ? (nbaAlert.message || nbaAlert.note || JSON.stringify(nbaAlert)) : nbaAlert)}</p>
              </div>
            </div>
          ` : ""}
        </div>

        ${bars.length ? `
          <div class="screener-section">
            <h4><svg class="icon icon-sm" aria-hidden="true"><use href="#i-scale"/></svg><span>Applicable Statutory Bars</span></h4>
            <ul class="screener-bars-list">
              ${bars.map((b) => {
                if (typeof b === "string") return `<li>${esc(b)}</li>`;
                const title = b.section || b.statute || b.title || "";
                const desc = b.reason || b.description || b.detail || "";
                return `<li><strong>${esc(title)}</strong>${desc ? ` — ${esc(desc)}` : ""}</li>`;
              }).join("")}
            </ul>
          </div>
        ` : ""}

        ${steps.length ? `
          <div class="screener-section">
            <h4><svg class="icon icon-sm" aria-hidden="true"><use href="#i-check"/></svg><span>Actionable Next Steps</span></h4>
            <ol class="screener-steps">
              ${steps.map((s) => `<li>${esc(s)}</li>`).join("")}
            </ol>
          </div>
        ` : ""}

        ${renderCitations(citations)}

        <div class="screener-footer-actions">
          <button type="button" class="btn-primary btn-small" id="scrExportReportBtn" aria-label="Export Pre-Screen Report">
            <svg class="icon icon-sm" aria-hidden="true"><use href="#i-download"/></svg><span>Export Pre-Screen Report</span>
          </button>
          ${typeof EscalationModal !== "undefined" ? `
            <button type="button" class="btn-ghost btn-small btn-escalate" id="scrEscalateBtn" aria-label="Escalate to AIIA-ICAINE Facilitator">
              Escalate to AIIA-ICAINE Facilitator
            </button>
          ` : ""}
        </div>
      </div>
    `;

    const exportBtn = el("scrExportReportBtn");
    if (exportBtn) exportBtn.addEventListener("click", exportReport);

    const escBtn = el("scrEscalateBtn");
    if (escBtn && typeof EscalationModal !== "undefined") {
      escBtn.addEventListener("click", () => {
        EscalationModal.open({
          query: `§3(p) Pre-Screen (${risk} risk): ${(lastPayload && lastPayload.ingredients) || ""}`,
          jurisdiction: "India",
          formulationClass: s3pTriggered ? "Classical" : "Proprietary",
        });
      });
    }
  }

  function renderEmpty() {
    const box = el("screenerResult");
    if (!box) return;
    lastResult = null;
    lastPayload = null;
    box.innerHTML = `
      <div class="screener-empty">
        <svg class="icon icon-xl" aria-hidden="true"><use href="#i-shield-check"/></svg>
        <h3>Ready to Screen</h3>
        <p class="muted">Enter your formulation ingredients, classical reference status, extraction process, and novelty claim to assess §3(p) risk, TKDL overlap, and NBA ABS duties.</p>
      </div>
    `;
  }

  function initForm() {
    if (initialized) return;
    const form = el("screenerForm");
    if (!form) return;
    initialized = true;

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const ingredientsRaw = (el("scrIngredients")?.value || "").trim();
      if (!ingredientsRaw) {
        el("scrIngredients")?.focus();
        return;
      }

      const classicalRef = el("scrClassicalRef")?.value || "unsure";
      const extraction = el("scrExtraction")?.value || "traditional_decoction";
      const novelty = (el("scrNovelty")?.value || "").trim();
      const bioOrigin = el("scrBioOrigin")?.value || "India";

      const payload = {
        ingredients: ingredientsRaw,
        ingredients_list: ingredientsRaw.split(/[,\n;]+/).map((s) => s.trim()).filter(Boolean),
        classical_reference: classicalRef,
        extraction_method: extraction,
        novelty_claim: novelty,
        biological_origin: bioOrigin,
        sourced_from_india: bioOrigin === "India",
        bio_origin_india: bioOrigin === "India",
      };
      lastPayload = payload;

      const submitBtn = el("scrSubmitBtn");
      const resultBox = el("screenerResult");
      const origSubmitHtml = submitBtn ? submitBtn.innerHTML : "";
      if (submitBtn) {
        const width = submitBtn.getBoundingClientRect().width;
        if (width > 0) submitBtn.style.minWidth = `${Math.ceil(width)}px`;
        submitBtn.disabled = true;
        submitBtn.setAttribute("aria-busy", "true");
        submitBtn.innerHTML = `<svg class="icon icon-sm" aria-hidden="true"><use href="#i-clock"/></svg><span>Screening…</span>`;
      }
      if (resultBox) {
        resultBox.innerHTML = `<p class="muted" role="status" aria-live="polite"><span class="typing" aria-hidden="true"><i></i><i></i><i></i></span> Evaluating §3(p), TKDL overlap &amp; NBA ABS rules…</p>`;
      }

      try {
        const data = await callScreenerApi(payload);
        renderResult(data);
      } catch (err) {
        if (resultBox) {
          resultBox.innerHTML = `
            <div class="error-banner" role="alert">
              <svg class="icon" aria-hidden="true"><use href="#i-alert"/></svg>
              <span>Could not complete §3(p) pre-screen: ${esc(err.message)}</span>
            </div>
          `;
        }
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.removeAttribute("aria-busy");
          submitBtn.innerHTML = origSubmitHtml || "Run §3(p) Pre-Screen";
          submitBtn.style.minWidth = "";
        }
      }
    });

    const resetBtn = el("scrResetBtn");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        form.reset();
        renderEmpty();
      });
    }
  }

  function show() {
    initForm();
  }

  return { show };
})();
