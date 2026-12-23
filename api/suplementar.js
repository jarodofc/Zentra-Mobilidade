const { memo, local } = require('../lib/feed');
module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).end();
  const vehicles = await memo('extra', 18000, async () => local(1).catch(() => []));
  res.setHeader('Cache-Control', 'max-age=0, must-revalidate');
  res.setHeader(
    'Vercel-CDN-Cache-Control',
    vehicles.length ? 'public, s-maxage=17' : 'public, s-maxage=180',
  );
  res.json({ time: Math.floor(Date.now() / 1000), vehicles });
};
