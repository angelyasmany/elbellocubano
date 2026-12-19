const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const redirect = require('../api/whatsapp-link.js');
const configuration = require('../api/links-config.js');
const originalFetch = global.fetch;
const originalConfig = process.env.FIREBASE_LINKS_CONFIG;
const validConfig = { apiKey: 'test-public-api-key-for-tests', authDomain: 'demo-links.firebaseapp.com', projectId: 'demo-links' };
afterEach(() => {
  global.fetch = originalFetch;
  if (originalConfig === undefined) delete process.env.FIREBASE_LINKS_CONFIG;
  else process.env.FIREBASE_LINKS_CONFIG = originalConfig;
});
function response() {
  return {
    headers: {}, statusCode: 200,
    setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.statusCode = code; return this; },
    end(body) { this.body = body; return this; },
    json(body) { this.body = body; return this; }
  };
}
function setup(fields = {}) {
  process.env.FIREBASE_LINKS_CONFIG = JSON.stringify(validConfig);
  global.fetch = async url => {
    assert.equal(url.origin, 'https://firestore.googleapis.com');
    assert.equal(url.pathname, '/v1/projects/demo-links/databases/(default)/documents/whatsapp_links/mi-marca');
    return { ok: true, status: 200, json: async () => ({ fields: {
      active: { booleanValue: true }, phone: { stringValue: '51999999999' },
      message: { stringValue: '¡Hola! Quiero información & horarios 😊' }, ...fields
    } }) };
  };
}
test('active links redirect directly to WhatsApp and preserve Spanish text', async () => {
  setup(); const res = response();
  await redirect({ method: 'GET', query: { slug: 'mi-marca' } }, res);
  assert.equal(res.statusCode, 302);
  const url = new URL(res.headers.Location);
  assert.equal(url.origin, 'https://wa.me');
  assert.equal(url.pathname, '/51999999999');
  assert.equal(url.searchParams.get('text'), '¡Hola! Quiero información & horarios 😊');
  assert.match(res.headers['Cache-Control'], /no-store/);
});
test('editing a phone affects the same public URL immediately', async () => {
  setup(); const first = response();
  await redirect({ method: 'GET', query: { slug: 'mi-marca' } }, first);
  setup({ phone: { stringValue: '5355555555' } }); const second = response();
  await redirect({ method: 'GET', query: { slug: 'mi-marca' } }, second);
  assert.notEqual(first.headers.Location, second.headers.Location);
  assert.equal(new URL(second.headers.Location).pathname, '/5355555555');
});
test('inactive, malformed and untrusted destinations never redirect', async () => {
  for (const fields of [
    { active: { booleanValue: false } }, { active: { stringValue: 'true' } },
    { phone: { stringValue: '51999\r\nLocation: https://example.org' } },
    { phone: { stringValue: 'https://example.org' } },
    { message: { stringValue: 'x'.repeat(1001) } }, { message: { integerValue: '12' } }
  ]) {
    setup(fields); const res = response();
    await redirect({ method: 'GET', query: { slug: 'mi-marca' } }, res);
    assert.equal(res.statusCode, 404); assert.equal(res.headers.Location, undefined);
  }
});
test('invalid paths and duplicate query parameters cannot reach storage', async () => {
  setup(); global.fetch = () => assert.fail('invalid slug must not fetch');
  for (const slug of ['../private_link_config/admin', 'ab', 'A-brand', 'a'.repeat(61), ['mi-marca', 'otra'], undefined]) {
    const res = response(); await redirect({ method: 'GET', query: { slug } }, res);
    assert.equal(res.statusCode, 404);
  }
});
test('missing configuration fails closed and never calls storage', async () => {
  delete process.env.FIREBASE_LINKS_CONFIG;
  global.fetch = () => assert.fail('missing config must not fetch');
  const res = response(); await redirect({ method: 'GET', query: { slug: 'mi-marca' } }, res);
  assert.equal(res.statusCode, 503); assert.equal(res.headers.Location, undefined);
});
test('database permission denial and missing links produce 404', async () => {
  setup();
  for (const status of [403, 404]) {
    global.fetch = async () => ({ ok: false, status });
    const res = response(); await redirect({ method: 'GET', query: { slug: 'mi-marca' } }, res);
    assert.equal(res.statusCode, 404);
  }
});
test('database outage and timeouts report retryable errors', async () => {
  setup();
  for (const mock of [async () => ({ ok: false, status: 500 }), async () => { throw new Error('timeout'); }]) {
    global.fetch = mock; const res = response();
    await redirect({ method: 'GET', query: { slug: 'mi-marca' } }, res);
    assert.equal(res.statusCode, 503); assert.equal(res.headers.Location, undefined);
  }
});
test('HEAD returns the same destination with no body; POST is rejected', async () => {
  setup(); const head = response();
  await redirect({ method: 'HEAD', query: { slug: 'mi-marca' } }, head);
  assert.equal(head.statusCode, 302); assert.equal(head.body, undefined);
  const post = response(); await redirect({ method: 'POST', query: { slug: 'mi-marca' } }, post);
  assert.equal(post.statusCode, 405);
});
test('public config whitelists fields and never returns service credentials', () => {
  process.env.FIREBASE_LINKS_CONFIG = JSON.stringify({ ...validConfig, private_key: 'DO-NOT-RETURN', client_email: 'private' });
  const res = response(); configuration({ method: 'GET' }, res);
  assert.equal(res.statusCode, 200); assert.deepEqual(res.body, validConfig);
});
test('invalid configuration and unsupported methods fail closed', () => {
  for (const value of ['invalid-json', '{}', JSON.stringify({ ...validConfig, projectId: '../other' })]) {
    process.env.FIREBASE_LINKS_CONFIG = value; const res = response();
    configuration({ method: 'GET' }, res); assert.equal(res.statusCode, 503);
  }
  const res = response(); configuration({ method: 'POST' }, res); assert.equal(res.statusCode, 405);
});
