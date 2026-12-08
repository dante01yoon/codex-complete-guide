import { useEffect, useRef, useState } from 'react';
import { Map as MapLibreMap, Popup, ScaleControl, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { basemap } from './basemap.js';
import { formatNumber, statuses } from './status.js';

setWorkerUrl(workerUrl);

const layer = 'charging-columns';
const initialCamera = { center: [126.982, 37.548], zoom: 10.7, pitch: 49, bearing: -10 };

function stationFootprint([lng, lat]) {
  const x = 0.00046;
  const y = 0.00036;
  return [[lng - x, lat - y], [lng + x, lat - y], [lng + x, lat + y],
    [lng - x, lat + y], [lng - x, lat - y]];
}

function columns(stations, activeCode) {
  const features = [];
  for (const station of stations) {
    if (!station.position) continue;
    const coordinates = [stationFootprint(station.position)];
    let base = 0;
    for (const { code, color } of statuses) {
      const count = station.counts[code] ?? 0;
      if (!count || (activeCode && code !== activeCode)) continue;
      features.push({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates },
        properties: { id: station.id, color, base, top: base + count },
      });
      base += count;
    }
  }
  return { type: 'FeatureCollection', features };
}

function segmentElevation(property) {
  return ['interpolate', ['linear'], ['zoom'],
    10, ['*', ['get', property], 44],
    12, ['*', ['get', property], 41],
    16, ['*', ['get', property], 15]];
}

function popupContent(station) {
  const content = document.createElement('div');
  content.className = 'station-popup';
  const title = document.createElement('strong');
  const address = document.createElement('p');
  const summary = document.createElement('div');
  title.textContent = station.name;
  address.textContent = station.address;
  const total = Object.values(station.counts).reduce((sum, count) => sum + count, 0);
  summary.textContent = `충전기 ${formatNumber(total)}기`;
  const list = document.createElement('ul');
  for (const { code, label, color } of statuses) {
    if (!station.counts[code]) continue;
    const item = document.createElement('li');
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = color;
    item.append(dot, `${label} ${formatNumber(station.counts[code])}기`);
    list.append(item);
  }
  content.append(title, address, summary, list);
  return content;
}

function startCamera(container) {
  return container.clientWidth < 650 ? { ...initialCamera, zoom: 9.65 } : initialCamera;
}

export default function ChargingMap({ stations, districts, activeCode, enabledStatuses }) {
  const container = useRef(null);
  const map = useRef(null);
  const popup = useRef(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let instance;
    try {
      instance = new MapLibreMap({
        container: container.current,
        style: basemap,
        ...startCamera(container.current),
        minZoom: 8,
        maxZoom: 17,
        maxPitch: 75,
        attributionControl: { compact: false },
      });
    } catch {
      setError('3D 지도를 열 수 없습니다. 브라우저의 WebGL 지원을 확인해 주세요.');
      return;
    }
    map.current = instance;
    instance.addControl(new ScaleControl({ maxWidth: 100 }), 'bottom-left');
    const byId = new Map(stations.map((station) => [station.id, station]));

    instance.once('load', () => {
      instance.addSource(layer, { type: 'geojson', data: columns(stations) });
      instance.addLayer({
        id: layer,
        type: 'fill-extrusion',
        source: layer,
        paint: {
          'fill-extrusion-color': ['get', 'color'],
          'fill-extrusion-base': segmentElevation('base'),
          'fill-extrusion-height': segmentElevation('top'),
          'fill-extrusion-vertical-gradient': true,
        },
      }, 'water-labels');
      instance.addSource('seoul-districts', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: districts.map(({ name, position }) => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: position },
            properties: { name },
          })),
        },
      });
      instance.addLayer({
        id: 'seoul-district-names',
        type: 'symbol',
        source: 'seoul-districts',
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 9.5, 11, 12, 16],
          'text-padding': 5,
        },
        paint: {
          'text-color': '#f1f5eb',
          'text-halo-color': '#081713',
          'text-halo-width': 2,
        },
        maxzoom: 13,
      }, 'district-labels');
      instance.on('mouseenter', layer, () => { instance.getCanvas().style.cursor = 'pointer'; });
      instance.on('mouseleave', layer, () => { instance.getCanvas().style.cursor = ''; });
      instance.on('click', layer, (event) => {
        const station = byId.get(event.features[0].properties.id);
        popup.current?.remove();
        popup.current = new Popup({ maxWidth: '285px' })
          .setLngLat(event.lngLat).setDOMContent(popupContent(station)).addTo(instance);
      });
      setReady(true);
    });

    return () => {
      popup.current?.remove();
      instance.remove();
      map.current = null;
    };
  }, [districts, stations]);

  useEffect(() => {
    if (!ready) return;
    popup.current?.remove();
    map.current?.getSource(layer)?.setData(columns(stations, activeCode));
  }, [ready, stations, activeCode]);

  return (
    <section className="map-frame" aria-labelledby="map-title">
      <div className="map-canvas" ref={container} aria-label="서울 전기차 충전소 3D 지도" />
      <div className="map-guide">
        <h2 id="map-title">충전소 지도</h2>
        <p>{activeCode ? '선택한 상태의 충전기 수만큼 기둥이 높아집니다.' : '기둥은 충전소 한 곳을 나타내며, 높이는 충전기 수에 비례합니다.'}</p>
        <div className="map-legend">
          {enabledStatuses.filter(({ code }) => !activeCode || activeCode === code).map(({ code, color, label }) => (
            <span key={code}><i className="dot" style={{ background: color }} />{label}</span>
          ))}
        </div>
      </div>
      {error && <p className="map-message" role="alert">{error}</p>}
      {!ready && !error && <p className="map-message" role="status">지도를 불러오는 중…</p>}
      <div className="map-tools" aria-label="지도 조작">
        <button type="button" title="서울 전체 보기" aria-label="서울 전체 보기" disabled={!ready}
          onClick={() => map.current.easeTo(startCamera(container.current))}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/><circle cx="12" cy="12" r="2.3"/>
          </svg>
        </button>
        <button type="button" aria-label="확대" title="확대" disabled={!ready} onClick={() => map.current.zoomIn()}>+</button>
        <button type="button" aria-label="축소" title="축소" disabled={!ready} onClick={() => map.current.zoomOut()}>−</button>
      </div>
    </section>
  );
}
