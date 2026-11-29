(() => {
  "use strict";

  const mapElement = document.getElementById("municipal-map");
  const select = document.getElementById("newport-ward");
  const detail = document.getElementById("newport-detail");
  const allNewport = [...detail.childNodes];
  const hint = document.getElementById("newport-hint");
  const colors = { 1: "#eab0b7", 2: "#91c6db", 3: "#ccd89f" };
  const view = document.getElementById("newport-view");
  const wardList = document.getElementById("newport-ward-list");
  const buttons = [...wardList.querySelectorAll("[data-ward]")];
  let map;
  let wards;
  let precincts;

  function chooseWard(ward, zoom = true) {
    select.value = ward;
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.ward === ward));
    }
    const results = document.querySelector(`#ward-${ward} .race-results`);
    if (results) {
      detail.replaceChildren(results.cloneNode(true));
    } else {
      detail.replaceChildren(...allNewport);
    }
    const url = new URL(location.href);
    if (ward) url.searchParams.set("ward", ward);
    else url.searchParams.delete("ward");
    if (view.value === "precincts") url.searchParams.set("map", "precincts");
    else url.searchParams.delete("map");
    history.replaceState(null, "", url);
    if (!wards) return;
    wards.setStyle(style);
    const selected = wards.getLayers().find(layer => String(layer.feature.properties.ward) === ward);
    if (selected) selected.bringToFront();
    if (zoom) map.fitBounds((selected || wards).getBounds().pad(0.09), { maxZoom: 15, animate: false });
  }

  function style(feature) {
    const ward = String(feature.properties.ward);
    const active = select.value === ward;
    return {
      color: active ? "#172d4c" : "#667785",
      weight: active ? 3 : 1.3,
      fillColor: colors[ward],
      fillOpacity: view.value === "precincts" ? 0.14 : active ? 0.64 : 0.43
    };
  }

  function showMapFallback() {
    mapElement.replaceChildren();
    const notice = document.createElement("p");
    notice.className = "map-error";
    notice.textContent = "The map could not load. The ward menu and election tables are still available.";
    mapElement.append(notice);
    hint.textContent = "Choose a ward from the menu to see its tally.";
  }

  async function loadMap() {
    if (!window.L) throw new Error("Leaflet unavailable");
    const [geometry, precinctGeometry] = await Promise.all(
      ["wards", "precincts"].map(async kind => {
        const response = await fetch(`/data/newport/${kind}-2024-draft.geojson`);
        if (!response.ok) throw new Error(`Newport ${kind} unavailable`);
        return response.json();
      })
    );
    mapElement.replaceChildren();
    map = L.map(mapElement, { scrollWheelZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19, opacity: 0.82
    }).addTo(map);
    wards = L.geoJSON(geometry, {
      style,
      onEachFeature(feature, layer) {
        const ward = String(feature.properties.ward);
        layer.bindTooltip(`Ward ${ward}`);
        layer.on("click", () => chooseWard(ward, false));
      }
    }).addTo(map);
    map.createPane("newport-precincts").style.zIndex = "410";
    precincts = L.geoJSON(precinctGeometry, {
      pane: "newport-precincts",
      style: feature => ({
        color: "#5a6678", weight: 1.2, dashArray: "3 3",
        fillColor: colors[feature.properties.ward], fillOpacity: 0.38
      }),
      onEachFeature(feature, layer) {
        const { precinct, ward } = feature.properties;
        layer.bindTooltip(`Precinct ${precinct} · Ward ${ward}`);
        layer.on("click", () => chooseWard(String(ward), false));
      }
    });
    chooseWard(select.value);
    changeView();
    for (const layer of wards.getLayers()) {
      const element = layer.getElement();
      if (!element) continue;
      const ward = String(layer.feature.properties.ward);
      element.setAttribute("tabindex", "0");
      element.setAttribute("role", "button");
      element.setAttribute("aria-label", `Show Newport Ward ${ward} results`);
      element.addEventListener("keydown", event => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        chooseWard(ward, false);
      });
    }
    L.control.scale({ metric: false }).addTo(map);
  }

  function changeView() {
    if (map && precincts) {
      if (view.value === "precincts") precincts.addTo(map);
      else precincts.remove();
    }
    chooseWard(select.value, false);
  }

  for (const button of buttons) {
    button.addEventListener("click", () => chooseWard(button.dataset.ward));
  }
  wardList.hidden = false;
  view.addEventListener("change", changeView);
  select.addEventListener("change", () => chooseWard(select.value));
  document.getElementById("newport-reset").addEventListener("click", () => chooseWard(""));
  document.getElementById("newport-controls").hidden = false;

  const params = new URLSearchParams(location.search);
  const initialWard = params.get("ward") || "";
  if (params.get("map") === "precincts") view.value = "precincts";
  chooseWard(Object.hasOwn(colors, initialWard) ? initialWard : "");
  loadMap().catch(showMapFallback).finally(() => mapElement.setAttribute("aria-busy", "false"));
})();
