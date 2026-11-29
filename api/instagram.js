'use strict';
// Solo Meta Graph API para el contador oficial de Instagram.
const HANDLE = 'elbellocubano';
const USER_ID = process.env.INSTAGRAM_USER_ID || '17841405500604008';
const FRESH_MS = 30_000;
const RETRY_MS = 20_000;
const RETAIN_MS = 24 * 60 * 60 * 1000;
let lastGood = null, pending = null, lastFailure = null;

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

async function read() {
  const now = Date.now();
  if (lastGood && now - lastGood.time < FRESH_MS) return lastGood.data;
  if (lastFailure && now - lastFailure.time < RETRY_MS) {
    if (lastGood && now - lastGood.time < RETAIN_MS)
      return { ...lastGood.data, source_stale: true,
        nota: 'Última cifra oficial verificada; Meta no responde temporalmente' };
    throw lastFailure.error;
  }
  if (pending) return pending;
  pending = (async () => {
    try {
      const data = await fetchOfficialCount();
      lastGood = { data, time: Date.now() };
      lastFailure = null;
      return data;
    } catch (error) {
      lastFailure = { error, time: Date.now() };
      if (lastGood && Date.now() - lastGood.time < RETAIN_MS)
        return { ...lastGood.data, source_stale: true,
          nota: 'Última cifra oficial verificada; Meta no responde temporalmente' };
      throw error;
    }
  })();
  try { return await pending; } finally { pending = null; }
}

module.exports = async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ consulta_ok: false, nota: 'Solo GET' });
  }
  try {
    const data = await read();
    res.setHeader('Cache-Control', data.source_stale
      ? 'no-store' : 'public, max-age=0, s-maxage=4');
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
