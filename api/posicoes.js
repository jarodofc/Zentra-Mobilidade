const { memo, read } = require('../lib/feed.js');
module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).end();
  const data = await memo('fleet', 11500, read);
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=14, stale-while-revalidate=5');
  res.json(data);
};
