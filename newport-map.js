(() => {
  "use strict";

  const mapElement = document.getElementById("municipal-map");
  const detail = document.getElementById("newport-detail");
  const view = document.getElementById("newport-view");
  const colorView = document.getElementById("newport-colors");
  const official = JSON.parse(document.getElementById("newport-official-data").textContent);
  const precinctSelect = document.getElementById("newport-precinct");
  const legend = document.getElementById("newport-legend");
  const wardList = document.getElementById("newport-ward-list");
  const buttons = [...wardList.querySelectorAll("[data-ward]")];
  const colors = { 1: "#eab0b7", 2: "#91c6db", 3: "#ccd89f" };
  const turnoutColors = ["#d5e3ed", "#9bb9d1", "#5982a7", "#224c72"];
  const ranges = ["Under 45%", "45–54.9%", "55–64.9%", "65% or more"];
  const labels = new Map();
  const wardInfo = new Map();
  const params = new URLSearchParams(location.search);
  let selected = Object.hasOwn(colors, params.get("ward")) ? params.get("ward") : "1";
  let selectedPrecinct = Object.hasOwn(official.precincts, params.get("precinct")) ? params.get("precinct") : "";
  if (selectedPrecinct) selected = official.precincts[selectedPrecinct].ward;
  let activeTab = location.hash === "#at-large" ? "at-large" : "ward";
  let map;
  let wards;
  let precincts;

  function wardColor(ward) {
    const turnout = wardInfo.get(ward)?.turnout_2024;
    if (colorView.value === "turnout" && Number.isFinite(turnout)) {
      return turnoutColors[turnout >= 65 ? 3 : turnout >= 55 ? 2 : turnout >= 45 ? 1 : 0];
    }
    return colors[ward];
  }

  function renderPanel() {
    const info = wardInfo.get(selected);
    const local = official.precincts[selectedPrecinct];
    detail.innerHTML = `<div class="ward-head"><h2>${local ? `Precinct ${selectedPrecinct}` : `Ward ${selected}`}</h2><span class="ward-swatch" style="background:${wardColor(selected)}" aria-hidden="true"></span></div>
      <p class="ward-meta">${info ? `${info.precinct_count} precincts · ` : ""}City Council${info ? `<br>2024 turnout: ${info.turnout_2024.toFixed(1)}%` : ""}</p>
      <nav class="tabs" aria-label="Council results">
        <button type="button" data-tally="ward" aria-pressed="${activeTab === "ward"}">2026 results</button>
        <button type="button" data-tally="at-large" aria-pressed="${activeTab === "at-large"}">At-large results</button>
      </nav>`;
    if (local) {
      const meta = detail.querySelector(".ward-meta");
      meta.textContent = `${local.label} · Ward ${selected}`;
    }
    const target = activeTab === "ward" ? `ward-${selected}` : "at-large";
    const result = document.querySelector(`#${target} .race-results`).cloneNode(true);
    if (local) {
      const votes = activeTab === "ward" ? local.wardVotes : local.atLarge;
      const total = votes.reduce((sum, value) => sum + value, 0);
      result.querySelector(".result-date").textContent =
        `November 3, 2026 · Official precinct returns · ${total.toLocaleString("en-US")} ${activeTab === "ward" ? "votes" : "selections"}`;
      const ranked = [...result.querySelectorAll(".race-candidate")].map((row, index) => {
        const count = votes[index];
        const share = total ? count * 100 / total : 0;
        const stats = row.querySelector(".candidate-stats");
        stats.querySelector("strong").textContent = `${share.toFixed(1)}%`;
        stats.querySelector("span").textContent = `${count.toLocaleString("en-US")} votes`;
        row.querySelector(".result-bar span").style.width = `${share}%`;
        row.querySelector(".newport-elected-tag")?.remove();
        row.classList.remove("newport-elected");
        return { row, count };
      }).sort((a, b) => b.count - a.count);
      for (const { row } of ranked) result.append(row);
    }
    detail.append(result);
    const note = document.createElement("p");
    note.className = "race-note";
    note.textContent = activeTab === "ward" ? "Shares include write-in votes." : "Shares are based on candidate selections, including write-ins. Voters could choose up to four.";
    detail.append(note);
    const source = document.createElement("a");
    source.href = official.sources[target];
    source.textContent = "Official state results portal";
    detail.append(source);
  }

  function wardStyle(feature) {
    const ward = String(feature.properties.ward);
    const active = ward === selected;
    return {
      color: active ? "#172d4c" : "#667785",
      weight: active ? 3 : 1.3,
      fillColor: wardColor(ward),
      fillOpacity: view.value === "precincts" ? 0.19 : active ? 0.64 : 0.43
    };
  }

  function precinctStyle(feature) {
    const active = feature.properties.precinct === selectedPrecinct;
    return {
      color: active ? "#172d4c" : "#5a6678", weight: active ? 3 : 1, dashArray: view.value === "precincts" ? null : "3 3",
      fillColor: wardColor(String(feature.properties.ward)),
      fillOpacity: view.value === "precincts" ? 0.36 : 0,
      opacity: view.value === "precincts" ? 0.85 : 0.45
    };
  }

  function refresh() {
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.ward === selected));
    }
    const swatches = colorView.value === "turnout" ? turnoutColors : Object.values(colors);
    const names = colorView.value === "turnout" ? ranges : ["Ward 1", "Ward 2", "Ward 3"];
    legend.innerHTML = names.map((name, i) => `<span><i style="background:${swatches[i]}"></i>${name}</span>`).join("");
    if (wards) {
      wards.setStyle(wardStyle);
      precincts.setStyle(precinctStyle);
      for (const [ward, marker] of labels) {
        marker.getElement()?.classList.toggle("selected", selected === ward);
      }
    }
    renderPanel();
    const url = new URL(location.href);
    url.searchParams.set("ward", selected);
    if (selectedPrecinct) url.searchParams.set("precinct", selectedPrecinct);
    else url.searchParams.delete("precinct");
    precinctSelect.value = selectedPrecinct;
    for (const [key, input, initial] of [["map", view, "wards"], ["colors", colorView, "wards"]]) {
      if (input.value === initial) url.searchParams.delete(key);
      else url.searchParams.set(key, input.value);
    }
    history.replaceState(null, "", url);
  }

  function selectWard(ward) {
    selected = ward;
    selectedPrecinct = "";
    activeTab = "ward";
    refresh();
  }

  function selectPrecinct(code) {
    const entry = official.precincts[code];
    selectedPrecinct = entry ? code : "";
    if (entry) {
      selected = entry.ward;
      view.value = "precincts";
    }
    refresh();
  }

  function label(point, className, text, size, interactive = false) {
    return L.marker([point[1], point[0]], {
      interactive, keyboard: interactive, pane: "newport-labels",
      alt: interactive ? `Select Newport Ward ${text}` : text,
      icon: L.divIcon({
        className, html: `<span>${text}</span>`, iconSize: size,
        iconAnchor: [size[0] / 2, size[1] / 2]
      })
    }).addTo(map);
  }

  async function loadMap() {
    if (!window.L) throw new Error("Leaflet unavailable");
    const layers = await Promise.all(["wards-2024-draft", "precincts-2024-draft", "context"].map(async name => {
      const response = await fetch(`/data/newport/${name}.geojson?v=cranston-style`);
      if (!response.ok) throw new Error(`Newport ${name} unavailable`);
      return response.json();
    }));
    const [geometry, precinctGeometry, context] = layers;
    mapElement.replaceChildren();
    map = L.map(mapElement, { scrollWheelZoom: false, zoomSnap: 0.25, minZoom: 10, maxZoom: 18 });
    map.createPane("newport-context").style.zIndex = "200";
    map.createPane("newport-precincts").style.zIndex = "420";
    map.createPane("newport-labels").style.zIndex = "600";
    L.geoJSON(context, {
      pane: "newport-context", interactive: false,
      style: { color: "#ccd5dc", weight: 1, fillColor: "#f1f3f4", fillOpacity: 1 }
    }).addTo(map);
    wards = L.geoJSON(geometry, {
      style: wardStyle,
      onEachFeature(feature, layer) {
        const info = feature.properties;
        const ward = String(info.ward);
        wardInfo.set(ward, info);
        layer.bindTooltip(`Ward ${ward} · ${info.precinct_count} precincts`);
        layer.on("click", () => selectWard(ward));
      }
    }).addTo(map);
    precincts = L.geoJSON(precinctGeometry, {
      pane: "newport-precincts", style: precinctStyle,
      onEachFeature(feature, layer) {
        const { precinct, ward } = feature.properties;
        layer.bindTooltip(`Precinct ${precinct} · Ward ${ward}`);
        layer.on("click", () => selectPrecinct(precinct));
      }
    }).addTo(map);
    map.fitBounds(wards.getBounds().pad(0.14));
    for (const feature of context.features) {
      const { name, label: point } = feature.properties;
      if (name !== "Newport" && name !== "Jamestown") label(point, "town-label", name, [150, 18]);
    }
    // Position nearby town names inside the opening view.
    label([-71.368, 41.489], "town-label", "Jamestown", [150, 18]);
    for (const [ward, info] of wardInfo) {
      const marker = label(info.label, "local-label", ward, [30, 30], true);
      marker.on("click", () => selectWard(ward));
      marker.getElement()?.setAttribute("aria-label", `Show Newport Ward ${ward} results`);
      labels.set(ward, marker);
    }
    L.control.scale({ metric: false, imperial: true }).addTo(map);
    map.attributionControl.addAttribution("Boundaries and context: RIEP 2024 precinct layer");
    refresh();
  }

  detail.addEventListener("click", event => {
    const button = event.target.closest("[data-tally]");
    if (!button) return;
    activeTab = button.dataset.tally;
    renderPanel();
    detail.querySelector(`[data-tally="${activeTab}"]`).focus();
  });
  for (const button of buttons) button.addEventListener("click", () => selectWard(button.dataset.ward));
  wardList.hidden = false;
  precinctSelect.addEventListener("change", () => selectPrecinct(precinctSelect.value));
  document.getElementById("newport-precinct-control").hidden = false;
  view.addEventListener("change", () => {
    if (view.value === "wards") selectedPrecinct = "";
    refresh();
  });
  colorView.addEventListener("change", refresh);
  document.getElementById("newport-reset").addEventListener("click", () => {
    if (map && wards) map.fitBounds(wards.getBounds().pad(0.14));
  });
  document.getElementById("newport-controls").hidden = false;
  if (selectedPrecinct || params.get("map") === "precincts") view.value = "precincts";
  if (params.get("colors") === "turnout") colorView.value = "turnout";
  refresh();
  loadMap().catch(() => {
    mapElement.innerHTML = '<p class="map-error">The map could not load. Choose a ward below to view its tally.</p>';
  }).finally(() => mapElement.setAttribute("aria-busy", "false"));
})();
