const {
  transit_realtime: { FeedMessage },
} = require('gtfs-realtime-bindings');
const SOURCES = [
  'https://ckan.pbh.gov.br/dataset/730aaa4b-d14c-4755-aed6-433cb0ad9430/resource/150bddd0-9a2c-4731-ade9-54aa56717fb6/download/bhtrans_bdlinha.csv',
  'https://ckan.pbh.gov.br/dataset/b60c7da8-e040-4217-b2b7-91a5d8343cc5/resource/f4947db8-cdeb-4dac-9601-c2729d050ccf/download/bhtrans_bdlinha2.csv',
];
const cache = new Map();
async function memo(key, ms, fn, keep = 0) {
  const now = Date.now(),
    old = cache.get(key);
  if (old?.expiry > now) return old.value;
  if (old?.job) return old.job;
  const job = fn().then(
    (value) => {
      cache.set(key, { value, expiry: Date.now() + ms });
      return value;
    },
    (e) => {
      if (old?.value && old.expiry + keep > now) {
        cache.set(key, old);
        return old.value;
      }
      cache.delete(key);
      throw e;
    },
  );
  cache.set(key, { ...old, job });
  return job;
}
async function download(url, timeout = 5700) {
  const r = await fetch(url, { signal: AbortSignal.timeout(timeout), redirect: 'error' });
  if (!r.ok) throw Error('HTTP ' + r.status);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > 5000000 || b.length < 5 || b[0] === 60) throw Error('Arquivo inválido');
  return b;
}
const clean = (s) =>
  String(s || '')
    .trim()
    .toUpperCase()
    .replace(/^0+(?=\d)/, '');
function dict(text) {
  let m = new Map();
  for (let line of text.split(/\r?\n/)) {
    let [num, code] = line.replace(/"/g, '').split(';');
    if (!code || !/^\d+$/.test(num.trim())) continue;
    let [l, k] = code.trim().split('-');
    if (/^[A-Z0-9]{1,9}$/.test(clean(l))) m.set(+num, [clean(l), clean(k) || '1']);
  }
  if (m.size < 100) throw Error('Tabela de linhas incompleta');
  return m;
}
function clock(h) {
  if (!/^\d{14}$/.test(h)) return 0;
  return (
    Date.UTC(
      +h.slice(0, 4),
      h.slice(4, 6) - 1,
      +h.slice(6, 8),
      +h.slice(8, 10) + 3,
      +h.slice(10, 12),
      +h.slice(12),
    ) / 1000
  );
}
function valid([id, l, x, y, t], now) {
  return (
    typeof id === 'string' && /^\w{1,12}$/.test(id) &&
    !!l &&
    /^[A-Z0-9]{1,9}$/.test(l) &&
    x > -20.18 &&
    x < -19.67 &&
    y > -44.25 &&
    y < -43.72 &&
    t > now - 150 &&
    t <= now + 25
  );
}
function parseCSV(text, map, now) {
  const rows = [];
  for (const line of text.split('\n')) {
    const [ev, h, lt, lg, nv, vl, nl, dg, sv, dt] = line.split(';').map((s) => s.trim());
    if (ev !== '105' || !dt) continue;
    const [l, k] = map.get(+nl) || [];
    const row = [
      nv,
      l,
      +lt.replace(',', '.'),
      +lg.replace(',', '.'),
      clock(h),
      +dg,
      +vl,
      k,
      sv === '1' ? 0 : sv === '2' ? 1 : null,
      null,
      0,
      null,
      +dt,
    ];
    if (valid(row, now)) rows.push(row);
  }
  return rows;
}
async function local(s) {
  const [m, data] = await Promise.all([
    memo(
      'map' + s,
      21600000,
      async () => dict((await download(SOURCES[s])).toString('latin1')),
      86400000,
    ),
    download('https://temporeal.pbh.gov.br/?param=' + (s ? 'SC' : 'C'), s ? 22500 : 5700),
  ]);
  return parseCSV(data.toString(), m, Date.now() / 1000);
}
async function gtfs(type) {
  const urls = await memo(
    'urls',
    21600000,
    async () => {
      const { result } = JSON.parse(
        (
          await download('https://dados.pbh.gov.br/api/3/action/package_show?id=gtfs-rt', 3200)
        ).toString(),
      );
      return result.resources.map((x) => x.url);
    },
    86400000,
  );
  const url = urls.find((u) =>
    new RegExp(
      '^https?://realtime[0-9]*\\.mobilibus\\.com/web/[a-zA-Z0-9]+/' +
        type +
        '[?]accesskey=[a-zA-Z0-9]+$',
    ).test(u),
  );
  if (!url) throw Error('Fonte RT não disponível');
  return FeedMessage.decode(await download(url, 4200));
}
async function rt() {
  const msg = await gtfs('vehicle-positions'),
    rows = [],
    now = Date.now() / 1000;
  for (const { vehicle: v } of msg.entity) {
    if (!v?.trip || !v.position) continue;
    const p = v.position,
      t = v.trip;
    let row = [
      v.vehicle?.id,
      clean(t.routeId),
      +p.latitude.toFixed(6),
      +p.longitude.toFixed(6),
      Number(v.timestamp),
      Math.round(p.bearing),
      null,
      /^.{6}\d{2}\d{10}$/.test(t.tripId) ? clean(t.tripId.slice(6, 8)) : null,
      t.hasOwnProperty('directionId') ? t.directionId : null,
      +v.stopId || null,
      1,
      v.currentStopSequence || null,
      null,
    ];
    if (valid(row, now)) rows.push(row);
  }
  return rows;
}
function merge(all) {
  const fleet = new Map();
  for (const item of all.flat()) {
    const prev = fleet.get(item[0]);
    if (!prev) {
      fleet.set(item[0], item);
      continue;
    }
    if (item[10] && prev[1] === item[1] && Math.abs(item[4] - prev[4]) <= 85) {
      const best = item[4] > prev[4] + 10 ? item : prev;
      const row = [...best];
      row[6] = prev[6];
      row[7] = item[7] || prev[7];
      row[8] = item[8];
      row[9] = item[9];
      row[11] = item[11];
      row[12] = prev[12];
      fleet.set(item[0], row);
    } else if (prev[4] < item[4]) fleet.set(item[0], item);
  }
  return [...fleet.values()];
}
async function read() {
  const data = await Promise.allSettled([local(0), rt()]);
  const feeds = data.map((o) => o.value || []);
  const vehicles = merge(feeds);
  return { time: Math.floor(Date.now() / 1000), sources: feeds.map((x) => x.length), available: data.map((o) => o.status === 'fulfilled'), vehicles };
}
module.exports = { read, local, rt, gtfs, merge, parseCSV, valid, clock, dict, memo };
