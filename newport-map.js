(() => {
  "use strict";

  const mapElement = document.getElementById("municipal-map");
  const select = document.getElementById("newport-ward");
  const detail = document.getElementById("newport-detail");
  const allNewport = [...detail.childNodes];
  const hint = document.getElementById("newport-hint");
  const colors = { 1: "#cc873e", 2: "#7560a5", 3: "#328574" };
  let map;
  let wards;

  function chooseWard(ward, zoom = true) {
    select.value = ward;
    const results = document.querySelector(`#ward-${ward} .table-scroll`);
    if (results) {
      detail.replaceChildren(results.cloneNode(true));
    } else {
      detail.replaceChildren(...allNewport);
    }
    const url = new URL(location.href);
    if (ward) url.searchParams.set("ward", ward);
    else url.searchParams.delete("ward");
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
      color: active ? "#172b4d" : "#ffffff",
      weight: active ? 3 : 2,
      fillColor: colors[ward],
      fillOpacity: !select.value || active ? 0.67 : 0.36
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
    const response = await fetch("/data/newport/wards-2024-draft.geojson");
    if (!response.ok) throw new Error("Newport boundary file unavailable");
    const geometry = await response.json();
    mapElement.replaceChildren();
    map = L.map(mapElement, { scrollWheelZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19
    }).addTo(map);
    wards = L.geoJSON(geometry, {
      style,
      onEachFeature(feature, layer) {
        const ward = String(feature.properties.ward);
        layer.bindTooltip(`Ward ${ward}`);
        layer.on("click", () => chooseWard(ward, false));
      }
    }).addTo(map);
    chooseWard(select.value);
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

  select.addEventListener("change", () => chooseWard(select.value));
  document.getElementById("newport-reset").addEventListener("click", () => chooseWard(""));
  document.getElementById("newport-controls").hidden = false;

  const initialWard = new URLSearchParams(location.search).get("ward") || "";
  chooseWard(Object.hasOwn(colors, initialWard) ? initialWard : "");
  loadMap().catch(showMapFallback).finally(() => mapElement.setAttribute("aria-busy", "false"));
})();
