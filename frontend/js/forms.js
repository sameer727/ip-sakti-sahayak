/* forms.js — Statutory Forms, Bundle Fee Calculator & Document Readiness Hub.
   Facilitates moving from a legal inquiry to the right statutory form, fee
   estimate, document checklist, and official filing portal.
*/
"use strict";

const FormsHub = (() => {
  const CHECKLIST_STORAGE_KEY = "ipsakti_forms_check_v1";

  let formsData = null;
  let activeFilter = "all";
  let applicantType = "natural_person_startup";
  let selectedFormIds = new Set();
  let activeBundleId = null;
  let checklistState = {};
  let controlsInitialized = false;

  const el = (id) => document.getElementById(id);

  function esc(text) {
    const div = document.createElement("div");
    div.textContent = text == null ? "" : String(text);
    return div.innerHTML;
  }

  function loadChecklistState() {
    try {
      const raw = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") checklistState = parsed;
      }
    } catch (_) {
      checklistState = {};
    }
  }

  function saveChecklistState() {
    try {
      localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(checklistState));
    } catch (_) {
      /* storage quota / disabled */
    }
  }

  async function loadData() {
    if (formsData) return formsData;
    try {
      const resp = await fetch("/api/forms");
      if (!resp.ok) throw new Error("Failed to load forms");
      formsData = await resp.json();
      return formsData;
    } catch (err) {
      console.error("Forms load error:", err);
      return null;
    }
  }

  function getBundles() {
    if (!formsData) return [];
    const raw = formsData.bundles;
    if (Array.isArray(raw) && raw.length) {
      return raw.map((b, idx) => ({
        id: b.id || `bundle-${idx}`,
        name: b.name || b.title || `Bundle ${idx + 1}`,
        description: b.description || b.summary || "",
        form_ids: Array.isArray(b.form_ids) ? b.form_ids : (Array.isArray(b.forms) ? b.forms : []),
      }));
    }
    if (raw && typeof raw === "object") {
      return Object.entries(raw).map(([key, b]) => ({
        id: (b && b.id) || key,
        name: (b && (b.name || b.title)) || key,
        description: (b && (b.description || b.summary)) || "",
        form_ids: (b && (b.form_ids || b.forms)) || [],
      }));
    }
    // Fallback presets derived from known statutory form IDs
    const available = new Set((formsData.forms || []).map((f) => f.id));
    const defaults = [
      {
        id: "india-patent-abs",
        name: "India Patent + NBA IPR",
        description: "Patent filing, expedited exam & NBA Form III approval",
        form_ids: ["FORM-PAT-01", "FORM-PAT-18", "FORM-NBA-03"].filter((id) => available.has(id)),
      },
      {
        id: "ayurveda-aahar-launch",
        name: "Ayurveda-Aahar Launch",
        description: "FSSAI KoB 102 licence + Trademark registration",
        form_ids: ["FORM-FSSAI-102", "FORM-TM-A"].filter((id) => available.has(id)),
      },
      {
        id: "global-export-ip",
        name: "Global Export IP (PCT + Madrid)",
        description: "Indian priority + international patent & trademark routes",
        form_ids: ["FORM-PAT-01", "FORM-WIPO-PCT", "FORM-TM-A", "FORM-WIPO-MM2"].filter((id) => available.has(id)),
      },
    ];
    return defaults.filter((b) => b.form_ids.length > 0);
  }

  function parseNumericFromText(text) {
    if (!text) return { inr: 0, chf: 0, note: "" };
    const s = String(text);
    let inr = 0;
    let chf = 0;
    let note = "";

    const inrMatch = s.match(/(?:₹|INR|\?)\s*([\d,]+(?:\.\d+)?)/i);
    if (inrMatch) {
      inr = Number(inrMatch[1].replace(/,/g, "")) || 0;
    }
    const chfMatch = s.match(/([\d,]+(?:\.\d+)?)\s*CHF/i);
    if (chfMatch) {
      chf = Number(chfMatch[1].replace(/,/g, "")) || 0;
      note = s;
    }
    return { inr, chf, note };
  }

  function extractFormFee(form, category) {
    const nf = form.numeric_fees;
    let inr = 0;
    let chf = 0;
    const notes = [];

    if (nf && typeof nf === "object") {
      // Shape 1: { natural_person_startup: 1600, small_entity: 4000, others_large_entity: 8000 }
      // Shape 2: { natural_person_startup: { inr: 1600, chf: 0, note: "..." }, ... }
      // Shape 3: { all_applicants: 5000, chf: 1330, chf_note: "..." }
      const entry =
        nf[category] !== undefined
          ? nf[category]
          : nf.all_applicants !== undefined
          ? nf.all_applicants
          : nf.inr !== undefined
          ? nf
          : null;

      if (typeof entry === "number") {
        inr = entry;
      } else if (entry && typeof entry === "object") {
        inr = Number(entry.inr ?? entry.amount_inr ?? entry.fee_inr ?? 0) || 0;
        chf = Number(entry.chf ?? entry.amount_chf ?? entry.fee_chf ?? 0) || 0;
        if (entry.note) notes.push(String(entry.note));
      }

      if (!chf && nf.chf !== undefined) {
        if (typeof nf.chf === "number") {
          chf = nf.chf;
        } else if (nf.chf && typeof nf.chf === "object") {
          chf = Number(nf.chf[category] ?? nf.chf.all_applicants ?? nf.chf.base ?? 0) || 0;
        }
      }
      if (nf.chf_note) notes.push(String(nf.chf_note));
      if (nf.note) notes.push(String(nf.note));
    }

    // Scan form.fees for CHF fees/notes (e.g. WIPO PCT / Madrid) and fallback INR if numeric_fees missed it
    if (form.fees) {
      if (typeof form.fees === "object") {
        if (inr === 0) {
          const feeText =
            form.fees[category] ||
            form.fees.all_applicants ||
            form.fees.application_fee ||
            form.fees.annual_licence_fee ||
            form.fees.transmittal_fee_roin ||
            Object.values(form.fees)[0];
          const parsed = parseNumericFromText(feeText);
          inr = parsed.inr;
          if (parsed.chf > 0 && chf === 0) {
            chf = parsed.chf;
            if (parsed.note) notes.push(`${form.code}: ${parsed.note}`);
          }
        }
        Object.entries(form.fees).forEach(([k, v]) => {
          if (/chf/i.test(String(v))) {
            const extra = parseNumericFromText(v);
            if (extra.chf > 0) {
              if (chf === 0) chf = extra.chf;
              const noteLine = `${form.code}: ${v}`;
              if (!notes.includes(noteLine)) notes.push(noteLine);
            }
          }
        });
      } else if (inr === 0 && chf === 0) {
        const parsed = parseNumericFromText(form.fees);
        inr = parsed.inr;
        chf = parsed.chf;
        if (parsed.note) notes.push(`${form.code}: ${parsed.note}`);
      }
    }

    return { inr, chf, notes };
  }

  function formatINR(amount) {
    return `₹${Number(amount || 0).toLocaleString("en-IN")}`;
  }

  function formatDisplayFee(form, category) {
    if (!form.fees) return "Refer to portal";
    let raw = "";
    if (typeof form.fees === "object") {
      raw =
        form.fees[category] ||
        form.fees.all_applicants ||
        form.fees.application_fee ||
        form.fees.annual_licence_fee ||
        Object.values(form.fees)[0] ||
        "";
    } else {
      raw = String(form.fees);
    }
    // Clean legacy encoding '?' -> '₹' if present
    return raw.replace(/(^|\s)\?(?=\d)/g, "$1₹");
  }

  function getCategoryLabel(cat) {
    if (cat === "natural_person_startup") return "Startup / MSME";
    if (cat === "small_entity") return "Small Entity";
    return "Large Entity";
  }

  function renderBundleCalculator() {
    const container = el("formsBundleCalc");
    if (!container || !formsData) return;

    const allForms = formsData.forms || [];
    const bundles = getBundles();
    const selectedForms = allForms.filter((f) => selectedFormIds.has(f.id));

    let totalInr = 0;
    let totalChf = 0;
    const chfNotes = [];

    selectedForms.forEach((f) => {
      const fee = extractFormFee(f, applicantType);
      totalInr += fee.inr;
      totalChf += fee.chf;
      fee.notes.forEach((n) => {
        if (n && !chfNotes.includes(n)) chfNotes.push(n);
      });
    });

    // Aggregate document readiness checklist for selected forms
    const checklistItems = [];
    selectedForms.forEach((f) => {
      const docs = Array.isArray(f.documents_checklist) && f.documents_checklist.length
        ? f.documents_checklist
        : (f.ayurveda_specific_requirements || []);
      docs.forEach((doc, idx) => {
        const label = typeof doc === "string" ? doc : (doc.label || doc.title || doc.name || "");
        if (!label) return;
        const key = `${f.id}::${idx}`;
        checklistItems.push({
          key,
          formCode: f.code,
          label,
          checked: Boolean(checklistState[key]),
        });
      });
    });

    const completedCount = checklistItems.filter((i) => i.checked).length;
    const totalDocs = checklistItems.length;
    const pct = totalDocs > 0 ? Math.round((completedCount / totalDocs) * 100) : 0;

    container.innerHTML = `
      <div class="card bundle-calc-card animate-fade">
        <div class="bundle-calc-header">
          <div>
            <span class="badge badge-primary">Interactive Fee &amp; Readiness Calculator</span>
            <h3>Filing Bundle Estimator &amp; Document Checklist</h3>
          </div>
          <div class="bundle-cat-switch" role="group" aria-label="Applicant category">
            <button type="button" class="seg ${applicantType === "natural_person_startup" ? "active" : ""}" data-cat="natural_person_startup" aria-pressed="${applicantType === "natural_person_startup" ? "true" : "false"}">Startup / MSME</button>
            <button type="button" class="seg ${applicantType === "small_entity" ? "active" : ""}" data-cat="small_entity" aria-pressed="${applicantType === "small_entity" ? "true" : "false"}">Small Entity</button>
            <button type="button" class="seg ${applicantType === "others_large_entity" ? "active" : ""}" data-cat="others_large_entity" aria-pressed="${applicantType === "others_large_entity" ? "true" : "false"}">Large Entity</button>
          </div>
        </div>

        <div class="bundle-presets-row">
          <span class="bundle-row-label">Preset Filing Bundles:</span>
          <div class="bundle-presets">
            ${bundles.map((b) => `
              <button type="button" class="bundle-preset-btn ${activeBundleId === b.id ? "active" : ""}" data-bundle-id="${esc(b.id)}" title="${esc(b.description)}" aria-pressed="${activeBundleId === b.id ? "true" : "false"}">
                ${esc(b.name)}
              </button>
            `).join("")}
            <button type="button" class="btn-ghost btn-small" id="bundleClearBtn" aria-label="Clear selected filing forms">Clear Selection</button>
          </div>
        </div>

        <div class="bundle-calc-body">
          <div class="bundle-summary">
            <div class="fee-total-box">
              <span class="fee-total-label">Total Estimated Government Fee (${esc(getCategoryLabel(applicantType))})</span>
              <div class="fee-total-value">
                ${formatINR(totalInr)}
                ${totalChf > 0 ? `<span class="fee-chf-plus">+ ${totalChf.toLocaleString("en-US")} CHF</span>` : ""}
              </div>
              <div class="fee-total-sub">
                ${selectedForms.length === 0
                  ? "Select a preset bundle above or tick checkboxes on individual form cards below."
                  : `${selectedForms.length} form(s) selected: ${selectedForms.map((f) => esc(f.code)).join(", ")}`}
              </div>
              ${chfNotes.length ? `
                <div class="fee-chf-notes">
                  <strong>CHF &amp; Statutory Notes:</strong> ${chfNotes.map((n) => esc(n)).join(" · ")}
                </div>
              ` : ""}
            </div>
          </div>

          <div class="checklist-box">
            <div class="checklist-head">
              <div>
                <strong>Document Readiness Checklist</strong>
                <span class="checklist-count" aria-live="polite" style="font-variant-numeric: tabular-nums;"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-check"/></svg><span>${completedCount} / ${totalDocs} ready (${pct}%)</span></span>
              </div>
              ${totalDocs > 0 ? `<button type="button" class="btn-ghost btn-small" id="checklistResetBtn" aria-label="Reset document readiness checklist">Reset Checks</button>` : ""}
            </div>
            <div class="checklist-progress"><div class="checklist-progress-fill" style="width:${pct}%"></div></div>
            ${totalDocs === 0
              ? `<p class="muted checklist-empty">Select at least one form or bundle to generate your tailored filing document checklist.</p>`
              : `<ul class="checklist-items">
                  ${checklistItems.map((item) => `
                    <li class="checklist-item ${item.checked ? "checked" : ""}">
                      <label>
                        <input type="checkbox" class="checklist-cb" data-check-key="${esc(item.key)}" aria-label="${esc(item.formCode)}: ${esc(item.label)}" ${item.checked ? "checked" : ""}>
                        <span class="checklist-form-tag">${esc(item.formCode)}</span>
                        <span class="checklist-text">${esc(item.label)}</span>
                      </label>
                    </li>
                  `).join("")}
                </ul>`}
          </div>
        </div>
      </div>
    `;

    // Category buttons inside calculator sync with #formsApplicantType
    container.querySelectorAll(".bundle-cat-switch .seg").forEach((btn) => {
      btn.addEventListener("click", () => {
        applicantType = btn.dataset.cat;
        const typeSelect = el("formsApplicantType");
        if (typeSelect) typeSelect.value = applicantType;
        renderBundleCalculator();
        renderForms();
      });
    });

    // Preset bundle buttons
    container.querySelectorAll(".bundle-preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const bundleId = btn.dataset.bundleId;
        const bundle = bundles.find((b) => b.id === bundleId);
        if (!bundle) return;
        activeBundleId = bundle.id;
        selectedFormIds = new Set(bundle.form_ids || []);
        renderBundleCalculator();
        renderForms();
      });
    });

    const clearBtn = el("bundleClearBtn");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        activeBundleId = null;
        selectedFormIds.clear();
        renderBundleCalculator();
        renderForms();
      });
    }

    const resetCheckBtn = el("checklistResetBtn");
    if (resetCheckBtn) {
      resetCheckBtn.addEventListener("click", () => {
        checklistItems.forEach((item) => {
          delete checklistState[item.key];
        });
        saveChecklistState();
        renderBundleCalculator();
      });
    }

    container.querySelectorAll(".checklist-cb").forEach((cb) => {
      cb.addEventListener("change", () => {
        const key = cb.dataset.checkKey;
        if (!key) return;
        if (cb.checked) {
          checklistState[key] = true;
        } else {
          delete checklistState[key];
        }
        saveChecklistState();
        renderBundleCalculator();
      });
    });
  }

  function renderForms() {
    if (!formsData) return;
    const container = el("formsGrid");
    if (!container) return;

    let forms = formsData.forms || [];
    const searchVal = (el("formsSearch") ? el("formsSearch").value : "").toLowerCase().trim();

    if (activeFilter !== "all") {
      forms = forms.filter((f) => f.regime.toLowerCase().includes(activeFilter.toLowerCase()));
    }

    if (searchVal) {
      forms = forms.filter((f) =>
        f.code.toLowerCase().includes(searchVal) ||
        f.title.toLowerCase().includes(searchVal) ||
        f.regime.toLowerCase().includes(searchVal)
      );
    }

    if (forms.length === 0) {
      container.innerHTML = `<p class="muted">No matching statutory forms found for the selected filter.</p>`;
      return;
    }

    container.innerHTML = forms.map((f) => {
      const feeDisplay = formatDisplayFee(f, applicantType);
      const isSelected = selectedFormIds.has(f.id);
      const reqList = (f.ayurveda_specific_requirements || [])
        .map((r) => `<li>${esc(r)}</li>`)
        .join("");

      return `
        <div class="card form-card animate-fade ${isSelected ? "selected" : ""}">
          <div class="form-card-top">
            <label class="form-select-wrap" title="Include in Fee &amp; Checklist Calculator">
              <input type="checkbox" class="form-select-cb" data-form-id="${esc(f.id)}" aria-label="Include ${esc(f.code)} in Fee &amp; Checklist Calculator" ${isSelected ? "checked" : ""}>
              <span class="badge badge-primary">${esc(f.regime)}</span>
            </label>
            <span class="form-code">${esc(f.code)}</span>
          </div>
          <h3 class="form-title">${esc(f.title)}</h3>
          <p class="form-admin"><strong>Authority:</strong> ${esc(f.admin_body)}</p>

          <div class="form-fee-box">
            <span class="fee-label">Applicable Fee (${esc(getCategoryLabel(applicantType))}):</span>
            <span class="fee-val">${esc(feeDisplay)}</span>
          </div>

          <div class="form-timeline">
            <strong>Statutory Timeline:</strong> ${esc(f.statutory_timeline)}
          </div>

          <div class="form-reqs">
            <strong>Ayurveda-Specific Compliance:</strong>
            <ul>${reqList}</ul>
          </div>

          <div class="form-actions">
            <a href="${esc(f.portal_url)}" target="_blank" rel="noopener noreferrer" class="btn-primary btn-small" aria-label="Open Official Filing Portal for ${esc(f.code)} (opens in new tab)">
              <span>Open Official Filing Portal</span><svg class="icon icon-sm" aria-hidden="true"><use href="#i-ext"/></svg>
            </a>
          </div>
        </div>
      `;
    }).join("");

    container.querySelectorAll(".form-select-cb").forEach((cb) => {
      cb.addEventListener("change", () => {
        const fid = cb.dataset.formId;
        if (!fid) return;
        if (cb.checked) {
          selectedFormIds.add(fid);
        } else {
          selectedFormIds.delete(fid);
        }
        activeBundleId = null;
        renderBundleCalculator();
        renderForms();
      });
    });
  }

  function initControls() {
    if (controlsInitialized) return;
    controlsInitialized = true;

    document.querySelectorAll(".forms-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".forms-filter-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        activeFilter = btn.dataset.filter;
        renderForms();
      });
    });

    const searchInput = el("formsSearch");
    if (searchInput) {
      searchInput.addEventListener("input", renderForms);
    }

    const typeSelect = el("formsApplicantType");
    if (typeSelect) {
      typeSelect.addEventListener("change", (e) => {
        applicantType = e.target.value;
        renderBundleCalculator();
        renderForms();
      });
    }
  }

  async function show() {
    loadChecklistState();
    const grid = el("formsGrid");
    if (!formsData && grid) {
      grid.innerHTML = `<p class="muted" role="status" aria-live="polite"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-clock"/></svg> <span>Loading statutory forms &amp; fee schedules…</span></p>`;
    }
    await loadData();
    initControls();
    if (!formsData) {
      if (grid) {
        grid.innerHTML = `<div class="error-banner" role="alert"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-alert"/></svg><span>Could not load statutory forms. Please try again.</span></div>`;
      }
      return;
    }
    // Auto-select first preset bundle on first visit if nothing selected yet
    if (formsData && selectedFormIds.size === 0 && activeBundleId === null) {
      const bundles = getBundles();
      if (bundles.length > 0 && bundles[0].form_ids.length > 0) {
        activeBundleId = bundles[0].id;
        selectedFormIds = new Set(bundles[0].form_ids);
      }
    }
    renderBundleCalculator();
    renderForms();
  }

  return { show };
})();
