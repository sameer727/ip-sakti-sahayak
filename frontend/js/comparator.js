/* comparator.js — Ayurveda IP & Regulatory Regime Comparator.
   Fetches GET /api/regimes/compare and renders side-by-side matrices for
   Indian Product Tracks and International Filing Routes.
*/
"use strict";

const Comparator = (() => {
  let compareData = null;
  let activeTrack = "indian";
  let initialized = false;

  const el = (id) => document.getElementById(id);

  function esc(text) {
    const div = document.createElement("div");
    div.textContent = text == null ? "" : String(text);
    return div.innerHTML;
  }

  async function loadData() {
    if (compareData) return compareData;
    try {
      if (typeof API !== "undefined" && typeof API.regimesCompare === "function") {
        compareData = await API.regimesCompare();
      } else {
        const resp = await fetch("/api/regimes/compare");
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        compareData = await resp.json();
      }
      return compareData;
    } catch (err) {
      console.error("Regime comparator load error:", err);
      return null;
    }
  }

  function resolveTrackList(data, track) {
    if (!data) return [];
    if (track === "indian") {
      return (
        data.indian_tracks ||
        data.indian ||
        data.product_tracks ||
        (data.tracks && (data.tracks.indian || data.tracks.indian_tracks)) ||
        (Array.isArray(data.regimes)
          ? data.regimes.filter((r) => String(r.track || r.jurisdiction || "").toLowerCase().includes("india"))
          : [])
      );
    }
    return (
      data.international_routes ||
      data.international ||
      data.intl_routes ||
      (data.tracks && (data.tracks.international || data.tracks.international_routes)) ||
      (Array.isArray(data.regimes)
        ? data.regimes.filter((r) => String(r.track || r.jurisdiction || "").toLowerCase().includes("inter"))
        : [])
    );
  }

  function renderItems(items) {
    const container = el("compareTableContainer");
    if (!container) return;

    if (!Array.isArray(items) || !items.length) {
      container.innerHTML = `<div class="card"><p class="muted">No comparison entries available for this track.</p></div>`;
      return;
    }

    // Build unified comparison rows from standard fields + any custom attributes
    const standardDimensions = [
      { key: "governing_law", alt: ["legal_basis", "statute", "law"], label: "Governing Law / Treaty" },
      { key: "authority", alt: ["admin_body", "regulator", "office"], label: "Authority / Office" },
      { key: "ip_protection", alt: ["patentability_3p", "scope", "ip_eligibility", "protection_scope", "ip_route"], label: "IP Eligibility / Scope" },
      { key: "evidence_required", alt: ["clinical_safety_data", "filing_requirement", "clinical_data", "requirements", "prerequisites"], label: "Clinical / Filing Requirements" },
      { key: "timeline", alt: ["statutory_timeline", "duration"], label: "Typical Timeline" },
      { key: "cost_range", alt: ["typical_fee", "govt_fee", "fees", "fee_summary"], label: "Government Fee Range" },
      { key: "abs_tk_duty", alt: ["abs_trigger", "key_rule", "abs_compliance", "tk_disclosure", "bda_duty"], label: "ABS / Key Rule" },
      { key: "limitations", alt: ["key_bars", "exclusions", "restrictions"], label: "Key Bars / Limitations" },
    ];

    function pickField(item, dim) {
      if (item[dim.key] != null && item[dim.key] !== "") return item[dim.key];
      for (const a of dim.alt) {
        if (item[a] != null && item[a] !== "") return item[a];
      }
      return "—";
    }

    const activeDims = standardDimensions.filter((dim) =>
      items.some((item) => pickField(item, dim) !== "—")
    );

    const cardsHtml = `
      <div class="compare-cards-grid">
        ${items.map((item) => {
          const title = item.name || item.title || item.track_name || item.route || "Regime";
          const badge = item.highlight_badge || item.badge || item.tag || item.category || "";
          const badgeTone = item.highlight_tone || (String(badge).toLowerCase().includes("bar") || String(badge).toLowerCase().includes("strict") ? "warn" : "success");
          const summary = item.summary || item.description || item.best_for || "";
          const highlights = Array.isArray(item.highlights) ? item.highlights : [];
          const portalUrl = item.portal_url || item.url || "";

          return `
            <article class="card compare-card animate-fade">
              <div class="compare-card-top">
                <h3>${esc(title)}</h3>
                ${badge ? `<span class="compare-highlight-badge badge-${badgeTone === "warn" ? "warn" : "success"}">${esc(badge)}</span>` : ""}
              </div>
              ${summary ? `<p class="compare-card-summary">${esc(summary)}</p>` : ""}
              ${highlights.length ? `
                <div class="compare-highlights">
                  ${highlights.map((h) => `<span class="badge badge-info">${esc(h)}</span>`).join("")}
                </div>
              ` : ""}
              <dl class="compare-card-meta">
                ${activeDims.slice(0, 4).map((dim) => {
                  const val = pickField(item, dim);
                  return `<div class="compare-meta-row"><dt>${esc(dim.label)}</dt><dd>${esc(Array.isArray(val) ? val.join("; ") : val)}</dd></div>`;
                }).join("")}
              </dl>
              ${portalUrl ? `
                <div class="compare-card-foot">
                  <a href="${esc(portalUrl)}" target="_blank" rel="noopener noreferrer" class="btn-link">
                    Official Portal <svg class="icon icon-sm"><use href="#i-ext"/></svg>
                  </a>
                </div>
              ` : ""}
            </article>
          `;
        }).join("")}
      </div>
    `;

    const tableHtml = activeDims.length ? `
      <div class="card compare-table-card animate-fade">
        <div class="compare-table-head">
          <h3>Side-by-Side Statutory Matrix</h3>
          <span class="muted">${items.length} ${activeTrack === "indian" ? "Indian product tracks" : "international filing routes"}</span>
        </div>
        <div class="table-scroll compare-table-wrap">
          <table class="compare-table">
            <thead>
              <tr>
                <th>Dimension</th>
                ${items.map((item) => {
                  const title = item.name || item.title || item.track_name || item.route || "Regime";
                  const badge = item.highlight_badge || item.badge || item.tag || "";
                  return `
                    <th>
                      <div class="compare-th-title">${esc(title)}</div>
                      ${badge ? `<span class="badge badge-primary">${esc(badge)}</span>` : ""}
                    </th>
                  `;
                }).join("")}
              </tr>
            </thead>
            <tbody>
              ${activeDims.map((dim) => `
                <tr>
                  <th scope="row">${esc(dim.label)}</th>
                  ${items.map((item) => {
                    const val = pickField(item, dim);
                    const formatted = Array.isArray(val) ? val.join("; ") : val;
                    return `<td>${esc(formatted)}</td>`;
                  }).join("")}
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    ` : "";

    container.innerHTML = `${cardsHtml}${tableHtml}`;
  }

  function render() {
    if (!compareData) return;
    const items = resolveTrackList(compareData, activeTrack);
    renderItems(items);
  }

  function initTabs() {
    if (initialized) return;
    const tabsContainer = el("compareTrackTabs");
    if (!tabsContainer) return;
    initialized = true;

    tabsContainer.addEventListener("click", (e) => {
      const btn = e.target.closest(".compare-tab-btn");
      if (!btn) return;
      activeTrack = btn.dataset.track || "indian";
      tabsContainer.querySelectorAll(".compare-tab-btn").forEach((b) => {
        const isActive = b === btn;
        b.classList.toggle("active", isActive);
        b.setAttribute("aria-selected", isActive ? "true" : "false");
      });
      render();
    });
  }

  async function show() {
    initTabs();
    const container = el("compareTableContainer");
    if (container && !compareData) {
      container.innerHTML = `<p class="muted"><span class="typing"><i></i><i></i><i></i></span> Loading statutory regime matrix…</p>`;
    }
    const data = await loadData();
    if (!data) {
      if (container) {
        container.innerHTML = `<div class="error-banner"><svg class="icon"><use href="#i-alert"/></svg><span>Unable to load regime comparison matrix from /api/regimes/compare.</span></div>`;
      }
      return;
    }
    render();
  }

  return { show };
})();
