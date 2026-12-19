'use strict';
const linksConfig = require('./_links-config.cjs');

module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Método no permitido.' });
  }
  const config = linksConfig();
  if (!config) return res.status(503).json({ error: 'El panel todavía está pendiente de configuración.' });
  return res.status(200).json(config);
};
