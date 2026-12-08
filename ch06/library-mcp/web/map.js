const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const MAPLIBRE_URL = 'https://unpkg.com/maplibre-gl@6.21.0/dist/maplibre-gl.mjs';
const INITIAL_VIEW = { center: [126.909, 37.565], zoom: 14.75, pitch: 56, bearing: -24 };
const NATIONAL_VIEW = { center: [127.8, 36.15], zoom: 6.3 };
const BOOKS_PER_METER = 2500;
const PILLAR_RADIUS = 22;
const PILLAR_LAYER = 'library-pillars';
const DOT_LAYER = 'library-dots';
const VOLUME_COLOR = ['interpolate', ['linear'], ['get', 'books'],
  0, '#148162', 25000, '#08a477', 100000, '#04bf8a', 350000, '#008058'];

function feature(geometry, properties) {
  return { type: 'Feature', geometry, properties };
}

function collection(features = []) {
  return { type: 'FeatureCollection', features };
}

function pillarFootprint([longitude, latitude]) {
  const dLat = PILLAR_RADIUS / 111320;
  const dLng = dLat / Math.cos(latitude * Math.PI / 180);
  const ring = Array.from({ length: 8 }, (_, index) => {
    const angle = index * Math.PI / 4;
    return [longitude + dLng * Math.cos(angle), latitude + dLat * Math.sin(angle)];
  });
  ring.push(ring[0]);
  return { type: 'Polygon', coordinates: [ring] };
}

function lngLat(library) {
  const [latitude, longitude] = library.coordinates;
  return [longitude, latitude];
}

function styleLibraryLayers(map) {
  const buildings = map.getStyle().layers.find((layer) =>
    layer.type === 'fill-extrusion' && layer['source-layer'] === 'building');
  if (buildings) {
    map.setPaintProperty(buildings.id, 'fill-extrusion-color', '#c3cdc7');
    map.setPaintProperty(buildings.id, 'fill-extrusion-opacity', 1);
  }

  map.addSource(PILLAR_LAYER, { type: 'geojson', data: collection() });
  map.addSource(DOT_LAYER, { type: 'geojson', data: collection() });
  const firstLabel = map.getStyle().layers.find((layer) =>
    layer.type === 'symbol' && layer.layout?.['text-field']);

  map.addLayer({
    id: DOT_LAYER,
    type: 'circle',
    source: DOT_LAYER,
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 2, 12, 3.5, 16, 4],
      'circle-color': VOLUME_COLOR,
      'circle-stroke-color': '#f1fffa',
      'circle-stroke-width': 0.8,
      'circle-opacity': 0.93
    }
  }, firstLabel?.id);

  map.addLayer({
    id: PILLAR_LAYER,
    type: 'fill-extrusion',
    source: PILLAR_LAYER,
    minzoom: 11,
    paint: {
      'fill-extrusion-color': VOLUME_COLOR,
      'fill-extrusion-height': ['get', 'height'],
      'fill-extrusion-base': 0,
      'fill-extrusion-vertical-gradient': true
    }
  }, firstLabel?.id);

  let overview;
  const syncDots = () => {
    const nextOverview = map.getZoom() < 13;
    if (nextOverview === overview) return;
    overview = nextOverview;
    map.setFilter(DOT_LAYER, overview ? null : ['<', ['get', 'books'], 7500]);
  };
  map.on('zoom', syncDots);
  syncDots();
}

function activateCameraControls(map) {
  const pitch = document.getElementById('map-pitch');
  const syncPitch = () => pitch.setAttribute('aria-pressed', String(map.getPitch() > 1));
  pitch.addEventListener('click', () => {
    map.easeTo({ pitch: map.getPitch() > 1 ? 0 : INITIAL_VIEW.pitch, duration: 450 });
  });
  const turn = (degrees) => map.easeTo({ bearing: map.getBearing() + degrees, duration: 450 });
  document.getElementById('map-turn-left').addEventListener('click', () => turn(-30));
  document.getElementById('map-turn-right').addEventListener('click', () => turn(30));
  map.on('pitch', syncPitch);
  syncPitch();
}

export async function createLibraryMap(container, popupContent) {
  const [maplibre, response] = await Promise.all([
    import(MAPLIBRE_URL),
    fetch(STYLE_URL)
  ]);
  if (!response.ok) throw new Error('OpenFreeMap HTTP ' + response.status);
  const style = await response.json();
  style.layers = style.layers.filter((layer) =>
    layer['source-layer'] !== 'poi' || layer.id === 'poi_transit');
  const map = new maplibre.Map({
    container,
    style,
    ...INITIAL_VIEW,
    maxPitch: 75,
    maxZoom: 19,
    scrollZoom: false,
    attributionControl: { compact: false }
  });
  map.addControl(new maplibre.NavigationControl({ visualizePitch: true }), 'top-right');
  await map.once('style.load');
  styleLibraryLayers(map);
  activateCameraControls(map);

  const popup = new maplibre.Popup({ maxWidth: '232px', offset: 9, closeButton: true, focusAfterOpen: false });
  let visibleLibraries = new Map();
  const clickableLayers = [PILLAR_LAYER, DOT_LAYER];

  function showPopup(library) {
    popup.setLngLat(lngLat(library)).setDOMContent(popupContent(library)).addTo(map);
  }

  map.on('mousemove', (event) => {
    const features = map.queryRenderedFeatures(event.point, { layers: clickableLayers });
    map.getCanvas().style.cursor = features.length ? 'pointer' : '';
  });
  map.on('click', (event) => {
    const features = map.queryRenderedFeatures(event.point, { layers: clickableLayers });
    const library = features.map((hit) => visibleLibraries.get(hit.properties.id)).find(Boolean);
    if (library) showPopup(library);
  });

  return {
    setLibraries(libraries) {
      popup.remove();
      visibleLibraries = new Map(libraries.map((library) => [library.id, library]));
      const dots = [];
      const pillars = [];
      for (const library of libraries) {
        const coordinates = lngLat(library);
        const properties = { id: library.id, books: library.bookCount ?? 0 };
        dots.push(feature({ type: 'Point', coordinates }, properties));
        if (properties.books > 0) {
          pillars.push(feature(pillarFootprint(coordinates), {
            ...properties, height: properties.books / BOOKS_PER_METER
          }));
        }
      }
      map.getSource(DOT_LAYER).setData(collection(dots));
      map.getSource(PILLAR_LAYER).setData(collection(pillars));
    },

    flyToLibraries(libraries, nationwide = false) {
      if (!libraries.length && !nationwide) return;
      const bearing = map.getBearing();
      let view = NATIONAL_VIEW;
      if (libraries.length === 1) {
        view = { center: lngLat(libraries[0]), zoom: 15.4 };
      } else if (libraries.length) {
        const bounds = new maplibre.LngLatBounds();
        for (const library of libraries) bounds.extend(lngLat(library));
        view = map.cameraForBounds(bounds, { padding: 34, maxZoom: 15, bearing }) ?? NATIONAL_VIEW;
      }
      map.flyTo({ ...view, bearing, pitch: map.getPitch(), duration: 1250 });
    },

    focusLibrary(library) {
      map.flyTo({ center: lngLat(library), zoom: Math.max(map.getZoom(), 15.75), duration: 950 });
      showPopup(library);
    }
  };
}
