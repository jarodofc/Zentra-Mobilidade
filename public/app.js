'use strict';
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)],
  el = (id) => document.getElementById(id);
const html = (v) =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const norm = (s) =>
  String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
const num = (i) => Number(i).toLocaleString('pt-BR'),
  now = () => Date.now() / 1000,
  mobile = () => matchMedia('(max-width:790px)').matches;
const clock = (t) =>
  new Date(t * 1000).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour12: false });
const ic = (n) =>
  '<svg class="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><use href="#ico' +
  n +
  '"/></svg>';
$$('[data-icon]').forEach((i) => (i.outerHTML = ic(i.dataset.icon)));
const read = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem('bh-' + k)) ?? d;
  } catch {
    return d;
  }
};
const save = (k, d) => {
  try {
    localStorage.setItem('bh-' + k, JSON.stringify(d));
  } catch {}
};
let dark = read('dark', false),
  favs = new Set(read('favs', [])),
  watches = read('watch', []),
  notices,
  sourceTime = 0,
  extraTime = 0,
  gpsState = 'loading',
  extraState = 'loading';
const panel = el('panel'),
  query = el('query'),
  list = el('list'),
  detail = el('details'),
  root = document.documentElement;
function paintTheme() {
  root.classList.toggle('dark', dark);
  el('theme').innerHTML = ic(dark ? 'Sun' : 'Moon');
  $('meta[name=theme-color]').content = dark ? '#182333' : '#ffffff';
}
paintTheme();
let lines = [],
  places = [],
  index = new Map(),
  stops = new Map(),
  paths = new Map(),
  positions = [],
  extra = [],
  fleet = [],
  groups = new Map();
let mode = 'routes',
  kind = 'all',
  sort = 'count',
  limit = 55,
  search = '',
  focus = null,
  user = null,
  userPin,
  fetching = false,
  loadingExtra = false,
  seen = false,
  extraDone = false,
  deadline = 0,
  gen = 0,
  version = '',
  toastTimer,
  filtered = [],
  startRank;
let following = false,
  backStop = null,
  focusedVehicle = null,
  chosenPoint = null,
  plannedLeg = null,
  selectedRoute = null,
  choice = 0,
  busMatches = [],
  journeyTab = 'calls',
  arrivals = [],
  markerSet = new Map(),
  pendingFocus = false;
const city = [-19.919, -43.938];
const map = L.map('map', {
  preferCanvas: true,
  zoomControl: false,
  attributionControl: false,
  minZoom: 10,
  maxZoom: 19,
  maxBounds: [
    [-20.4, -44.65],
    [-19.4, -43.35],
  ],
  zoomSnap: 0.5,
  zoomDelta: 1,
  zoomAnimation: false,
  markerZoomAnimation: false,
}).setView(city, 14);
const setTheme = baseMap(map, dark);
const routeLayer = L.layerGroup().addTo(map),
  vehicleLayer = L.layerGroup().addTo(map),
  stationLayer = L.layerGroup().addTo(map);
function offsets() {
  const rect = panel.getBoundingClientRect(),
    full = document.body.classList.contains('full');
  const left = mobile() || full ? 0 : rect.right;
  // Use the final sheet height during a collapse animation.
  const bot = mobile() ? el('sizeGuide').offsetHeight : 0;
  return { left, bot };
}
function centerAt(ll, z = map.getZoom()) {
  const { left, bot } = offsets();
  map.setView(map.unproject(map.project(ll, z).subtract([left / 2, (-bot + 45) / 2]), z), z, {
    animate: false,
  });
}
function fitPath() {
  if (!focus || focus.type !== 'line' || !selectedRoute?.[choice]) return;
  const { left, bot } = offsets();
  const p = selectedRoute[choice];
  map.fitBounds(
    p.path.map((pt) => pt.slice(0, 2)),
    {
      paddingTopLeft: [left + 35, mobile() ? 84 : 70],
      paddingBottomRight: [mobile() ? 46 : 73, bot + 59],
      maxZoom: 16,
      animate: false,
    },
  );
}
function recenter() {
  if (focus?.type === 'line') fitPath();
  else if (focus?.type === 'stop') centerAt(pointLL(focus.obj), 16);
  else if (user && mode === 'near') centerAt(user, 16);
  else centerAt(city, mobile() ? 14.5 : 14);
}
function expanded(state) {
  document.body.classList.toggle('expanded', state && mobile());
  el('grip').setAttribute('aria-expanded', state && mobile());
  if (!state && mobile()) requestAnimationFrame(updateMarkers);
}
function full(state) {
  document.body.classList.toggle('full', state);
  el('full').innerHTML = ic(state ? 'Minimize2' : 'Maximize2');
  el('full').title = state ? 'Mostrar painel' : 'Ampliar mapa';
  el('full').setAttribute('aria-label', el('full').title);
  updateMarkers();
}
function toast(s, ms = 3600) {
  clearTimeout(toastTimer);
  el('toast').hidden = false;
  el('toast').textContent = s;
  toastTimer = setTimeout(() => (el('toast').hidden = true), ms);
}
const pointLL = (p) => [p.x, p.y];
const lineType = (k) => ({ move: 'MOVE', sup: 'Suplementar', conv: 'Convencional' })[k];
function lineBadge(l) {
  return '<span class="badge ' + l.type + '">' + html(l.code) + '</span>';
}
function star(k) {
  const saved = favs.has(k),
    label = saved ? 'Remover dos favoritos' : 'Salvar nos favoritos';
  return (
    '<button class="star ' +
    (saved ? 'saved' : '') +
    '" aria-label="' +
    label +
    '" title="' +
    label +
    '" data-star="' +
    k +
    '">' +
    ic('Star') +
    '</button>'
  );
}
function msg(icon, title, p = '', btn = '') {
  return (
    '<div class="empty"><div class="bigIcon">' +
    ic(icon) +
    '</div><h3>' +
    html(title) +
    '</h3><p>' +
    html(p) +
    '</p>' +
    btn +
    '</div>'
  );
}
const action = (a, n, t, c = 'action') =>
  '<button class="' + c + '" data-act="' + a + '">' + ic(n) + html(t) + '</button>';
async function get(path, ms = 14000) {
  const ac = new AbortController(),
    timer = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(path, { signal: ac.signal });
    if (!r.ok) throw Error('Falha na consulta');
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}
const nbus = (l) => groups.get(l.code)?.length || 0;
const liveText = (l) =>
  nbus(l) ? num(nbus(l)) + ' com GPS' : seen ? 'Sem GPS recente' : 'Consultando GPS';
const nameFix = (s) => s.replace(/\bBh\b/g, 'BH').replace(/\s+Via /g, ' via ');
function lineRow(l) {
  return (
    '<div class="item"><button class="mainItem" data-line="' +
    l.code +
    '">' +
    lineBadge(l) +
    '<div><span class="routeText">' +
    html(l.name) +
    '</span><span class="meta"><i class="indicator ' +
    (nbus(l) ? '' : 'off') +
    '"></i>' +
    liveText(l) +
    ' · ' +
    lineType(l.type) +
    '</span></div></button>' +
    star('l' + l.code) +
    '</div>'
  );
}
function placeRow(p) {
  const dist =
    p.distance == null
      ? ''
      : p.distance < 1000
        ? Math.round(p.distance) + ' m · '
        : (p.distance / 1000).toFixed(1).replace('.', ',') + ' km · ';
  return (
    '<div class="item"><button class="mainItem" data-place="' +
    p.id +
    '"><span class="stopIcon">' +
    ic('MapPin') +
    '</span><div><span class="routeText">' +
    html(p.name) +
    '</span><span class="meta">' +
    dist +
    html(p.lines.slice(0, 5).join(' · ')) +
    (p.lines.length > 5 ? ' +' + (p.lines.length - 5) : '') +
    '</span></div></button>' +
    star('p' + p.id) +
    '</div>'
  );
}
const matchType = (l) => l && (kind === 'all' || l.type === kind);
const termMatch = (s) => search.split(/\s+/).every((t) => s.includes(t));
function resultLines() {
  return lines
    .filter(
      (l) =>
        matchType(l) &&
        (!search || termMatch(l.term)) &&
        (mode !== 'favorites' || favs.has('l' + l.code)),
    )
    .sort((a, b) => {
      const eq = Number(b.code.toLowerCase() === search) - Number(a.code.toLowerCase() === search);
      const prefix = Number(b.term.startsWith(search)) - Number(a.term.startsWith(search));
      if (search && (eq || prefix)) return eq || prefix;
      const cmp = sort === 'count' ? (startRank?.get(b.code) || 0) - (startRank?.get(a.code) || 0) : 0;
      return cmp || a.code.localeCompare(b.code, 'pt-BR', { numeric: true });
    });
}
function resultPlaces() {
  const near = user && mode === 'near',
    mid = map.getCenter(),
    origin = near ? user : [mid.lat, mid.lng];
  let results = places.filter(
    (p) =>
      (kind === 'all' || p.lines.some((c) => matchType(index.get(c)))) &&
      (!search || termMatch(p.term)) &&
      (mode !== 'favorites' || favs.has('p' + p.id)),
  );
  results.forEach((p) => {
    p.rank = Travel.dist(...origin, p.x, p.y);
    p.distance = near ? p.rank : null;
  });
  if (near) results = results.filter((p) => p.rank < 2000);
  return results.sort((a, b) => a.rank - b.rank);
}
function liveBadge() {
  const base = fleet.filter((v) => kind === 'all' || index.get(v[1])?.type === kind);
  const unavailable = kind === 'sup' ? extraState === 'error'
    : kind === 'all' ? gpsState === 'error' && extraState === 'error' : gpsState === 'error';
  const current = base.some((v) => now() - v[4] < 90);
  el('status').classList.toggle('wait', !current);
  el('status').innerHTML =
    '<em></em>' +
    (current
      ? 'Ao vivo'
      : base.length
        ? 'GPS atrasado'
        : unavailable
          ? 'Fonte indisponível'
          : (kind === 'sup' ? extraDone : seen)
          ? 'Sem sinal'
          : 'Conectando');
}
function renderList(reset = false) {
  if (focus) return;
  liveBadge();
  const old = list.scrollTop;
  if (reset) limit = 55;
  const fs = mode === 'favorites',
    isLine = mode === 'routes',
    near = mode === 'near';
  $('#browse h1').textContent = fs ? 'Favoritos' : 'Ônibus em BH';
  el('tabs').hidden = fs;
  el('clear').hidden = !query.value;
  $$('#tabs button').forEach((b) => b.classList.toggle('on', mode === b.dataset.act));
  $$('#nav button').forEach((b) =>
    b.classList.toggle('active', b.dataset.act === (fs ? 'favorites' : 'home')),
  );
  const a = isLine || fs ? resultLines() : [],
    b = !isLine || search ? resultPlaces() : [];
  filtered = isLine || fs ? a : b;
  if (fs) filtered = [...a, ...b];
  if (isLine && !a.length && search) filtered = b;
  const heading = search
    ? 'Resultados'
    : fs
      ? 'Itens salvos'
      : isLine
        ? 'Linhas de ônibus'
        : near
          ? 'Em até 2 km'
          : 'Pontos no mapa';
  el('subhead').innerHTML =
    '<span>' +
    heading +
    ' · ' +
    num(filtered.length) +
    '</span>' +
    (isLine
      ? '<button data-act="sort">' +
        ic('ArrowDownUp') +
        (sort === 'count' ? 'Mais ônibus' : 'Número') +
        '</button>'
      : near
        ? action('near', 'RefreshCw', 'Localizar', '')
        : '');
  let rows = filtered
    .slice(0, limit)
    .map((x) => (x.code ? lineRow(x) : placeRow(x)))
    .join('');
  if (isLine && search && a.length && b.length && limit >= a.length)
    rows +=
      '<h3 class="sectionTitle">Pontos encontrados</h3>' +
      b.slice(0, 10).map(placeRow).join('') +
      action('stops', 'MapPin', 'Ver todos os pontos', 'secondary');
  if (limit < filtered.length) rows += action('more', 'Plus', 'Ver mais', 'secondary');
  if (near && !user)
    rows = msg(
      'LocateFixed',
      'Usar sua localização',
      'Veja os pontos de ônibus até 2 km de você.',
      action('near', 'LocateFixed', 'Localizar no mapa'),
    );
  if (!rows)
    rows = !lines.length
      ? msg('RefreshCw', 'Carregando linhas…')
      : fs && !search
        ? msg(
            'Star',
            'Seus favoritos',
            'Toque na estrela de uma linha ou ponto para salvar neste aparelho.',
            action('home', 'Map', 'Explorar linhas', 'secondary'),
          )
        : msg(
            'Search',
            'Nenhum resultado',
            near ? 'Nenhum ponto encontrado por perto.' : 'Experimente outro número, rua ou bairro.',
            action('clear', 'X', 'Limpar busca e filtros', 'secondary'),
          );
  list.innerHTML = rows;
  list.scrollTop = reset ? 0 : old;
  if (!fs && kind === 'sup' && extraDone && !fleet.some((v) => index.get(v[1])?.type === 'sup'))
    list.insertAdjacentHTML(
      'afterbegin',
      '<div class="advice">Sem GPS recente dos suplementares. Toque em uma linha e escolha o ponto para ver os horários programados.</div>',
    );
  updateMarkers();
}
function marker(id, x, y, cls, content, name, click, priority = 0) {
  const old = markerSet.get(id),
    ll = [x, y];
  if (old && old._view === content + cls) {
    old.setLatLng(ll);
    old._kept = true;
    old.setZIndexOffset(priority);
    return;
  }
  if (old) vehicleLayer.removeLayer(old);
  const m = L.marker(ll, {
    icon: L.divIcon({ className: 'marker ' + cls, html: content, iconSize: [0, 0], iconAnchor: [0, 0] }),
    keyboard: true,
    alt: name,
    title: name,
    riseOnHover: true,
    zIndexOffset: priority,
    autoPanOnFocus: false,
  }).addTo(vehicleLayer);
  m.on('click', (e) => {
    L.DomEvent.stopPropagation(e);
    click();
  });
  m._view = content + cls;
  m._kept = true;
  markerSet.set(id, m);
}
function updateMarkers() {
  if (!map._loaded) return;
  for (const m of markerSet.values()) m._kept = false;
  const line = focus?.type === 'line',
    onStop = focus?.type === 'stop',
    fs = mode === 'favorites';
  const stopsMode =
    !line && !onStop && (mode === 'near' || mode === 'stops' || (filtered[0]?.id && mode === 'routes'));
  const ls = focus
    ? line
      ? [focus.obj]
      : focus.obj.lines.map((c) => index.get(c)).filter(Boolean)
    : filtered.filter((x) => x.code);
  const set = new Set(ls.map((l) => l.code));
  let vehicles = stopsMode ? [] : fleet.filter((v) => set.has(v[1]));
  const pointList =
    stopsMode || (!focus && fs) ? filtered.filter((x) => x.id) : onStop ? [focus.obj] : [];
  const { left, bot } = offsets(),
    z = map.getZoom(),
    size = map.getSize();
  const bound = map.getContainer().getBoundingClientRect();
  const blocks = ['#controls', '#counter', '#filters']
    .map((s) => $(s).getBoundingClientRect())
    .filter((b) => b.width > 0);
  const filled = [],
    occupy = (x, y, w, h, force = false) => {
      if (
        !force &&
        (x < left + 43 ||
          y < 40 ||
          x > size.x - 40 ||
          y > size.y - bot - 12 ||
          blocks.some(
            (b) =>
              x + bound.left > b.left - 42 &&
              x + bound.left < b.right + 42 &&
              y + bound.top > b.top - 9 &&
              y + bound.top < b.bottom + 37,
          ))
      )
        return false;
      if (!force && filled.some((q) => Math.abs(q.x - x) < w && Math.abs(q.y - y) < h)) return false;
      filled.push({ x, y });
      return true;
    };
  const label = (k, n, sel) =>
    '<span class="pin ' + k + (sel ? ' sel' : '') + '">' + ic('BusFront') + html(n) + '</span>';
  const favored = vehicles.sort(
    (a, b) =>
      Number(b[0] === focusedVehicle) - Number(a[0] === focusedVehicle) ||
      Number(!!b[9]) - Number(!!a[9]) ||
      Number(b[6] > 0) - Number(a[6] > 0) ||
      a[0].localeCompare(b[0]),
  );
  const density = mobile() ? 0.95 : 1.27,
    missing = [],
    dots = [];
  for (const v of favored) {
    const [id, code, x, y] = v,
      l = index.get(code),
      sel = focusedVehicle === id,
      xy = map.latLngToContainerPoint([x, y]);
    if (
      !occupy(
        xy.x,
        xy.y,
        line ? 47 : z >= 16 ? 83 : 105 * density,
        line ? 36 : z >= 16 ? 40 : 72 * density,
        sel,
      )
    ) {
      if (xy.x > left && xy.x < size.x && xy.y > 0 && xy.y < size.y - bot) missing.push(v);
      continue;
    }
    marker(
      'v' + id,
      x,
      y,
      '',
      label(l.type, line && !sel ? '' : code, sel),
      'Linha ' + code + ' · Ônibus ' + id,
      () => openLine(l, id),
      sel ? 1500 : 0,
    );
  }
  for (const p of pointList) {
    const xy = map.latLngToContainerPoint(pointLL(p));
    if (!occupy(xy.x, xy.y, z >= 16 ? 40 : 63, z >= 16 ? 35 : 52, onStop)) continue;
    marker(
      'p' + p.id,
      p.x,
      p.y,
      'point',
      '<span class="pin ' + (onStop ? 'sel' : '') + '">' + ic('MapPin') + '</span>',
      p.name,
      () => openPlace(p),
      500,
    );
  }
  stationLayer.clearLayers();
  if (line || z >= 16) {
    for (const v of missing) {
      const xy = map.latLngToContainerPoint([v[2], v[3]]);
      if (dots.some((q) => q.distanceTo(xy) < 10)) continue;
      dots.push(xy);
      L.circleMarker([v[2], v[3]], {
        radius: 5,
        weight: 1.8,
        color: '#fff',
        fillColor: colorOf(index.get(v[1])),
        fillOpacity: 1,
      })
        .on('click', () => openLine(index.get(v[1]), v[0]))
        .addTo(stationLayer);
    }
  }
  for (const [key, m] of markerSet)
    if (!m._kept) {
      vehicleLayer.removeLayer(m);
      markerSet.delete(key);
    }
  const viewCount = stopsMode ? pointList.length : vehicles.length;
  el('counter').innerHTML =
    ic(stopsMode ? 'MapPin' : 'BusFront') +
    '<span>' +
    (stopsMode
      ? '<b>' + num(viewCount) + '</b> pontos'
      : viewCount
        ? '<b>' + num(viewCount) + '</b> ônibus com GPS'
        : seen
          ? 'Sem GPS recente'
          : 'Consultando GPS…') +
    '</span>';
}
function colorOf(l) {
  return { conv: '#205fee', move: '#078967', sup: '#c66a12' }[l.type];
}
map.on('moveend', () => {
  if (!focus && mode === 'stops') renderList();
  else updateMarkers();
});
map.on('click', () => {
  expanded(false);
  query.blur();
});
map.on('dragstart', () => {
  if (following) {
    following = false;
    renderRoute();
    toast('Acompanhamento pausado.', 1600);
  }
});

let prevScroll = 0;
function setUrl(l = null, p = null) {
  const url = new URL('/', location.origin);
  if (l) url.searchParams.set('linha', l.code);
  if (p) url.searchParams.set('ponto', p.id);
  history.replaceState({}, '', url);
}
function showDetail(type, obj) {
  following = false;
  if (!focus) prevScroll = list.scrollTop;
  focus = { type, obj };
  el('browse').hidden = true;
  detail.hidden = false;
  el('filters').hidden = true;
  query.blur();
  expanded(false);
  full(false);
  routeLayer.clearLayers();
  stationLayer.clearLayers();
}
function exitDetails() {
  gen++;
  focus = null;
  following = false;
  focusedVehicle = null;
  backStop = null;
  chosenPoint = null;
  plannedLeg = null;
  selectedRoute = null;
  routeLayer.clearLayers();
  stationLayer.clearLayers();
  el('browse').hidden = false;
  detail.hidden = true;
  el('filters').hidden = false;
  setUrl();
}
function detailHeader(k) {
  return (
    '<div class="bar">' +
    action('back', 'ArrowLeft', 'Voltar', 'back') +
    '<div class="metric"><button class="iconBtn" data-act="share" aria-label="Compartilhar" title="Compartilhar">' +
    ic('Share2') +
    '</button>' +
    star(k) +
    '</div></div>'
  );
}
function openPlace(p) {
  if (!p) return;
  gen++;
  focusedVehicle = null;
  selectedRoute = null;
  chosenPoint = null;
  plannedLeg = null;
  backStop = null;
  showDetail('stop', p);
  setUrl(null, p);
  centerAt(pointLL(p), 16);
  renderPlace();
  updateMarkers();
}
function renderPlace() {
  const p = focus.obj,
    old = $('#details .scroll')?.scrollTop || 0;
  const routes = p.lines
    .map((c) => index.get(c))
    .filter(Boolean)
    .sort((a, b) => nbus(b) - nbus(a));
  detail.innerHTML =
    '<div class="detailTop">' +
    detailHeader('p' + p.id) +
    '<div class="detailTitle"><span class="stopIcon">' +
    ic('MapPin') +
    '</span><div><h2>' +
    html(p.name) +
    '</h2><p class="meta">Ponto ' +
    p.id +
    ' · ' +
    routes.length +
    (routes.length === 1 ? ' linha' : ' linhas') +
    '</p></div></div></div><div class="scroll"><div class="advice">Escolha uma linha para ver quando o próximo ônibus pode chegar a este ponto.</div>' +
    '<div class="advice">' + action('planner', 'Route', 'Planejar viagem deste ponto', 'secondary') + '</div>' +
    routes.map(lineRow).join('') +
    '</div>';
  $('#details .scroll').scrollTop = old;
}
async function routeData(l) {
  if (!paths.has(l.code))
    paths.set(
      l.code,
      get('/dados/' + encodeURIComponent(l.code) + '.json').catch((e) => {
        paths.delete(l.code);
        throw e;
      }),
    );
  return paths.get(l.code);
}
const matches = (l, ps) => (groups.get(l.code) || []).map((v) => Travel.match(v, ps)).filter(Boolean);
function calc() {
  if (!selectedRoute) return;
  const p = selectedRoute[choice];
  busMatches = matches(focus.obj, selectedRoute);
  arrivals = p.stops.map((_, i) =>
    busMatches
      .filter((m) => m.p === p)
      .map((m) => [Travel.minutes(m, i, now()), m.v])
      .filter((m) => m[0] != null)
      .sort((a, b) => a[0] - b[0]),
  );
}
async function openLine(l, bus = null, place = null, desired = null) {
  if (!l) return;
  if (!place && !bus && focus?.type === 'stop') place = focus.obj;
  const token = ++gen;
  focusedVehicle = bus;
  backStop = place;
  selectedRoute = null;
  chosenPoint = null;
  plannedLeg = null;
  journeyTab = 'calls';
  choice = 0;
  showDetail('line', l);
  setUrl(l, place);
  detail.innerHTML =
    '<div class="detailTop">' +
    detailHeader('l' + l.code) +
    '</div>' +
    msg('Route', 'Buscando trajeto…');
  try {
    const data = await routeData(l);
    if (!Array.isArray(data) || !data.length) throw Error('Itinerário vazio');
    if (token !== gen) return;
    selectedRoute = data;
    const matched = matches(l, data),
      m = matched.find((m) => m.v[0] === bus);
    const rank = (p) =>
      (p.k === '1' ? 3 : 0) + matched.filter((m) => m.p === p).length + (p.d === 0 ? 0.15 : 0);
    const candidates = data.filter((p) => !place || p.stops.some((s) => s[0] === place.id));
    const path = desired
      ? (Number.isInteger(desired.pathIndex) ? data[desired.pathIndex] : data.find((p) => p.k === desired.k && p.d === desired.d))
      : m?.p || [...candidates].sort((a, b) => rank(b) - rank(a))[0];
    choice = Math.max(0, data.indexOf(path));
    if (place) {
      const p = data[choice];
      chosenPoint = Number.isInteger(desired?.board) && p.stops[desired.board]?.[0] === place.id
        ? desired.board : p.stops.findIndex((s) => s[0] === place.id);
      if (chosenPoint < 0) chosenPoint = null;
    }
    if (Number.isInteger(desired?.alight) && desired.board === chosenPoint && desired.alight > desired.board && data[choice].stops[desired.alight])
      plannedLeg = { board: desired.board, alight: desired.alight };
    plotPath();
    renderRoute(true);
    if (bus) {
      const v = fleet.find((v) => v[0] === bus);
      if (v) centerAt([v[2], v[3]], 16);
      else fitPath();
    } else if (place) centerAt(pointLL(place), 16);
    else fitPath();
    updateMarkers();
  } catch (e) {
    if (token === gen) {
      console.warn(e);
      detail.innerHTML =
        '<div class="detailTop">' +
        detailHeader('l' + l.code) +
        '</div>' +
        msg(
          'WifiOff',
          'Trajeto indisponível',
          'Confira sua conexão.',
          action('retry', 'RefreshCw', 'Tentar novamente'),
        );
    }
  }
}
function plotPath() {
  if (!selectedRoute) return;
  routeLayer.clearLayers();
  const p = selectedRoute[choice],
    color = colorOf(focus.obj);
  const ll = p.path.map((row) => row.slice(0, 2));
  L.polyline(ll, { weight: 9, color: '#fff', opacity: 0.93, interactive: false }).addTo(routeLayer);
  L.polyline(ll, { weight: 5, color, opacity: 0.96, interactive: false }).addTo(routeLayer);
  p.stops.forEach(([sid], i) => {
    const s = stops.get(sid),
      sel = i === chosenPoint,
      destination = i === plannedLeg?.alight,
      boarding = i === plannedLeg?.board;
    if (!s) return;
    const dot = L.circleMarker(pointLL(s), {
      radius: sel || destination || boarding ? 9 : i === 0 || i === p.stops.length - 1 ? 6 : 4.5,
      weight: sel ? 3 : 2.5,
      color: sel || destination || boarding ? '#fff' : color,
      fillColor: destination ? '#e06b26' : boarding ? '#06835d' : sel ? '#172946' : '#fff',
      fillOpacity: 1,
      bubblingMouseEvents: false,
    });
    dot.on('click', () => selectCall(i));
    dot.bindTooltip(html((destination ? 'Desembarque: ' : boarding ? 'Embarque: ' : '') + s.name), { direction: 'top' }).addTo(routeLayer);
  });
}
function selectCall(i) {
  const p = selectedRoute[choice];
  if (!p.stops[i]) return;
  chosenPoint = i;
  following = false;
  focusedVehicle = null;
  journeyTab = 'calls';
  expanded(false);
  full(false);
  const s = stops.get(p.stops[i][0]);
  setUrl(focus.obj, s);
  plotPath();
  renderRoute(true);
  centerAt(pointLL(s), 16);
  updateMarkers();
}
const etaText = (t) => (t === 0 ? 'Chegando' : t + ' min');
const timetables = new Map();
function plannedTimes(l, i) {
  const table = timetables.get(l.code);
  if (!table) {
    timetables.set(l.code, 'loading');
    get('/dados/h-' + l.code + '.json')
      .then((t) => {
        timetables.set(l.code, t.version === version ? t : 'missing');
        if (focus?.obj === l && chosenPoint != null && el('planned'))
          el('planned').innerHTML = plannedTimes(l, chosenPoint);
      })
      .catch(() => {
        timetables.delete(l.code);
        if (focus?.obj === l && el('planned')) el('planned').textContent = 'Horários indisponíveis.';
      });
    return 'Consultando horários…';
  }
  if (table === 'loading') return 'Consultando horários…';
  if (table === 'missing') return 'Atualize a página para consultar os horários.';
  const times = Travel.planned(table, choice, i, now());
  return times.length
    ? '<span>Programado para hoje</span><b>' +
        times.join(' · ') +
        '</b><small>Horário de tabela. Pode mudar em feriados.</small>'
    : 'Sem outros horários programados hoje para este trajeto.';
}
function callCard(l, p, i) {
  const s = stops.get(p.stops[i][0]),
    a = arrivals[i],
    watch = watches.some((w) => w.line === l.code && w.id === s.id && p.k === w.k && p.d === w.d);
  return (
    '<div class="stopCard"><div class="foot"><b>' +
    html(s.name) +
    '</b>' +
    star('p' + s.id) +
    '</div>' +
    (a.length
      ? '<div class="foot"><span>Chegada estimada</span><span class="bigtime">' +
        etaText(a[0][0]) +
        '</span></div><div class="note">Ônibus ' +
        html(a[0][1][0]) +
        ' · GPS às ' +
        clock(a[0][1][4]) +
        '</div>' +
        (a[1] ? '<div class="note">Seguinte em cerca de ' + etaText(a[1][0]) + '</div>' : '')
      : '<div class="note">Sem previsão confiável neste ponto agora.</div>') +
    (!a.length ? '<div id="planned">' + plannedTimes(l, i) + '</div>' : '') +
    (i !== 0 && p.reliable !== false
      ? action(
          'watch',
          watch ? 'BellOff' : 'BellRing',
          watch ? 'Desativar aviso' : 'Avisar quando faltar até 5 min',
          watch ? 'secondary' : 'action',
        )
      : '') +
    (watch ? '<div class="note">O aviso depende do GPS. Mantenha o mapa visível.</div>' : '') +
    '</div>'
  );
}
function pathName(p) {
  return (
    (p.stops.length && p.stops[0][0] === p.stops.at(-1)[0] ? 'Circular · ' : '') +
    (p.origin && p.origin !== p.to ? p.origin + ' → ' : '') +
    p.to +
    ' · ' +
    p.k.padStart(2, '0')
  );
}
function renderRoute(reset = false) {
  if (!selectedRoute) return;
  calc();
  const l = focus.obj,
    p = selectedRoute[choice],
    vs = groups.get(l.code) || [],
    v = vs.find((x) => x[0] === focusedVehicle),
    m = v && busMatches.find((k) => k.v[0] === focusedVehicle);
  const active = busMatches.filter((x) => x.p === p),
    old = $('#details .scroll')?.scrollTop || 0;
  const info =
    '<div class="detailTop">' +
    detailHeader('l' + l.code) +
    '<div class="detailTitle">' +
    lineBadge(l) +
    '<div><h2>' +
    html(l.name) +
    '</h2><div class="meta">' +
    lineType(l.type) +
    ' · ' +
    (nbus(l) ? num(nbus(l)) + ' ônibus com GPS' : 'Sem GPS recente') +
    '</div></div></div>' +
    '<label class="pathSelect">' +
    ic('Route') +
    '<select title="Sentido e itinerário" aria-label="Sentido e itinerário" id="direction">' +
    selectedRoute
      .map(
        (x, i) =>
          '<option value="' +
          i +
          '" ' +
          (i === choice ? 'selected' : '') +
          '>' +
          html(pathName(x)) +
          '</option>',
      )
      .join('') +
    '</select></label></div>';
  const busCard = focusedVehicle
    ? '<div class="vehicle">' +
      (v
        ? '<div class="foot"><b>Ônibus ' +
          html(v[0]) +
          '</b><b>' +
          (v[6] != null && v[6] <= 130 ? Math.round(v[6]) + ' km/h' : 'GPS') +
          '</b></div><div class="note">Última posição às ' +
          clock(v[4]) +
          (m ? ' · ' + html(m.p.to) : ' · Sentido não confirmado') +
          '</div>' +
          action(
            'follow',
            following ? 'LocateFixed' : 'Navigation',
            following ? 'Parar de acompanhar' : 'Acompanhar ônibus',
            following ? 'secondary' : 'action',
          )
        : 'Última posição indisponível.') +
      '</div>'
    : '';
  const planCard = plannedLeg ? '<div class="plan-summary"><b>' + ic('Route') + ' Viagem selecionada</b><span><strong>Embarque:</strong> ' +
    html(stops.get(p.stops[plannedLeg.board][0]).name) + '</span><span><strong>Desembarque:</strong> ' +
    html(stops.get(p.stops[plannedLeg.alight][0]).name) + '</span></div>' : '';
  const panelTabs =
    '<div class="tabs"><button data-act="calls" class="' +
    (journeyTab === 'calls' ? 'on' : '') +
    '">' +
    ic('MapPin') +
    'Pontos (' +
    p.stops.length +
    ')</button><button data-act="buses" class="' +
    (journeyTab === 'buses' ? 'on' : '') +
    '">' +
    ic('BusFront') +
    'Ônibus (' +
    vs.length +
    ')</button></div>';
  const calls =
    '<div class="timeline">' +
    p.stops
      .map(([sid, dist, sec, to], i) => {
        const s = stops.get(sid),
          eta = arrivals[i][0];
        return (
          '<div class="item ' +
          (chosenPoint === i ? 'selected' : '') +
          '"><button class="mainItem" data-call="' +
          i +
          '"><i class="dot"></i><div><span class="routeText">' +
          html(s.name) +
          '</span><span class="meta">' +
          (i === plannedLeg?.board ? 'Embarque' : i === plannedLeg?.alight ? 'Desembarque' : i === 0 ? 'Início' : i === p.stops.length - 1 ? 'Fim' : 'Ponto ' + (i + 1)) +
          (to ? ' · ' + html(to) : '') +
          '</span></div></button>' +
          (eta
            ? '<button class="mini" style="font-weight:800;color:var(--live);font-size:12px;width:65px" data-call="' +
              i +
              '">' +
              etaText(eta[0]) +
              '</button>'
            : star('p' + s.id)) +
          '</div>'
        );
      })
      .join('') +
    '</div>';
  const buses = vs
    .map((v) => {
      const m = busMatches.find((x) => x.v === v);
      return (
        '<div class="item"><button class="mainItem" data-bus="' +
        html(v[0]) +
        '"><span class="stopIcon">' +
        ic('BusFront') +
        '</span><div><b>Ônibus ' +
        html(v[0]) +
        '</b><div class="meta">' +
        clock(v[4]) +
        ' · ' +
        (m ? html(m.p.to) : 'Sentido não confirmado') +
        '</div></div></button>' +
        ic('ChevronRight') +
        '</div>'
      );
    })
    .join('');
  const note =
    p.reliable === false
      ? 'Distâncias inconsistentes no cadastro da linha. Selecione um ponto para consultar os horários de tabela.'
      : !vs.length
        ? 'Sem GPS recente para esta linha. Mostrando o itinerário cadastrado.'
        : active.length
          ? active.length +
            (active.length === 1 ? ' ônibus associado' : ' ônibus associados') +
            ' a este trajeto. Tempos estimados pelo GPS e pelo horário previsto.'
          : 'Nenhum veículo confirmado neste sentido. O mapa mostra a linha nos dois sentidos.';
  detail.innerHTML =
    info +
    '<div class="scroll">' +
    busCard +
    planCard +
    (chosenPoint != null ? callCard(l, p, chosenPoint) : '') +
    panelTabs +
    '<div class="advice">' +
    note +
    '</div>' +
    (journeyTab === 'calls' ? calls : buses) +
    '</div>';
  $('#details .scroll').scrollTop = reset ? 0 : old;
}
document.addEventListener('change', (e) => {
  if (e.target.id !== 'direction') return;
  choice = Number(e.target.value);
  plannedLeg = null;
  following = false;
  chosenPoint = null;
  focusedVehicle = null;
  journeyTab = 'calls';
  setUrl(focus.obj);
  plotPath();
  renderRoute(true);
  expanded(false);
  fitPath();
  updateMarkers();
});

function modal(title, body) {
  el('modal').innerHTML =
    '<div class="bar"><h2>' +
    html(title) +
    '</h2>' +
    action('close', 'X', '', 'iconBtn') +
    '</div>' +
    body;
  $('#modal [data-act=close]').setAttribute('aria-label', 'Fechar');
  if (!el('dialog').open) el('dialog').showModal();
}
function showPlanner() {
  if (!places.length) {
    toast('Aguarde o carregamento dos pontos de ônibus.');
    return;
  }
  const selected = { origin: focus?.type === 'stop' ? focus.obj : null, destination: null };
  const field = (key, label) =>
    '<div class="plan-field"><label for="plan-' + key + '">' + label +
    '</label><input id="plan-' + key + '" type="search" autocomplete="off" maxlength="100" placeholder="Rua, avenida ou número do ponto">' +
    '<div class="plan-selected" id="plan-' + key + '-selected" aria-live="polite"></div><div class="plan-picks" id="plan-' + key + '-picks"></div></div>';
  modal('Planejar viagem', '<div id="planner"><p>Escolha os pontos de embarque e desembarque para encontrar linhas diretas.</p>' +
    field('origin', 'Embarque') + field('destination', 'Desembarque') +
    '<button class="action" id="plan-submit" disabled>' + ic('Route') + ' Encontrar linhas diretas</button>' +
    '<div id="plan-results" aria-live="polite"></div></div>');
  const pane = el('planner'), output = el('plan-results'), submit = el('plan-submit');
  let request = 0;
  function sync() {
    submit.disabled = !selected.origin || !selected.destination || selected.origin.id === selected.destination.id;
    if (selected.origin && selected.origin.id === selected.destination?.id)
      output.textContent = 'Escolha dois pontos diferentes.';
  }
  function pick(key, point) {
    request++;
    selected[key] = point;
    el('plan-' + key).value = point.name;
    el('plan-' + key + '-selected').textContent = 'Ponto ' + point.id + ' selecionado';
    el('plan-' + key + '-picks').replaceChildren();
    output.replaceChildren();
    sync();
  }
  for (const key of ['origin', 'destination']) {
    const input = el('plan-' + key), picks = el('plan-' + key + '-picks');
    if (selected[key]) pick(key, selected[key]);
    input.addEventListener('input', () => {
      request++;
      selected[key] = null;
      el('plan-' + key + '-selected').textContent = '';
      output.replaceChildren();
      const results = Planner.searchStops(places, input.value);
      picks.innerHTML = results.map((p) =>
        '<button type="button" class="plan-pick" data-plan-point="' + p.id + '">' + ic('MapPin') +
        '<span><b>' + html(p.name) + '</b><small>Ponto ' + p.id + ' · ' + p.lines.length + ' linhas</small></span></button>'
      ).join('');
      if (!results.length && input.value.trim().length >= 2) picks.textContent = 'Nenhum ponto encontrado.';
      sync();
    });
    picks.addEventListener('click', (e) => {
      const button = e.target.closest('[data-plan-point]');
      const point = button && stops.get(Number(button.dataset.planPoint));
      if (point) pick(key, point);
    });
  }
  submit.addEventListener('click', async () => {
    if (submit.disabled) return;
    const origin = selected.origin, destination = selected.destination, token = ++request;
    const codes = Planner.candidates(origin, destination);
    submit.disabled = true;
    output.textContent = 'Consultando itinerários oficiais…';
    const results = [];
    let failures = 0, cursor = 0;
    await Promise.all(Array.from({ length: Math.min(5, codes.length) }, async () => {
      while (cursor < codes.length && token === request && pane.isConnected) {
        const code = codes[cursor++];
        try {
          const line = index.get(code);
          if (!line) throw Error('Linha indisponível');
          const data = await routeData(line);
          results.push(...Planner.direct(code, data, origin.id, destination.id));
        } catch { failures++; }
      }
    }));
    if (token !== request || !pane.isConnected || !el('dialog').open) return;
    sync();
    const ranked = Planner.rank(results), shown = ranked.slice(0, 20);
    output.innerHTML = '<p class="plan-status">' + (ranked.length ? ranked.length + (ranked.length === 1 ? ' itinerário direto encontrado.' : ' itinerários diretos encontrados.') :
      failures ? 'Não foi possível concluir a busca por linhas diretas.' : 'Nenhuma linha direta encontrada. Pode ser necessário fazer integração.') +
      (failures ? ' Alguns itinerários não puderam ser consultados.' : '') +
      (ranked.length > shown.length ? ' Mostrando os 20 com menos paradas.' : '') + '</p>' +
      shown.map((option, i) => '<article class="plan-result"><div class="foot">' + lineBadge(index.get(option.code)) +
        '<b>' + html(option.to || 'Sentido ' + (option.direction + 1)) + '</b></div><small>' +
        option.stops + (option.stops === 1 ? ' parada até o destino' : ' paradas até o destino') + (option.minutes !== null ? ' · cerca de ' + option.minutes + ' min a bordo (tabela)' : '') +
        '</small><button class="secondary" data-plan-route="' + i + '">' + ic('Map') + ' Ver trajeto e horários</button></article>').join('');
    output.querySelectorAll('[data-plan-route]').forEach((button) => button.addEventListener('click', () => {
      const option = shown[Number(button.dataset.planRoute)];
      if (!option) return;
      el('dialog').close();
      openLine(index.get(option.code), null, origin, option);
    }));
  });
  sync();
}

function about() {
  const summary = (type) => fleet.filter((v) => index.get(v[1])?.type === type).length;
  modal(
    'Zentra Mobilidade',
    '<p>Últimas posições de ônibus municipais de Belo Horizonte. O mapa agrupa a visualização em áreas cheias. Aproxime para ver mais veículos. A contagem inclui todas as posições do filtro, mesmo fora da área visível.</p>' +
      ['conv', 'move', 'sup']
        .map(
          (t) =>
            '<div class="foot">' +
            lineBadge({ type: t, code: lineType(t) }) +
            '<span>' +
            (summary(t)
              ? num(summary(t)) + ' com GPS'
              : t === 'sup' && !extraDone
                ? 'Consultando'
                : 'Sem GPS recente') +
            '</span></div>',
        )
        .join('') +
      '<p>As consultas são feitas a cada 20 segundos com o site visível. O horário de cada veículo é o último sinal de GPS. Posições com mais de 2 min e 30 s saem do mapa.</p><p>As chegadas são estimativas do Zentra calculadas com a posição no trajeto e os tempos previstos entre os pontos. Podem variar com o trânsito.</p>' +
      '<p>Seus favoritos e avisos ficam neste navegador. Sua localização é opcional e usada no aparelho. Para desenhar a área visível, o mapa consulta o OpenFreeMap ou o OpenStreetMap.</p>' +
      '<p>Dados abertos da SUMOB/PBH · CC BY, processados pelo Zentra. Projeto independente. ' +
      num(lines.length) +
      ' linhas e ' +
      num(places.length) +
      ' pontos. GTFS de ' +
      html(version.slice(6, 8) + '/' + version.slice(4, 6) + '/' + version.slice(0, 4)) +
      '.</p>' +
      '<p>Fontes de GPS: principal ' + (gpsState === 'ok' ? 'respondendo' : gpsState === 'error' ? 'indisponível' : 'consultando') + ' · suplementar ' + (extraState === 'ok' ? 'respondendo' : extraState === 'error' ? 'indisponível' : 'consultando') + '.</p>' +
      '<p><a target="_blank" rel="noopener" href="https://dados.pbh.gov.br/dataset/tempo_real_onibus_-_coordenada">GPS</a> · <a target="_blank" rel="noopener" href="https://dados.pbh.gov.br/dataset/tempo-real-suplementar-coordenada-atualizada">Suplementar</a> · <a target="_blank" rel="noopener" href="https://dados.pbh.gov.br/dataset/gtfs">GTFS</a> · <a target="_blank" rel="noopener" href="https://dados.pbh.gov.br/dataset/gtfs-rt">GTFS RT</a> · <a href="/licencas.txt" target="_blank">Licenças</a></p>' +
      action('refresh', 'RefreshCw', 'Atualizar agora', 'secondary'),
  );
}
function highlights() {
  el('notif').hidden = !watches.length && !notices?.length;
  save('watch', watches);
}
function showAlerts() {
  modal(
    'Alertas',
    '<h3>Avisos de chegada</h3><p>Escolha um ponto no trajeto da linha para receber um aviso aqui quando faltarem até 5 minutos. Deixe o site visível. Cada aviso vale por até 2 horas.</p>' +
      watches
        .map(
          (w, i) =>
            '<div class="foot"><button data-watch="' +
            i +
            '">' +
            lineBadge(index.get(w.line)) +
            '<span>' +
            html(stops.get(w.id)?.name) +
            '</span></button><button class="iconBtn" aria-label="Cancelar aviso" data-remove="' +
            i +
            '">' +
            ic('BellOff') +
            '</button></div>',
        )
        .join('') +
      (watches.length ? '' : action('select', 'MapPin', 'Escolher linha', 'secondary')) +
      '<h3 style="margin-top:20px">Comunicados da SUMOB</h3>' +
      (notices?.length
        ? notices
            .map(
              (n) =>
                '<p><strong>' +
                html(n.title) +
                '</strong><br>' +
                html(n.text) +
                '<br>' +
                html(n.lines.join(' · ')) +
                '</p>',
            )
            .join('')
        : '<p>' +
          (notices === undefined
            ? 'Consultando…'
            : notices === null
              ? 'Não foi possível consultar os comunicados agora.'
              : 'Nenhum comunicado ativo na fonte oficial.') +
          '</p>'),
  );
}
async function checkWatches() {
  if (!stops.size || !watches.length) return;
  watches = watches.filter((w) => w.until > now() && index.has(w.line) && stops.has(w.id));
  highlights();
  for (const w of [...watches]) {
    try {
      const l = index.get(w.line),
        data = await routeData(l),
        p = data.find((x) => x.d === w.d && x.k === w.k);
      if (!p || !watches.includes(w)) continue;
      const i = p.stops.findIndex((s) => s[0] === w.id && s[4] === w.seq);
      const eta = matches(l, data)
        .filter((m) => m.p === p)
        .map((m) => Travel.minutes(m, i, now()))
        .filter((t) => t != null && t <= 5)
        .sort((a, b) => a - b)[0];
      if (eta == null) continue;
      const title = 'Linha ' + l.code + ' · ' + etaText(eta),
        body = stops.get(w.id).name;
      watches = watches.filter((x) => x !== w);
      highlights();
      toast(title + ' — ' + body, 14000);
      if (
        'Notification' in window &&
        Notification.permission === 'granted' &&
        'serviceWorker' in navigator
      ) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg)
          reg
            .showNotification(title, { body, icon: '/icon-192.png', tag: w.line + '-' + w.id })
            .catch(() => {});
      }
      if (focus?.type === 'line') renderRoute();
    } catch {}
  }
}
function watch() {
  const p = selectedRoute[choice],
    s = p.stops[chosenPoint],
    l = focus.obj;
  const w = watches.find((v) => v.line === l.code && v.id === s[0] && v.k === p.k && v.d === p.d);
  if (w) {
    watches = watches.filter((x) => x !== w);
    toast('Aviso desativado');
  } else {
    if (watches.length >= 8) {
      toast('Você já tem 8 avisos ativos. Acesse Alertas para gerenciar.');
      return;
    }
    watches.push({ line: l.code, id: s[0], seq: s[4], k: p.k, d: p.d, until: now() + 7200 });
    if ('Notification' in window && Notification.permission === 'default')
      try {
        Notification.requestPermission().catch(() => {});
      } catch {}
    toast('Aviso ativado. Deixe o site visível. O aviso depende do GPS.');
  }
  highlights();
  renderRoute();
  checkWatches();
}
async function alertFetch() {
  try {
    notices = (await get('/api/avisos')).items;
  } catch {
    notices = null;
  }
  highlights();
  if (el('dialog').open && $('#modal h2')?.textContent === 'Alertas') showAlerts();
}
function refreshView() {
  const vehicles = new Map();
  for (const v of positions.concat(extra)) {
    if (!Array.isArray(v) || typeof v[0] !== 'string' || !index.has(v[1]) || !Number.isFinite(v[2]) || !Number.isFinite(v[3]) || !Number.isFinite(v[4]) || v[4] < now() - 150 || v[4] > now() + 25) continue;
    if (!vehicles.has(v[0]) || vehicles.get(v[0])[4] < v[4]) vehicles.set(v[0], v);
  }
  fleet = [...vehicles.values()];
  groups = new Map();
  for (const v of fleet) {
    if (!groups.has(v[1])) groups.set(v[1], []);
    groups.get(v[1]).push(v);
  }
  if (!startRank && fleet.length && lines.length)
    startRank = new Map(lines.map((l) => [l.code, nbus(l)]));
  el('updated').textContent = gpsState === 'error' ? 'GPS indisponível' : sourceTime
    ? 'Consulta às ' + clock(sourceTime)
    : seen
      ? 'Tentar novamente'
      : 'Sincronizando';
  if (!lines.length) return;
  if (!focus) renderList();
  else {
    if (following && focusedVehicle) {
      const current = fleet.find((v) => v[0] === focusedVehicle && v[1] === focus.obj.code);
      if (current) centerAt([current[2], current[3]], Math.max(15, map.getZoom()));
      else following = false;
    }
    if (focus.type === 'stop') renderPlace();
    else if (document.activeElement?.id !== 'direction') renderRoute();
    updateMarkers();
  }
}
async function loadExtra(force = false) {
  if (loadingExtra || (!force && now() < deadline)) return;
  loadingExtra = true;
  try {
    const d = await get('/api/suplementar', 28000);
    if (!Array.isArray(d.vehicles) || !Number.isFinite(d.time)) throw Error('Resposta inválida');
    extra = d.vehicles;
    extraTime = d.time;
    extraState = d.available === false ? 'error' : 'ok';
  } catch {
    extraState = 'error';
  } finally {
    extraDone = true;
    loadingExtra = false;
    deadline = now() + (extra.length ? 19 : 180);
    refreshView();
  }
}
async function loadGPS(force = false) {
  if (fetching) return;
  fetching = true;
  el('reload').classList.add('spin');
  loadExtra(force);
  try {
    const d = await get('/api/posicoes', 13000);
    if (!Array.isArray(d.vehicles) || !Number.isFinite(d.time)) throw Error();
    positions = d.vehicles;
    sourceTime = d.time;
    gpsState = Array.isArray(d.available) && !d.available.some(Boolean) ? 'error' : 'ok';
    if (force)
      toast(
        positions.length
          ? 'Posições consultadas às ' + clock(d.time)
          : gpsState === 'error' ? 'Fontes de GPS indisponíveis no momento.' : 'A fonte não enviou posições recentes.',
      );
  } catch {
    gpsState = 'error';
    if (force || !seen) toast('Falha ao consultar o GPS. Tentando novamente em instantes.');
  } finally {
    seen = true;
    fetching = false;
    el('reload').classList.remove('spin');
    refreshView();
    checkWatches();
  }
}
function showKind(k) {
  kind = k;
  $$('#filters button').forEach((b) => {
    b.classList.toggle('on', k === b.dataset.kind);
    b.setAttribute('aria-pressed', k === b.dataset.kind);
  });
}
function home(m = 'routes', reset = true) {
  exitDetails();
  expanded(m === 'favorites');
  full(false);
  mode = m;
  if (reset) {
    search = query.value = '';
    showKind('all');
  }
  renderList(true);
  if (m === 'routes' && reset) recenter();
}
function locate(near = false) {
  if (following) {
    following = false;
    renderRoute();
  }
  if (!navigator.geolocation) {
    toast('Localização indisponível neste navegador.');
    return;
  }
  if (pendingFocus) return;
  pendingFocus = true;
  el('toast').hidden = true;
  toast('Localizando…', 10000);
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      pendingFocus = false;
      const { latitude: x, longitude: y } = pos.coords;
      if (Travel.dist(x, y, ...city) > 36000) {
        toast('Você está fora da área de BH. Busque uma linha ou um endereço de ponto.');
        return;
      }
      user = [x, y];
      el('toast').hidden = true;
      if (userPin) map.removeLayer(userPin);
      userPin = L.marker(user, {
        icon: L.divIcon({ className: 'locate', iconSize: [18, 18] }),
        interactive: false,
      }).addTo(map);
      if (near) {
        home('near', false);
        search = query.value = '';
        renderList(true);
      }
      expanded(false);
      centerAt(user, 16);
    },
    (e) => {
      pendingFocus = false;
      toast(
        e.code === 1
          ? 'Permita a localização no navegador ou busque pela rua do ponto.'
          : 'Não foi possível localizar agora. Tente novamente.',
        5800,
      );
    },
    { timeout: 11000, maximumAge: 45000, enableHighAccuracy: true },
  );
}
async function share() {
  try {
    if (navigator.share) await navigator.share({ title: 'Zentra Mobilidade', url: location.href });
    else {
      await navigator.clipboard.writeText(location.href);
      toast('Link copiado');
    }
  } catch (e) {
    if (e.name !== 'AbortError')
      modal(
        'Link para compartilhar',
        '<p style="word-break:break-word">' + html(location.href) + '</p>',
      );
  }
}
const handlers = {
  home: () => home(),
  favorites: () => home('favorites'),
  alerts: showAlerts,
  planner: () => showPlanner(),
  about,
  theme: () => {
    dark = !dark;
    save('dark', dark);
    paintTheme();
    setTheme(dark);
  },
  close: () => el('dialog').close(),
  select: () => {
    el('dialog').close();
    home();
    expanded(true);
  },
  refresh: () => {
    el('dialog').close();
    loadGPS(true);
  },
  reload: () => loadGPS(true),
  clear: () => {
    search = query.value = '';
    showKind('all');
    renderList(true);
  },
  more: () => {
    limit += 60;
    renderList();
  },
  sort: () => {
    sort = sort === 'count' ? 'id' : 'count';
    startRank = new Map(lines.map((l) => [l.code, nbus(l)]));
    renderList(true);
  },
  routes: () => {
    mode = 'routes';
    renderList(true);
  },
  stops: () => {
    mode = 'stops';
    renderList(true);
  },
  near: () => locate(true),
  gps: () => locate(false),
  center: () => {
    expanded(false);
    if (following) {
      following = false;
      renderRoute();
    }
    recenter();
  },
  in: () => map.zoomIn(),
  out: () => map.zoomOut(),
  full: () => full(!document.body.classList.contains('full')),
  expand: () => {
    if (!movedGrip) expanded(!document.body.classList.contains('expanded'));
    movedGrip = false;
  },
  share,
  watch,
  back: () => {
    if (backStop) {
      openPlace(backStop);
      return;
    }
    exitDetails();
    renderList();
    list.scrollTop = prevScroll;
    expanded(mobile());
    recenter();
  },
  follow: () => {
    following = !following;
    const v = fleet.find((x) => x[0] === focusedVehicle);
    if (following && v) {
      expanded(false);
      centerAt([v[2], v[3]], 16);
      toast('Acompanhando o ônibus ' + v[0] + '. Arraste o mapa para pausar.', 2600);
    }
    renderRoute(true);
  },
  calls: () => {
    journeyTab = 'calls';
    renderRoute(true);
  },
  buses: () => {
    journeyTab = 'buses';
    renderRoute(true);
  },
  retry: () => openLine(focus.obj, focusedVehicle, backStop),
  restart: () => location.reload(),
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) {
    if (e.target === el('dialog')) el('dialog').close();
    return;
  }
  const d = b.dataset;
  if (d.act) return handlers[d.act]?.();
  if (d.kind) {
    showKind(d.kind);
    expanded(false);
    refreshView();
    list.scrollTop = 0;
    return;
  }
  if (d.star) {
    if (favs.has(d.star)) {
      favs.delete(d.star);
      toast('Removido dos favoritos', 1500);
    } else {
      favs.add(d.star);
      toast('Salvo nos favoritos', 1500);
    }
    save('favs', [...favs]);
    $$('button[data-star]')
      .filter((x) => x.dataset.star === d.star)
      .forEach((x) => (x.outerHTML = star(d.star)));
    if (!focus && mode === 'favorites') renderList();
    return;
  }
  if (d.line) return openLine(index.get(d.line));
  if (d.bus) return openLine(focus.obj, d.bus);
  if (d.place) return openPlace(stops.get(+d.place));
  if (d.call != null) return selectCall(+d.call);
  if (d.remove != null) {
    watches.splice(+d.remove, 1);
    highlights();
    showAlerts();
    if (focus?.type === 'line') renderRoute();
  }
  if (d.watch != null) {
    const w = watches[+d.watch];
    el('dialog').close();
    if (w) openLine(index.get(w.line), null, stops.get(w.id), w);
  }
});
query.addEventListener('input', () => {
  search = norm(query.value);
  renderList(true);
});
query.addEventListener('focus', () => expanded(true));
query.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const a = filtered[0];
    query.blur();
    if (a) a.code ? openLine(a) : openPlace(a);
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !el('dialog').open) {
    if (document.body.classList.contains('full')) full(false);
    else if (focus) handlers.back();
    else expanded(false);
  }
});
let gripY = 0,
  movedGrip = false;
el('grip').addEventListener('pointerdown', (e) => {
  gripY = e.clientY;
  movedGrip = false;
  el('grip').setPointerCapture(e.pointerId);
});
el('grip').addEventListener('pointerup', (e) => {
  if (Math.abs(e.clientY - gripY) > 16) {
    expanded(e.clientY < gripY);
    movedGrip = true;
  }
});
window.addEventListener('resize', () => {
  map.invalidateSize();
  updateMarkers();
});
async function boot() {
  recenter();
  showKind(kind);
  loadGPS();
  alertFetch();
  try {
    const [a, b] = await Promise.all([get('/dados/linhas.json'), get('/dados/pontos.json', 22000)]);
    version = a.version;
    lines = a.lines.map(([code, name, type]) => ({
      code,
      name: nameFix(name),
      type,
      term: norm(code + ' ' + name + ' ' + lineType(type)),
    }));
    index = new Map(lines.map((l) => [l.code, l]));
    places = b.map(([id, name, x, y, ls]) => ({
      id,
      name,
      x,
      y,
      lines: ls,
      term: norm(name + ' ' + id + ' ' + ls.join(' ')),
    }));
    stops = new Map(places.map((p) => [p.id, p]));
    refreshView();
    checkWatches();
    const params = new URL(location.href).searchParams,
      linked = index.get(params.get('linha')),
      pt = stops.get(+params.get('ponto'));
    if (linked) openLine(linked, null, pt);
    else if (pt) openPlace(pt);
  } catch (e) {
    console.error(e);
    list.innerHTML = msg(
      'WifiOff',
      'Não foi possível carregar as linhas',
      'Verifique sua conexão.',
      action('restart', 'RefreshCw', 'Tentar de novo'),
    );
  }
}
boot();
setInterval(() => {
  if (!document.hidden) loadGPS();
}, 20000);
setInterval(() => {
  if (!document.hidden) alertFetch();
}, 180000);
setInterval(() => {
  if (!document.hidden && fleet.some((v) => now() - v[4] >= 150)) refreshView();
}, 5000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    refreshView();
    loadGPS();
  }
});
window.addEventListener('online', () => loadGPS());
if ('serviceWorker' in navigator && location.protocol === 'https:')
  navigator.serviceWorker.register('/sw.js').catch(() => {});
