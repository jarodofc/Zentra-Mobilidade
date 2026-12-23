'use strict';
function cityStyle(dark) {
  const color = (light, night) => (dark ? night : light);
  const layers = [
    { id: 'bg', type: 'background', paint: { 'background-color': color('#f4f6f8', '#152334') } },
  ];
  const add = (id, src, type, paint, filter = null, layout = {}, minzoom = 0) =>
    layers.push({
      id,
      'source-layer': src,
      source: 'city',
      type,
      paint,
      layout,
      minzoom,
      ...(filter ? { filter } : {}),
    });
  const fill = (id, src, c, f, min) => add(id, src, 'fill', { 'fill-color': c }, f, {}, min);
  const is = (...classes) => ['match', ['get', 'class'], classes, true, false];
  const zoom = (...args) => ['interpolate', ['linear'], ['zoom'], ...args];
  fill('blocks', 'landuse', color('#e9eef4', '#1d2b3d'), is('residential', 'commercial', 'retail'));
  fill('industry', 'landuse', color('#e9e9f0', '#243148'), is('industrial', 'railway'));
  fill(
    'green',
    'landcover',
    color('#c7e8d2', '#20463f'),
    is('wood', 'grass', 'farmland', 'scrub', 'wetland'),
  );
  fill('parks', 'park', color('#bfE5c9', '#1a443c'));
  fill(
    'gardens',
    'landuse',
    color('#c9ead2', '#205045'),
    is(
      'grass',
      'cemetery',
      'recreation_ground',
      'garden',
      'stadium',
      'pitch',
      'park',
      'village_green',
      'greenfield',
    ),
  );
  fill('buildings', 'building', color('#dde4ed', '#29394c'), null, 14);
  fill('water', 'water', color('#a6d6fa', '#214d76'));
  add('river', 'waterway', 'line', {
    'line-width': zoom(10, 0.6, 13, 1.7, 17, 4),
    'line-color': color('#a8d5fa', '#244d71'),
  });
  const road = (id, c, filter, w) =>
    add(id, 'transportation', 'line', { 'line-width': w, 'line-color': c }, filter, {
      'line-cap': 'round',
      'line-join': 'round',
    });
  const street = color('#ffffff', '#34465b'),
    avenue = color('#fff', '#465873');
  road('rail', color('#c4cbd6', '#2a3e57'), is('rail', 'transit'), zoom(10, 0.4, 16, 3));
  road(
    'minor',
    street,
    is('minor', 'service', 'path', 'track', 'raceway'),
    zoom(10, 0.25, 12, 1.7, 14, 3.6, 16, 7, 18, 13),
  );
  const main = is('primary', 'secondary', 'tertiary', 'trunk', 'motorway');
  road('outline', color('#d5dfe9', '#152535'), main, zoom(10, 1.4, 12, 4.1, 14, 8, 17, 18));
  road('major', avenue, main, zoom(10, 1.05, 12, 3.2, 14, 6.7, 17, 16));
  road(
    'express',
    color('#ffe4ae', '#7d6746'),
    is('trunk', 'motorway'),
    zoom(10, 1.4, 12, 3.6, 14, 6.7, 17, 16),
  );
  const label = (id, src, f, fontSize, c, min, extra = {}, bold = false) =>
    add(
      id,
      src,
      'symbol',
      { 'text-color': c, 'text-halo-color': color('#fff', '#132237'), 'text-halo-width': 1.25 },
      f,
      {
        'text-field': ['coalesce', ['get', 'name:pt'], ['get', 'name']],
        'text-font': ['Noto Sans ' + (bold ? 'Bold' : 'Regular')],
        'text-size': fontSize,
        'text-max-width': 10,
        'text-padding': 5,
        ...extra,
      },
      min,
    );
  label(
    'smallroads',
    'transportation_name',
    is('minor', 'service', 'path'),
    11,
    color('#77889e', '#a1b1c5'),
    14,
    { 'symbol-placement': 'line', 'symbol-spacing': 350 },
  );
  label(
    'roads',
    'transportation_name',
    main,
    zoom(11, 10, 14, 12, 17, 14),
    color('#687c94', '#adc0d9'),
    11,
    { 'symbol-placement': 'line', 'symbol-spacing': 380 },
  );
  label('parksText', 'park', ['has', 'name'], 12, color('#447a56', '#98cd9d'), 11);
  label(
    'districts',
    'place',
    is('neighbourhood', 'suburb', 'quarter', 'village', 'hamlet', 'locality'),
    zoom(10, 10, 13, 12, 16, 15),
    color('#586e88', '#c4d3e7'),
    10,
    { 'text-transform': 'uppercase', 'text-letter-spacing': 0.085, 'text-padding': 18 },
  );
  label(
    'cities',
    'place',
    is('city', 'town'),
    zoom(9, 14, 12, 21, 15, 23),
    color('#324c68', '#d6e4f5'),
    8,
    {},
    true,
  );
  return {
    version: 8,
    sources: { city: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    layers,
  };
}
function baseMap(map, dark) {
  let layer,
    gl,
    timer,
    loaded = false,
    raster = false;
  function fallback() {
    if (raster) return;
    raster = true;
    clearTimeout(timer);
    if (gl) map.removeLayer(layer);
    document.getElementById('credits').innerHTML =
      '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      className: 'raster',
    }).addTo(map);
  }
  try {
    maplibregl.setWorkerUrl('/worker.js');
    layer = L.maplibreGL({
      style: cityStyle(dark),
      padding: 0.1,
      attributionControl: false,
      interactive: false,
      fadeDuration: 0,
    });
    layer.addTo(map);
    gl = layer.getMaplibreMap();
    gl.on('sourcedata', (e) => {
      if (e.sourceDataType === 'content' && e.tile) {
        loaded = true;
        clearTimeout(timer);
      }
    });
    gl.on('load', () => {
      if (gl.areTilesLoaded() && gl.queryRenderedFeatures().length) {
        loaded = true;
        clearTimeout(timer);
      }
    });
    gl.on('error', (e) => console.warn('Mapa vetorial', e.error?.message));
    timer = setTimeout(() => {
      if (!loaded && !gl.queryRenderedFeatures().length) fallback();
    }, 14000);
  } catch (e) {
    console.warn('Mapa básico', e.message);
    fallback();
  }
  return (value) => {
    if (!raster) gl.setStyle(cityStyle(value));
  };
}
