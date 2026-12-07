/* graph.js — Interactive HiDPI Force-Directed Ayurveda IP & Regulatory Knowledge Graph.
   Complies with SIH-26045 requirement: "A relational knowledge graph and agentic,
   multi-source orchestration deepen multi-step reasoning".
*/
"use strict";

const KnowledgeGraph = (() => {
  let graphData = null;
  let activeFilter = "all";
  let selectedNode = null;
  let hoveredNode = null;

  // Simulation & layout state
  let simNodes = [];
  let simLinks = [];
  let nodeMap = new Map();
  let adjacency = new Map();
  let logicalW = 700;
  let logicalH = 520;

  // Viewport transform (pan & zoom)
  const view = { x: 0, y: 0, scale: 1 };
  const MIN_SCALE = 0.45;
  const MAX_SCALE = 2.8;

  // Pointer interaction state
  let dragNode = null;
  let dragOffset = { x: 0, y: 0 };
  let isPanning = false;
  let panStart = { x: 0, y: 0 };
  let pointerDownPos = { x: 0, y: 0 };
  let pointerMoved = false;

  // Lifecycle & animation
  let listenersBound = false;
  let rafDrawId = null;
  let fadeRafId = null;
  let transitionAlpha = 1;

  const el = (id) => document.getElementById(id);

  const TYPE_COLORS = {
    formulation: "#2d7a4f",
    regime: "#1d4ed8",
    caselaw: "#b45309",
    authority: "#6b21a8",
    treaty: "#047857",
  };

  const TYPE_LABELS = {
    formulation: "Formulation",
    regime: "Statutory Regime",
    caselaw: "Landmark Case",
    authority: "Authority",
    treaty: "Treaty",
  };

  function esc(text) {
    const div = document.createElement("div");
    div.textContent = text == null ? "" : String(text);
    return div.innerHTML;
  }

  function isDarkMode() {
    return document.documentElement.getAttribute("data-theme") === "dark";
  }

  function getThemePalette() {
    const dark = isDarkMode();
    if (dark) {
      return {
        dark: true,
        canvasBg: "#0f172a",
        gridDot: "rgba(148, 163, 184, 0.16)",
        edgeStroke: "rgba(148, 163, 184, 0.36)",
        edgeActiveStroke: "#4ade80",
        edgeLabelText: "#94a3b8",
        edgePillBg: "rgba(6, 78, 59, 0.94)",
        edgePillBorder: "#34d399",
        edgePillText: "#ecfdf5",
        nodeStroke: "#0f172a",
        selectedRing: "#f8fafc",
        hoverRing: "#4ade80",
        labelText: "#e2e8f0",
        labelSelectedText: "#ffffff",
        labelHalo: "rgba(15, 23, 42, 0.92)",
        toolbarBg: "rgba(30, 41, 59, 0.92)",
        toolbarBorder: "#334155",
        toolbarText: "#e2e8f0",
        toolbarHoverBg: "#334155",
      };
    }
    return {
      dark: false,
      canvasBg: "#ffffff",
      gridDot: "rgba(100, 116, 139, 0.18)",
      edgeStroke: "#cbd5e1",
      edgeActiveStroke: "#1a6b45",
      edgeLabelText: "#64748b",
      edgePillBg: "rgba(240, 253, 244, 0.96)",
      edgePillBorder: "#86efac",
      edgePillText: "#14532d",
      nodeStroke: "#ffffff",
      selectedRing: "#0f172a",
      hoverRing: "#1a6b45",
      labelText: "#334155",
      labelSelectedText: "#0f172a",
      labelHalo: "rgba(255, 255, 255, 0.92)",
      toolbarBg: "rgba(255, 255, 255, 0.92)",
      toolbarBorder: "#e1e7e0",
      toolbarText: "#1d2621",
      toolbarHoverBg: "#e9f2ec",
    };
  }

  async function loadData() {
    if (graphData) return graphData;
    try {
      const resp = await fetch("/api/knowledge-graph");
      if (!resp.ok) throw new Error("Failed to load Knowledge Graph");
      graphData = await resp.json();
      return graphData;
    } catch (err) {
      console.error("Knowledge Graph error:", err);
      return null;
    }
  }

  function syncCanvasSize() {
    const canvas = el("kgCanvas");
    if (!canvas) return null;
    const card = canvas.parentElement;
    const fallbackW = card ? Math.max(320, card.clientWidth - 24) : 700;
    const w = Math.max(320, Math.floor(canvas.clientWidth || fallbackW || 700));
    const h = Math.max(420, Math.floor(canvas.clientHeight || 520));
    const dpr = Math.max(1, window.devicePixelRatio || 1);

    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    logicalW = w;
    logicalH = h;
    return { canvas, ctx: canvas.getContext("2d"), w, h, dpr };
  }

  function getClusterAnchors(w, h) {
    const cx = w / 2;
    const cy = h / 2;
    const rx = Math.min(w * 0.29, 240);
    const ry = Math.min(h * 0.29, 175);
    return {
      regime:      { x: cx,              y: cy - ry * 0.12 },
      formulation: { x: cx - rx * 0.95,  y: cy - ry * 0.48 },
      authority:   { x: cx + rx * 0.95,  y: cy - ry * 0.35 },
      caselaw:     { x: cx - rx * 0.72,  y: cy + ry * 0.80 },
      treaty:      { x: cx + rx * 0.76,  y: cy + ry * 0.78 },
    };
  }

  function buildSimulation() {
    if (!graphData) return;
    syncCanvasSize();

    let rawNodes = graphData.nodes || [];
    let rawLinks = graphData.links || [];

    if (activeFilter !== "all") {
      rawNodes = rawNodes.filter((n) => n.type === activeFilter);
      const visibleIds = new Set(rawNodes.map((n) => n.id));
      rawLinks = rawLinks.filter((l) => visibleIds.has(l.source) && visibleIds.has(l.target));
    }

    // Degree count for node sizing & visual prominence
    const degreeMap = new Map();
    rawNodes.forEach((n) => degreeMap.set(n.id, 0));
    rawLinks.forEach((l) => {
      degreeMap.set(l.source, (degreeMap.get(l.source) || 0) + 1);
      degreeMap.set(l.target, (degreeMap.get(l.target) || 0) + 1);
    });

    const anchors = getClusterAnchors(logicalW, logicalH);
    const typeCounts = new Map();
    rawNodes.forEach((n) => typeCounts.set(n.type, (typeCounts.get(n.type) || 0) + 1));
    const typeIndices = new Map();

    nodeMap = new Map();
    adjacency = new Map();

    simNodes = rawNodes.map((n) => {
      const idx = typeIndices.get(n.type) || 0;
      typeIndices.set(n.type, idx + 1);
      const total = typeCounts.get(n.type) || 1;
      const anchor = activeFilter === "all"
        ? (anchors[n.type] || { x: logicalW / 2, y: logicalH / 2 })
        : { x: logicalW / 2, y: logicalH / 2 };

      const spread = activeFilter === "all" ? 44 : Math.min(logicalW, logicalH) * 0.28;
      const angle = (idx / total) * Math.PI * 2 + 0.35;
      const deg = degreeMap.get(n.id) || 0;

      const node = {
        ...n,
        x: anchor.x + spread * Math.cos(angle),
        y: anchor.y + spread * Math.sin(angle),
        vx: 0,
        vy: 0,
        degree: deg,
        radius: Math.min(20, 12 + Math.floor(deg * 0.9)),
      };
      nodeMap.set(node.id, node);
      adjacency.set(node.id, new Set());
      return node;
    });

    simLinks = [];
    rawLinks.forEach((l) => {
      const src = nodeMap.get(l.source);
      const tgt = nodeMap.get(l.target);
      if (!src || !tgt) return;
      simLinks.push({ ...l, sourceNode: src, targetNode: tgt });
      adjacency.get(src.id).add(tgt.id);
      adjacency.get(tgt.id).add(src.id);
    });

    runForceSimulation(180);
  }

  function runForceSimulation(ticks) {
    const nCount = simNodes.length;
    if (nCount === 0) return;

    const anchors = getClusterAnchors(logicalW, logicalH);
    const cx = logicalW / 2;
    const cy = logicalH / 2;
    const idealLen = activeFilter === "all" ? 116 : 104;
    const repelStrength = activeFilter === "all" ? 4800 : 5600;
    const padLeft = 72;
    const padRight = 108;
    const padY = 44;

    for (let tick = 0; tick < ticks; tick++) {
      const alpha = Math.max(0.05, 1 - tick / ticks);

      // 1. Pairwise node-node repulsion + label-row separation
      for (let i = 0; i < nCount; i++) {
        const a = simNodes[i];
        for (let j = i + 1; j < nCount; j++) {
          const b = simNodes[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          if (dx === 0 && dy === 0) {
            dx = 0.5;
            dy = 0.5;
          }
          const distSq = Math.max(480, dx * dx + dy * dy);
          const dist = Math.sqrt(distSq);
          const force = (repelStrength * alpha) / distSq;
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;

          a.vx -= fx;
          a.vy -= fy;
          b.vx += fx;
          b.vy += fy;

          // Extra gentle vertical push when two nodes sit in the same horizontal label band
          if (Math.abs(dy) < 28 && Math.abs(dx) < 125) {
            const labelPush = (28 - Math.abs(dy)) * 0.08 * alpha;
            const signY = dy >= 0 ? 1 : -1;
            a.vy -= signY * labelPush;
            b.vy += signY * labelPush;
          }
        }
      }

      // 2. Link spring attraction
      for (let i = 0; i < simLinks.length; i++) {
        const link = simLinks[i];
        const a = link.sourceNode;
        const b = link.targetNode;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const disp = dist - idealLen;
        const spring = disp * 0.048 * alpha;
        const fx = (dx / dist) * spring;
        const fy = (dy / dist) * spring;
        a.vx += fx;
        a.vy += fy;
        b.vx -= fx;
        b.vy -= fy;
      }

      // 3. Gentle cluster gravity + canvas centering
      for (let i = 0; i < nCount; i++) {
        const node = simNodes[i];
        const target = activeFilter === "all"
          ? (anchors[node.type] || { x: cx, y: cy })
          : { x: cx, y: cy };
        const grav = activeFilter === "all" ? 0.048 : 0.055;
        node.vx += (target.x - node.x) * grav * alpha;
        node.vy += (target.y - node.y) * grav * alpha;
      }

      // 4. Integrate & damp velocities with soft boundary containment
      for (let i = 0; i < nCount; i++) {
        const node = simNodes[i];
        node.vx *= 0.78;
        node.vy *= 0.78;
        const speed = Math.hypot(node.vx, node.vy);
        if (speed > 18) {
          node.vx = (node.vx / speed) * 18;
          node.vy = (node.vy / speed) * 18;
        }
        node.x += node.vx;
        node.y += node.vy;

        if (node.x < padLeft) node.x += (padLeft - node.x) * 0.35;
        if (node.x > logicalW - padRight) node.x -= (node.x - (logicalW - padRight)) * 0.35;
        if (node.y < padY) node.y += (padY - node.y) * 0.35;
        if (node.y > logicalH - padY) node.y -= (node.y - (logicalH - padY)) * 0.35;
      }
    }
  }

  function wrapLabelLines(label, maxChars) {
    const str = String(label || "");
    if (str.length <= maxChars) return [str];
    const words = str.split(" ");
    const lines = [];
    let current = "";
    words.forEach((word) => {
      if (!current) {
        current = word;
      } else if ((current + " " + word).length <= maxChars) {
        current += " " + word;
      } else {
        lines.push(current);
        current = word;
      }
    });
    if (current) lines.push(current);
    return lines.slice(0, 2);
  }

  function drawArrowhead(ctx, x1, y1, x2, y2, targetRadius, size) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    if (dist < targetRadius + 8) return;
    const angle = Math.atan2(dy, dx);
    const tipX = x2 - Math.cos(angle) * (targetRadius + 3.5);
    const tipY = y2 - Math.sin(angle) * (targetRadius + 3.5);

    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - size * Math.cos(angle - Math.PI / 7), tipY - size * Math.sin(angle - Math.PI / 7));
    ctx.lineTo(tipX - size * Math.cos(angle + Math.PI / 7), tipY - size * Math.sin(angle + Math.PI / 7));
    ctx.closePath();
    ctx.fill();
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawGrid(ctx, palette, w, h) {
    const step = 28 * view.scale;
    if (step < 10) return;
    const offsetX = ((view.x % step) + step) % step;
    const offsetY = ((view.y % step) + step) % step;

    ctx.fillStyle = palette.gridDot;
    for (let gx = offsetX; gx < w; gx += step) {
      for (let gy = offsetY; gy < h; gy += step) {
        ctx.fillRect(gx - 0.75, gy - 0.75, 1.5, 1.5);
      }
    }
  }

  function drawGraph() {
    if (!graphData) return;
    const info = syncCanvasSize();
    if (!info) return;
    const { ctx, w, h, dpr } = info;
    const palette = getThemePalette();

    // Sync canvas container background cleanly for dark mode
    const canvas = info.canvas;
    const card = canvas.closest(".kg-canvas-card");
    if (card) {
      card.style.background = palette.canvasBg;
      const legend = card.querySelector(".kg-legend");
      if (legend) {
        legend.style.background = palette.dark ? "#1e293b" : "#f8fafc";
        legend.style.color = palette.labelText;
      }
    }
    styleToolbar(palette);

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Subtle background dot grid
    drawGrid(ctx, palette, w, h);

    // Apply pan & zoom transform
    ctx.translate(view.x, view.y);
    ctx.scale(view.scale, view.scale);
    ctx.globalAlpha = transitionAlpha;

    // Determine hover/focus context
    const focusNode = hoveredNode && nodeMap.has(hoveredNode.id) ? nodeMap.get(hoveredNode.id) : null;
    const focusNeighbors = focusNode ? (adjacency.get(focusNode.id) || new Set()) : null;

    const isNodeFocused = (node) => !focusNode || node.id === focusNode.id || focusNeighbors.has(node.id);
    const isLinkFocused = (link) => focusNode && (link.source === focusNode.id || link.target === focusNode.id);

    // 1. Draw Links (dimmed/normal first, highlighted on top)
    const normalLinks = [];
    const activeLinks = [];
    simLinks.forEach((link) => {
      if (isLinkFocused(link)) activeLinks.push(link);
      else normalLinks.push(link);
    });

    const renderLink = (link, highlighted) => {
      const src = link.sourceNode;
      const tgt = link.targetNode;
      if (!src || !tgt) return;

      const baseAlpha = focusNode ? (highlighted ? 0.96 : 0.14) : 0.78;
      ctx.save();
      ctx.globalAlpha = transitionAlpha * baseAlpha;

      const strokeColor = highlighted
        ? (TYPE_COLORS[focusNode.type] || palette.edgeActiveStroke)
        : palette.edgeStroke;

      ctx.beginPath();
      ctx.moveTo(src.x, src.y);
      ctx.lineTo(tgt.x, tgt.y);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = highlighted ? 2.4 : 1.35;
      ctx.stroke();

      ctx.fillStyle = strokeColor;
      drawArrowhead(ctx, src.x, src.y, tgt.x, tgt.y, tgt.radius, highlighted ? 9 : 7);

      // Edge relationship label
      const selectedEdgesVisible = !focusNode && selectedNode && (link.source === selectedNode.id || link.target === selectedNode.id);
      if (highlighted || selectedEdgesVisible || (!focusNode && (view.scale >= 1.15 || activeFilter !== "all"))) {
        const midX = (src.x + tgt.x) / 2;
        const midY = (src.y + tgt.y) / 2;
        ctx.font = highlighted ? "600 10px 'Segoe UI', Inter, sans-serif" : "500 9.5px 'Segoe UI', Inter, sans-serif";
        const textW = ctx.measureText(link.label).width;
        const padX = 6;
        const pillW = textW + padX * 2;
        const pillH = 16;

        if (highlighted || selectedEdgesVisible) {
          drawRoundedRect(ctx, midX - pillW / 2, midY - pillH / 2, pillW, pillH, 5);
          ctx.fillStyle = palette.edgePillBg;
          ctx.fill();
          ctx.strokeStyle = highlighted ? strokeColor : palette.edgePillBorder;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = palette.edgePillText;
        } else {
          ctx.fillStyle = palette.labelHalo;
          ctx.fillRect(midX - textW / 2 - 2, midY - 6, textW + 4, 12);
          ctx.fillStyle = palette.edgeLabelText;
        }

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(link.label, midX, midY + 0.5);
      }

      ctx.restore();
    };

    normalLinks.forEach((l) => renderLink(l, false));
    activeLinks.forEach((l) => renderLink(l, true));

    // 2. Draw Nodes (dimmed first, focused/selected on top)
    const sortedNodes = [...simNodes].sort((a, b) => {
      const score = (n) => {
        if (focusNode && n.id === focusNode.id) return 4;
        if (selectedNode && n.id === selectedNode.id) return 3;
        if (isNodeFocused(n)) return 2;
        return 1;
      };
      return score(a) - score(b);
    });

    sortedNodes.forEach((node) => {
      const isSelected = selectedNode && selectedNode.id === node.id;
      const isHovered = focusNode && focusNode.id === node.id;
      const focused = isNodeFocused(node);
      const color = TYPE_COLORS[node.type] || "#475569";

      ctx.save();
      ctx.globalAlpha = transitionAlpha * (focused ? 1 : 0.22);

      // Outer glow ring for selected or hovered node
      if (isSelected || isHovered) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius + 7, 0, Math.PI * 2);
        ctx.fillStyle = isHovered ? `${color}38` : `${color}2b`;
        ctx.fill();
      }

      // Main circle
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();

      // Crisp border
      ctx.strokeStyle = isSelected ? palette.selectedRing : isHovered ? palette.hoverRing : palette.nodeStroke;
      ctx.lineWidth = isSelected || isHovered ? 2.6 : 2;
      ctx.stroke();

      // Inner center dot for hub/active nodes
      if (isSelected || isHovered) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
      }

      // Label with crisp halo for legibility over edges
      const lines = wrapLabelLines(node.label, 24);
      const fontSize = isSelected || isHovered ? 11.5 : 11;
      ctx.font = `${isSelected || isHovered ? "700" : "580"} ${fontSize}px 'Segoe UI', Inter, sans-serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";

      const labelX = node.x + node.radius + 6;
      const lineH = 13.5;
      const startY = node.y - ((lines.length - 1) * lineH) / 2;

      lines.forEach((line, idx) => {
        const ly = startY + idx * lineH;
        ctx.lineJoin = "round";
        ctx.lineWidth = 3.6;
        ctx.strokeStyle = palette.labelHalo;
        ctx.strokeText(line, labelX, ly);
        ctx.fillStyle = isSelected || isHovered ? palette.labelSelectedText : palette.labelText;
        ctx.fillText(line, labelX, ly);
      });

      ctx.restore();
    });

    ctx.restore();
  }

  function scheduleDraw() {
    if (rafDrawId) return;
    rafDrawId = window.requestAnimationFrame(() => {
      rafDrawId = null;
      drawGraph();
    });
  }

  function renderGraph() {
    if (!graphData) return;
    buildSimulation();
    transitionAlpha = 0.25;
    if (fadeRafId) window.cancelAnimationFrame(fadeRafId);

    const stepFade = () => {
      transitionAlpha = Math.min(1, transitionAlpha + 0.15);
      drawGraph();
      if (transitionAlpha < 1) {
        fadeRafId = window.requestAnimationFrame(stepFade);
      } else {
        fadeRafId = null;
      }
    };
    fadeRafId = window.requestAnimationFrame(stepFade);
  }

  function styleToolbar(palette) {
    const toolbar = el("kgFloatingToolbar");
    if (!toolbar) return;
    toolbar.style.background = palette.toolbarBg;
    toolbar.style.borderColor = palette.toolbarBorder;
    toolbar.style.color = palette.toolbarText;
    toolbar.querySelectorAll("button").forEach((btn) => {
      btn.style.color = palette.toolbarText;
      btn.style.borderColor = palette.toolbarBorder;
    });
    const zoomLabel = el("kgZoomLabel");
    if (zoomLabel) {
      zoomLabel.textContent = `${Math.round(view.scale * 100)}%`;
    }
    const showAllBtn = el("kgToolbarShowAllBtn");
    if (showAllBtn) {
      showAllBtn.style.display = activeFilter === "all" ? "none" : "inline-flex";
    }
  }

  function ensureToolbar() {
    const canvas = el("kgCanvas");
    if (!canvas) return;
    const card = canvas.closest(".kg-canvas-card") || canvas.parentElement;
    if (!card) return;

    if (el("kgFloatingToolbar")) return;

    const palette = getThemePalette();
    const toolbar = document.createElement("div");
    toolbar.id = "kgFloatingToolbar";
    toolbar.className = "kg-floating-toolbar";
    toolbar.setAttribute("role", "toolbar");
    toolbar.setAttribute("aria-label", "Knowledge graph viewport controls");
    toolbar.style.cssText = [
      "position:absolute",
      "top:18px",
      "right:18px",
      "z-index:5",
      "display:flex",
      "align-items:center",
      "gap:4px",
      "padding:4px 6px",
      `background:${palette.toolbarBg}`,
      `border:1px solid ${palette.toolbarBorder}`,
      "border-radius:9px",
      "box-shadow:0 2px 8px rgba(15, 23, 42, 0.08)",
      "backdrop-filter:blur(6px)",
      "font-size:12px",
    ].join(";");

    const btnStyle = [
      "width:28px",
      "height:26px",
      "display:inline-flex",
      "align-items:center",
      "justify-content:center",
      "border-radius:6px",
      `border:1px solid ${palette.toolbarBorder}`,
      "background:transparent",
      "font-weight:700",
      "font-size:14px",
      "line-height:1",
      "cursor:pointer",
      "padding:0",
    ].join(";");

    toolbar.innerHTML = `
      <button type="button" data-action="zoom-in" title="Zoom In (+)" aria-label="Zoom In" style="${btnStyle}">+</button>
      <button type="button" data-action="zoom-out" title="Zoom Out (−)" aria-label="Zoom Out" style="${btnStyle}">−</button>
      <button type="button" data-action="reset" title="Reset View (⟲)" aria-label="Reset View" style="${btnStyle}">⟲</button>
      <span id="kgZoomLabel" style="font-size:11px;font-weight:600;padding:0 4px;min-width:38px;text-align:center;opacity:0.8;">100%</span>
      <button type="button" id="kgToolbarShowAllBtn" data-action="show-all" title="Show All Node Types" style="${btnStyle}width:auto;padding:0 8px;font-size:11px;font-weight:600;display:none;">Show All</button>
    `;

    card.appendChild(toolbar);

    toolbar.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === "zoom-in") {
        zoomAtCenter(1.22);
      } else if (action === "zoom-out") {
        zoomAtCenter(1 / 1.22);
      } else if (action === "reset") {
        resetView();
      } else if (action === "show-all") {
        setActiveFilter("all");
      }
    });
  }

  function zoomAtPoint(factor, sx, sy) {
    const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * factor));
    if (Math.abs(nextScale - view.scale) < 0.001) return;
    const wx = (sx - view.x) / view.scale;
    const wy = (sy - view.y) / view.scale;
    view.scale = nextScale;
    view.x = sx - wx * nextScale;
    view.y = sy - wy * nextScale;
    scheduleDraw();
  }

  function zoomAtCenter(factor) {
    zoomAtPoint(factor, logicalW / 2, logicalH / 2);
  }

  function resetView() {
    view.x = 0;
    view.y = 0;
    view.scale = 1;
    hoveredNode = null;
    renderGraph();
  }

  function setActiveFilter(filterValue) {
    activeFilter = filterValue || "all";
    document.querySelectorAll(".kg-filter-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.filter === activeFilter);
    });
    view.x = 0;
    view.y = 0;
    view.scale = 1;
    hoveredNode = null;
    renderGraph();
  }

  function screenToWorld(clientX, clientY) {
    const canvas = el("kgCanvas");
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      sx,
      sy,
      wx: (sx - view.x) / view.scale,
      wy: (sy - view.y) / view.scale,
    };
  }

  function findNodeAtWorld(wx, wy) {
    for (let i = simNodes.length - 1; i >= 0; i--) {
      const n = simNodes[i];
      if (Math.hypot(n.x - wx, n.y - wy) <= n.radius + 6) {
        return n;
      }
    }
    return null;
  }

  function selectNode(node) {
    if (!node) return;
    selectedNode = node;
    scheduleDraw();

    const inspector = el("kgInspector");
    if (!inspector || !graphData) return;

    const allNodes = graphData.nodes || [];
    const allLinks = graphData.links || [];
    const outgoing = allLinks.filter((l) => l.source === node.id);
    const incoming = allLinks.filter((l) => l.target === node.id);
    const badgeColor = TYPE_COLORS[node.type] || "#475569";
    const typeTitle = TYPE_LABELS[node.type] || String(node.type || "").toUpperCase();

    const relsHtml = `
      <div class="kg-rels">
        ${outgoing.map((l) => {
          const targetNode = allNodes.find((n) => n.id === l.target);
          return `<div class="kg-rel-item" data-jump-id="${esc(l.target)}" style="cursor:pointer;" title="Click to inspect ${esc(targetNode ? targetNode.label : l.target)}">
            <strong>${esc(node.label)}</strong>
            <span class="rel-tag">${esc(l.label)}</span>
            <strong>${esc(targetNode ? targetNode.label : l.target)}</strong>
          </div>`;
        }).join("")}
        ${incoming.map((l) => {
          const srcNode = allNodes.find((n) => n.id === l.source);
          return `<div class="kg-rel-item" data-jump-id="${esc(l.source)}" style="cursor:pointer;" title="Click to inspect ${esc(srcNode ? srcNode.label : l.source)}">
            <strong>${esc(srcNode ? srcNode.label : l.source)}</strong>
            <span class="rel-tag">${esc(l.label)}</span>
            <strong>${esc(node.label)}</strong>
          </div>`;
        }).join("")}
      </div>
    `;

    inspector.innerHTML = `
      <div class="card detail-content animate-fade">
        <div class="detail-top">
          <div>
            <span class="badge" style="background:${badgeColor}; color:#fff">${esc(typeTitle.toUpperCase())}</span>
            <h3>${esc(node.label)}</h3>
          </div>
          ${activeFilter !== "all" ? `<button type="button" class="btn-ghost btn-small" id="kgInspectorShowAll">Show All</button>` : ""}
        </div>
        <p class="kg-node-desc">${esc(node.desc)}</p>
        <h4>Connected Relationships (${outgoing.length + incoming.length})</h4>
        ${outgoing.length + incoming.length > 0 ? relsHtml : '<p class="muted">No direct links in current view.</p>'}
      </div>
    `;

    const showAllBtn = el("kgInspectorShowAll");
    if (showAllBtn) {
      showAllBtn.addEventListener("click", () => setActiveFilter("all"));
    }

    inspector.querySelectorAll("[data-jump-id]").forEach((item) => {
      item.addEventListener("click", () => {
        const targetId = item.dataset.jumpId;
        const targetRaw = allNodes.find((n) => n.id === targetId);
        if (!targetRaw) return;
        if (activeFilter !== "all" && targetRaw.type !== activeFilter) {
          setActiveFilter("all");
        }
        const liveNode = nodeMap.get(targetId) || targetRaw;
        selectNode(liveNode);
      });
    });
  }

  function bindCanvasInteractions() {
    const canvas = el("kgCanvas");
    if (!canvas) return;

    canvas.style.cursor = "grab";
    canvas.style.touchAction = "none";

    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const { sx, sy, wx, wy } = screenToWorld(e.clientX, e.clientY);
      const hit = findNodeAtWorld(wx, wy);
      pointerDownPos = { x: sx, y: sy };
      pointerMoved = false;

      if (hit) {
        dragNode = hit;
        dragOffset = { x: hit.x - wx, y: hit.y - wy };
        canvas.style.cursor = "grabbing";
      } else {
        isPanning = true;
        panStart = { x: sx - view.x, y: sy - view.y };
        canvas.style.cursor = "grabbing";
      }

      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      }
    });

    canvas.addEventListener("pointermove", (e) => {
      const { sx, sy, wx, wy } = screenToWorld(e.clientX, e.clientY);
      if (Math.hypot(sx - pointerDownPos.x, sy - pointerDownPos.y) > 3.5) {
        pointerMoved = true;
      }

      if (dragNode) {
        dragNode.x = wx + dragOffset.x;
        dragNode.y = wy + dragOffset.y;
        hoveredNode = dragNode;
        scheduleDraw();
        return;
      }

      if (isPanning) {
        view.x = sx - panStart.x;
        view.y = sy - panStart.y;
        scheduleDraw();
        return;
      }

      const hit = findNodeAtWorld(wx, wy);
      const prevId = hoveredNode ? hoveredNode.id : null;
      const nextId = hit ? hit.id : null;
      canvas.style.cursor = hit ? "pointer" : "grab";
      if (prevId !== nextId) {
        hoveredNode = hit;
        scheduleDraw();
      }
    });

    const endPointer = (e) => {
      if (dragNode && !pointerMoved) {
        selectNode(dragNode);
      }
      if (canvas.releasePointerCapture) {
        try { canvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      }
      const { wx, wy } = screenToWorld(e.clientX, e.clientY);
      const hit = findNodeAtWorld(wx, wy);
      dragNode = null;
      isPanning = false;
      canvas.style.cursor = hit ? "pointer" : "grab";
    };

    canvas.addEventListener("pointerup", endPointer);
    canvas.addEventListener("pointercancel", () => {
      dragNode = null;
      isPanning = false;
      canvas.style.cursor = "grab";
    });

    canvas.addEventListener("pointerleave", () => {
      if (!dragNode && !isPanning && hoveredNode) {
        hoveredNode = null;
        scheduleDraw();
      }
    });

    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      const { sx, sy } = screenToWorld(e.clientX, e.clientY);
      const factor = Math.exp(-e.deltaY * 0.0012);
      zoomAtPoint(factor, sx, sy);
    }, { passive: false });
  }

  function initFiltersAndEvents() {
    if (listenersBound) return;
    listenersBound = true;

    document.querySelectorAll(".kg-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        setActiveFilter(btn.dataset.filter || "all");
      });
    });

    const searchInput = el("kgSearchInput");
    if (searchInput) {
      searchInput.addEventListener("input", () => {
        if (!graphData) return;
        const query = searchInput.value.toLowerCase().trim();
        if (!query) return;
        const match = (graphData.nodes || []).find((n) => n.label.toLowerCase().includes(query));
        if (!match) return;
        if (activeFilter !== "all" && match.type !== activeFilter) {
          setActiveFilter("all");
        }
        const liveNode = nodeMap.get(match.id) || match;
        hoveredNode = liveNode;
        selectNode(liveNode);
      });
    }

    bindCanvasInteractions();

    window.addEventListener("theme:changed", () => {
      if (graphData) drawGraph();
    });

    let resizeTimer = null;
    window.addEventListener("resize", () => {
      if (!graphData) return;
      const viewEl = el("view-graph");
      if (viewEl && viewEl.classList.contains("hidden")) return;
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        renderGraph();
      }, 120);
    });
  }

  async function show() {
    await loadData();
    ensureToolbar();
    initFiltersAndEvents();
    renderGraph();
    if (graphData && graphData.nodes && graphData.nodes.length > 0 && !selectedNode) {
      const initial = nodeMap.get(graphData.nodes[0].id) || graphData.nodes[0];
      selectNode(initial);
    }
  }

  return { show };
})();
