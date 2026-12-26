'use strict';
// Direct journeys only: a shared line is not enough; board and alight must
// occur in that order on the very same published itinerary.
const Planner = (() => {
  const norm = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  function searchStops(places, query, limit = 8) {
    const q = norm(query);
    if (q.length < 2) return [];
    const words = q.split(/\s+/);
    return places.filter((p) => words.every((word) => norm(p.name + ' ' + p.id).includes(word)))
      .sort((a, b) => Number(String(b.id) === q) - Number(String(a.id) === q)
        || Number(norm(b.name).startsWith(q)) - Number(norm(a.name).startsWith(q))
        || a.name.localeCompare(b.name, 'pt-BR') || a.id - b.id).slice(0, limit);
  }
  function candidates(origin, destination) {
    if (!origin || !destination || origin.id === destination.id) return [];
    const destinationLines = new Set(destination.lines);
    return [...new Set(origin.lines)].filter((code) => destinationLines.has(code));
  }
  function direct(code, paths, origin, destination) {
    if (origin === destination) return [];
    const variants = [];
    paths.forEach((path, pathIndex) => {
      let board = -1, best = null;
      path.stops.forEach((stop, i) => {
        if (stop[0] === origin) board = i;
        if (stop[0] !== destination || board < 0 || board >= i) return;
        const seconds = stop[2] - path.stops[board][2];
        const minutes = path.reliable && Number.isFinite(seconds) && seconds > 0
          ? Math.max(1, Math.round(seconds / 60)) : null;
        const option = { code, pathIndex, board, alight: i, stops: i - board, minutes, to: path.to, direction: path.d };
        if (!best || option.stops < best.stops) best = option;
      });
      if (best) variants.push(best);
    });
    return variants;
  }
  function rank(options) {
    return [...options].sort((a, b) => a.stops - b.stops || (a.minutes ?? Infinity) - (b.minutes ?? Infinity)
      || a.code.localeCompare(b.code, 'pt-BR', {numeric: true}) || a.pathIndex - b.pathIndex);
  }
  return { searchStops, candidates, direct, rank };
})();
if (typeof module !== 'undefined') module.exports = Planner;
