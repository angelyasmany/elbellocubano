'use strict';
const linksConfig = require('./_links-config.cjs');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  const reply = (code, text) => res.status(code).end(req.method === 'HEAD' ? undefined : text);
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.setHeader('Allow', 'GET, HEAD');
    return reply(405, 'Método no permitido.');
  }
  const slug = req.query?.slug;
  if (typeof slug !== 'string' || !/^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/.test(slug)) {
    return reply(404, 'Este enlace no está disponible.');
  }
  const config = linksConfig();
  if (!config) return reply(503, 'Este servicio todavía está pendiente de configuración.');
  try {
    const url = new URL(`https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents/whatsapp_links/${slug}`);
    url.searchParams.set('key', config.apiKey);
    // No privileged credentials: the public read remains subject to Firestore rules.
    const response = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: 'error' });
    if ([403, 404].includes(response.status)) return reply(404, 'Este enlace no está disponible.');
    if (!response.ok) throw new Error('storage-unavailable');
    const fields = (await response.json()).fields;
    const phone = fields?.phone?.stringValue;
    const message = fields?.message?.stringValue;
    if (fields?.active?.booleanValue !== true || !/^[1-9][0-9]{6,14}$/.test(phone || '') ||
        typeof message !== 'string' || message.length > 1000) {
      return reply(404, 'Este enlace no está disponible.');
    }
    const destination = new URL(`https://wa.me/${phone}`);
    if (message) destination.searchParams.set('text', message);
    res.setHeader('Location', destination.href);
    // A temporary redirect lets later edits take effect at the same public URL.
    return reply(302, 'Abriendo WhatsApp.');
  } catch {
    return reply(503, 'No pudimos abrir el enlace. Inténtalo de nuevo en unos momentos.');
  }
};
