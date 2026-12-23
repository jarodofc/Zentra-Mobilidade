const { memo, gtfs } = require('../lib/feed');
const phrase = (o) =>
  (o?.translation?.find((t) => /^pt/i.test(t.language)) || o?.translation?.[0])?.text?.slice(0, 550) ||
  '';
async function alerts() {
  const now = Date.now() / 1000;
  const msg = await gtfs('alerts');
  if (Math.abs(Number(msg.header.timestamp) - now) > 10800) return null;
  return msg.entity
    .map((x) => x.alert)
    .filter(
      (a) =>
        a &&
        (!a.activePeriod.length ||
          a.activePeriod.some((p) => (!+p.start || +p.start <= now) && (!+p.end || +p.end >= now))),
    )
    .slice(0, 80)
    .map((a) => ({
      title: phrase(a.headerText),
      text: phrase(a.descriptionText),
      lines: [...new Set(a.informedEntity.map((e) => e.routeId).filter(Boolean))].slice(0, 40),
    }))
    .filter((a) => a.title || a.text);
}
module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).end();
  const items = await memo('alerts', 90000, () => alerts().catch(() => null));
  res.setHeader('Cache-Control', 'public, max-age=45, s-maxage=120');
  res.json({ items });
};
