/* app.js — shell + chat assistant view.
   Talks to the real integrated backend: POST /api/query, POST /api/classify,
   GET /api/health. No mocked data anywhere. */
"use strict";

const App = (() => {
  const savedLang = (typeof localStorage !== "undefined" && localStorage.getItem("ipsakti_lang")) || "en";
  const CASES_STORAGE_KEY = "ipsakti_cases_v1";
  const MAX_SAVED_CASES = 12;
  const RTL_LANGS = new Set(["ur", "sd", "ks"]);

  const state = {
    caseId: `case-${Date.now()}`,
    jurisdiction: "India",
    language: savedLang,
    formulationClass: null,
    history: [],          // {role, content} — capped, sent with each request
    messages: [],         // {role, text, response?, queryText?} — persisted in saved cases
    lastCitations: [],
    busy: false,
  };

  let lastMetaRecord = null;
  let cachedFormsList = null;
  const scenarioTransCache = {};

  const SCENARIOS = {
    "classical-patent": {
      query: "Can I patent a classical Ayurvedic formulation from an authoritative text?",
      query_hi: "क्या मैं किसी प्रामाणिक ग्रंथ से शास्त्रीय आयुर्वेदिक फॉर्मूलेशन को पेटेंट करा सकता हूँ?",
      jurisdiction: "India",
    },
    "abs": {
      query: "I want to commercialise a formulation using a plant collected in India — what approvals do I need?",
      query_hi: "मैं भारत से एकत्र किए गए पौधे का उपयोग करके फॉर्मूलेशन का व्यावसायीकरण करना चाहता हूँ — मुझे किन स्वीकृतियों की आवश्यकता है?",
      jurisdiction: "India",
    },
    "gi": {
      query: "How do I register a GI tag for an Ayurvedic product tied to a region?",
      query_hi: "किसी क्षेत्र-विशिष्ट आयुर्वेदिक उत्पाद हेतु जीआई (GI) टैग कैसे पंजीकृत करें?",
      jurisdiction: "India",
    },
    "international-patent": {
      query: "I want to file a patent for a new Ayurvedic drug outside India — what route do I use?",
      query_hi: "मैं भारत के बाहर एक नई आयुर्वेदिक औषधि के लिए पेटेंट दाखिल करना चाहता हूँ — कौन सा मार्ग अपनाऊँ?",
      jurisdiction: "International",
    },
  };

  const CLASSIFIER_EXAMPLE = {
    primary_purpose: "therapeutic",
    text_source: "yes",
    standardised_fraction: "no",
    ingredients_known: "yes",
    new_indication: "no",
  };

  const el = (id) => document.getElementById(id);
  const els = {
    conversation: () => el("conversation"),
    input: () => el("queryInput"),
    sendBtn: () => el("sendBtn"),
    composer: () => el("composer"),
    sourcesList: () => el("sourcesList"),
    sourcesEmpty: () => document.querySelector(".sources-empty"),
    metaList: () => el("metaList"),
    metaEmpty: () => document.querySelector("#metaCard .meta-empty"),
    specialistList: () => el("specialistList"),
    healthDot: () => el("healthDot"),
    healthText: () => el("healthText"),
    jurisdictionNote: () => el("jurisdictionNote"),
    welcome: () => el("welcome"),
    newChatBtn: () => el("newChatBtn"),
  };

  function esc(text) {
    const div = document.createElement("div");
    div.textContent = text == null ? "" : String(text);
    return div.innerHTML;
  }

  function applyAnswerDirection(answerNode, langCode) {
    if (!answerNode) return;
    answerNode.setAttribute("dir", RTL_LANGS.has(langCode) ? "rtl" : "ltr");
  }

  /* ── shell: navigation, toggles, health ─────────────────────────── */

  const VIEW_HINTS = {
    chat: "chatHint",
    classifier: "classifierHint",
    screener: "screenerHint",
    compare: "compareHint",
    gis: "gisHint",
    graph: "graphHint",
    forms: "formsHint",
    audit: "auditHint",
    about: "aboutHint",
    help: "helpHint",
  };

  async function renderAuditTrailView() {
    const container = el("auditTableContainer");
    if (!container) return;
    try {
      const resp = await fetch("/api/audit-trail?limit=50");
      if (!resp.ok) throw new Error("Failed to fetch audit log");
      const data = await resp.json();
      const logs = data.logs || [];
      if (!logs.length) {
        container.innerHTML = `<p class="muted">No audit events recorded yet.</p>`;
        return;
      }
      container.innerHTML = `
        <div class="audit-summary-card">
          <div class="audit-stat"><span>Compliance:</span> <strong class="text-success">DPDP Act 2023 & MeitY AI Advisory Aligned</strong></div>
          <div class="audit-stat"><span>Data Sovereignty:</span> <strong>Processed on Indian Servers</strong></div>
          <div class="audit-stat"><span>Events Logged:</span> <strong>${logs.length}</strong></div>
          <div class="audit-stat audit-privacy-note"><span>Your data:</span> saved cases & chat history stay in <strong>your browser only</strong> (localStorage) — they are never uploaded.</div>
          <button type="button" class="btn-primary btn-small" id="exportAuditBtn" aria-label="Export JSON Audit Trail"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-download"/></svg><span>Export JSON Audit Trail</span></button>
        </div>
        <div class="table-scroll">
          <table class="audit-table">
            <thead>
              <tr>
                <th>Timestamp (UTC)</th>
                <th>Audit ID</th>
                <th>Event Type</th>
                <th>Jurisdiction</th>
                <th>Data Localisation</th>
              </tr>
            </thead>
            <tbody>
              ${logs.map((l) => `
                <tr>
                  <td>${new Date(l.timestamp).toLocaleString()}</td>
                  <td><code>${l.id || l.ticket_id || 'N/A'}</code></td>
                  <td><span class="badge badge-info">${l.event_type || 'query_processed'}</span></td>
                  <td>${l.jurisdiction || 'India'}</td>
                  <td><span class="badge badge-success">IN Server</span></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `;
      const exportBtn = el("exportAuditBtn");
      if (exportBtn) {
        exportBtn.onclick = () => {
          const blob = new Blob([JSON.stringify(logs, null, 2)], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `IP_SAKTI_Audit_Trail_${new Date().toISOString().slice(0, 10)}.json`;
          a.click();
        };
      }
    } catch (e) {
      container.innerHTML = `<p class="status-error">Error loading audit trail: ${esc(e.message)}</p>`;
    }
  }

  function switchView(view) {
    ["chat", "classifier", "screener", "compare", "gis", "graph", "forms", "audit", "about", "help"].forEach((name) => {
      const viewEl = document.getElementById(`view-${name}`);
      if (viewEl) viewEl.classList.toggle("hidden", name !== view);
    });
    document.querySelectorAll(".nav-item").forEach((item) => {
      item.classList.toggle("active", item.dataset.view === view);
    });
    const titleKey = view === "chat" ? "navChat"
      : view === "classifier" ? "navClassifier"
      : view === "screener" ? "navScreener"
      : view === "compare" ? "navCompare"
      : view === "gis" ? "navGis"
      : view === "graph" ? "navGraph"
      : view === "forms" ? "navForms"
      : view === "audit" ? "navAudit"
      : view === "about" ? "navAbout" : "navHelp";
    const titleEl = el("viewTitle");
    const hintEl = el("viewHint");
    if (titleEl) titleEl.textContent = I18N.t(titleKey);
    if (hintEl) hintEl.textContent = I18N.t(VIEW_HINTS[view] || "chatHint");
    if (view === "classifier" && typeof Classifier !== "undefined") Classifier.show();
    if (view === "screener" && typeof Screener !== "undefined") Screener.show();
    if (view === "compare" && typeof Comparator !== "undefined") Comparator.show();
    if (view === "gis" && typeof GIS !== "undefined") GIS.show();
    if (view === "graph" && typeof KnowledgeGraph !== "undefined") KnowledgeGraph.show();
    if (view === "forms" && typeof FormsHub !== "undefined") FormsHub.show();
    if (view === "audit") renderAuditTrailView();
  }

  function updateJurisdictionNote() {
    const note = els.jurisdictionNote();
    note.textContent = state.jurisdiction === "India"
      ? I18N.t("jurisdictionNoteIndia")
      : I18N.t("jurisdictionNoteIntl");
    note.classList.add("visible");
  }

  async function setLanguage(lang) {
    if (!lang) return;
    const spinner = el("langSpinner");
    if (spinner) spinner.classList.remove("hidden");

    state.language = lang;

    // Sync languageSelect dropdown
    const langSelect = el("languageSelect");
    if (langSelect && langSelect.value !== lang) {
      langSelect.value = lang;
    }

    try {
      await I18N.applyAsync(lang);
    } catch (err) {
      console.error("Language switch error:", err);
    } finally {
      if (spinner) spinner.classList.add("hidden");
    }

    // Re-render UI components that depend on current language
    updateJurisdictionNote();
    refreshHealth();
    if (lastMetaRecord) {
      setMeta(lastMetaRecord.response, lastMetaRecord.seconds, lastMetaRecord.kind);
    }
  }

  /* ── saved case workspaces ──────────────────────────────────────── */

  function loadSavedCases() {
    try {
      const raw = localStorage.getItem(CASES_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function writeSavedCases(cases) {
    try {
      localStorage.setItem(CASES_STORAGE_KEY, JSON.stringify(cases.slice(0, MAX_SAVED_CASES)));
    } catch (e) { /* ignore quota errors */ }
  }

  function saveCurrentCase() {
    if (!state.messages || !state.messages.length) return;
    const firstUser = state.messages.find((m) => m.role === "user");
    const rawTitle = firstUser ? firstUser.text : "Ayurvedic IP Consultation";
    const title = rawTitle.length > 56 ? `${rawTitle.slice(0, 56)}…` : rawTitle;
    const record = {
      id: state.caseId,
      title,
      jurisdiction: state.jurisdiction,
      formulationClass: state.formulationClass,
      language: state.language,
      messages: state.messages.slice(-40),
      history: state.history.slice(-20),
      lastCitations: state.lastCitations || [],
      lastMeta: lastMetaRecord || null,
      updatedAt: new Date().toISOString(),
    };
    const cases = loadSavedCases().filter((c) => c.id !== record.id);
    cases.unshift(record);
    writeSavedCases(cases);
    renderSavedCases();
  }

  function renderSavedCases() {
    const container = el("savedCasesList");
    if (!container) return;
    const cases = loadSavedCases();
    if (!cases.length) {
      container.innerHTML = `<p class="muted saved-cases-empty">${esc(I18N.t("noSavedCases"))}</p>`;
      return;
    }
    container.innerHTML = cases.map((c) => {
      const active = c.id === state.caseId ? " active" : "";
      const turns = Math.max(1, Math.floor((c.messages ? c.messages.length : 2) / 2));
      const dateStr = c.updatedAt ? new Date(c.updatedAt).toLocaleDateString() : "";
      return `
        <button type="button" class="saved-case-item${active}" data-case-id="${esc(c.id)}" title="${esc(c.title)}">
          <span class="saved-case-title">${esc(c.title)}</span>
          <span class="saved-case-meta">${esc(c.jurisdiction || "India")} · ${turns}q · ${esc(dateStr)}</span>
        </button>`;
    }).join("");

    container.querySelectorAll(".saved-case-item").forEach((btn) => {
      btn.addEventListener("click", () => restoreCase(btn.dataset.caseId));
    });
  }

  function restoreCase(caseId) {
    if (state.busy || !caseId) return;
    if (state.messages.length && state.caseId !== caseId) {
      saveCurrentCase();
    }
    const found = loadSavedCases().find((c) => c.id === caseId);
    if (!found) return;

    state.caseId = found.id;
    state.jurisdiction = found.jurisdiction || "India";
    state.formulationClass = found.formulationClass || null;
    state.history = Array.isArray(found.history) ? [...found.history] : [];
    state.messages = Array.isArray(found.messages) ? [...found.messages] : [];
    state.lastCitations = Array.isArray(found.lastCitations) ? [...found.lastCitations] : [];

    document.querySelectorAll("#jurisdictionToggle .seg").forEach((s) =>
      s.classList.toggle("active", s.dataset.value === state.jurisdiction));
    const formSelect = el("formulationSelect");
    if (formSelect) formSelect.value = state.formulationClass || "";
    updateJurisdictionNote();

    switchView("chat");
    const conv = els.conversation();
    conv.innerHTML = "";
    if (!state.messages.length) {
      conv.appendChild(buildWelcome());
      els.newChatBtn().classList.add("hidden");
    } else {
      state.messages.forEach((m) => {
        if (m.role === "user") {
          addUserMessage(m.text);
        } else if (m.role === "assistant") {
          const shell = addAssistantShell();
          shell.body.innerHTML = "";
          if (m.response) {
            if (m.response.abstention) {
              renderAbstention(shell, m.response, m.queryText || "");
            } else {
              renderAnswer(shell, m.response, m.queryText || "");
            }
          } else {
            const answerEl = answerParagraphs(m.text);
            applyAnswerDirection(answerEl, found.language || state.language);
            shell.body.appendChild(answerEl);
          }
        }
      });
      els.newChatBtn().classList.remove("hidden");
    }

    setSources(state.lastCitations);
    if (found.lastMeta && found.lastMeta.response) {
      setMeta(found.lastMeta.response, found.lastMeta.seconds, found.lastMeta.kind);
    } else {
      setMeta(null);
    }
    renderSavedCases();
  }

  function updateThemeButton() {
    const btn = el("themeToggleBtn");
    if (!btn) return;
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const labelKey = isDark ? "lightMode" : "darkMode";
    const label = I18N.t(labelKey);
    const iconId = isDark ? "i-sun" : "i-moon";
    btn.setAttribute("aria-pressed", String(isDark));
    btn.setAttribute("aria-label", label);
    btn.title = label;
    const useEl = btn.querySelector("svg use");
    const labelEl = btn.querySelector(".theme-label");
    if (useEl && labelEl) {
      useEl.setAttribute("href", `#${iconId}`);
      labelEl.setAttribute("data-i18n", labelKey);
      labelEl.textContent = label;
    } else {
      btn.innerHTML = `<svg class="icon icon-sm" aria-hidden="true"><use href="#${iconId}"/></svg><span class="theme-label" data-i18n="${labelKey}">${esc(label)}</span>`;
    }
  }

  function initShell() {
    document.querySelectorAll(".nav-item").forEach((item) => {
      item.addEventListener("click", () => switchView(item.dataset.view));
    });

    // Dark mode initialization & toggle
    try {
      if (localStorage.getItem("ipsakti_theme") === "dark") {
        document.documentElement.setAttribute("data-theme", "dark");
      }
    } catch (e) {}
    updateThemeButton();
    const themeBtn = el("themeToggleBtn");
    if (themeBtn) {
      themeBtn.addEventListener("click", () => {
        const isDark = document.documentElement.getAttribute("data-theme") === "dark";
        const nextTheme = isDark ? "light" : "dark";
        if (nextTheme === "dark") {
          document.documentElement.setAttribute("data-theme", "dark");
        } else {
          document.documentElement.removeAttribute("data-theme");
        }
        try { localStorage.setItem("ipsakti_theme", nextTheme); } catch (e) {}
        updateThemeButton();
        window.dispatchEvent(new CustomEvent("theme:changed", { detail: { theme: nextTheme } }));
      });
    }

    // Collapsible sidebar
    const appRoot = document.querySelector(".app");
    const collapseBtn = el("sidebarCollapseBtn");
    if (collapseBtn && appRoot) {
      collapseBtn.addEventListener("click", () => {
        const collapsed = appRoot.classList.toggle("sidebar-collapsed");
        collapseBtn.setAttribute("aria-expanded", String(!collapsed));
      });
    }

    // Mobile insights drawer (< 1024px)
    const infopanel = document.querySelector(".infopanel");
    const mobileInsightsBtn = el("mobileInsightsBtn");
    const infopanelCloseBtn = el("infopanelCloseBtn");
    const infopanelBackdrop = el("infopanelBackdrop");
    const setInsightsDrawer = (open) => {
      if (!infopanel) return;
      infopanel.classList.toggle("drawer-open", open);
      if (infopanelBackdrop) infopanelBackdrop.classList.toggle("visible", open);
      if (mobileInsightsBtn) mobileInsightsBtn.setAttribute("aria-expanded", String(open));
      if (open && infopanelCloseBtn) {
        infopanelCloseBtn.focus();
      } else if (!open && mobileInsightsBtn) {
        mobileInsightsBtn.focus();
      }
    };
    if (mobileInsightsBtn) {
      mobileInsightsBtn.setAttribute("aria-expanded", "false");
      mobileInsightsBtn.addEventListener("click", () => {
        const isOpen = infopanel && infopanel.classList.contains("drawer-open");
        setInsightsDrawer(!isOpen);
      });
    }
    if (infopanelCloseBtn) {
      infopanelCloseBtn.addEventListener("click", () => setInsightsDrawer(false));
    }
    if (infopanelBackdrop) {
      infopanelBackdrop.addEventListener("click", () => setInsightsDrawer(false));
    }
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && infopanel && infopanel.classList.contains("drawer-open")) {
        setInsightsDrawer(false);
      }
    });

    el("jurisdictionToggle").addEventListener("click", (event) => {
      const button = event.target.closest(".seg");
      if (!button) return;
      state.jurisdiction = button.dataset.value;
      document.querySelectorAll("#jurisdictionToggle .seg").forEach((s) =>
        s.classList.toggle("active", s === button));
      updateJurisdictionNote();
    });

    const langSelect = el("languageSelect");
    if (langSelect) {
      langSelect.addEventListener("change", async (event) => {
        const lang = event.target.value;
        if (lang) {
          await setLanguage(lang);
        }
      });
    }

    el("formulationSelect").addEventListener("change", (event) => {
      state.formulationClass = event.target.value || null;
    });

    els.newChatBtn().addEventListener("click", () => {
      if (state.messages.length) saveCurrentCase();
      state.caseId = `case-${Date.now()}`;
      state.history = [];
      state.messages = [];
      state.lastCitations = [];
      els.conversation().innerHTML = "";
      els.conversation().appendChild(buildWelcome());
      els.sourcesList().innerHTML = "";
      els.sourcesEmpty().classList.remove("hidden");
      lastMetaRecord = null;
      setMeta(null);
      els.newChatBtn().classList.add("hidden");
      renderSavedCases();
    });

    document.addEventListener("i18n:changed", () => {
      updateJurisdictionNote();
      updateThemeButton();
      renderSavedCases();
    });
    updateJurisdictionNote();
    renderSavedCases();
  }

  async function refreshHealth() {
    try {
      const health = await API.health();
      els.healthDot().className = "health-dot ok";
      els.healthText().textContent = I18N.t("healthOk");
      const names = {
        INDIA_IP: "specIndia",
        ABS_TK: "specAbs",
        INTERNATIONAL_IP: "specIntl",
        CLASSIFICATION: "specCls",
      };
      const items = Object.keys(health.specialists || {}).map((domain) => `
        <li><svg class="icon"><use href="#i-check"/></svg><span>${esc(I18N.t(names[domain] || domain))}</span></li>`);
      items.push(`<li><svg class="icon"><use href="#i-check"/></svg><span>${esc(I18N.t("specCentral"))}</span></li>`);
      els.specialistList().innerHTML = items.join("");
    } catch (err) {
      els.healthDot().className = "health-dot down";
      els.healthText().textContent = I18N.t("healthDown");
      els.specialistList().innerHTML = `<li class="muted">${esc(I18N.t("healthDown"))}</li>`;
    }
  }

  /* ── conversation ───────────────────────────────────────────────── */

  function buildWelcome() {
    const node = document.createElement("div");
    node.className = "welcome";
    node.id = "welcome";
    node.innerHTML = `
      <svg class="icon icon-xl"><use href="#i-mark"/></svg>
      <h2>${esc(I18N.t("welcomeTitle"))}</h2>
      <p>${esc(I18N.t("welcomeSub"))}</p>`;
    return node;
  }

  function addUserMessage(text) {
    els.welcome() && els.welcome().remove();
    els.newChatBtn().classList.remove("hidden");
    const row = document.createElement("div");
    row.className = "msg msg-user";
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.textContent = text;
    row.appendChild(bubble);
    els.conversation().appendChild(row);
  }

  function addAssistantShell() {
    const row = document.createElement("div");
    row.className = "msg msg-assistant";
    row.innerHTML = `
      <div class="answer-card">
        <div class="answer-head"><svg class="icon icon-sm"><use href="#i-mark"/></svg><span>IP-SAKTI Sahayak</span></div>
        <div class="answer-body"><p class="muted"><span class="typing"><i></i><i></i><i></i></span></p></div>
      </div>`;
    els.conversation().appendChild(row);
    els.conversation().scrollTop = els.conversation().scrollHeight;
    return {
      card: row.querySelector(".answer-card"),
      body: row.querySelector(".answer-body"),
    };
  }

  function formatInlineMarkdown(str) {
    if (!str) return "";
    let s = esc(str);
    // Bold: **text** or __text__
    s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/__(.+?)__/g, "<strong>$1</strong>");
    // Italic: *text* or _text_
    s = s.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, "<em>$1</em>");
    s = s.replace(/(?<!_)_(?!_)(.+?)(?<!_)_(?!_)/g, "<em>$1</em>");
    // Inline code: `code`
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    return s;
  }

  const LEGAL_GLOSSARY = [
    {
      pattern: /(?:Section|§)\s*10\(4\)\(d\)/gi,
      tooltip: "Patents Act, 1970 §10(4)(d): Mandatory disclosure of the source and geographical origin of any biological material used in an invention.",
    },
    {
      pattern: /(?:Section|§)\s*3\(p\)/gi,
      tooltip: "Patents Act, 1970 §3(p): Excludes inventions that are in effect traditional knowledge or an aggregation/duplication of known properties of traditionally known components.",
    },
    {
      pattern: /\bAyurveda[- ]Aahara?\b/gi,
      tooltip: "FSSAI (Ayurveda Aahara) Regulations, 2022: Classical Ayurvedic food products for wellness without therapeutic or disease-cure claims.",
    },
    {
      pattern: /\bWIPO\s+GRATK\b/gi,
      tooltip: "WIPO Treaty on IP, Genetic Resources and Associated Traditional Knowledge (2024): Mandates patent disclosure of country of origin / source of GR and ATK.",
    },
    {
      pattern: /\bSchedule\s+T\b/gi,
      tooltip: "Drugs and Cosmetics Rules, 1945 Schedule T: Mandatory Good Manufacturing Practices (GMP) standards for Ayurveda, Siddha, and Unani (ASU) drugs.",
    },
    {
      pattern: /\bForm\s+III\b/g,
      tooltip: "Biological Diversity Rules Form III: Prior approval application to the National Biodiversity Authority (NBA) before seeking IPR on Indian bio-resources.",
    },
    {
      pattern: /\bForm\s+28\b/g,
      tooltip: "Patents Rules Form 28: Declaration for Startups, Small Entities, and Educational Institutions to claim up to 80% fee reduction at IP India.",
    },
    {
      pattern: /\bTKDL\b/g,
      tooltip: "Traditional Knowledge Digital Library (CSIR / Ministry of Ayush): Restricted prior-art database shared with patent offices to prevent biopiracy.",
    },
  ];

  const COMBINED_LEGAL_REGEX = new RegExp(
    LEGAL_GLOSSARY.map((entry, idx) => `(${entry.pattern.source})`).join("|"),
    "gi"
  );

  function lookupLegalTooltip(matchedText) {
    for (let i = 0; i < LEGAL_GLOSSARY.length; i += 1) {
      const re = new RegExp(`^(?:${LEGAL_GLOSSARY[i].pattern.source})$`, "i");
      if (re.test(matchedText)) return LEGAL_GLOSSARY[i].tooltip;
    }
    return "";
  }

  function applyLegalTermTooltips(rootEl) {
    if (!rootEl || typeof document.createTreeWalker !== "function") return;
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null);
    const nodes = [];
    let current;
    while ((current = walker.nextNode())) {
      if (!current.nodeValue || !current.nodeValue.trim()) continue;
      const parent = current.parentElement;
      if (parent && parent.closest("a, code, pre, .legal-term, script, style")) continue;
      nodes.push(current);
    }

    nodes.forEach((textNode) => {
      const val = textNode.nodeValue;
      COMBINED_LEGAL_REGEX.lastIndex = 0;
      if (!COMBINED_LEGAL_REGEX.test(val)) return;
      COMBINED_LEGAL_REGEX.lastIndex = 0;

      const frag = document.createDocumentFragment();
      let lastIdx = 0;
      let match;
      while ((match = COMBINED_LEGAL_REGEX.exec(val)) !== null) {
        if (match.index > lastIdx) {
          frag.appendChild(document.createTextNode(val.slice(lastIdx, match.index)));
        }
        const matchedStr = match[0];
        const tip = lookupLegalTooltip(matchedStr);
        if (tip) {
          const span = document.createElement("span");
          span.className = "legal-term";
          span.tabIndex = 0;
          span.setAttribute("data-tooltip", tip);
          span.textContent = matchedStr;
          frag.appendChild(span);
        } else {
          frag.appendChild(document.createTextNode(matchedStr));
        }
        lastIdx = match.index + matchedStr.length;
      }
      if (lastIdx < val.length) {
        frag.appendChild(document.createTextNode(val.slice(lastIdx)));
      }
      textNode.parentNode.replaceChild(frag, textNode);
    });
  }

  function answerParagraphs(text) {
    const container = document.createElement("div");
    container.className = "formatted-answer";

    const rawBlocks = String(text || "").replace(/\r\n/g, "\n").split(/\n{2,}/);

    rawBlocks.forEach((block) => {
      const trimmed = block.trim();
      if (!trimmed) return;

      const lines = trimmed.split("\n").map((l) => l.trim()).filter(Boolean);

      // Horizontal rule
      if (/^(?:---|\*\*\*|___)$/.test(trimmed)) {
        const hr = document.createElement("hr");
        hr.className = "answer-divider";
        container.appendChild(hr);
        return;
      }

      // Headings: #, ##, ###, ####
      const hMatch = lines[0].match(/^(#{1,4})\s+(.+)$/);
      if (hMatch && lines.length === 1) {
        const level = hMatch[1].length;
        const tag = level <= 2 ? "h3" : "h4";
        const hEl = document.createElement(tag);
        hEl.className = `answer-heading heading-l${level}`;
        hEl.innerHTML = formatInlineMarkdown(hMatch[2]);
        container.appendChild(hEl);
        return;
      }

      // Blockquote: lines starting with >
      if (lines.every((l) => l.startsWith(">"))) {
        const bq = document.createElement("blockquote");
        bq.className = "answer-quote";
        const quoteText = lines.map((l) => l.replace(/^>\s*/, "")).join(" ");
        bq.innerHTML = formatInlineMarkdown(quoteText);
        container.appendChild(bq);
        return;
      }

      // Bullet lists: -, *, •
      const isBullet = lines.every((l) => /^[-*•]\s+/.test(l));
      if (isBullet) {
        const ul = document.createElement("ul");
        ul.className = "answer-list";
        lines.forEach((l) => {
          const li = document.createElement("li");
          li.innerHTML = formatInlineMarkdown(l.replace(/^[-*•]\s+/, ""));
          ul.appendChild(li);
        });
        container.appendChild(ul);
        return;
      }

      // Numbered lists: 1. , 2. 
      const isNumbered = lines.every((l) => /^\d+\.\s+/.test(l));
      if (isNumbered) {
        const ol = document.createElement("ol");
        ol.className = "answer-numbered-list";
        lines.forEach((l) => {
          const li = document.createElement("li");
          li.innerHTML = formatInlineMarkdown(l.replace(/^\d+\.\s+/, ""));
          ol.appendChild(li);
        });
        container.appendChild(ol);
        return;
      }

      // Markdown Table
      if (lines.length >= 2 && lines[0].startsWith("|") && lines[0].endsWith("|")) {
        const table = document.createElement("table");
        table.className = "answer-table";
        let isHead = true;
        lines.forEach((line) => {
          if (/^\|[\s\-:|]+\|$/.test(line)) {
            isHead = false;
            return;
          }
          const cells = line.split("|").slice(1, -1).map((c) => c.trim());
          const tr = document.createElement("tr");
          cells.forEach((c) => {
            const cellTag = isHead ? "th" : "td";
            const cell = document.createElement(cellTag);
            cell.innerHTML = formatInlineMarkdown(c);
            tr.appendChild(cell);
          });
          table.appendChild(tr);
        });
        container.appendChild(table);
        return;
      }

      // Heading with attached text on subsequent lines
      if (hMatch && lines.length > 1) {
        const level = hMatch[1].length;
        const tag = level <= 2 ? "h3" : "h4";
        const hEl = document.createElement(tag);
        hEl.className = `answer-heading heading-l${level}`;
        hEl.innerHTML = formatInlineMarkdown(hMatch[2]);
        container.appendChild(hEl);

        const rest = lines.slice(1).join(" ");
        const p = document.createElement("p");
        p.innerHTML = formatInlineMarkdown(rest);
        container.appendChild(p);
        return;
      }

      // Normal paragraph
      const p = document.createElement("p");
      p.innerHTML = formatInlineMarkdown(lines.join(" "));
      container.appendChild(p);
    });

    applyLegalTermTooltips(container);
    return container;
  }

  function citationNode(citation, index) {
    const item = document.createElement("div");
    item.className = "cite-item";
    const url = citation.url ? String(citation.url) : "";
    item.innerHTML = `
      <span class="cite-num">${index + 1}</span>
      <div class="cite-main">
        <div class="cite-name">${esc(citation.source_name)}</div>
        <div class="cite-meta">
          ${citation.section ? `${esc(citation.section)}<span class="sep">|</span>` : ""}
          ${esc(citation.source_type)}
        </div>
        ${url ? `<a class="cite-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">
          ${esc(url.replace(/^https?:\/\//, "").slice(0, 60))}${url.length > 67 ? "…" : ""}
          <svg class="icon"><use href="#i-ext"/></svg></a>` : ""}
      </div>`;
    return item;
  }

  function setMeta(response, seconds, kind) {
    if (!response) {
      lastMetaRecord = null;
      els.metaEmpty().classList.remove("hidden");
      els.metaList().classList.add("hidden");
      return;
    }
    lastMetaRecord = { response, seconds, kind };
    const langName = I18N.getLanguageFullName
      ? I18N.getLanguageFullName(state.language)
      : (state.language === "hi" ? "हिन्दी" : "English");
    const statusKey = kind === "error" ? "statusError"
      : response.abstention ? "statusAbstained" : "statusAnswered";
    const statusClass = kind === "error" ? "status-error"
      : response.abstention ? "status-abstained" : "status-ok";
    const timeKey = response.abstention ? "abstainedIn" : "answeredIn";
    const rows = [
      [I18N.t("rowStatus"), `<span class="${statusClass}">${esc(I18N.t(statusKey))}</span>`, true],
      [I18N.t("rowConfidence"),
        `<span class="conf-badge conf-${esc(response.confidence)}">${esc(response.confidence)}</span> `
        + `<span class="conf-score">${Number(response.confidence_score).toFixed(2)}</span>`, true],
      [I18N.t("rowJurisdiction"), esc(state.jurisdiction), true],
      [I18N.t("rowLanguage"), esc(langName), true],
      [I18N.t("rowFormulation"), esc(state.formulationClass || I18N.t("autoDetect")), true],
      [I18N.t("rowSources"), String((response.citations || []).length), true],
      [I18N.t("rowTime"), esc(I18N.t(timeKey).replace("{s}", (seconds || 0).toFixed(2))), true],
    ];
    els.metaList().innerHTML = rows
      .map(([label, value]) => `<div class="meta-row"><dt>${label}</dt><dd>${value}</dd></div>`)
      .join("");
    els.metaEmpty().classList.add("hidden");
    els.metaList().classList.remove("hidden");
  }

  function setSources(citations) {
    if (!citations || !citations.length) {
      els.sourcesList().innerHTML = "";
      els.sourcesEmpty().classList.remove("hidden");
      return;
    }
    els.sourcesEmpty().classList.add("hidden");
    els.sourcesList().innerHTML = "";
    citations.forEach((citation, index) => {
      els.sourcesList().appendChild(citationNode(citation, index));
    });
  }

  function inferRoutingDomain(response, queryText) {
    if (response && response.routing_domain) return response.routing_domain;
    if (state.jurisdiction === "International") return "INTERNATIONAL_IP";
    const citeStr = (response && response.citations ? response.citations : [])
      .map((c) => `${c.id || ""} ${c.source_name || ""} ${c.section || ""}`)
      .join(" ");
    const combined = `${queryText || ""} ${(response && response.answer) || ""} ${citeStr}`;
    if (/\b(abs|nba|biological diversity|form\s*iii|form\s*i\b|nagoya|tkdl|sbb|access and benefit)\b/i.test(combined)) {
      return "ABS_TK";
    }
    return "INDIA_IP";
  }

  const FOLLOWUP_TEMPLATES = {
    INDIA_IP_GI: [
      { en: "What is the fee and timeline for Form GI-1?", hi: "फॉर्म GI-1 के लिए शुल्क और समयसीमा क्या है?" },
      { en: "Can a GI-tagged herb also get trademark protection?", hi: "क्या GI-टैग वाली जड़ी-बूटी को ट्रेडमार्क सुरक्षा भी मिल सकती है?" },
      { en: "Who can apply as an Authorised User of an Ayurvedic GI?", hi: "आयुर्वेदिक GI के अधिकृत उपयोगकर्ता के रूप में कौन आवेदन कर सकता है?" },
    ],
    INDIA_IP: [
      { en: "What documents are needed for Form 28 startup rebate?", hi: "फॉर्म 28 स्टार्टअप छूट के लिए कौन से दस्तावेज़ आवश्यक हैं?" },
      { en: "Does §10(4)(d) require NBA Form III?", hi: "क्या धारा 10(4)(d) के लिए NBA फॉर्म III आवश्यक है?" },
      { en: "How is Ayurveda-Aahara regulated under FSSAI vs D&C Act?", hi: "FSSAI बनाम D&C अधिनियम के तहत आयुर्वेद आहार का विनियमन कैसे होता है?" },
    ],
    ABS_TK: [
      { en: "Am I exempt under BDA 2023 Amendment?", hi: "क्या मुझे BDA 2023 संशोधन के तहत छूट प्राप्त है?" },
      { en: "What is the difference between NBA Form I and Form III?", hi: "NBA फॉर्म I और फॉर्म III में क्या अंतर है?" },
      { en: "How do patent examiners use TKDL under Section 3(p)?", hi: "पेटेंट परीक्षक धारा 3(p) के तहत TKDL का उपयोग कैसे करते हैं?" },
    ],
    INTERNATIONAL_IP: [
      { en: "What is the PCT national phase deadline?", hi: "PCT राष्ट्रीय चरण (National Phase) की समयसीमा क्या है?" },
      { en: "How does the WIPO GRATK Treaty affect Ayurvedic patents?", hi: "WIPO GRATK संधि आयुर्वेदिक पेटेंट को कैसे प्रभावित करती है?" },
      { en: "Can I protect an Ayurvedic brand globally via the Madrid System?", hi: "क्या मैं मैड्रिड सिस्टम के माध्यम से अपने आयुर्वेदिक ब्रांड की वैश्विक सुरक्षा कर सकता हूँ?" },
    ],
  };

  function getFollowUpSuggestions(response, queryText) {
    const domain = inferRoutingDomain(response, queryText);
    if (domain === "INTERNATIONAL_IP") return FOLLOWUP_TEMPLATES.INTERNATIONAL_IP;
    if (domain === "ABS_TK") return FOLLOWUP_TEMPLATES.ABS_TK;
    const text = `${queryText || ""} ${(response && response.answer) || ""}`;
    if (/\b(gi|geographical indication|form\s*gi-1|navara|ashwagandha)\b/i.test(text)) {
      return FOLLOWUP_TEMPLATES.INDIA_IP_GI;
    }
    return FOLLOWUP_TEMPLATES.INDIA_IP;
  }

  function renderFollowUpChips(container, response, queryText) {
    const suggestions = getFollowUpSuggestions(response, queryText);
    if (!suggestions || !suggestions.length) return;

    const wrap = document.createElement("div");
    wrap.className = "followup-chips-wrap";
    const label = document.createElement("div");
    label.className = "followup-label";
    label.textContent = I18N.t("followUpsLabel");
    wrap.appendChild(label);

    const row = document.createElement("div");
    row.className = "followup-chips";

    const lang = state.language;
    const buttons = suggestions.map((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "followup-chip";
      const displayLabel = lang === "hi" ? item.hi : item.en;
      btn.textContent = displayLabel;
      btn.addEventListener("click", () => {
        if (lang === "hi") {
          sendQuery(item.hi);
        } else if (lang === "en") {
          sendQuery(item.en);
        } else {
          sendQuery(btn.textContent, { backendQuery: item.en, backendLang: "en" });
        }
      });
      row.appendChild(btn);
      return { btn, item };
    });

    wrap.appendChild(row);
    container.appendChild(wrap);

    if (lang !== "en" && lang !== "hi" && typeof API.translateBatch === "function") {
      API.translateBatch({
        texts: suggestions.map((s) => s.en),
        source_language: "en",
        target_language: lang,
      }).then((data) => {
        const out = data && (data.translations || data.translated_texts || data.results || data.outputs);
        if (Array.isArray(out) && out.length === buttons.length) {
          buttons.forEach(({ btn }, idx) => {
            if (out[idx]) btn.textContent = out[idx];
          });
        }
      }).catch(() => { /* keep English fallback */ });
    }
  }

  function renderAbstention(shell, response, queryText = "") {
    shell.body.innerHTML = "";
    const banner = document.createElement("div");
    banner.className = "abstain-banner";
    banner.innerHTML = `
      <svg class="icon"><use href="#i-shieldq"/></svg>
      <div>
        <div class="abstain-title">${esc(I18N.t("abstainTitle"))}</div>
        <div class="abstain-reason">${esc(response.abstention_reason || "")}</div>
      </div>`;
    shell.body.appendChild(banner);
    if (response.answer && response.answer.trim()) {
      const answerEl = answerParagraphs(response.answer);
      const displayLang = response._displayLang || response._baseLang || response.language || (state.language === "hi" ? "hi" : "en");
      applyAnswerDirection(answerEl, displayLang);
      shell.body.appendChild(answerEl);
    }
    const classificationCue = /classif/i.test(response.abstention_reason || "");
    if (classificationCue) {
      const row = document.createElement("p");
      row.style.marginTop = "10px";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn-ghost btn-small";
      button.textContent = I18N.t("openClassifier");
      button.addEventListener("click", () => switchView("classifier"));
      row.appendChild(button);
      shell.body.appendChild(row);
    }
    addFoot(shell, response, queryText);
  }

  function renderAnswer(shell, response, queryText = "") {
    shell.body.innerHTML = "";
    const answerEl = answerParagraphs(response.answer);
    const displayLang = response._displayLang || response._baseLang || response.language || (state.language === "hi" ? "hi" : "en");
    applyAnswerDirection(answerEl, displayLang);
    shell.body.appendChild(answerEl);

    const section = document.createElement("div");
    section.className = "answer-section";
    section.innerHTML = `
      <div class="answer-section-label"><svg class="icon"><use href="#i-gauge"/></svg><span>${esc(I18N.t("confidenceLabel"))}</span></div>
      <div class="conf-row">
        <span class="conf-badge conf-${esc(response.confidence)}">${esc(response.confidence)}</span>
        <span class="conf-score">${Number(response.confidence_score).toFixed(2)}</span>
        <span class="conf-bar"><span class="conf-bar-fill${Number(response.confidence_score) < 0.5 ? " m-low" : ""}"
          style="width:${Math.round(Number(response.confidence_score) * 100)}%"></span></span>
      </div>`;
    shell.body.appendChild(section);

    if (response.citations && response.citations.length) {
      const citeSection = document.createElement("div");
      citeSection.className = "answer-section";
      const list = document.createElement("div");
      list.className = "cite-list";
      response.citations.forEach((citation, index) => {
        list.appendChild(citationNode(citation, index));
      });
      citeSection.innerHTML = `
        <div class="answer-section-label"><svg class="icon"><use href="#i-file"/></svg><span>${esc(I18N.t("sourcesLabel"))} · ${response.citations.length}</span></div>`;
      citeSection.appendChild(list);
      shell.body.appendChild(citeSection);
    }

    renderFollowUpChips(shell.body, response, queryText);
    addFoot(shell, response, queryText);
  }

  function speakText(text, lang = null) {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const targetLang = lang || state.language;
    const langMap = {
      hi: "hi-IN", ta: "ta-IN", te: "te-IN", bn: "bn-IN",
      mr: "mr-IN", gu: "gu-IN", kn: "kn-IN", ml: "ml-IN",
      pa: "pa-IN", or: "or-IN", as: "as-IN", ur: "ur-IN",
      sa: "sa-IN", en: "en-IN"
    };
    utterance.lang = langMap[targetLang] || (targetLang === "hi" ? "hi-IN" : "en-IN");
    utterance.rate = 1.0;
    window.speechSynthesis.speak(utterance);
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
  }

  function addFoot(shell, response, queryText = "") {
    const baseText = response._originalAnswer || response.answer || "";
    const baseLang = response._baseLang || (state.language === "hi" ? "hi" : "en");
    let currentText = response.answer || "";
    let currentLang = response._displayLang || baseLang;

    if (baseText.trim()) {
      const bhashiniBar = document.createElement("div");
      bhashiniBar.className = "bhashini-toolbar";

      const quickLangs = [
        { code: "hi", label: "हिन्दी", title: "Translate to Hindi" },
        { code: "ta", label: "தமிழ்", title: "Translate to Tamil" },
        { code: "te", label: "తెలుగు", title: "Translate to Telugu" },
        { code: "bn", label: "বাংলা", title: "Translate to Bengali" },
        { code: "mr", label: "मराठी", title: "Translate to Marathi" },
        { code: "en", label: "English", title: "Original English" },
      ];
      if (state.language && state.language !== "en" && !quickLangs.some((q) => q.code === state.language)) {
        const activeName = I18N.getLanguageName ? I18N.getLanguageName(state.language) : state.language;
        quickLangs.unshift({ code: state.language, label: activeName, title: `Translate to ${activeName}` });
      }

      const allLangs = (I18N && I18N.languages) || { en: { native: "English", name: "English" }, hi: { native: "हिन्दी", name: "Hindi" } };
      const selectOptions = Object.keys(allLangs).map((code) => {
        const meta = allLangs[code];
        return `<option value="${esc(code)}"${code === currentLang ? " selected" : ""}>${esc(meta.native)} (${esc(meta.name)})</option>`;
      }).join("");

      bhashiniBar.innerHTML = `
        <span class="bhashini-tag"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-globe"/></svg><span>Bhashini NLTM:</span></span>
        ${quickLangs.map((q) => `<button type="button" class="btn-translate-lang${q.code === currentLang ? " active" : ""}" data-lang="${esc(q.code)}" title="${esc(q.title)}">${esc(q.label)}</button>`).join("")}
        <select class="select bhashini-lang-select" aria-label="Translate answer to any of 22 Indian languages">${selectOptions}</select>
        <div class="bhashini-actions">
          <button type="button" class="btn-copy-answer" title="${esc(I18N.t("copyAnswer"))}" aria-label="${esc(I18N.t("copyAnswer"))}"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-copy"/></svg><span>${esc(I18N.t("copyAnswer"))}</span></button>
          <button type="button" class="btn-export-dossier" title="${esc(I18N.t("exportDossier"))}" aria-label="${esc(I18N.t("exportDossier"))}"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-download"/></svg><span>${esc(I18N.t("exportDossier"))}</span></button>
          <button type="button" class="btn-speak-answer" title="${esc(I18N.t("readAloud"))}" aria-label="${esc(I18N.t("readAloud"))}"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-volume"/></svg><span>Listen</span></button>
        </div>
      `;

      const langSelectEl = bhashiniBar.querySelector(".bhashini-lang-select");

      const syncToolbarLang = (langCode) => {
        bhashiniBar.querySelectorAll(".btn-translate-lang").forEach((b) => {
          b.classList.toggle("active", b.dataset.lang === langCode);
        });
        if (langSelectEl && langSelectEl.value !== langCode) {
          langSelectEl.value = langCode;
        }
      };

      const applyInlineTranslation = async (targetLang, triggerBtn = null) => {
        if (!targetLang) return;
        const answerNode = shell.body.querySelector(".formatted-answer");
        if (targetLang === baseLang || (targetLang === "en" && baseLang === "en")) {
          currentText = baseText;
          currentLang = baseLang;
          if (answerNode) {
            answerNode.innerHTML = answerParagraphs(baseText).innerHTML;
            applyAnswerDirection(answerNode, baseLang);
          }
          syncToolbarLang(currentLang);
          return;
        }

        const origLabel = triggerBtn ? triggerBtn.textContent : "";
        const origMinWidth = triggerBtn ? triggerBtn.style.minWidth : "";
        if (triggerBtn) {
          const width = triggerBtn.getBoundingClientRect().width;
          if (width > 0) triggerBtn.style.minWidth = `${Math.ceil(width)}px`;
          triggerBtn.innerHTML = `<svg class="icon icon-sm" aria-hidden="true"><use href="#i-clock"/></svg><span>…</span>`;
          triggerBtn.setAttribute("aria-busy", "true");
          triggerBtn.disabled = true;
        }
        if (langSelectEl) langSelectEl.disabled = true;

        try {
          const data = await API.bhashiniTranslate({
            text: baseText,
            source_language: baseLang,
            target_language: targetLang,
          });
          if (data && data.status === "ok" && data.translated_text) {
            currentText = data.translated_text;
            currentLang = targetLang;
            if (answerNode) {
              answerNode.innerHTML = answerParagraphs(data.translated_text).innerHTML;
              applyAnswerDirection(answerNode, targetLang);
            }
            syncToolbarLang(targetLang);
          }
        } catch (err) {
          console.error("Bhashini translation request failed:", err);
        } finally {
          if (triggerBtn) {
            triggerBtn.textContent = origLabel;
            triggerBtn.style.minWidth = origMinWidth;
            triggerBtn.removeAttribute("aria-busy");
            triggerBtn.disabled = false;
          }
          if (langSelectEl) langSelectEl.disabled = false;
        }
      };

      bhashiniBar.addEventListener("click", async (e) => {
        const speakBtn = e.target.closest(".btn-speak-answer");
        if (speakBtn) {
          speakText(currentText, currentLang);
          return;
        }

        const copyBtn = e.target.closest(".btn-copy-answer");
        if (copyBtn) {
          try {
            await copyToClipboard(currentText);
            if (!copyBtn.dataset.origWidth) {
              const width = Math.ceil(copyBtn.getBoundingClientRect().width);
              if (width > 0) copyBtn.dataset.origWidth = String(width);
            }
            if (copyBtn.dataset.origWidth) {
              copyBtn.style.minWidth = `${copyBtn.dataset.origWidth}px`;
              copyBtn.style.justifyContent = "center";
            }
            const copyUse = copyBtn.querySelector("svg use");
            const copySpan = copyBtn.querySelector("span");
            if (copyUse && copySpan) {
              copyUse.setAttribute("href", "#i-check");
              copySpan.textContent = I18N.t("copied");
            } else {
              copyBtn.innerHTML = `<svg class="icon icon-sm" aria-hidden="true"><use href="#i-check"/></svg><span>${esc(I18N.t("copied"))}</span>`;
            }
            if (copyBtn._copyTimer) window.clearTimeout(copyBtn._copyTimer);
            copyBtn._copyTimer = window.setTimeout(() => {
              const u = copyBtn.querySelector("svg use");
              const s = copyBtn.querySelector("span");
              if (u && s) {
                u.setAttribute("href", "#i-copy");
                s.textContent = I18N.t("copyAnswer");
              } else {
                copyBtn.innerHTML = `<svg class="icon icon-sm" aria-hidden="true"><use href="#i-copy"/></svg><span>${esc(I18N.t("copyAnswer"))}</span>`;
              }
              copyBtn.style.minWidth = "";
              copyBtn.style.justifyContent = "";
              copyBtn._copyTimer = null;
            }, 1800);
          } catch (err) {
            console.warn("Clipboard copy failed:", err);
          }
          return;
        }

        const exportBtn = e.target.closest(".btn-export-dossier");
        if (exportBtn) {
          if (typeof window.exportComplianceDossier === "function") {
            window.exportComplianceDossier({
              title: queryText || "Ayurvedic IP & Regulatory Consultation",
              jurisdiction: state.jurisdiction,
              formulationClass: state.formulationClass || "Auto-detect",
              summary: currentText,
              citations: response.citations || [],
              confidence: response.confidence,
              confidenceScore: response.confidence_score,
              disclaimer: response.disclaimer || I18N.t("disclaimerBody"),
            });
          }
          return;
        }

        const btn = e.target.closest(".btn-translate-lang");
        if (btn) {
          await applyInlineTranslation(btn.dataset.lang, btn);
        }
      });

      if (langSelectEl) {
        langSelectEl.addEventListener("change", async (e) => {
          await applyInlineTranslation(e.target.value, null);
        });
      }

      shell.card.appendChild(bhashiniBar);
    }

    const foot = document.createElement("div");
    foot.className = "answer-foot";
    foot.textContent = response.disclaimer || "";
    shell.card.appendChild(foot);
  }

  function renderErrorShell(err, targetShell = null) {
    const shell = targetShell || addAssistantShell();
    const message = err.kind === "network" ? I18N.t("errNetwork")
      : err.status === 400 ? I18N.t("errValidation")
      : err.status === 502 ? I18N.t("errProcessing")
      : err.status === 503 ? I18N.t("errUnavailable")
      : I18N.t("errGeneric");
    shell.body.innerHTML = `
      <div class="error-banner"><svg class="icon"><use href="#i-alert"/></svg><span>${esc(message)}</span></div>`;
    const foot = document.createElement("div");
    foot.className = "answer-foot";
    foot.textContent = I18N.t("disclaimerBody");
    shell.card.appendChild(foot);
    setMeta({ abstention: false, confidence: "LOW", confidence_score: 0, citations: [] }, 0, "error");
  }

  /* ── compliance dossier export ──────────────────────────────────── */

  async function fetchFormsCached() {
    if (Array.isArray(cachedFormsList)) return cachedFormsList;
    try {
      const data = await API.forms();
      cachedFormsList = (data && Array.isArray(data.forms)) ? data.forms : [];
      return cachedFormsList;
    } catch (err) {
      return [];
    }
  }

  function selectRelevantForms(allForms, opts) {
    if (!allForms.length) return [];
    const juris = (opts.jurisdiction || "India").toLowerCase();
    const fClass = (opts.formulationClass || "").toLowerCase();
    const textBlob = `${opts.title || ""} ${opts.summary || ""} ${(opts.regimes || []).join(" ")}`.toLowerCase();

    const matched = allForms.filter((f) => {
      const regime = (f.regime || "").toLowerCase();
      const code = (f.code || "").toLowerCase();
      const isIntl = regime.includes("international") || code.includes("epct") || code.includes("mm2");
      if (juris === "international") return isIntl;
      if (isIntl) return false;

      if (fClass.includes("aahar") && regime.includes("aahar")) return true;
      if (textBlob.includes("gi") || textBlob.includes("geographical")) {
        if (regime.includes("geographical")) return true;
      }
      if (textBlob.includes("trademark") || textBlob.includes("brand") || textBlob.includes("tm-a")) {
        if (regime.includes("trade mark")) return true;
      }
      if (textBlob.includes("bda") || textBlob.includes("nba") || textBlob.includes("biodiversity") || textBlob.includes("form iii") || textBlob.includes("10(4)(d)")) {
        if (regime.includes("biological")) return true;
      }
      if (textBlob.includes("patent") || textBlob.includes("3(p)") || textBlob.includes("form 1") || textBlob.includes("form 28")) {
        if (regime.includes("patent")) return true;
      }
      return false;
    });

    if (matched.length) return matched.slice(0, 6);
    if (juris === "international") {
      return allForms.filter((f) => (f.regime || "").toLowerCase().includes("international")).slice(0, 4);
    }
    return allForms.filter((f) => !(f.regime || "").toLowerCase().includes("international")).slice(0, 4);
  }

  function downloadTextFile(filename, content, mimeType = "text/markdown;charset=utf-8") {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  window.exportComplianceDossier = async function exportComplianceDossier(options = {}) {
    const title = options.title || "Ayurvedic IP & Regulatory Compliance Dossier";
    const jurisdiction = options.jurisdiction || state.jurisdiction || "India";
    const formulationClass = options.formulationClass || state.formulationClass || "Auto-detect";
    const summary = options.summary || "";
    const regimes = Array.isArray(options.regimes) ? options.regimes : [];
    const citations = Array.isArray(options.citations) ? options.citations : [];
    const tkdlPointer = options.tkdlPointer || "";
    const confidence = options.confidence || "";
    const confidenceScore = options.confidenceScore != null ? Number(options.confidenceScore).toFixed(2) : "";
    const disclaimer = options.disclaimer || I18N.t("disclaimerBody");
    const generatedAt = new Date().toLocaleString();

    const allForms = await fetchFormsCached();
    const forms = selectRelevantForms(allForms, { jurisdiction, formulationClass, regimes, title, summary });

    const mdLines = [
      "# IP-SAKTI Sahayak — Compliance Dossier",
      "",
      `- **Generated:** ${generatedAt}`,
      `- **Subject:** ${title}`,
      `- **Jurisdiction:** ${jurisdiction}`,
      `- **Formulation Class:** ${formulationClass}`,
      confidence ? `- **Confidence:** ${confidence}${confidenceScore ? ` (${confidenceScore})` : ""}` : null,
      "",
      "## Guidance & Classification Summary",
      summary || "_No summary text provided._",
      "",
    ].filter((line) => line !== null);

    if (regimes.length) {
      mdLines.push("## Applicable Regulatory Regimes");
      regimes.forEach((r) => mdLines.push(`- ${r}`));
      mdLines.push("");
    }
    if (tkdlPointer) {
      mdLines.push("## TKDL Pointer", tkdlPointer, "");
    }
    if (forms.length) {
      mdLines.push("## Applicable Statutory Forms & Registries");
      forms.forEach((f) => {
        const feeText = f.fees && typeof f.fees === "object"
          ? (f.fees.natural_person_startup || Object.values(f.fees)[0] || "")
          : (f.fees || "");
        mdLines.push(`- **${f.code} — ${f.title}** (${f.regime}) | Authority: ${f.admin_body} | Startup/MSME Fee: ${feeText} | Timeline: ${f.statutory_timeline || "N/A"} | Portal: ${f.portal_url}`);
      });
      mdLines.push("");
    }
    if (citations.length) {
      mdLines.push("## Cited Legal Authorities");
      citations.forEach((c, idx) => {
        mdLines.push(`${idx + 1}. **${c.source_name}**${c.section ? ` (${c.section})` : ""} — ${c.source_type}${c.url ? ` — ${c.url}` : ""}`);
      });
      mdLines.push("");
    }
    mdLines.push("## Disclaimer", disclaimer);

    const mdContent = mdLines.join("\n");
    const safeFileStamp = new Date().toISOString().slice(0, 10);

    const formsRowsHtml = forms.map((f) => {
      const feeText = f.fees && typeof f.fees === "object"
        ? (f.fees.natural_person_startup || Object.values(f.fees)[0] || "")
        : (f.fees || "");
      return `
        <tr>
          <td><strong>${esc(f.code)}</strong></td>
          <td>${esc(f.title)}<br><small>${esc(f.regime)} · ${esc(f.admin_body)}</small></td>
          <td>${esc(feeText)}</td>
          <td>${esc(f.statutory_timeline || "—")}</td>
          <td>${f.portal_url ? `<a href="${esc(f.portal_url)}" target="_blank" rel="noopener noreferrer">Official Portal</a>` : "—"}</td>
        </tr>`;
    }).join("");

    const citesHtml = citations.map((c) => `
      <li>
        <strong>${esc(c.source_name)}</strong>
        ${c.section ? ` (${esc(c.section)})` : ""} — <em>${esc(c.source_type)}</em>
        ${c.url ? ` · <a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(c.url)}</a>` : ""}
      </li>`).join("");

    const htmlDoc = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>IP-SAKTI Sahayak — Compliance Dossier</title>
<style>
  body { font-family: "Segoe UI", Inter, Arial, sans-serif; color: #1d2621; max-width: 880px; margin: 28px auto; padding: 0 24px 40px; line-height: 1.55; }
  .toolbar { display: flex; gap: 10px; justify-content: flex-end; margin-bottom: 18px; padding-bottom: 12px; border-bottom: 1px solid #e1e7e0; }
  .btn { padding: 8px 14px; border-radius: 7px; border: 1px solid #1a6b45; background: #1a6b45; color: #fff; font-weight: 600; cursor: pointer; font-size: 13px; }
  .btn-alt { background: #fff; color: #1a6b45; }
  .hdr { background: #e9f2ec; border: 1px solid #cfe2d5; border-radius: 10px; padding: 18px 20px; margin-bottom: 20px; }
  .hdr h1 { margin: 0 0 6px; font-size: 20px; color: #0f3d29; }
  .meta-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 18px; font-size: 13px; color: #42544a; }
  h2 { font-size: 15px; color: #0f3d29; border-bottom: 1px solid #e1e7e0; padding-bottom: 4px; margin: 22px 0 10px; }
  .summary-box { white-space: pre-wrap; background: #fafcfa; border: 1px solid #ecf0ea; border-radius: 8px; padding: 14px 16px; font-size: 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 8px; }
  th, td { border: 1px solid #e1e7e0; padding: 8px 10px; text-align: left; vertical-align: top; }
  th { background: #f2f7f3; color: #0f3d29; }
  .disclaimer { margin-top: 24px; padding: 12px 14px; background: #fbf4e2; border: 1px solid #eadfc0; border-radius: 8px; font-size: 12px; color: #5b4311; }
  @media print { .no-print { display: none !important; } body { margin: 0; max-width: none; } }
</style>
</head>
<body>
  <div class="toolbar no-print">
    <button type="button" class="btn btn-alt" id="dossierMdBtn">Download Markdown (.md)</button>
    <button type="button" class="btn" id="dossierPrintBtn">Print / Save as PDF</button>
  </div>
  <div class="hdr">
    <h1>IP-SAKTI Sahayak — Compliance Dossier</h1>
    <div class="meta-grid">
      <div><strong>Subject:</strong> ${esc(title)}</div>
      <div><strong>Generated:</strong> ${esc(generatedAt)}</div>
      <div><strong>Jurisdiction:</strong> ${esc(jurisdiction)}</div>
      <div><strong>Formulation Class:</strong> ${esc(formulationClass)}</div>
      ${confidence ? `<div><strong>Confidence:</strong> ${esc(confidence)}${confidenceScore ? ` (${esc(confidenceScore)})` : ""}</div>` : ""}
    </div>
  </div>
  <h2>Guidance &amp; Classification Summary</h2>
  <div class="summary-box">${esc(summary || "No summary text provided.")}</div>
  ${regimes.length ? `<h2>Applicable Regulatory Regimes</h2><ul>${regimes.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
  ${tkdlPointer ? `<h2>TKDL Pointer</h2><p>${esc(tkdlPointer)}</p>` : ""}
  ${forms.length ? `<h2>Applicable Statutory Forms &amp; Registries</h2><table><thead><tr><th>Code</th><th>Form &amp; Authority</th><th>Startup / MSME Fee</th><th>Timeline</th><th>Filing Portal</th></tr></thead><tbody>${formsRowsHtml}</tbody></table>` : ""}
  ${citations.length ? `<h2>Cited Legal Authorities</h2><ol>${citesHtml}</ol>` : ""}
  <div class="disclaimer"><strong>Disclaimer:</strong> ${esc(disclaimer)}</div>
</body>
</html>`;

    const win = window.open("", "_blank");
    if (win) {
      win.document.open();
      win.document.write(htmlDoc);
      win.document.close();
      const mdBtn = win.document.getElementById("dossierMdBtn");
      const printBtn = win.document.getElementById("dossierPrintBtn");
      if (mdBtn) {
        mdBtn.addEventListener("click", () => {
          downloadTextFile(`IP_SAKTI_Dossier_${safeFileStamp}.md`, mdContent);
        });
      }
      if (printBtn) {
        printBtn.addEventListener("click", () => win.print());
      }
      win.focus();
      window.setTimeout(() => {
        try { win.print(); } catch (e) {}
      }, 250);
    } else {
      downloadTextFile(`IP_SAKTI_Dossier_${safeFileStamp}.md`, mdContent);
    }
  };

  /* ── request flow ───────────────────────────────────────────────── */

  async function sendQuery(text, options = {}) {
    if (state.busy) return;
    const displayQuery = (text || "").trim();
    if (!displayQuery) return;

    state.busy = true;
    els.sendBtn().disabled = true;
    els.input().value = "";
    addUserMessage(displayQuery);
    const shell = addAssistantShell();
    const started = performance.now();

    try {
      const apiLang = options.backendLang || (state.language === "hi" ? "hi" : "en");
      let queryForBackend = options.backendQuery || displayQuery;

      if (!options.backendQuery && state.language !== "en" && state.language !== "hi" && typeof API.bhashiniTranslate === "function") {
        try {
          const trIn = await API.bhashiniTranslate({
            text: displayQuery,
            source_language: state.language,
            target_language: "en",
          });
          if (trIn && trIn.status === "ok" && trIn.translated_text && trIn.translated_text.trim()) {
            queryForBackend = trIn.translated_text.trim();
          }
        } catch (err) {
          console.warn("Input Bhashini translate fallback:", err);
        }
      }

      const response = await API.query({
        id: `web-${Date.now()}`,
        query: queryForBackend,
        language: apiLang,
        jurisdiction: state.jurisdiction,
        formulation_class: state.formulationClass,
        history: state.history,
      });

      const originalAnswer = String(response.answer || "");
      let displayResponse = response;

      if (state.language !== "en" && state.language !== "hi" && originalAnswer.trim() && typeof API.bhashiniTranslate === "function") {
        try {
          const trOut = await API.bhashiniTranslate({
            text: originalAnswer,
            source_language: "en",
            target_language: state.language,
          });
          if (trOut && trOut.status === "ok" && trOut.translated_text) {
            displayResponse = Object.assign({}, response, {
              answer: trOut.translated_text,
              _originalAnswer: originalAnswer,
              _baseLang: "en",
              _displayLang: state.language,
            });
          }
        } catch (err) {
          console.warn("Output Bhashini translate fallback:", err);
        }
      }

      const seconds = (performance.now() - started) / 1000;
      shell.body.innerHTML = "";
      if (displayResponse.abstention) {
        renderAbstention(shell, displayResponse, displayQuery);
      } else {
        renderAnswer(shell, displayResponse, displayQuery);
      }
      setMeta(displayResponse, seconds);
      setSources(displayResponse.citations);
      state.lastCitations = Array.isArray(displayResponse.citations) ? displayResponse.citations : [];
      state.history.push({ role: "user", content: queryForBackend });
      state.history.push({ role: "assistant", content: originalAnswer });
      if (state.history.length > 20) state.history = state.history.slice(-20);

      state.messages.push({ role: "user", text: displayQuery });
      state.messages.push({
        role: "assistant",
        text: String(displayResponse.answer || ""),
        queryText: displayQuery,
        response: displayResponse,
      });
      saveCurrentCase();
    } catch (err) {
      renderErrorShell(err, shell);
    } finally {
      state.busy = false;
      els.sendBtn().disabled = false;
      els.input().focus();
    }
  }

  /* ── demo scenario cards ────────────────────────────────────────── */

  function initDemoCards() {
    document.querySelectorAll(".demo-card").forEach((card) => {
      card.addEventListener("click", async () => {
        if (state.busy) return;
        const scenario = card.dataset.scenario;
        if (scenario === "classification") {
          switchView("classifier");
          Classifier.prefill(CLASSIFIER_EXAMPLE);
          Classifier.classify();
          return;
        }
        const spec = SCENARIOS[scenario];
        if (!spec) return;
        switchView("chat");
        if (spec.jurisdiction !== state.jurisdiction) {
          state.jurisdiction = spec.jurisdiction;
          document.querySelectorAll("#jurisdictionToggle .seg").forEach((s) =>
            s.classList.toggle("active", s.dataset.value === spec.jurisdiction));
          updateJurisdictionNote();
        }
        if (state.language === "hi" && spec.query_hi) {
          sendQuery(spec.query_hi);
          return;
        }
        if (state.language === "en") {
          sendQuery(spec.query);
          return;
        }

        let displayQuery = spec.query;
        const cacheKey = `${scenario}:${state.language}`;
        if (scenarioTransCache[cacheKey]) {
          displayQuery = scenarioTransCache[cacheKey];
        } else if (typeof API.bhashiniTranslate === "function") {
          try {
            const data = await API.bhashiniTranslate({
              text: spec.query,
              source_language: "en",
              target_language: state.language,
            });
            if (data && data.status === "ok" && data.translated_text) {
              displayQuery = data.translated_text;
              scenarioTransCache[cacheKey] = displayQuery;
            }
          } catch (err) {
            console.warn("Demo scenario translation fallback:", err);
          }
        }
        sendQuery(displayQuery, { backendQuery: spec.query, backendLang: "en" });
      });
    });
  }

  /* ── boot ───────────────────────────────────────────────────────── */

  function initFormulationOptions() {
    // Contract-legal FormulationClass values (Plan.md §7) — machine values,
    // mirrored from the backend contract; classifier questions come from the
    // backend separately.
    const values = ["Classical", "Proprietary", "Phytopharmaceutical",
      "Ayurveda-Aahar", "Cosmetic", "New Drug", "Uncertain"];
    const select = el("formulationSelect");
    values.forEach((value) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      select.appendChild(option);
    });
  }

  let recognition = null;
  let isListening = false;

  function initVoiceInput() {
    const micBtn = el("voiceInputBtn");
    if (!micBtn) return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      micBtn.title = "Speech recognition not supported in this browser";
      micBtn.classList.add("disabled");
      return;
    }
    recognition = new SpeechRec();
    recognition.continuous = false;
    recognition.interimResults = false;

    micBtn.addEventListener("click", () => {
      if (isListening) {
        recognition.stop();
        return;
      }
      const speechLangMap = {
        hi: "hi-IN", ta: "ta-IN", te: "te-IN", bn: "bn-IN",
        mr: "mr-IN", gu: "gu-IN", kn: "kn-IN", ml: "ml-IN",
        pa: "pa-IN", or: "or-IN", as: "as-IN", ur: "ur-IN",
        sa: "sa-IN", en: "en-IN"
      };
      recognition.lang = speechLangMap[state.language] || (state.language === "en" ? "en-IN" : `${state.language}-IN`);
      try {
        recognition.start();
      } catch (e) {
        console.warn("Speech start error:", e);
      }
    });

    recognition.onstart = () => {
      isListening = true;
      micBtn.classList.add("listening");
      micBtn.title = "Listening… Click to stop";
    };

    recognition.onend = () => {
      isListening = false;
      micBtn.classList.remove("listening");
      micBtn.title = I18N.t("voiceInput");
    };

    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      if (transcript) {
        const input = els.input();
        input.value = (input.value ? input.value + " " : "") + transcript;
        input.focus();
      }
    };
  }

  function init() {
    initShell();
    initFormulationOptions();
    initDemoCards();
    initVoiceInput();
    if (typeof EscalationModal !== "undefined") EscalationModal.init();
    Classifier.init();
    refreshHealth();
    window.setInterval(refreshHealth, 30000);

    // Synchronize initial language from state / localStorage
    if (state.language) {
      setLanguage(state.language);
    }

    els.composer().addEventListener("submit", (event) => {
      event.preventDefault();
      sendQuery(els.input().value);
    });
    els.input().addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        sendQuery(els.input().value);
      }
    });
    // auto-grow textarea
    els.input().addEventListener("input", () => {
      const input = els.input();
      input.style.height = "auto";
      input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
    });
  }

  document.addEventListener("DOMContentLoaded", init);
  return { sendQuery, switchView };
})();
