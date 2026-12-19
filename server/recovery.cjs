'use strict';
const crypto = require('node:crypto');
const {promisify} = require('node:util');
const scrypt = promisify(crypto.scrypt);

// No development codes or alternative password-reset bypasses are accepted.
function enabledChannels() {
  return {email: !!process.env.RESEND_API_KEY, sms: false};
}

module.exports = function createRecovery({read, write, sign, safeEqual, fail, throttle}) {
  const invalid = () => fail(400, 'El código no es válido o ha caducado. Solicita uno nuevo.');
  const COOLDOWN = 60_000, CODE_TTL = 600_000, FLOW_TTL = 1_800_000;
  function contact(value) {
    const email = String(value || '').trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@<>,;\x00-\x1f]+@[^\s@<>,;\x00-\x1f]+\.[^\s@<>,;\x00-\x1f]+$/.test(email))
      throw fail(400, 'Escribe un correo válido.');
    return email;
  }
  function requireChannel(channel) {
    if (channel !== 'email') throw fail(400, 'Solo está disponible el correo electrónico.');
    if (!enabledChannels().email) throw fail(503, 'El envío de códigos por correo aún no está activado.');
  }
  function digest(id, purpose, to, code) {
    return sign(JSON.stringify(['resend-v1', id, purpose, to, code]));
  }

  async function sendEmail(to, purpose, code) {
    const action = purpose === 'enroll' ? 'verificar tu correo' : 'restablecer tu contraseña';
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: {'Content-Type':'application/json', Authorization:'Bearer ' + process.env.RESEND_API_KEY},
      body: JSON.stringify({
        from: 'El Bello Cubano <seguridad@elbellocubano.com>',
        to: [to], subject: 'Código para ' + action + ' | El Bello Cubano',
        text: 'Tu código para ' + action + ' es ' + code + '. Caduca en 10 minutos. No lo compartas. Si no lo pediste, ignora este mensaje.'
      })
    });
    if (!response.ok) {
      console.warn('Resend: envío rechazado, HTTP ' + response.status);
      throw new Error('Delivery failed');
    }
    if (!(await response.json()).id) throw new Error('Delivery failed');
    console.info('Resend: solicitud de correo aceptada');
  }

  async function passwordMatches(admin, value) {
    const password = String(value || '');
    if (!password || password.length > 128) return false;
    return safeEqual((await scrypt(password, admin.salt, 64)).toString('hex'), admin.hash);
  }
  // Return a reference only; the full verified address stays in private storage.
  function maskEmail(value) {
    const email = String(value || '');
    const at = email.lastIndexOf('@');
    if (at < 1 || at === email.length-1) return null;
    const local = Array.from(email.slice(0, at));
    const domain = email.slice(at+1);
    const visible = local.length >= 8 ? 2 : local.length >= 4 ? 1 : 0;
    const prefix = visible ? local.slice(0, visible).join('') : local.length > 1 ? local[0] : '';
    const suffix = visible ? local.slice(-visible).join('') : '';
    return prefix + '••••' + suffix + '@' + domain;
  }
  function status(admin) {
    const r = admin?.recovery || {};
    return {channels: enabledChannels(), contacts: {
      email: r.email?.verifiedAt ? maskEmail(r.email.value) : null,
      sms: null
    }};
  }
  async function deliveryBudget(req, destination) {
    await throttle(req, 'recovery-send-ip', 5);
    await throttle(req, 'recovery-send-to:' + destination, 3, 15*60*1000, true);
    await throttle(req, 'recovery-send-account', 12, 60*60*1000, true);
    await throttle(req, 'recovery-send-day', 90, 24*60*60*1000, true);
  }
  function result(id, purpose) {
    return {challenge:id, resendAfter:COOLDOWN/1000, message:purpose === 'enroll'
      ? 'Revisa tu correo y la carpeta de spam. El código caduca en 10 minutos.'
      : 'Si ese correo está verificado en tu cuenta, recibirás un código. Revisa también el correo no deseado.'};
  }
  async function deliver(file, id, record, etag) {
    if (!record.to) return;
    let code, emailDigest;
    do {
      code = String(crypto.randomInt(100000, 1000000));
      emailDigest = digest(id, record.purpose, record.to, code);
    } while ((record.previousDigests || []).some(old => safeEqual(old, emailDigest)));
    try {
      await sendEmail(record.to, record.purpose, code);
    } catch {
      console.warn('Resend: error al completar solicitud de correo');
      if (record.purpose === 'enroll') throw fail(503, 'No se pudo enviar el correo. Inténtalo de nuevo.');
      return; // Do not reveal whether a reset address exists.
    }
    await write(file, {...record, emailDigest, expires:Date.now()+CODE_TTL}, etag);
  }
  async function start(req, input, state, purpose) {
    requireChannel(String(input.channel || ''));
    const to = contact(input.contact);
    const destination = sign(to);
    await deliveryBudget(req, destination);
    const admin = state?.data.admin;
    if (purpose === 'enroll') {
      await throttle(req, 'recovery-enroll-password', 5);
      if (!admin || !await passwordMatches(admin, input.currentPassword))
        throw fail(400, 'La contraseña actual no es correcta.');
    }
    const registered = admin?.recovery?.email;
    const eligible = purpose === 'enroll' || !!(registered?.verifiedAt && safeEqual(registered.value, to));
    const id = crypto.randomBytes(24).toString('base64url');
    const file = 'recovery/' + id + '.json';
    const now = Date.now();
    const record = {purpose, channel:'email', to:eligible ? to : null, destination, emailDigest:null,
      owner:admin?.version || null, createdAt:now, resendAt:now+COOLDOWN, expires:now+CODE_TTL, attempts:0, used:false};
    const created = await write(file, record);
    await deliver(file, id, record, created.etag);
    return result(id, purpose);
  }
  async function resend(req, input, state, purpose) {
    requireChannel('email');
    const id = String(input.challenge || '');
    if (!/^[A-Za-z0-9_-]{32}$/.test(id)) throw invalid();
    const file = 'recovery/' + id + '.json';
    const old = await read(file);
    const c = old?.data;
    const now = Date.now();
    if (!c || c.channel !== 'email' || c.purpose !== purpose || c.used ||
        !c.createdAt || now >= c.createdAt+FLOW_TTL || c.owner !== (state?.data.admin?.version || null)) throw invalid();
    if (now < c.resendAt) throw fail(429, 'Espera un minuto antes de reenviar el código.');
    await deliveryBudget(req, c.destination);
    const registered = state?.data.admin?.recovery?.email;
    const to = purpose === 'enroll' || (registered?.verifiedAt && c.to && safeEqual(registered.value,c.to)) ? c.to : null;
    // The conditional write invalidates the old code before another email is sent.
    const next = {...c, to, previousDigests:[...(c.previousDigests || []), ...(c.emailDigest ? [c.emailDigest] : [])], emailDigest:null, resendAt:now+COOLDOWN, expires:now+CODE_TTL, attempts:0};
    const claimed = await write(file, next, old.etag);
    await deliver(file, id, next, claimed.etag);
    return result(id, purpose);
  }
  async function finish(req, input, state, purpose) {
    await throttle(req, 'recovery-check-ip', 12);
    const id = String(input.challenge || '');
    const code = String(input.code || '').trim();
    if (!/^[A-Za-z0-9_-]{32}$/.test(id) || !/^\d{6}$/.test(code)) throw invalid();
    const file = 'recovery/' + id + '.json';
    const record = await read(file);
    const c = record?.data;
    if (!c || !c.emailDigest || c.purpose !== purpose || c.used || c.attempts >= 5 || c.expires <= Date.now()
        || c.owner !== state?.data.admin?.version) throw invalid();
    requireChannel(c.channel);
    let newPassword;
    if (purpose === 'reset') {
      newPassword = String(input.newPassword || '');
      if (newPassword.length < 12 || newPassword.length > 128)
        throw fail(400, 'La nueva contraseña debe tener entre 12 y 128 caracteres.');
    }
    // Claim each attempt before checking it. A parallel request cannot reuse it.
    const claimed = {...c, attempts:c.attempts+1};
    const claim = await write(file, claimed, record.etag);
    if (!c.emailDigest || !safeEqual(c.emailDigest, digest(id, purpose, c.to, code))) throw invalid();
    await write(file, {...claimed, used:true}, claim.etag);
    const latest = await read('registry.json');
    if (latest?.data.admin?.version !== c.owner) throw invalid();
    const admin = {...latest.data.admin};
    if (purpose === 'enroll') {
      admin.recovery = {...admin.recovery, [c.channel]:{value:c.to, verifiedAt:new Date().toISOString()}};
    } else {
      // A destination replaced since issuance cannot reset the password.
      if (admin.recovery?.[c.channel]?.value !== c.to) throw invalid();
      admin.salt = crypto.randomBytes(24).toString('hex');
      admin.hash = (await scrypt(newPassword, admin.salt, 64)).toString('hex');
      admin.version = crypto.randomUUID(); // revoke every previous session and challenge
    }
    await write('registry.json', {...latest.data, admin, revision:latest.data.revision+1}, latest.etag);
    return purpose === 'enroll' ? {ok:true, ...status(admin)} : {ok:true, message:'Contraseña actualizada. Inicia sesión con la nueva contraseña.'};
  }
  return {status, start, resend, finish};
};
