const land = (id, source, color, filter) => ({
  id, type: 'fill', source: 'tiles', 'source-layer': source, ...(filter && { filter }),
  paint: { 'fill-color': color },
});

const line = (id, source, color, width, filter) => ({
  id, type: 'line', source: 'tiles', 'source-layer': source, ...(filter && { filter }),
  paint: { 'line-color': color, 'line-width': width },
});

const roadClass = (...values) => ['in', ['get', 'class'], ['literal', values]];
const name = ['coalesce', ['get', 'name:ko'], ['get', 'name:nonlatin'], ['get', 'name']];
const labels = (id, source, size, filter) => ({
  id, type: 'symbol', source: 'tiles', 'source-layer': source, ...(filter && { filter }),
  layout: { 'text-field': name, 'text-font': ['Noto Sans Regular'], 'text-size': size },
  paint: {
    'text-color': id === 'water-labels' ? '#a7d4d1' : '#e0e8dc',
    'text-halo-color': '#091814',
    'text-halo-width': 1.7,
  },
});

export const basemap = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { tiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
  light: { anchor: 'viewport', position: [1.4, 205, 42], color: '#ffffff', intensity: 0.46 },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#162621' } },
    land('residential', 'landuse', '#202e29', roadClass('residential', 'commercial', 'industrial')),
    land('greenery', 'landcover', '#183527', roadClass('wood', 'grass')),
    land('park', 'park', '#203c2c'),
    land('buildings', 'building', '#344139'),
    land('water', 'water', '#123e41'),
    line('streams', 'waterway', '#28595a', 0.7),
    line('paths', 'transportation', '#354a3d', 0.65, roadClass('path', 'track')),
    line('streets', 'transportation', '#425048', 0.85, roadClass('minor', 'service')),
    line('main-roads', 'transportation', '#687463', 1, roadClass('secondary', 'tertiary')),
    line('highways', 'transportation', '#899077', 1.25, roadClass('primary', 'motorway', 'trunk')),
    labels('water-labels', 'water_name', 13),
    labels('district-labels', 'place', ['interpolate', ['linear'], ['zoom'], 10, 12, 14, 15],
      roadClass('suburb', 'town', 'borough', 'quarter')),
  ],
};
