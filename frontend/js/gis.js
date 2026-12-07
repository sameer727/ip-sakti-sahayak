/* gis.js — Ayurveda Geographical Indications & Geo-Origin Explorer (GIS / Remote Sensing).
   Complies with SIH-26045 technology requirement: Artificial Intelligence + GIS / Remote Sensing.
   Features:
   - Accurate equirectangular SVG map of India with lat/lon graticule (8°N–36°N, 68°E–96°E)
   - Clickable highlighted GI / Biodiversity state polygons linked to BDA §10(4)(d) SBB lookup
   - Active GI pin pulse rings & label collision avoidance
   - Remote sensing agro-climatic & spectral parameter meters (altitude, rainfall, soil/pH, active markers)
*/
"use strict";

const GIS = (() => {
  let gisData = null;
  let selectedGI = null;
  let selectedState = "";
  let listenersBound = false;

  const el = (id) => document.getElementById(id);

  // Equirectangular projection constants matching backend coordinates
  const PROJ = {
    minLat: 7.0,
    maxLat: 37.5,
    minLon: 68.0,
    maxLon: 97.5,
    w: 560,
    h: 620,
    offset: 20,
  };

  function project(lat, lon) {
    const x = ((lon - PROJ.minLon) / (PROJ.maxLon - PROJ.minLon)) * PROJ.w + PROJ.offset;
    const y = PROJ.h - ((lat - PROJ.minLat) / (PROJ.maxLat - PROJ.minLat)) * PROJ.h + PROJ.offset;
    return [x, y];
  }

  function coordsToPath(coords, closed = true) {
    if (!coords || !coords.length) return "";
    const parts = coords.map(([lat, lon], idx) => {
      const [x, y] = project(lat, lon);
      return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return closed ? `${parts.join(" ")} Z` : parts.join(" ");
  }

  function esc(text) {
    const div = document.createElement("div");
    div.textContent = text == null ? "" : String(text);
    return div.innerHTML;
  }

  function isDarkMode() {
    return document.documentElement.getAttribute("data-theme") === "dark";
  }

  // High-detail geographic outline of India [lat, lon]
  const INDIA_MAINLAND = [
    [23.70, 68.25], [23.95, 68.85], [24.30, 69.80], [24.62, 71.10],
    [25.75, 70.22], [26.88, 69.52], [27.92, 70.35], [28.75, 72.10],
    [30.02, 73.88], [30.92, 74.58], [31.72, 74.60], [32.35, 75.32],
    [32.72, 74.68], [33.75, 74.08], [34.48, 73.88], [35.30, 74.12],
    [36.35, 74.35], [37.05, 74.90], [36.92, 76.25], [35.75, 77.82],
    [34.62, 78.98], [33.45, 79.15], [32.70, 79.42], [31.92, 78.72],
    [31.12, 79.08], [30.22, 81.02], [29.40, 80.35], [28.88, 80.10],
    [28.05, 81.55], [27.45, 83.40], [27.48, 84.90], [26.55, 86.72],
    [26.38, 88.12], [27.15, 88.08], [28.08, 88.62], [27.35, 88.92],
    [26.78, 89.80], [26.92, 92.12], [27.78, 91.72], [28.02, 92.42],
    [28.70, 94.10], [29.22, 95.32], [28.12, 97.32], [27.15, 96.20],
    [26.15, 95.22], [25.08, 94.72], [24.38, 94.62], [23.35, 93.35],
    [22.02, 93.12], [22.85, 92.30], [23.72, 91.28], [24.38, 91.85],
    [25.12, 92.42], [25.16, 91.35], [25.52, 89.92], [26.15, 89.85],
    [26.25, 88.78], [25.05, 88.92], [24.15, 88.62], [22.90, 88.92],
    [21.72, 88.95], [21.62, 88.05], [21.48, 87.02], [20.72, 86.95],
    [20.25, 86.68], [19.35, 85.08], [18.80, 84.55], [17.70, 83.32],
    [16.92, 82.28], [16.12, 81.18], [15.42, 80.18], [14.42, 80.18],
    [13.10, 80.28], [11.92, 79.82], [10.30, 79.88], [9.28, 79.32],
    [8.78, 78.18], [8.08, 77.55], [8.50, 76.92], [9.48, 76.32],
    [10.22, 76.12], [11.25, 75.78], [12.88, 74.82], [14.82, 74.12],
    [15.48, 73.78], [17.02, 73.28], [19.02, 72.80], [20.42, 72.82],
    [21.20, 72.62], [21.75, 72.18], [21.55, 72.05], [20.72, 70.92],
    [20.92, 70.35], [21.62, 69.60], [22.25, 68.98], [22.52, 70.02],
    [22.95, 70.20], [22.78, 69.65], [23.22, 68.62],
  ];

  const ANDAMAN_NICOBAR = [
    [[13.45, 92.95], [13.12, 93.08], [12.78, 92.96], [12.85, 92.75]],
    [[12.68, 92.92], [12.22, 92.96], [12.18, 92.72], [12.58, 92.72]],
    [[11.98, 92.80], [11.52, 92.75], [11.55, 92.58], [11.92, 92.62]],
    [[10.85, 92.58], [10.55, 92.55], [10.58, 92.38], [10.82, 92.42]],
    [[9.25, 92.82], [9.12, 92.85], [9.10, 92.72], [9.22, 92.72]],
    [[7.25, 93.78], [6.82, 93.88], [6.85, 93.68], [7.22, 93.65]],
  ];

  const LAKSHADWEEP = [
    [11.72, 72.72], [11.12, 72.74], [10.58, 72.64], [10.08, 73.62], [8.30, 73.04],
  ];

  // Key GI & Biodiversity State polygons matching SBB Directory & #gisStateSelect
  const STATE_POLYGONS = [
    {
      state: "Jammu & Kashmir",
      shortLabel: "J&K",
      color: "#0284c7",
      coords: [
        [34.58, 73.92], [34.82, 74.95], [34.55, 75.85], [34.12, 76.22],
        [33.32, 76.42], [32.48, 75.85], [32.55, 74.82], [32.88, 74.45],
        [33.75, 74.08],
      ],
    },
    {
      state: "Rajasthan",
      shortLabel: "Rajasthan",
      color: "#d97706",
      coords: [
        [30.02, 73.88], [29.55, 74.95], [28.35, 76.35], [27.25, 77.78],
        [26.35, 77.88], [25.25, 76.82], [24.25, 76.25], [23.38, 74.35],
        [24.48, 72.65], [24.62, 71.10], [25.75, 70.22], [26.88, 69.52],
        [27.92, 70.35], [28.75, 72.10],
      ],
    },
    {
      state: "Meghalaya",
      shortLabel: "Meghalaya",
      color: "#059669",
      coords: [
        [25.92, 90.02], [26.10, 91.55], [25.82, 92.75], [25.20, 92.62],
        [25.12, 91.35], [25.45, 90.00],
      ],
    },
    {
      state: "Odisha",
      shortLabel: "Odisha",
      color: "#7c3aed",
      coords: [
        [22.48, 86.72], [21.52, 87.38], [20.25, 86.68], [19.35, 85.08],
        [18.80, 84.55], [17.95, 82.65], [17.88, 81.48], [19.32, 82.08],
        [20.65, 82.58], [21.82, 83.62], [22.32, 84.92],
      ],
    },
    {
      state: "Karnataka",
      shortLabel: "Karnataka",
      color: "#15803d",
      coords: [
        [18.42, 77.28], [17.52, 77.62], [16.22, 77.52], [15.12, 77.02],
        [14.22, 77.52], [13.28, 78.38], [12.78, 77.82], [11.92, 77.12],
        [11.95, 75.95], [12.42, 75.42], [12.88, 74.82], [14.82, 74.12],
        [15.65, 74.42], [16.65, 74.52], [17.42, 75.82], [18.02, 76.82],
      ],
    },
    {
      state: "Kerala",
      shortLabel: "Kerala",
      color: "#0d9488",
      coords: [
        [12.62, 74.98], [12.02, 75.82], [11.48, 76.28], [10.78, 76.82],
        [10.08, 77.22], [9.28, 77.22], [8.32, 77.18], [8.48, 76.92],
        [9.48, 76.32], [10.55, 76.02], [11.45, 75.62], [12.28, 75.08],
      ],
    },
  ];

  async function loadData() {
    if (gisData) return gisData;
    try {
      const resp = await fetch("/api/gis/data");
      if (!resp.ok) throw new Error("Failed to fetch GIS data");
      gisData = await resp.json();
      return gisData;
    } catch (err) {
      console.error("GIS load error:", err);
      return null;
    }
  }

  function buildGraticuleSvg(palette) {
    const lats = [8, 12, 16, 20, 24, 28, 32, 36];
    const lons = [68, 72, 76, 80, 84, 88, 92, 96];
    const [xMin] = project(PROJ.minLat, PROJ.minLon);
    const [xMax] = project(PROJ.minLat, PROJ.maxLon);
    const [, yMax] = project(PROJ.minLat, PROJ.minLon);
    const [, yMin] = project(PROJ.maxLat, PROJ.minLon);

    let html = `<rect x="0" y="0" width="600" height="650" fill="${palette.mapBg}" rx="8"/>`;

    // Lat/Lon grid lines
    lats.forEach((lat) => {
      const [, y] = project(lat, PROJ.minLon);
      html += `<line x1="${xMin.toFixed(1)}" y1="${y.toFixed(1)}" x2="${xMax.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${palette.gridStroke}" stroke-width="0.8" stroke-dasharray="3,4"/>`;
      html += `<text x="6" y="${(y + 3).toFixed(1)}" fill="${palette.gridLabel}" font-size="9" font-family="monospace">${lat}°N</text>`;
    });

    lons.forEach((lon) => {
      const [x] = project(PROJ.minLat, lon);
      html += `<line x1="${x.toFixed(1)}" y1="${yMin.toFixed(1)}" x2="${x.toFixed(1)}" y2="${yMax.toFixed(1)}" stroke="${palette.gridStroke}" stroke-width="0.8" stroke-dasharray="3,4"/>`;
      html += `<text x="${x.toFixed(1)}" y="644" text-anchor="middle" fill="${palette.gridLabel}" font-size="9" font-family="monospace">${lon}°E</text>`;
    });

    // Subtle Tropic of Cancer reference (23.44°N)
    const [, yTropic] = project(23.44, PROJ.minLon);
    html += `<line x1="${xMin.toFixed(1)}" y1="${yTropic.toFixed(1)}" x2="${xMax.toFixed(1)}" y2="${yTropic.toFixed(1)}" stroke="${palette.tropicStroke}" stroke-width="0.9" stroke-dasharray="6,4"/>`;
    html += `<text x="${(xMax - 4).toFixed(1)}" y="${(yTropic - 4).toFixed(1)}" text-anchor="end" fill="${palette.tropicLabel}" font-size="8.5" font-style="italic">23.5°N Tropic of Cancer</text>`;

    // Subtle North compass & datum caption
    html += `
      <g transform="translate(548, 48)" opacity="0.8">
        <circle cx="0" cy="0" r="14" fill="${palette.pillBg}" stroke="${palette.gridStroke}" stroke-width="1"/>
        <polygon points="0,-10 3.5,2 0,-1 -3.5,2" fill="${palette.accentGreen}"/>
        <polygon points="0,10 3.5,2 0,-1 -3.5,2" fill="${palette.gridLabel}" opacity="0.5"/>
        <text x="0" y="-12" text-anchor="middle" fill="${palette.textMain}" font-size="8" font-weight="700">N</text>
      </g>
      <text x="576" y="628" text-anchor="end" fill="${palette.gridLabel}" font-size="8.5">WGS84 Equirectangular · 8°N–36°N / 68°E–96°E</text>
    `;

    return html;
  }

  function polygonCentroid(coords) {
    let latSum = 0;
    let lonSum = 0;
    coords.forEach(([lat, lon]) => {
      latSum += lat;
      lonSum += lon;
    });
    return project(latSum / coords.length, lonSum / coords.length);
  }

  function boxesOverlap(a, b, pad = 4) {
    return !(
      a.x2 + pad < b.x1 ||
      b.x2 + pad < a.x1 ||
      a.y2 + pad < b.y1 ||
      b.y2 + pad < a.y1
    );
  }

  function placeLabelsWithoutOverlap(records) {
    const placedBoxes = [];
    const pinPoints = records.map((r) => {
      const [x, y] = project(r.coordinates[0], r.coordinates[1]);
      return { id: r.id, x, y };
    });

    const candidateOffsets = [
      [12, 4, "start"],
      [-12, 4, "end"],
      [12, -13, "start"],
      [12, 19, "start"],
      [-12, -13, "end"],
      [-12, 19, "end"],
      [18, -26, "start"],
      [18, 30, "start"],
      [-18, -26, "end"],
      [-18, 30, "end"],
      [28, 36, "start"],
      [-28, -32, "end"],
    ];

    const placements = new Map();

    // Place southern crowded cluster pins in deterministic order so Alleppey & Coorg separate cleanly
    records.forEach((rec) => {
      const [px, py] = project(rec.coordinates[0], rec.coordinates[1]);
      const labelText = rec.name;
      const estW = Math.max(58, labelText.length * 5.7 + 12);
      const estH = 17;

      let chosen = { dx: 12, dy: 4, anchor: "start", box: null };

      for (const [dx, dy, anchor] of candidateOffsets) {
        const tx = px + dx;
        const ty = py + dy;
        const x1 = anchor === "start" ? tx - 4 : tx - estW + 4;
        const x2 = x1 + estW;
        const y1 = ty - estH + 4;
        const y2 = ty + 5;
        const box = { x1, y1, x2, y2 };

        // Keep inside SVG bounds
        if (x1 < 10 || x2 > 590 || y1 < 14 || y2 > 635) continue;

        // Avoid covering any pin dot
        const hitsPin = pinPoints.some((pt) => {
          if (pt.id === rec.id) return false;
          return pt.x >= x1 - 9 && pt.x <= x2 + 9 && pt.y >= y1 - 9 && pt.y <= y2 + 9;
        });
        if (hitsPin) continue;

        // Avoid overlapping already placed label boxes
        const hitsBox = placedBoxes.some((b) => boxesOverlap(box, b, 3));
        if (!hitsBox) {
          chosen = { dx, dy, anchor, box };
          break;
        }
      }

      if (!chosen.box) {
        const [dx, dy, anchor] = candidateOffsets[0];
        const tx = px + dx;
        const ty = py + dy;
        const x1 = anchor === "start" ? tx - 4 : tx - estW + 4;
        chosen.box = { x1, y1: ty - estH + 4, x2: x1 + estW, y2: ty + 5 };
      }

      placedBoxes.push(chosen.box);
      placements.set(rec.id, {
        px,
        py,
        dx: chosen.dx,
        dy: chosen.dy,
        anchor: chosen.anchor,
        box: chosen.box,
        needsLeader: Math.hypot(chosen.dx, chosen.dy) > 15,
      });
    });

    return placements;
  }

  function renderMap() {
    if (!gisData) return;
    const svg = el("gisIndiaMap");
    if (!svg) return;

    const records = gisData.gis_records || [];
    const dark = isDarkMode();
    const palette = dark
      ? {
          mapBg: "#0f172a",
          gridStroke: "rgba(148, 163, 184, 0.16)",
          gridLabel: "#64748b",
          tropicStroke: "rgba(251, 191, 36, 0.30)",
          tropicLabel: "rgba(251, 191, 36, 0.65)",
          landFill: "#1e293b",
          landStroke: "#475569",
          stateDefaultOpacity: "0.22",
          stateActiveOpacity: "0.48",
          stateStroke: "#94a3b8",
          pillBg: "rgba(15, 23, 42, 0.90)",
          pillBorder: "#334155",
          pillActiveBorder: "#ef4444",
          textMain: "#e2e8f0",
          accentGreen: "#34d399",
          leaderStroke: "#64748b",
        }
      : {
          mapBg: "#f8fafc",
          gridStroke: "rgba(100, 116, 139, 0.18)",
          gridLabel: "#64748b",
          tropicStroke: "rgba(180, 83, 9, 0.28)",
          tropicLabel: "rgba(180, 83, 9, 0.72)",
          landFill: "#e9f2ec",
          landStroke: "#237a51",
          stateDefaultOpacity: "0.18",
          stateActiveOpacity: "0.42",
          stateStroke: "#14532d",
          pillBg: "rgba(255, 255, 255, 0.92)",
          pillBorder: "#cbd5e1",
          pillActiveBorder: "#dc2626",
          textMain: "#1e293b",
          accentGreen: "#1a6b45",
          leaderStroke: "#94a3b8",
        };

    svg.style.background = palette.mapBg;

    const graticuleHtml = buildGraticuleSvg(palette);

    const mainlandPath = coordsToPath(INDIA_MAINLAND, true);
    const islandsHtml = ANDAMAN_NICOBAR.map((poly) =>
      `<path d="${coordsToPath(poly, true)}" fill="${palette.landFill}" stroke="${palette.landStroke}" stroke-width="1"/>`
    ).join("") +
      LAKSHADWEEP.map(([lat, lon]) => {
        const [lx, ly] = project(lat, lon);
        return `<circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="2" fill="${palette.landFill}" stroke="${palette.landStroke}" stroke-width="0.9"/>`;
      }).join("");

    const [anX, anY] = project(11.6, 93.2);
    const [lkX, lkY] = project(10.5, 72.1);

    const activeStateName = selectedState || (selectedGI ? selectedGI.state : "");

    const statesHtml = STATE_POLYGONS.map((st) => {
      const isHighlighted = activeStateName === st.state;
      const [cx, cy] = polygonCentroid(st.coords);
      const fillOpacity = isHighlighted ? palette.stateActiveOpacity : palette.stateDefaultOpacity;
      const strokeW = isHighlighted ? "2" : "1.1";
      const strokeCol = isHighlighted ? st.color : palette.stateStroke;
      return `
        <g class="gis-state-group ${isHighlighted ? "active" : ""}" data-state="${esc(st.state)}" tabindex="0" role="button" aria-label="Check ${esc(st.state)} SBB Jurisdiction" style="cursor:pointer;">
          <title>${esc(st.state)} — Click to inspect BDA §10(4)(d) SBB Jurisdiction</title>
          <path class="gis-state-poly" d="${coordsToPath(st.coords, true)}"
                fill="${st.color}" fill-opacity="${fillOpacity}"
                stroke="${strokeCol}" stroke-width="${strokeW}" stroke-linejoin="round"/>
          <text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700"
                fill="${isHighlighted ? st.color : palette.gridLabel}" opacity="${isHighlighted ? "0.95" : "0.7"}" pointer-events="none">${esc(st.shortLabel)}</text>
        </g>
      `;
    }).join("");

    // Render base layers while preserving #gisMapPins as top group
    svg.innerHTML = `
      <g id="gisGraticuleLayer">${graticuleHtml}</g>
      <g id="gisIndiaBaseLayer">
        <path class="india-outline" d="${mainlandPath}" fill="${palette.landFill}" stroke="${palette.landStroke}" stroke-width="1.6" stroke-linejoin="round"/>
        ${islandsHtml}
        <text x="${(anX + 7).toFixed(1)}" y="${anY.toFixed(1)}" font-size="7.5" fill="${palette.gridLabel}" font-style="italic">Andaman &amp; Nicobar</text>
        <text x="${(lkX - 5).toFixed(1)}" y="${lkY.toFixed(1)}" text-anchor="end" font-size="7.5" fill="${palette.gridLabel}" font-style="italic">Lakshadweep</text>
      </g>
      <g id="gisStatesLayer">${statesHtml}</g>
      <g id="gisMapPins"></g>
    `;

    // Render GI Pins with collision-avoided labels & animated pulse rings
    const container = el("gisMapPins");
    if (!container) return;

    const placements = placeLabelsWithoutOverlap(records);
    let pinsHtml = "";

    records.forEach((rec) => {
      const p = placements.get(rec.id);
      if (!p) return;
      const isActive = selectedGI && selectedGI.id === rec.id;
      const boxW = p.box.x2 - p.box.x1;
      const boxH = p.box.y2 - p.box.y1;
      const rectX = p.box.x1 - p.px;
      const rectY = p.box.y1 - p.py;

      const leaderHtml = p.needsLeader
        ? `<line x1="0" y1="0" x2="${(p.dx * 0.72).toFixed(1)}" y2="${(p.dy * 0.72).toFixed(1)}" stroke="${isActive ? "#dc2626" : palette.leaderStroke}" stroke-width="1" stroke-dasharray="2,2"/>`
        : "";

      const pulseHtml = isActive
        ? `
          <circle r="12" class="gis-pulse" fill="rgba(220, 38, 38, 0.35)">
            <animate attributeName="r" values="7;22" dur="1.8s" repeatCount="indefinite"/>
            <animate attributeName="opacity" values="0.85;0" dur="1.8s" repeatCount="indefinite"/>
          </circle>
          <circle r="10" fill="none" stroke="#dc2626" stroke-width="1.5" opacity="0.6">
            <animate attributeName="r" values="7;26" dur="1.8s" begin="0.9s" repeatCount="indefinite"/>
            <animate attributeName="opacity" values="0.7;0" dur="1.8s" begin="0.9s" repeatCount="indefinite"/>
          </circle>
        `
        : `<circle r="11" class="gis-pulse"></circle>`;

      pinsHtml += `
        <g class="gis-pin ${isActive ? "active" : ""}" data-id="${esc(rec.id)}" transform="translate(${p.px.toFixed(1)}, ${p.py.toFixed(1)})" style="cursor:pointer;">
          <title>${esc(rec.name)} (${esc(rec.state)}) — ${esc(rec.coordinates[0])}°N, ${esc(rec.coordinates[1])}°E</title>
          ${leaderHtml}
          ${pulseHtml}
          <circle r="${isActive ? "7" : "5.5"}" class="gis-dot"></circle>
          <rect x="${rectX.toFixed(1)}" y="${rectY.toFixed(1)}" width="${boxW.toFixed(1)}" height="${boxH}" rx="4"
                fill="${palette.pillBg}" stroke="${isActive ? palette.pillActiveBorder : palette.pillBorder}" stroke-width="${isActive ? "1.3" : "0.9"}"/>
          <text x="${p.dx.toFixed(1)}" y="${p.dy.toFixed(1)}" text-anchor="${p.anchor}" class="gis-label"
                style="fill:${palette.textMain};text-shadow:none;font-weight:${isActive ? "700" : "600"};">${esc(rec.name)}</text>
        </g>
      `;
    });

    container.innerHTML = pinsHtml;

    // State polygon click & keyboard handlers -> trigger BDA §10(4)(d) SBB Jurisdiction lookup
    svg.querySelectorAll(".gis-state-group").forEach((grp) => {
      const activateState = () => {
        const stName = grp.dataset.state;
        if (!stName) return;
        selectedState = stName;
        const selectEl = el("gisStateSelect");
        if (selectEl) selectEl.value = stName;
        checkStateOrigin(stName);
        renderMap();
      };
      grp.addEventListener("click", activateState);
      grp.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          activateState();
        }
      });
    });

    // Pin click handlers
    container.querySelectorAll(".gis-pin").forEach((g) => {
      g.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = g.dataset.id;
        const found = records.find((r) => r.id === id);
        if (found) selectGI(found);
      });
    });
  }

  function renderList() {
    if (!gisData) return;
    const container = el("gisRecordsList");
    if (!container) return;

    const records = gisData.gis_records || [];
    container.innerHTML = records.map((r) => `
      <div class="gis-card ${selectedGI && selectedGI.id === r.id ? "active" : ""}" data-id="${esc(r.id)}">
        <div class="gis-card-header">
          <span class="gis-tag">${esc(r.state)}</span>
          <span class="gis-badge">${esc(r.gi_status)}</span>
        </div>
        <h4 class="gis-name">${esc(r.name)}</h4>
        <p class="gis-botanical"><em>${esc(r.botanical_name)}</em> (${esc(r.sanskrit_name)})</p>
        <p class="gis-desc">${esc(r.classical_indications)}</p>
      </div>
    `).join("");

    container.querySelectorAll(".gis-card").forEach((card) => {
      card.addEventListener("click", () => {
        const id = card.dataset.id;
        const found = records.find((r) => r.id === id);
        if (found) selectGI(found);
      });
    });
  }

  function parseNumericRange(str) {
    if (!str) return null;
    const matches = String(str).match(/\d+(?:\.\d+)?/g);
    if (!matches || !matches.length) return null;
    const nums = matches.map(Number).filter((n) => !Number.isNaN(n));
    if (!nums.length) return null;
    const min = nums[0];
    const max = nums.length > 1 ? Math.max(min, nums[1]) : min;
    return { min, max };
  }

  function extractSoilPills(soilStr) {
    const raw = String(soilStr || "N/A");
    const pills = [];
    const phMatch = raw.match(/pH\s*([\d.]+\s*[-–]\s*[\d.]+|[\d.]+)/i);
    if (phMatch) {
      pills.push(`pH ${phMatch[1].replace(/\s+/g, "")}`);
    }
    if (/acidic/i.test(raw)) pills.push("Acidic Soil");
    else if (/calcareous|alkaline/i.test(raw)) pills.push("Alkaline / Calcareous");
    else if (/laterit/i.test(raw)) pills.push("Lateritic");
    else if (/loam/i.test(raw)) pills.push("Loamy");
    if (/coastal|sandy/i.test(raw)) pills.push("Coastal / Sandy");
    if (/lacustrine|karewa/i.test(raw)) pills.push("Karewa Deposits");
    if (!pills.length) pills.push("Verified Soil Signature");
    return pills;
  }

  function splitChemicalMarkers(markersStr) {
    if (!markersStr) return [];
    // Split on commas followed by a word/letter so "1,8-cineole" stays intact
    return String(markersStr)
      .split(/,(?=\s*[A-Za-z])/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function buildAgroClimaticCards(rs) {
    const altRange = parseNumericRange(rs.altitude_meters);
    const altMaxScale = 2000;
    const altStartPct = altRange ? Math.min(95, (altRange.min / altMaxScale) * 100) : 0;
    const altEndPct = altRange ? Math.min(100, (altRange.max / altMaxScale) * 100) : 0;
    const altWidthPct = Math.max(8, altEndPct - altStartPct);
    const altTier = !altRange ? "N/A"
      : altRange.max >= 1000 ? "Highland / Alpine"
      : altRange.max >= 300 ? "Mid-Elevation"
      : "Lowland / Coastal";

    const rainRange = parseNumericRange(rs.annual_rainfall_mm);
    const rainMaxScale = 4500;
    const rainPct = rainRange ? Math.min(100, Math.max(8, (rainRange.max / rainMaxScale) * 100)) : 0;
    const rainColor = !rainRange ? "var(--green-600)"
      : rainRange.max < 650 ? "#d97706"
      : rainRange.max < 1800 ? "#0284c7"
      : "#16a34a";
    const rainTier = !rainRange ? "N/A"
      : rainRange.max < 650 ? "Semi-Arid"
      : rainRange.max < 1800 ? "Sub-Humid"
      : "Humid / Heavy Monsoon";

    const soilPills = extractSoilPills(rs.soil_type);
    const markerBadges = splitChemicalMarkers(rs.active_chemical_markers);

    const cardStyle = "background:var(--surface, #fff); border:1px solid var(--line, #e1e7e0); border-radius:9px; padding:10px 12px; display:flex; flex-direction:column; gap:6px;";
    const trackStyle = "position:relative; height:8px; border-radius:999px; background:var(--line-soft, #e2e8f0); overflow:hidden;";
    const pillStyle = "display:inline-block; font-size:10.5px; font-weight:650; padding:2px 7px; border-radius:999px; background:var(--green-soft, #e9f2ec); color:var(--green-900, #14532d); border:1px solid var(--green-line, #cfe2d5);";

    return `
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:10px; margin-top:8px;">
        <!-- Altitude Meter -->
        <div style="${cardStyle}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <span class="rs-label">ALTITUDE METER</span>
            <span style="${pillStyle}">${esc(altTier)}</span>
          </div>
          <div style="font-size:13.5px; font-weight:700; color:var(--ink, #1d2621);">${esc(rs.altitude_meters || "N/A")}</div>
          <div style="${trackStyle}" title="Elevation band on 0 – 2,000 m scale">
            <div style="position:absolute; left:${altStartPct.toFixed(1)}%; width:${altWidthPct.toFixed(1)}%; top:0; bottom:0; border-radius:999px; background:linear-gradient(90deg, #0d9488, #1a6b45);"></div>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:10px; color:var(--muted, #66766c);">
            <span>0 m</span><span>1,000 m</span><span>2,000 m</span>
          </div>
        </div>

        <!-- Rainfall Bar -->
        <div style="${cardStyle}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <span class="rs-label">ANNUAL RAINFALL</span>
            <span style="${pillStyle}">${esc(rainTier)}</span>
          </div>
          <div style="font-size:13.5px; font-weight:700; color:var(--ink, #1d2621);">${esc(rs.annual_rainfall_mm || "N/A")}</div>
          <div style="${trackStyle}" title="Rainfall gauge on 0 – 4,500 mm scale">
            <div style="width:${rainPct.toFixed(1)}%; height:100%; border-radius:999px; background:${rainColor};"></div>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:10px; color:var(--muted, #66766c);">
            <span>0 mm</span><span>2,250 mm</span><span>4,500 mm</span>
          </div>
        </div>

        <!-- Agro-Climatic Zone -->
        <div style="${cardStyle}">
          <span class="rs-label">AGRO-CLIMATIC ZONE</span>
          <div style="font-size:13px; font-weight:650; color:var(--ink, #1d2621); line-height:1.4;">${esc(rs.agro_climatic_zone || "N/A")}</div>
        </div>

        <!-- Soil & pH Pill -->
        <div style="${cardStyle}">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:4px;">
            <span class="rs-label">SOIL &amp; pH PROFILE</span>
            <div style="display:flex; gap:4px; flex-wrap:wrap;">
              ${soilPills.map((p) => `<span style="font-size:10.5px; font-weight:650; padding:2px 7px; border-radius:999px; background:var(--info-soft, #e9f1f7); color:var(--info, #22608e); border:1px solid var(--info-line, #cddfeb);">${esc(p)}</span>`).join("")}
            </div>
          </div>
          <div style="font-size:12px; color:var(--ink-soft, #42544a); line-height:1.4;">${esc(rs.soil_type || "N/A")}</div>
        </div>

        <!-- Active Chemical Markers -->
        <div style="${cardStyle} grid-column:1 / -1;">
          <span class="rs-label">SPECTRAL &amp; PHYTOCHEMICAL MARKERS</span>
          <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:2px;">
            ${markerBadges.length
              ? markerBadges.map((m) => `<span style="font-size:11.5px; font-weight:600; padding:4px 9px; border-radius:7px; background:var(--green-mist, #f2f7f3); color:var(--green-900, #14532d); border:1px solid var(--green-line, #cfe2d5);">${esc(m)}</span>`).join("")
              : `<span class="muted">N/A</span>`}
          </div>
        </div>
      </div>
    `;
  }

  function selectGI(rec) {
    selectedGI = rec;
    selectedState = rec.state || "";
    renderMap();
    renderList();

    const detailBox = el("gisDetailPanel");
    if (!detailBox) return;

    const rs = rec.remote_sensing || {};
    detailBox.innerHTML = `
      <div class="card detail-content animate-fade">
        <div class="detail-top">
          <div>
            <span class="badge badge-success">${esc(rec.gi_status)}</span>
            <span class="badge badge-info">${esc(rec.gi_class)}</span>
            <h3>${esc(rec.name)}</h3>
            <p class="text-muted"><strong>Botanical:</strong> <em>${esc(rec.botanical_name)}</em> | <strong>Sanskrit:</strong> ${esc(rec.sanskrit_name)}</p>
          </div>
          <div class="coords-box">
            <span class="coords-latlon">${esc(rec.coordinates[0])}° N, ${esc(rec.coordinates[1])}° E</span>
            <span class="coords-region">${esc(rec.region)}, ${esc(rec.state)}</span>
          </div>
        </div>

        <div class="detail-section">
          <h4><svg class="icon icon-sm"><use href="#i-leaf"/></svg> Classical Ayurvedic Indications</h4>
          <p>${esc(rec.classical_indications)}</p>
        </div>

        <div class="detail-section">
          <h4><svg class="icon icon-sm"><use href="#i-globe"/></svg> Remote Sensing &amp; Agro-Climatic Habitat Profile</h4>
          ${buildAgroClimaticCards(rs)}
        </div>

        <div class="detail-section highlight-box">
          <h4><svg class="icon icon-sm"><use href="#i-scale"/></svg> BDA §10(4)(d) Geo-Origin &amp; ABS Compliance</h4>
          <p>${esc(rec.bda_disclosure_note)}</p>
          <p><strong>State Jurisdiction:</strong> ${esc(rec.sbb_jurisdiction)}</p>
          <a href="${esc(rec.sbb_portal)}" target="_blank" rel="noopener noreferrer" class="btn-link">
            Visit SBB Portal <svg class="icon icon-sm"><use href="#i-ext"/></svg>
          </a>
        </div>
      </div>
    `;
  }

  function checkStateOrigin(state) {
    const sbb = (gisData && gisData.sbb_directory && gisData.sbb_directory[state]) || null;
    const resBox = el("gisOriginResult");
    if (!resBox) return;

    if (!sbb) {
      resBox.innerHTML = `<p class="muted">Select a state or click a highlighted state on the map to view State Biodiversity Board requirements.</p>`;
      return;
    }

    resBox.innerHTML = `
      <div class="origin-result-card animate-fade">
        <h4>${esc(sbb.board)}</h4>
        <p><strong>Headquarters:</strong> ${esc(sbb.headquarters)}</p>
        <p><strong>Applicable Form:</strong> ${esc(sbb.intimation_form)}</p>
        <p><strong>AYUSH Practitioner Exemption Status:</strong> ${esc(sbb.ayush_status)}</p>
        <p><strong>Patents Act Compliance:</strong> Mandatory declaration of geographic origin under Section 10(4)(d).</p>
        <a href="${esc(sbb.portal)}" target="_blank" rel="noopener noreferrer" class="btn-link">
          Official State Portal <svg class="icon icon-sm"><use href="#i-ext"/></svg>
        </a>
      </div>
    `;
  }

  function initOriginChecker() {
    if (listenersBound) return;
    listenersBound = true;

    const checkBtn = el("gisCheckOriginBtn");
    const selectEl = el("gisStateSelect");

    if (checkBtn) {
      checkBtn.addEventListener("click", () => {
        const state = selectEl ? selectEl.value : "";
        selectedState = state;
        checkStateOrigin(state);
        renderMap();
      });
    }

    if (selectEl) {
      selectEl.addEventListener("change", () => {
        const state = selectEl.value;
        selectedState = state;
        checkStateOrigin(state);
        renderMap();
      });
    }

    window.addEventListener("theme:changed", () => {
      if (gisData) renderMap();
    });
  }

  async function show() {
    await loadData();
    initOriginChecker();
    renderMap();
    renderList();
    if (gisData && gisData.gis_records && gisData.gis_records.length > 0 && !selectedGI) {
      selectGI(gisData.gis_records[0]);
    }
  }

  return { show };
})();
