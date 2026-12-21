'use strict';
// Solo Meta Graph API para el contador oficial de Instagram.
const HANDLE = 'elbellocubano';
const USER_ID = process.env.INSTAGRAM_USER_ID || '17841405500604008';
const { createCounter } = require('../server/social-cache.cjs');
const counter = createCounter('instagram:' + USER_ID);

async function fetchOfficialCount() {
  const token = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
  if (!token) throw new Error('Falta configurar el token de Meta');
  const url = new URL('https://graph.facebook.com/v26.0/' + encodeURIComponent(USER_ID));
  url.searchParams.set('fields', 'id,username,followers_count');
  const response = await fetch(url, {
    headers: { Accept: 'application/json', Authorization: 'Bearer ' + token },
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error('Meta respondió HTTP ' + response.status);
  const data = await response.json();
  if (String(data.id) !== String(USER_ID) ||
      String(data.username || '').toLowerCase() !== HANDLE ||
      !Number.isSafeInteger(data.followers_count) || data.followers_count < 0)
    throw new Error('Meta no confirmó la cuenta y los seguidores');
  const timestamp = new Date().toISOString();
  return {
    consulta_ok: true, platform: 'instagram', cuenta: HANDLE,
    count: data.followers_count, fuente: 'Meta Graph API',
    source_stale: false, estimated: false,
    updated_at: timestamp, queried_at: timestamp
  };
}

async function read() { return (await counter(fetchOfficialCount)).data; }

module.exports = async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ consulta_ok: false, nota: 'Solo GET' });
  }
  try {
    const { data, cacheControl } = await counter(fetchOfficialCount);
    res.setHeader('Cache-Control', cacheControl);
    return res.status(200).json(data);
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({
      consulta_ok: false, platform: 'instagram', cuenta: HANDLE,
      count: null, estimated: false, source_stale: true,
      nota: 'No se pudo consultar el contador oficial de Meta.'
    });
  }
};
module.exports._test = { fetchOfficialCount, read };
