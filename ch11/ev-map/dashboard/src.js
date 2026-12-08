import { Map, NavigationControl, Popup, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";

setWorkerUrl(workerUrl);

const STYLES = {
  "2": { label: "충전 대기", color: "#09a873" },
  "3": { label: "충전 중", color: "#4274ef" },
  "4": { label: "운영 중지", color: "#f17c6c" },
  "5": { label: "점검 중", color: "#f2b737" },
  "1": { label: "통신 이상", color: "#a16ae0" },
  "9": { label: "상태 미확인", color: "#909bad" },
};
const COLUMN_LAYER = "charging-columns";
const COLUMN_SOURCE = "charging-stations";
const HEIGHT_PER_CHARGER = 20;
const number = new Intl.NumberFormat("ko-KR");
const seoulTime = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short",
});
const element = (id) => document.getElementById(id);
const mapStatus = element("map-status");

function camera() {
  return {
    center: [126.983, 37.527],
    zoom: window.matchMedia("(max-width: 760px)").matches ? 10.35 : 11.12,
    pitch: 54,
    bearing: -12,
  };
}

function swatch(color) {
  const dot = document.createElement("span");
  dot.className = "swatch";
  dot.style.setProperty("--status-color", color);
  dot.setAttribute("aria-hidden", "true");
  return dot;
}

function renderSidebar(data, filter) {
  const totals = data.statusCodes.map((_, i) =>
    data.stations.reduce((sum, station) => sum + station.counts[i], 0),
  );
  const chargerTotal = totals.reduce((sum, count) => sum + count, 0);
  element("charger-total").textContent = number.format(chargerTotal);
  element("station-total").textContent = number.format(data.stations.length);
  element("status-total").textContent = number.format(data.mergedCount);
  const timestamp = new Date(data.statusFetchedAt * 1000);
  element("snapshot-time").textContent = `상태 조회 ${seoulTime.format(timestamp)} (KST)`;
  const unmapped = data.stations.filter((station) => !station.point).length;
  if (unmapped) {
    const notice = element("missing-coordinates");
    notice.hidden = false;
    notice.textContent = `지도에 표시할 수 없는 좌표 ${number.format(unmapped)}곳 포함`;
  }

  const buttons = [];
  const clear = element("clear-filter");
  function activate(code) {
    filter(code);
    clear.hidden = code === null;
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.status === code));
    }
  }

  data.statusCodes.forEach((code, i) => {
    const { label, color } = STYLES[code];
    const segment = document.createElement("span");
    segment.style.flexGrow = totals[i];
    segment.style.setProperty("--status-color", color);
    element("status-bar").append(segment);

    const li = document.createElement("li");
    const button = document.createElement("button");
    button.className = "status-button";
    button.type = "button";
    button.dataset.status = code;
    button.setAttribute("aria-pressed", "false");
    const count = document.createElement("strong");
    count.textContent = number.format(totals[i]);
    const unit = document.createElement("small");
    unit.textContent = "대";
    button.append(swatch(color), label, count, unit);
    button.addEventListener("click", () =>
      activate(button.getAttribute("aria-pressed") === "true" ? null : code),
    );
    buttons.push(button);
    li.append(button);
    element("status-list").append(li);
  });
  clear.addEventListener("click", () => {
    const selected = buttons.find((button) => button.getAttribute("aria-pressed") === "true");
    activate(null);
    selected?.focus();
  });
}

function footprint([lng, lat]) {
  const radius = 23;
  const deltaLat = radius / 111320;
  const deltaLng = deltaLat / Math.cos(lat * Math.PI / 180);
  return [[
    [lng - deltaLng, lat - deltaLat], [lng + deltaLng, lat - deltaLat],
    [lng + deltaLng, lat + deltaLat], [lng - deltaLng, lat + deltaLat],
    [lng - deltaLng, lat - deltaLat],
  ]];
}

function columnFeatures(data) {
  return {
    type: "FeatureCollection",
    features: data.stations.flatMap((station, index) => {
      if (!station.point) return [];
      const geometry = { type: "Polygon", coordinates: footprint(station.point) };
      let base = 0;
      return station.counts.flatMap((count, i) => {
        if (!count) return [];
        const code = data.statusCodes[i];
        const height = count * HEIGHT_PER_CHARGER;
        const feature = {
          type: "Feature",
          geometry,
          properties: { index, code, color: STYLES[code].color, base, top: base + height, height },
        };
        base += height;
        return [feature];
      });
    }),
  };
}

function stationDetails(station, codes) {
  const card = document.createElement("article");
  card.className = "station-popup";
  const name = document.createElement("h3");
  name.textContent = station.name || station.id;
  const address = document.createElement("p");
  address.textContent = station.address;
  const count = document.createElement("strong");
  count.textContent = `충전기 ${number.format(station.counts.reduce((a, b) => a + b, 0))}대`;
  const list = document.createElement("ul");
  codes.forEach((code, i) => {
    if (!station.counts[i]) return;
    const { label, color } = STYLES[code];
    const li = document.createElement("li");
    const total = document.createElement("strong");
    total.textContent = `${number.format(station.counts[i])}대`;
    li.append(swatch(color), label, total);
    list.append(li);
  });
  card.append(name, address, count, list);
  return card;
}

async function start() {
  const response = await fetch(`${import.meta.env.BASE_URL}charging-map.json`);
  if (!response.ok) throw new Error("충전소 집계 데이터를 불러올 수 없습니다.");
  const data = await response.json();
  let selected = null;
  let map;
  let popup;
  function applyFilter() {
    if (!map?.getLayer(COLUMN_LAYER)) return;
    popup?.remove();
    map.setFilter(COLUMN_LAYER, selected ? ["==", ["get", "code"], selected] : null);
    map.setPaintProperty(COLUMN_LAYER, "fill-extrusion-base", selected ? 0 : ["get", "base"]);
    map.setPaintProperty(COLUMN_LAYER, "fill-extrusion-height", ["get", selected ? "height" : "top"]);
  }

  renderSidebar(data, (code) => {
    selected = code;
    applyFilter();
  });

  map = new Map({
    container: "map",
    style: "https://tiles.openfreemap.org/styles/positron",
    ...camera(),
    minZoom: 8,
    maxZoom: 19,
    maxPitch: 67,
    renderWorldCopies: false,
    attributionControl: { compact: false },
    locale: {
      "NavigationControl.ZoomIn": "확대",
      "NavigationControl.ZoomOut": "축소",
      "NavigationControl.ResetBearing": "북쪽으로 돌리기",
      "Map.Title": "서울 충전소 3D 지도",
      "Popup.Close": "충전소 정보 닫기",
    },
  });
  map.addControl(new NavigationControl({ visualizePitch: true }), "bottom-right");
  element("reset-view").addEventListener("click", () => {
    popup?.remove();
    map.easeTo({ ...camera(), duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 650 });
  });

  map.on("load", () => {
    map.addSource(COLUMN_SOURCE, { type: "geojson", data: columnFeatures(data) });
    map.addLayer({
      id: COLUMN_LAYER,
      source: COLUMN_SOURCE,
      type: "fill-extrusion",
      paint: {
        "fill-extrusion-color": ["get", "color"],
        "fill-extrusion-vertical-gradient": true,
        "fill-extrusion-height": ["get", "top"],
        "fill-extrusion-base": ["get", "base"],
      },
    });
    applyFilter();
    map.on("mouseenter", COLUMN_LAYER, () => { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", COLUMN_LAYER, () => { map.getCanvas().style.cursor = ""; });
    map.on("click", COLUMN_LAYER, (event) => {
      const station = data.stations[event.features[0].properties.index];
      popup?.remove();
      popup = new Popup({ maxWidth: "270px" })
        .setLngLat(event.lngLat)
        .setDOMContent(stationDetails(station, data.statusCodes))
        .addTo(map);
    });
    map.once("idle", () => { mapStatus.hidden = true; });
  });

  map.on("error", () => {
    if (!map.getLayer(COLUMN_LAYER)) {
      mapStatus.textContent = "지도 타일을 불러오는 중 문제가 발생했습니다.";
    }
  });
}

start().catch((error) => {
  mapStatus.textContent = error.message;
});
