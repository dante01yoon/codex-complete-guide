// Library counts are shown as a linear height. The height is a display scale, not an elevation.
const metersPerBook = 0.04;
const halfWidthMeters = 160;
const cameraPitch = 55;
const cameraBearing = -12;
const degreesPerMeter = 1 / 111_320;
const sourceId = 'libraries';
const columnLayer = 'library-columns';
const pointLayer = 'library-points';

const mapLabels = [
  ['서울', 37.63, 126.71], ['경기', 37.18, 127.13], ['강원', 37.74, 128.32],
  ['충남', 36.40, 126.53], ['충북', 36.87, 127.99], ['경북', 36.56, 128.82],
  ['전북', 35.64, 127.07], ['대구', 35.84, 128.85], ['전남', 34.84, 126.64],
  ['경남', 35.54, 128.05], ['부산', 35.08, 129.31], ['제주', 33.24, 126.59],
];

function featureCollection(features) {
  return {type: 'FeatureCollection', features};
}

export function libraryFeatures({id, location, bookCount}) {
  if (!location) return [];

  const [lat, lng] = location;
  const properties = {id, height: (bookCount ?? 0) * metersPerBook};
  const shape = {type: 'Feature', properties};
  const dLat = halfWidthMeters * degreesPerMeter;
  const dLng = dLat / Math.cos(lat * Math.PI / 180);
  const west = lng - dLng;
  const east = lng + dLng;
  const south = lat - dLat;
  const north = lat + dLat;

  return [
    {...shape, geometry: {type: 'Point', coordinates: [lng, lat]}},
    {...shape, geometry: {type: 'Polygon', coordinates: [
      [[west, south], [east, south], [east, north], [west, north], [west, south]],
    ]}},
  ];
}

function mapStyle(boundary, libraryData) {
  return {
    version: 8,
    light: {anchor: 'viewport', color: '#fff8e6', intensity: 0.48, position: [1.1, 220, 38]},
    sources: {
      land: {
        type: 'geojson',
        data: boundary,
        attribution: '<a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">Natural Earth</a>',
      },
      [sourceId]: {type: 'geojson', data: libraryData},
    },
    layers: [
      {id: 'water', type: 'background', paint: {'background-color': '#eaf2ef'}},
      {id: 'land', type: 'fill', source: 'land', paint: {'fill-color': '#dce9da', 'fill-opacity': 0.95}},
      {id: 'borders', type: 'line', source: 'land', paint: {'line-color': '#92ad99', 'line-width': 1}},
      {
        id: pointLayer, type: 'circle', source: sourceId,
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 1.35, 8, 1.7, 13, 3],
          'circle-color': '#317658', 'circle-opacity': 0.7,
          'circle-pitch-alignment': 'map',
        },
      },
      {
        id: columnLayer, type: 'fill-extrusion', source: sourceId,
        filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['>', ['get', 'height'], 0]],
        paint: {
          'fill-extrusion-base': 0,
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-color': ['interpolate', ['linear'], ['get', 'height'],
            0, '#2b8c62', 4_000, '#1e734f', 17_000, '#145341', 32_000, '#b27b30'],
        },
      },
    ],
  };
}

export function makeMap(boundary, libraries, popupContent) {
  const gl = window.maplibregl;
  const featuresById = new Map(libraries.map((row) => [row.id, libraryFeatures(row)]));
  const byId = new Map(libraries.map((row) => [row.id, row]));
  const dataFor = (rows) => featureCollection(rows.flatMap((row) => featuresById.get(row.id)));
  let visibleData = dataFor(libraries);
  const map = new gl.Map({
    container: 'map',
    style: mapStyle(boundary, visibleData),
    center: [127.7, 36.1],
    zoom: 5.7,
    pitch: cameraPitch,
    bearing: cameraBearing,
    minZoom: 4.25,
    maxZoom: 15,
    scrollZoom: false,
    renderWorldCopies: false,
    attributionControl: {compact: true},
    locale: {
      'Map.Title': '3D 도서관 위치 지도',
      'NavigationControl.ZoomIn': '지도 확대',
      'NavigationControl.ZoomOut': '지도 축소',
      'NavigationControl.ResetBearing': '지도 방향 초기화',
      'Popup.Close': '팝업 닫기',
    },
  });
  const popup = new gl.Popup({offset: 10, maxWidth: '285px'});
  let pendingPopup;
  map.addControl(new gl.NavigationControl({visualizePitch: true}), 'bottom-right');

  const labelMarkers = mapLabels.map(([name, lat, lng]) => {
    const label = document.createElement('span');
    label.textContent = name;
    label.className = 'map-label';
    label.setAttribute('aria-hidden', 'true');
    return new gl.Marker({element: label}).setLngLat([lng, lat]).addTo(map);
  });
  map.on('zoom', () => {
    const hidden = map.getZoom() > 10;
    for (const marker of labelMarkers) marker.getElement().hidden = hidden;
  });

  map.once('load', () => {
    map.getSource(sourceId).setData(visibleData);
    const layers = [columnLayer, pointLayer];
    map.on('click', ({point}) => {
      const direct = map.queryRenderedFeatures(point, {layers});
      const nearby = direct.length ? direct : map.queryRenderedFeatures(
        [[point.x - 5, point.y - 5], [point.x + 5, point.y + 5]], {layers},
      );
      const feature = nearby.find(({properties}) => byId.has(properties.id));
      if (feature) openPopup(byId.get(feature.properties.id));
    });
    map.on('mouseenter', [columnLayer, pointLayer], () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', [columnLayer, pointLayer], () => { map.getCanvas().style.cursor = ''; });
  });

  function openPopup(row) {
    const [lat, lng] = row.location;
    popup.setLngLat([lng, lat]).setDOMContent(popupContent(row)).addTo(map);
  }

  const nationalBounds = new gl.LngLatBounds();
  for (const {geometry} of boundary.features) {
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    for (const rings of polygons) {
      for (const coordinate of rings[0]) nationalBounds.extend(coordinate);
    }
  }
  for (const {location} of libraries) {
    if (location) nationalBounds.extend([location[1], location[0]]);
  }

  function show(rows) {
    clearPendingPopup();
    popup.remove();
    visibleData = dataFor(rows);
    map.getSource(sourceId)?.setData(visibleData);
  }

  function clearPendingPopup() {
    if (!pendingPopup) return;
    map.off('moveend', pendingPopup);
    pendingPopup = undefined;
  }

  function fit(rows, nationwide = false, animate = true, selected) {
    const bounds = new gl.LngLatBounds();
    let tallest = 0;
    for (const {location, bookCount} of rows) {
      if (!location) continue;
      bounds.extend([location[1], location[0]]);
      tallest = Math.max(tallest, bookCount ?? 0);
    }
    const useNational = nationwide || bounds.isEmpty();
    const height = map.getContainer().clientHeight;
    // Reserve room above the point for the tallest column. Mercator pixels double per zoom level.
    const centerLat = (useNational ? nationalBounds : bounds).getCenter().lat;
    const metersPerTile = 40_075_017 * Math.cos(centerLat * Math.PI / 180) / 512;
    const heightZoom = Math.log2(height * 0.38 * metersPerTile / (Math.max(tallest, 1) * metersPerBook));
    const target = map.cameraForBounds(useNational ? nationalBounds : bounds, {
      bearing: cameraBearing,
      padding: useNational ? 25 : {top: 64, bottom: 26, left: 30, right: 46},
      maxZoom: useNational ? 7 : Math.max(6, Math.min(rows.length === 1 ? 11 : 9.6, heightZoom)),
    });
    if (!target) return;
    const view = {...target, pitch: cameraPitch};
    if (useNational) {
      // A tilted view compresses north–south distances and leaves room to bring the mainland closer.
      const width = map.getContainer().clientWidth;
      view.zoom = Math.min(7.1, view.zoom + Math.min(1, width / 650));
    }
    clearPendingPopup();
    map.stop();
    if (selected) {
      pendingPopup = () => {
        pendingPopup = undefined;
        openPopup(selected);
      };
      map.once('moveend', pendingPopup);
    }
    if (animate) map.flyTo({...view, duration: useNational ? 1100 : 1250});
    else map.jumpTo(view);
  }

  function locate(row) {
    fit([row], false, true, row);
  }

  fit(libraries, true, false);
  return {show, fit, locate};
}
