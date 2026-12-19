'use strict';
const crypto = require('node:crypto');
const {promisify} = require('node:util');
const scrypt = promisify(crypto.scrypt);

// No development codes or alternative password-reset bypasses are accepted.
function enabledChannels() {
  const configured = /^AC[a-f0-9]{32}$/i.test(process.env.TWILIO_ACCOUNT_SID || '')
    && !!process.env.TWILIO_AUTH_TOKEN
    && /^VA[a-f0-9]{32}$/i.test(process.env.TWILIO_VERIFY_SERVICE_SID || '');
  const enabled = (process.env.BELLO_RECOVERY_CHANNELS || '').split(',');
  return {email: !!process.env.RESEND_API_KEY || configured && enabled.includes('email'), sms: configured && enabled.includes('sms')};
}

module.exports = function createRecovery({read, write, sign, safeEqual, fail, throttle}) {
  const invalid = () => fail(400, 'El código no es válido o ha caducado. Solicita uno nuevo.');
  function contact(channel, value) {
    if (channel === 'email') {
      const email = String(value || '').trim().toLowerCase();
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        throw fail(400, 'Escribe un correo válido.');
      return email;
    }
    if (channel === 'sms') {
      const phone = String(value || '').replace(/[\s()-]/g, '');
      if (!/^\+[1-9]\d{7,14}$/.test(phone))
        throw fail(400, 'Incluye + y el código de país. Ejemplo: +51 999 999 999.');
      return phone;
    }
    throw fail(400, 'Elige correo electrónico o teléfono por SMS.');
  }
  function requireChannel(channel) {
    if (!['email','sms'].includes(channel)) throw fail(400, 'Elige correo electrónico o teléfono por SMS.');
    if (!enabledChannels()[channel]) throw fail(503, 'El envío de códigos por este medio aún no está activado.');
  }
  async function verifyApi(endpoint, params) {
    let response;
    try {
      response = await fetch('https://verify.twilio.com/v2/Services/' + process.env.TWILIO_VERIFY_SERVICE_SID + '/' + endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
        headers: {'Content-Type':'application/x-www-form-urlencoded',
          Authorization:'Basic ' + Buffer.from(process.env.TWILIO_ACCOUNT_SID + ':' + process.env.TWILIO_AUTH_TOKEN).toString('base64')},
        body: new URLSearchParams(params)
      });
    } catch { throw fail(503, 'No se pudo contactar con el servicio de códigos. Inténtalo de nuevo.'); }
    if (!response.ok) {
      if (response.status === 429) throw fail(429, 'Espera unos minutos antes de solicitar otro código.');
      if (endpoint === 'VerificationCheck' && [400,404].includes(response.status)) throw invalid();
      throw fail(503, 'No se pudo completar la verificación. Inténtalo de nuevo.');
    }
    return response.json();
  }
  function digest(id, purpose, to, code) {
    return sign(JSON.stringify(['resend-v1', id, purpose, to, code]));
  }

  async function sendEmail(to, purpose) {
    const code = String(crypto.randomInt(100000, 1000000));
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
    if (!response.ok || !(await response.json()).id) throw new Error('Delivery failed');
    return code;
  }

  async function passwordMatches(admin, value) {
    const password = String(value || '');
    if (!password || password.length > 128) return false;
    return safeEqual((await scrypt(password, admin.salt, 64)).toString('hex'), admin.hash);
  }
  function status(admin) {
    const r = admin?.recovery || {};
    return {channels: enabledChannels(), contacts: {
      email: r.email?.verifiedAt ? r.email.value : null,
      sms: r.sms?.verifiedAt ? r.sms.value : null
    }};
  }
  async function start(req, input, state, purpose) {
    const channel = String(input.channel || '');
    requireChannel(channel);
    const to = contact(channel, input.contact);
    // Persistent budgets: IP, destination, and account-wide delivery budget.
    await throttle(req, 'recovery-send-ip', 5);
    await throttle(req, 'recovery-send-to:' + sign(to), 3, 15*60*1000, true);
    await throttle(req, 'recovery-send-account', 12, 60*60*1000, true);
    const admin = state?.data.admin;
    if (purpose === 'enroll') {
      await throttle(req, 'recovery-enroll-password', 5);
      if (!admin || !await passwordMatches(admin, input.currentPassword))
        throw fail(400, 'La contraseña actual no es correcta.');
    }
    const registered = admin?.recovery?.[channel];
    const eligible = purpose === 'enroll' || !!(registered?.verifiedAt && safeEqual(registered.value, to));
    const id = crypto.randomBytes(24).toString('base64url');
    let sid = null;
    let emailDigest = null;
    if (eligible && channel === 'email' && process.env.RESEND_API_KEY) {
      if (/[<>,;\x00-\x1f]/.test(to)) throw fail(400, 'Escribe un correo válido.');
      try {
        emailDigest = digest(id, purpose, to, await sendEmail(to, purpose));
      } catch {
        if (purpose === 'enroll') throw fail(503, 'No se pudo enviar el correo. Inténtalo de nuevo.');
        // Keep the public reset response identical for unknown addresses.
      }
    } else if (eligible) {
      const sent = await verifyApi('Verifications', {To:to, Channel:channel, Locale:'es'});
      if (sent.status !== 'pending' || !/^VE[a-f0-9]{32}$/i.test(sent.sid || ''))
        throw fail(503, 'No se pudo iniciar la verificación.');
      sid = sent.sid;
    }
    await write('recovery/' + id + '.json', {purpose, channel, to:eligible ? to : null, sid, emailDigest,
      owner:admin?.version || null, expires:Date.now()+10*60*1000, attempts:0, used:false});
    // Same response for registered and unknown recovery destinations.
    return {challenge:id, message:purpose === 'enroll' ? 'Revisa el código recibido. Caduca en 10 minutos.'
      : 'Si ese dato está verificado en tu cuenta, recibirás un código. Revisa también el correo no deseado.'};
  }
  async function finish(req, input, state, purpose) {
    await throttle(req, 'recovery-check-ip', 12);
    const id = String(input.challenge || '');
    const code = String(input.code || '').trim();
    if (!/^[A-Za-z0-9_-]{32}$/.test(id) || !/^\d{4,10}$/.test(code)) throw invalid();
    const file = 'recovery/' + id + '.json';
    const record = await read(file);
    const c = record?.data;
    if (!c || c.purpose !== purpose || c.used || c.attempts >= 5 || c.expires <= Date.now()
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
    if (c.channel === 'email' && c.emailDigest) {
      if (!safeEqual(c.emailDigest, digest(id, purpose, c.to, code))) throw invalid();
    } else {
      if (!c.sid) throw invalid();
      const check = await verifyApi('VerificationCheck', {VerificationSid:c.sid, Code:code});
      if (check.status !== 'approved' || check.sid !== c.sid || check.to !== c.to) throw invalid();
    }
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
  return {status, start, finish};
};
