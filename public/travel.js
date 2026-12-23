'use strict';
const Travel = (() => {
  const dist = (x, y, a, b) => Math.hypot((a - x) * 111200, (b - y) * 104600);
  function project(v, p) {
    const [, , lat, lon, , bearing, speed, , , next, , seq, total] = v,
      points = p.path;
    const target = next && p.stops.find((s) => s[0] === next && s[4] === seq);
    let best = Infinity,
      progress = 0,
      away = Infinity;
    for (let i = 1; i < points.length; i++) {
      const [a, b, s] = points[i - 1],
        [c, d, e] = points[i];
      const x = (lon - b) * 104600,
        y = (lat - a) * 111200,
        dx = (d - b) * 104600,
        dy = (c - a) * 111200;
      const t = Math.min(1, Math.max(0, (x * dx + y * dy) / (dx * dx + dy * dy || 1)));
      const offset = Math.hypot(x - t * dx, y - t * dy),
        pos = s + t * (e - s);
      if (offset > 170) continue;
      const angle = Math.atan2(dx, dy) - (bearing * Math.PI) / 180;
      let score = offset + (speed > 4 || next ? (1 - Math.cos(angle)) * 32 : 0);
      if (target && pos > target[1] + 210) score += 90;
      if (total > 0) score += Math.min(90, Math.abs(total - pos) * 0.03);
      if (score < best) {
        best = score;
        progress = pos;
        away = offset;
      }
    }
    return { progress, away, score: best };
  }
  function match(v, paths) {
    const k = v[7],
      d = v[8];
    let matched = null;
    for (const p of paths) {
      if (d != null && p.d !== d && paths.some((x) => x.d === d)) continue;
      const res = project(v, p);
      if (res.away > 155) continue;
      let score = res.score + (k && p.k !== k ? 95 : 0);
      if (v[9] && p.stops.some((s) => s[0] === v[9] && s[4] === v[11])) score -= 35;
      if (!matched || score < matched.score) matched = { ...res, p, v, score };
    }
    return matched;
  }
  function minutes(m, index, now) {
    if (
      !m ||
      m.p.reliable === false ||
      m.away > 115 ||
      now - m.v[4] > 95 ||
      (!m.v[9] && m.v[8] === null && !(m.v[6] > 2))
    )
      return null;
    const { progress, p, v } = m,
      stop = p.stops[index];
    if (!stop || stop[1] + 24 < progress || index === 0) return null;
    if (progress < 60 && !v[6] && !v[9]) return null;
    let i = p.stops.findIndex((s) => s[1] >= progress);
    if (i < 0) return null;
    const a = p.stops[Math.max(0, i - 1)],
      b = p.stops[i];
    const time = a[2] + ((b[2] - a[2]) * (progress - a[1])) / (b[1] - a[1] || 1);
    const eta = stop[2] - time - Math.max(0, now - v[4]);
    if (!Number.isFinite(eta) || eta < -42 || eta > 7200) return null;
    return Math.max(0, Math.ceil(eta / 60));
  }
  function planned(data, choice, stop, ts) {
    const services = data?.times?.[choice]?.[stop];
    if (!services) return [];
    const local = new Date(ts * 1000 - 10800000),
      now = local.getUTCHours() * 60 + local.getUTCMinutes(),
      values = new Set();
    for (const offset of [-1, 0]) {
      const date = new Date(+local + offset * 86400000),
        day = date.getUTCDay(),
        key = date.toISOString().slice(0, 10).replaceAll('-', '');
      for (const [id, list] of Object.entries(services)) {
        const service = data.services[id],
          exception = service.exceptions[key];
        if (
          exception === 2 ||
          (exception !== 1 && (key < service.start || key > service.end || service.days[day] !== '1'))
        )
          continue;
        for (const time of list) {
          const t = time + offset * 1440;
          if (t >= now && t < 1440) values.add(t);
        }
      }
    }
    return [...values]
      .sort((a, b) => a - b)
      .slice(0, 3)
      .map((m) => String(Math.trunc(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'));
  }
  return { dist, project, match, minutes, planned };
})();
if (typeof module !== 'undefined') module.exports = Travel;
