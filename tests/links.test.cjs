'use strict';
const {test,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const files=new Map();let etag=0,conflict=false;
class BlobPreconditionFailedError extends Error {}
class BlobNotFoundError extends Error {}
const fake={BlobPreconditionFailedError,BlobNotFoundError,
  async head(path){const f=files.get(path);if(!f)throw new BlobNotFoundError();return {etag:f.etag};},
  async get(path,options){assert.equal(options.access,'private');assert.equal(options.useCache,false);const f=files.get(path);if(!f)return null;return {statusCode:200,blob:{etag:'W/"download-'+f.etag+'"',contentType:f.type},stream:new Response(f.bytes).body};},
  async put(path,body,options){assert.equal(options.access,'private');const old=files.get(path);if(conflict===true||conflict===path||options.ifMatch&&options.ifMatch!==old?.etag||!options.allowOverwrite&&old){conflict=false;throw new BlobPreconditionFailedError('Precondition failed');}const f={etag:'etag-'+(++etag),bytes:Buffer.from(body),type:options.contentType};files.set(path,f);return {pathname:path,etag:f.etag};},
  async del(path){files.delete(path);}
};
const sdkPath=require.resolve('@vercel/blob');require.cache[sdkPath]={id:sdkPath,filename:sdkPath,loaded:true,exports:fake};
const {adminHandler,publicHandler,cleanBrand,decodeLogo}=require('../server/links.cjs');
const prefix='enlaces-prueba/v1/';
let cookie='',csrf='',revision=1;
let messages=[],checks=[],nextCode=100000;
let providerFailure=false;
global.fetch=async(url,options)=>{
  assert.equal(url,'https://api.resend.com/emails');
  assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,'Bearer test-resend-key');
  const data=JSON.parse(options.body);
  assert.equal(data.from,'El Bello Cubano <seguridad@elbellocubano.com>');
  assert.equal(data.to.length,1);
  if(providerFailure)return Response.json({}, {status:503});
  messages.push({to:data.to[0],channel:'email',code:data.text.match(/\b[1-9]\d{5}\b/)[0]});
  return Response.json({id:'mock-'+messages.length});
};
process.env.BELLO_SESSION_SECRET=crypto.randomBytes(32).toString('hex');process.env.BELLO_SETUP_TOKEN=crypto.randomBytes(32).toString('hex');
async function call(action,body,options={}){const headers={host:'test.local',origin:'https://test.local','content-type':'application/json','user-agent':'facebookexternalhit/1.1','x-csrf-token':csrf,cookie,...options.headers};const req={method:options.method||(body?'POST':'GET'),query:{action,...options.query},body,headers,socket:{remoteAddress:'192.0.2.1'}};const result={statusCode:200,headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v;},end(value){this.body=value;}};await (options.public?publicHandler:adminHandler)(req,result);try{result.data=JSON.parse(result.body);}catch{}return result;}
async function setup(){const r=await call('setup',{username:'bello',password:'una-clave-larga-de-prueba',token:process.env.BELLO_SETUP_TOKEN});assert.equal(r.statusCode,201);cookie=r.headers['set-cookie'].split(';')[0];csrf=r.data.csrf;return r;}
function brand(extra={}){return {name:'Zapatos Pepito',slug:'zapatos-pepito',phone:'+51 999 999 999',message:'Hola, quiero zapatos 👞 & tallas',active:true,revision,...extra};}
beforeEach(()=>{files.clear();etag=0;cookie='';csrf='';revision=1;conflict=false;messages=[];checks=[];delete process.env.TWILIO_ACCOUNT_SID;delete process.env.TWILIO_AUTH_TOKEN;delete process.env.TWILIO_VERIFY_SERVICE_SID;delete process.env.BELLO_RECOVERY_CHANNELS;delete process.env.RESEND_API_KEY;providerFailure=false;});
test('configuration requires the private token and cannot be repeated',async()=>{assert.equal((await call('setup',{username:'otro',password:'una-clave-larga',token:'incorrecto'})).statusCode,403);const r=await setup();assert.match(r.headers['set-cookie'],/HttpOnly; Secure; SameSite=Strict/);assert.equal((await call('setup',{token:process.env.BELLO_SETUP_TOKEN})).statusCode,409);const stored=JSON.parse(files.get(prefix+'registry.json').bytes);assert.equal(stored.admin.password,undefined);assert.notEqual(stored.admin.hash,'una-clave-larga-de-prueba');});
test('anonymous readers cannot list brands or save them',async()=>{await setup();cookie='';assert.equal((await call('brands')).statusCode,401);assert.equal((await call('save',brand())).statusCode,401);});
test('origin, content type and CSRF protect writes',async()=>{await setup();assert.equal((await call('save',brand(),{headers:{origin:'https://other.test'}})).statusCode,403);assert.equal((await call('save',brand(),{headers:{'content-type':'text/plain'}})).statusCode,415);assert.equal((await call('save',brand(),{headers:{'x-csrf-token':'wrong'}})).statusCode,403);});
test('create, list and update keep the same public path and correct WhatsApp message',async()=>{await setup();const created=await call('save',brand());assert.equal(created.statusCode,200);revision=created.data.revision;assert.equal(created.data.brand.phone,'51999999999');assert.equal((await call('brands')).data.brands.length,1);const id=created.data.brand.id;const updated=await call('save',brand({id,phone:'+53 51234567',name:'Pepito Cuba'}));assert.equal(updated.statusCode,200);const result=await call('',null,{public:true,query:{slug:'zapatos-pepito'}});assert.equal(result.statusCode,200);assert.match(result.body,/location.replace/);assert.match(result.body,/https:\/\/wa.me\/5351234567\?text=Hola%2C%20quiero%20zapatos/);assert.match(result.headers['cache-control'],/no-store/);assert.match(result.body,/Pepito Cuba/);});
test('duplicate and renamed paths are rejected',async()=>{await setup();const r=await call('save',brand());revision=r.data.revision;assert.equal((await call('save',brand())).statusCode,409);assert.equal((await call('save',brand({id:r.data.brand.id,slug:'otro-nombre'}))).statusCode,400);});
test('paused links and logos do not disclose the brand or destination',async()=>{await setup();await call('save',brand({active:false}));const r=await call('',null,{public:true,query:{slug:'zapatos-pepito'}});assert.equal(r.statusCode,404);assert.doesNotMatch(r.body,/51999|Pepito/);assert.equal((await call('',null,{public:true,query:{slug:'zapatos-pepito',asset:'logo'}})).statusCode,404);});
test('logos are separate private files and admin fields stay private',async()=>{await setup();const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a9sAAAAASUVORK5CYII=';const r=await call('save',brand({logoData:png}));assert.equal(r.statusCode,200);assert.equal(r.data.brand.hasLogo,true);assert.equal(r.data.brand.logoPath,undefined);assert.equal([...files.keys()].filter(x=>x.includes('/logos/')).length,1);const pub=await call('',null,{public:true,query:{slug:'zapatos-pepito',asset:'logo'}});assert.equal(pub.statusCode,200);assert.equal(pub.headers['content-type'],'image/png');const list=await call('brands');assert.doesNotMatch(JSON.stringify(list.data),/hash|salt|logoPath/);});
test('stale revisions and concurrent writes do not overwrite data',async()=>{await setup();const r=await call('save',brand());assert.equal((await call('save',brand({slug:'segunda-marca'}))).statusCode,409);revision=r.data.revision;conflict=true;assert.equal((await call('save',brand({id:r.data.brand.id,name:'Otra marca'}))).statusCode,409);assert.equal((await call('brands')).data.brands[0].name,'Zapatos Pepito');});
test('login, logout and session tampering',async()=>{await setup();await call('logout',{});cookie='';assert.equal((await call('login',{username:'bello',password:'incorrecta'})).statusCode,401);const r=await call('login',{username:'bello',password:'una-clave-larga-de-prueba'});assert.equal(r.statusCode,200);cookie=r.headers['set-cookie'].split(';')[0];assert.equal((await call('status')).data.authenticated,true);cookie+='tampered';assert.equal((await call('status')).data.authenticated,false);});
test('persistent login throttling blocks excessive attempts',async()=>{await setup();cookie='';for(let i=0;i<10;i++)assert.equal((await call('login',{username:'bello',password:'incorrecta'})).statusCode,401);assert.equal((await call('login',{username:'bello',password:'incorrecta'})).statusCode,429);});
test('reserved paths, invalid numbers, SVG and executable content are rejected',()=>{for(const bad of [{slug:'panel'},{slug:'enlaces'},{slug:'../api'},{phone:'00000000'},{message:'a'.repeat(1501)},{active:'true'}])assert.throws(()=>cleanBrand(brand(bad)),e=>e.status===400);assert.throws(()=>decodeLogo('data:image/svg+xml;base64,PHN2Zz4='));assert.throws(()=>decodeLogo('data:image/png;base64,SGVsbG8gd29ybGQh'));});
test('public HTML escapes names and encoded messages',async()=>{await setup();await call('save',brand({name:'<script>alert(1)</script>',message:'</script><script>alert(2)</script>'}));const r=await call('',null,{public:true,query:{slug:'zapatos-pepito'}});assert.doesNotMatch(r.body,/<script>alert/);assert.match(r.body,/&lt;script&gt;/);assert.match(r.headers['content-security-policy'],/frame-ancestors 'none'/);});
test('storage failure produces a failure response rather than a false empty database',async()=>{const old=fake.get;fake.get=async()=>{throw new Error('unavailable');};try{const r=await call('status');assert.equal(r.statusCode,503);assert.match(r.data.error,/almacenamiento/);}finally{fake.get=old;}});

function configureDelivery() {
  process.env.RESEND_API_KEY='test-resend-key';
}
async function enroll(channel='email',contact='bello@example.com') {
  const start=await call('recovery-enroll-start',{channel,contact,currentPassword:'una-clave-larga-de-prueba'});
  assert.equal(start.statusCode,200);
  const challenge=start.data.challenge;
  const result=await call('recovery-enroll-finish',{challenge,code:messages.at(-1).code});
  assert.equal(result.statusCode,200);return {challenge,result};
}
test('unconfigured recovery never claims delivery or changes credentials',async()=>{
  await setup();const original=files.get(prefix+'registry.json').bytes;
  assert.deepEqual((await call('status')).data.recoveryChannels,{email:false,sms:false});
  const r=await call('recovery-start',{channel:'email',contact:'bello@example.com'});
  assert.equal(r.statusCode,503);assert.match(r.data.error,/activado/);
  assert.equal(messages.length,0);assert.deepEqual(files.get(prefix+'registry.json').bytes,original);
});
test('recovery enrollment needs auth, CSRF, current password and a code',async()=>{
  await setup();configureDelivery();
  assert.equal((await call('recovery-enroll-start',{channel:'email',contact:'bello@example.com',currentPassword:'wrong'})).statusCode,400);
  assert.equal(messages.length,0);
  const started=await call('recovery-enroll-start',{channel:'email',contact:'bello@example.com',currentPassword:'una-clave-larga-de-prueba'});
  assert.equal(started.statusCode,200);
  assert.equal((await call('recovery-settings')).data.contacts.email,null);
  assert.equal((await call('recovery-enroll-finish',{challenge:started.data.challenge,code:'000000'})).statusCode,400);
  const savedCookie=cookie;cookie='';
  assert.equal((await call('recovery-enroll-finish',{challenge:started.data.challenge,code:messages.at(-1).code})).statusCode,401);
  cookie=savedCookie;
  assert.equal((await call('recovery-enroll-finish',{challenge:started.data.challenge,code:messages.at(-1).code},{headers:{'x-csrf-token':'wrong'}})).statusCode,403);
  assert.equal((await call('recovery-enroll-finish',{challenge:started.data.challenge,code:messages.at(-1).code})).statusCode,200);
  assert.equal((await call('recovery-settings')).data.contacts.email,'b••••o@example.com');
});
test('verified email can reset the password and keeps all brands',async()=>{
  for(const [channel,contact] of [['email','bello@example.com']]){
    files.clear();cookie='';csrf='';messages=[];await setup();configureDelivery();
    await enroll('email','bello@example.com');
    const settings=(await call('recovery-settings')).data;
    assert.equal(settings.contacts.email,'b••••o@example.com');assert.equal(settings.contacts.sms,null);
    const stored=JSON.parse(files.get(prefix+'registry.json').bytes);
    const created=await call('save',brand({revision:stored.revision}));assert.equal(created.statusCode,200);
    const oldCookie=cookie;cookie='';
    const start=await call('recovery-start',{channel,contact});assert.equal(start.statusCode,200);
    assert.equal(messages.at(-1).channel,channel);
    const finish=await call('recovery-finish',{challenge:start.data.challenge,code:messages.at(-1).code,newPassword:'mi-nueva-clave-segura'});
    assert.equal(finish.statusCode,200);
    cookie=oldCookie;assert.equal((await call('status')).data.authenticated,false);
    cookie='';assert.equal((await call('login',{username:'bello',password:'una-clave-larga-de-prueba'})).statusCode,401);
    const login=await call('login',{username:'bello',password:'mi-nueva-clave-segura'});assert.equal(login.statusCode,200);
    cookie=login.headers['set-cookie'].split(';')[0];assert.equal((await call('brands')).data.brands.length,1);
    assert.equal((await call('recovery-finish',{challenge:start.data.challenge,code:messages.at(-1).code,newPassword:'otra-clave-distinta'})).statusCode,400);
  }
});
test('unknown contacts return the same response shape without sending codes',async()=>{
  await setup();configureDelivery();await enroll();cookie='';
  const sent=messages.length;
  const unknown=await call('recovery-start',{channel:'email',contact:'otro@example.com'});
  assert.equal(unknown.statusCode,200);assert.equal(messages.length,sent);
  const known=await call('recovery-start',{channel:'email',contact:'bello@example.com'});
  assert.equal(unknown.data.message,known.data.message);
  assert.deepEqual(Object.keys(unknown.data),Object.keys(known.data));
  assert.equal((await call('recovery-finish',{challenge:unknown.data.challenge,code:messages.at(-1).code,newPassword:'mi-nueva-clave-segura'})).statusCode,400);
  assert.equal(messages.length,sent+1);
});
test('expired, cross-purpose and exhausted challenges cannot reset credentials',async()=>{
  await setup();configureDelivery();const enrollment=await enroll();cookie='';
  assert.equal((await call('recovery-finish',{challenge:enrollment.challenge,code:messages[0].code,newPassword:'mi-nueva-clave-segura'})).statusCode,400);
  const start=await call('recovery-start',{channel:'email',contact:'bello@example.com'});
  for(let i=0;i<5;i++)assert.equal((await call('recovery-finish',{challenge:start.data.challenge,code:'000000',newPassword:'mi-nueva-clave-segura'})).statusCode,400);
  assert.equal((await call('recovery-finish',{challenge:start.data.challenge,code:messages.at(-1).code,newPassword:'mi-nueva-clave-segura'})).statusCode,400);
  const expiry=await call('recovery-start',{channel:'email',contact:'bello@example.com'});
  const file=files.get(prefix+'recovery/'+expiry.data.challenge+'.json');const data=JSON.parse(file.bytes);data.expires=0;file.bytes=Buffer.from(JSON.stringify(data));
  assert.equal((await call('recovery-finish',{challenge:expiry.data.challenge,code:messages.at(-1).code,newPassword:'mi-nueva-clave-segura'})).statusCode,400);
});
test('code is tied to recipient, and conflicts do not reset the password',async()=>{
  await setup();configureDelivery();await enroll();cookie='';
  const start=await call('recovery-start',{channel:'email',contact:'bello@example.com'});
  const original=files.get(prefix+'registry.json').bytes;
  const sent=messages.at(-1);const challenged=files.get(prefix+'recovery/'+start.data.challenge+'.json');const altered=JSON.parse(challenged.bytes);altered.to='another@example.com';challenged.bytes=Buffer.from(JSON.stringify(altered));
  assert.equal((await call('recovery-finish',{challenge:start.data.challenge,code:sent.code,newPassword:'mi-nueva-clave-segura'})).statusCode,400);
  assert.deepEqual(files.get(prefix+'registry.json').bytes,original);
  const retry=await call('recovery-start',{channel:'email',contact:'bello@example.com'});
  conflict=prefix+'recovery/'+retry.data.challenge+'.json';
  assert.equal((await call('recovery-finish',{challenge:retry.data.challenge,code:messages.at(-1).code,newPassword:'mi-nueva-clave-segura'})).statusCode,409);
  assert.deepEqual(files.get(prefix+'registry.json').bytes,original);
});
test('delivery request limits persist and unsupported channels stay disabled',async()=>{
  await setup();configureDelivery('email');
  assert.equal((await call('recovery-start',{channel:'sms',contact:'+51999999999'})).statusCode,400);
  for(let i=0;i<3;i++)assert.equal((await call('recovery-start',{channel:'email',contact:'unregistered@example.com'})).statusCode,200);
  assert.equal((await call('recovery-start',{channel:'email',contact:'unregistered@example.com'})).statusCode,429);
  assert.equal(messages.length,0);
});



test('trash is reversible, keeps logos and reserves the permanent slug',async()=>{
  await setup();const made=await call('save',brand());revision=made.data.revision;const id=made.data.brand.id;
  const before=JSON.parse(files.get(prefix+'registry.json').bytes).admin;
  let r=await call('trash',{id,revision});assert.equal(r.statusCode,200);revision=r.data.revision;
  const listing=await call('brands');assert.equal(listing.data.brands.length,0);assert.equal(listing.data.trash.length,1);assert(listing.data.trash[0].deletedAt);
  assert.equal((await call('',null,{public:true,query:{slug:'zapatos-pepito'}})).statusCode,404);
  assert.equal((await call('save',brand())).statusCode,409);
  assert.equal((await call('save',brand({id}))).statusCode,409);
  assert.equal((await call('activate',{id,revision})).statusCode,409);
  r=await call('restore',{id,revision});assert.equal(r.statusCode,200);assert.equal(r.data.brand.active,false);assert.equal(r.data.brand.slug,'zapatos-pepito');revision=r.data.revision;
  assert.equal((await call('brands')).data.trash.length,0);
  r=await call('activate',{id,revision});assert.equal(r.statusCode,200);revision=r.data.revision;
  assert.equal((await call('',null,{public:true,query:{slug:'zapatos-pepito'}})).statusCode,200);
  r=await call('pause',{id,revision});assert.equal(r.statusCode,200);
  assert.equal((await call('',null,{public:true,query:{slug:'zapatos-pepito'}})).statusCode,404);
  const after=JSON.parse(files.get(prefix+'registry.json').bytes).admin;assert.deepEqual(after,before);
});
test('trash and restore require authentication, CSRF and current revision',async()=>{
  await setup();const made=await call('save',brand());revision=made.data.revision;const id=made.data.brand.id;const saved=cookie;
  cookie='';assert.equal((await call('trash',{id,revision})).statusCode,401);cookie=saved;
  assert.equal((await call('trash',{id,revision},{headers:{'x-csrf-token':'wrong'}})).statusCode,403);
  assert.equal((await call('trash',{id,revision:1})).statusCode,409);
  assert.equal((await call('restore',{id,revision})).statusCode,409);
  assert.equal((await call('trash',{id:'missing',revision})).statusCode,404);
});
test('country prefix agrees with the number and legacy phones remain editable',async()=>{
  await setup();let r=await call('save',brand({country:'PE'}));assert.equal(r.statusCode,200);assert.equal(r.data.brand.country,'PE');revision=r.data.revision;const id=r.data.brand.id;
  assert.equal((await call('save',brand({id,country:'CU'}))).statusCode,400);
  r=await call('save',brand({id,country:'CU',phone:'+5351234567'}));assert.equal(r.statusCode,200);assert.equal(r.data.brand.country,'CU');assert.equal(r.data.brand.phone,'5351234567');
});
test('deleted brand logos remain private and are restored without deleting files',async()=>{
  await setup();const logoData='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a9sAAAAASUVORK5CYII=';
  let r=await call('save',brand({logoData}));revision=r.data.revision;const id=r.data.brand.id;
  r=await call('trash',{id,revision});revision=r.data.revision;assert.equal([...files.keys()].filter(p=>p.includes('/logos/')).length,1);
  assert.equal((await call('',null,{public:true,query:{slug:'zapatos-pepito',asset:'logo'}})).statusCode,404);
  assert.equal((await call('logo',null,{query:{slug:'zapatos-pepito'}})).statusCode,200);
  r=await call('restore',{id,revision});assert.equal(r.data.brand.hasLogo,true);revision=r.data.revision;
  await call('activate',{id,revision});assert.equal((await call('',null,{public:true,query:{slug:'zapatos-pepito',asset:'logo'}})).statusCode,200);
});

test('social preview uses the uploaded image as a public JPEG without a session',async()=>{
  await setup();
  const sharp=require('sharp');
  const original=await sharp({create:{width:400,height:200,channels:3,background:'#168447'}}).png().toBuffer();
  const made=await call('save',brand({logoData:'data:image/png;base64,'+original.toString('base64')}));
  assert.equal(made.statusCode,200);cookie='';
  const page=await call('',null,{public:true,query:{slug:'zapatos-pepito'}});
  assert.match(page.body,/property="og:url" content="https:\/\/test.local\/zapatos-pepito"/);
  assert.match(page.body,/property="og:image:type" content="image\/jpeg"/);
  assert.match(page.body,/property="og:image:width" content="1200"/);
  assert.match(page.body,/property="og:image:height" content="630"/);
  assert.match(page.body,/asset=share&amp;v=/);
  assert.match(page.body,/name="twitter:image"/);
  assert.match(page.body,/location.replace/);
  const image=await call('',null,{public:true,query:{slug:'zapatos-pepito',asset:'share'}});
  assert.equal(image.statusCode,200);assert.equal(image.headers['content-type'],'image/jpeg');
  const metadata=await sharp(image.body).metadata();assert.equal(metadata.width,1200);assert.equal(metadata.height,630);assert.equal(metadata.format,'jpeg');
  const pixel=await sharp(image.body).extract({left:600,top:315,width:1,height:1}).raw().toBuffer();assert(pixel[1]>pixel[0]);
});
test('paused or deleted brands never expose social preview images',async()=>{
  await setup();const made=await call('save',brand({active:false}));revision=made.data.revision;
  assert.equal((await call('',null,{public:true,query:{slug:'zapatos-pepito',asset:'share'}})).statusCode,404);
  await call('trash',{id:made.data.brand.id,revision});
  assert.equal((await call('',null,{public:true,query:{slug:'zapatos-pepito',asset:'share'}})).statusCode,404);
});

test('visitors receive an empty temporary redirect directly to the current WhatsApp destination',async()=>{
  await setup();const made=await call('save',brand());revision=made.data.revision;
  const options={public:true,headers:{'user-agent':'Mozilla/5.0 Chrome/131.0 Mobile'},query:{slug:'zapatos-pepito'}};
  const target='https://wa.me/51999999999?text='+encodeURIComponent(brand().message);
  for(const method of ['GET','HEAD']){
    const r=await call('',null,{...options,method});assert.equal(r.statusCode,302);assert.equal(r.headers.location,target);assert.equal(r.body,undefined);assert.match(r.headers['cache-control'],/no-store/);assert.equal(r.headers.vary,'User-Agent');
  }
  const updated=await call('save',brand({id:made.data.brand.id,phone:'+5351234567',message:''}));revision=updated.data.revision;
  assert.equal((await call('',null,options)).headers.location,'https://wa.me/5351234567');
  await call('pause',{id:made.data.brand.id,revision});
  const paused=await call('',null,options);assert.equal(paused.statusCode,404);assert.equal(paused.headers.location,undefined);
});
test('Facebook and WhatsApp previews keep brand metadata instead of redirecting',async()=>{
  await setup();await call('save',brand());
  for(const agent of ['facebookexternalhit/1.1','WhatsApp/2.24','Twitterbot/1.0']){
    const r=await call('',null,{public:true,headers:{'user-agent':agent},query:{slug:'zapatos-pepito'}});
    assert.equal(r.statusCode,200);assert.match(r.body,/property="og:title" content="Zapatos Pepito"/);assert.equal(r.headers.location,undefined);
  }
});

function enableResend(challenge){const f=files.get(prefix+'recovery/'+challenge+'.json');const d=JSON.parse(f.bytes);d.resendAt=Date.now()-1;f.bytes=Buffer.from(JSON.stringify(d));}
test('email-only: SMS remains blocked even with legacy Twilio config',async()=>{
  await setup();configureDelivery();process.env.TWILIO_ACCOUNT_SID='AC'+'a'.repeat(32);process.env.TWILIO_VERIFY_SERVICE_SID='VA'+'b'.repeat(32);process.env.TWILIO_AUTH_TOKEN='fake';process.env.BELLO_RECOVERY_CHANNELS='email,sms';
  assert.deepEqual((await call('status')).data.recoveryChannels,{email:true,sms:false});
  assert.equal((await call('recovery-enroll-start',{channel:'sms',contact:'+51999999999',currentPassword:'una-clave-larga-de-prueba'})).statusCode,400);
  assert.equal(messages.length,0);
});
test('resend enrollment requires auth and CSRF, cooldown and old code invalidation',async()=>{
  await setup();configureDelivery();
  const r=await call('recovery-enroll-start',{channel:'email',contact:'bello@example.com',currentPassword:'una-clave-larga-de-prueba'});
  assert.equal(r.statusCode,200);assert.equal(r.data.resendAfter,60);
  const challenge=r.data.challenge,oldCode=messages.at(-1).code;
  assert.equal((await call('recovery-enroll-resend',{challenge})).statusCode,429);
  enableResend(challenge);
  assert.equal((await call('recovery-enroll-resend',{challenge},{headers:{cookie:''}})).statusCode,401);
  assert.equal((await call('recovery-enroll-resend',{challenge},{headers:{'x-csrf-token':'bad'}})).statusCode,403);
  assert.equal((await call('recovery-resend',{challenge})).statusCode,400);
  const resend=await call('recovery-enroll-resend',{challenge});assert.equal(resend.statusCode,200);assert.equal(resend.data.challenge,challenge);
  const code=messages.at(-1).code;assert.notEqual(code,oldCode);
  assert.equal((await call('recovery-enroll-finish',{challenge,code:oldCode})).statusCode,400);
  assert.equal((await call('recovery-enroll-finish',{challenge,code})).statusCode,200);
  enableResend(challenge);assert.equal((await call('recovery-enroll-resend',{challenge})).statusCode,400);
});
test('resend recovery for unknown contact never sends; known contact only accepts newest code',async()=>{
  await setup();configureDelivery();await enroll();cookie='';
  const unknown=await call('recovery-start',{channel:'email',contact:'unknown@example.com'});
  enableResend(unknown.data.challenge);assert.equal((await call('recovery-resend',{challenge:unknown.data.challenge})).statusCode,200);
  assert.equal(messages.length,1);
  const r=await call('recovery-start',{channel:'email',contact:'bello@example.com'});
  const challenge=r.data.challenge,old=messages.at(-1).code;enableResend(challenge);
  assert.equal((await call('recovery-resend',{challenge})).statusCode,200);
  const current=messages.at(-1).code;assert.notEqual(current,old);
  const body={challenge,newPassword:'mi-nueva-clave-segura'};
  assert.equal((await call('recovery-finish',{...body,code:old})).statusCode,400);
  assert.equal((await call('recovery-finish',{...body,code:current})).statusCode,200);
});
test('resend failed provider invalidates old code and does not mark email verified',async()=>{
  await setup();configureDelivery();const r=await call('recovery-enroll-start',{channel:'email',contact:'bello@example.com',currentPassword:'una-clave-larga-de-prueba'});const challenge=r.data.challenge,old=messages.at(-1).code;enableResend(challenge);providerFailure=true;
  assert.equal((await call('recovery-enroll-resend',{challenge})).statusCode,503);
  assert.equal((await call('recovery-enroll-finish',{challenge,code:old})).statusCode,400);
  assert.equal((await call('recovery-settings')).data.contacts.email,null);
  providerFailure=false;enableResend(challenge);assert.equal((await call('recovery-enroll-resend',{challenge})).statusCode,200);
  assert.notEqual(messages.at(-1).code,old);
  assert.equal((await call('recovery-enroll-finish',{challenge,code:messages.at(-1).code})).statusCode,200);
});
test('resend cannot extend an expired recovery flow indefinitely',async()=>{
  await setup();configureDelivery();const r=await call('recovery-enroll-start',{channel:'email',contact:'bello@example.com',currentPassword:'una-clave-larga-de-prueba'});const challenge=r.data.challenge;const f=files.get(prefix+'recovery/'+challenge+'.json');const d=JSON.parse(f.bytes);d.createdAt=Date.now()-1800001;d.resendAt=0;f.bytes=Buffer.from(JSON.stringify(d));
  assert.equal((await call('recovery-enroll-resend',{challenge})).statusCode,400);assert.equal(messages.length,1);
});

test('verified email is masked in security settings and enrollment response, but stored privately',async()=>{
  await setup();configureDelivery();const address='abcdefghijk@gmail.com';
  const start=await call('recovery-enroll-start',{channel:'email',contact:address,currentPassword:'una-clave-larga-de-prueba'});
  assert.equal(start.statusCode,200);
  const finished=await call('recovery-enroll-finish',{challenge:start.data.challenge,code:messages.at(-1).code});
  assert.equal(finished.statusCode,200);
  assert.equal(finished.data.contacts.email,'ab••••jk@gmail.com');
  assert(!JSON.stringify(finished.data).includes(address));
  const settings=await call('recovery-settings');assert.equal(settings.data.contacts.email,'ab••••jk@gmail.com');
  assert(!JSON.stringify(settings.data).includes(address));
  assert.equal(JSON.parse(files.get(prefix+'registry.json').bytes).admin.recovery.email.value,address);
  cookie='';assert.equal((await call('recovery-settings')).statusCode,401);
  const reset=await call('recovery-start',{channel:'email',contact:address});
  assert.equal(reset.statusCode,200);assert.equal(messages.at(-1).to,address);
});
test('short email usernames never appear complete in security settings',async()=>{
  for(const [address,masked] of [['a@gmail.com','••••@gmail.com'],['ab@gmail.com','a••••@gmail.com'],['abc@gmail.com','a••••@gmail.com'],['abcd@gmail.com','a••••d@gmail.com']]){
    files.clear();cookie='';csrf='';messages=[];await setup();configureDelivery();
    const start=await call('recovery-enroll-start',{channel:'email',contact:address,currentPassword:'una-clave-larga-de-prueba'});
    assert.equal(start.statusCode,200);
    const done=await call('recovery-enroll-finish',{challenge:start.data.challenge,code:messages.at(-1).code});
    assert.equal(done.statusCode,200);assert.equal(done.data.contacts.email,masked);
  }
});

const purgePng='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a9sAAAAASUVORK5CYII=';
test('permanent deletion removes the complete record and image, preserves other brands and frees the slug',async()=>{
  await setup();
  let r=await call('save',brand({logoData:purgePng}));assert.equal(r.statusCode,200);revision=r.data.revision;const id=r.data.brand.id;
  r=await call('save',brand({slug:'otra-marca',name:'Otra marca',logoData:purgePng}));assert.equal(r.statusCode,200);revision=r.data.revision;
  const before=JSON.parse(files.get(prefix+'registry.json').bytes);const target=before.brands.find(b=>b.id===id);const other=before.brands.find(b=>b.id!==id);
  r=await call('trash',{id,revision});assert.equal(r.statusCode,200);revision=r.data.revision;
  r=await call('purge',{id,revision,confirm:true});assert.equal(r.statusCode,200);revision=r.data.revision;
  assert(!files.has(target.logoPath));assert(files.has(other.logoPath));
  const after=JSON.parse(files.get(prefix+'registry.json').bytes);
  assert.deepEqual(after.brands,[other]);assert.deepEqual(after.admin,before.admin);
  assert.equal((await call('brands')).data.trash.length,0);
  for(const asset of [undefined,'logo','share'])assert.equal((await call('',null,{public:true,query:{slug:target.slug,asset}})).statusCode,404);
  r=await call('save',brand());assert.equal(r.statusCode,200);assert.notEqual(r.data.brand.id,id);
});
test('purge requires trash state, authentication, CSRF, current revision and explicit confirmation',async()=>{
  await setup();const made=await call('save',brand({logoData:purgePng}));revision=made.data.revision;const id=made.data.brand.id;
  assert.equal((await call('purge',{id,revision,confirm:true})).statusCode,409);
  const moved=await call('trash',{id,revision});revision=moved.data.revision;
  const body={id,revision,confirm:true},saved=cookie;
  cookie='';assert.equal((await call('purge',body)).statusCode,401);cookie=saved;
  assert.equal((await call('purge',body,{headers:{'x-csrf-token':'bad'}})).statusCode,403);
  assert.equal((await call('purge',{...body,revision:1})).statusCode,409);
  assert.equal((await call('purge',{...body,confirm:false})).statusCode,400);
  assert.equal((await call('purge',{...body,id:'missing'})).statusCode,404);
  assert.equal((await call('brands')).data.trash.length,1);assert.equal([...files.keys()].filter(k=>k.includes('/logos/')).length,1);
});
test('failed image deletion leaves a pending record, cannot restore, and can be retried',async()=>{
  await setup();let r=await call('save',brand({logoData:purgePng}));revision=r.data.revision;const id=r.data.brand.id;
  r=await call('trash',{id,revision});revision=r.data.revision;
  const original=fake.del;fake.del=async()=>{throw Error('mock failure');};
  try{r=await call('purge',{id,revision,confirm:true});assert.equal(r.statusCode,503);}finally{fake.del=original;}
  let list=(await call('brands')).data;revision=list.revision;assert(list.trash[0].purgingAt);
  assert.equal((await call('restore',{id,revision})).statusCode,409);
  assert.equal([...files.keys()].filter(k=>k.includes('/logos/')).length,1);
  r=await call('purge',{id,revision,confirm:true});assert.equal(r.statusCode,200);
  assert.equal((await call('brands')).data.trash.length,0);assert.equal([...files.keys()].filter(k=>k.includes('/logos/')).length,0);
});
test('registry write conflict after deleting image is recoverable without touching other brands',async()=>{
  await setup();let r=await call('save',brand({logoData:purgePng}));revision=r.data.revision;const id=r.data.brand.id;
  r=await call('trash',{id,revision});revision=r.data.revision;
  const original=fake.del;fake.del=async(path)=>{await original(path);conflict=prefix+'registry.json';};
  try{r=await call('purge',{id,revision,confirm:true});assert.equal(r.statusCode,409);}finally{fake.del=original;}
  const list=(await call('brands')).data;revision=list.revision;assert(list.trash[0].purgingAt);
  assert.equal([...files.keys()].filter(k=>k.includes('/logos/')).length,0);
  r=await call('purge',{id,revision,confirm:true});assert.equal(r.statusCode,200);assert.equal((await call('brands')).data.trash.length,0);
});
test('purging a link without an image does not delete unrelated files',async()=>{
  await setup();let r=await call('save',brand());revision=r.data.revision;const id=r.data.brand.id;
  r=await call('save',brand({slug:'otra-marca',name:'Otra marca',logoData:purgePng}));revision=r.data.revision;
  r=await call('trash',{id,revision});revision=r.data.revision;
  r=await call('purge',{id,revision,confirm:true});assert.equal(r.statusCode,200);
  assert.equal([...files.keys()].filter(k=>k.includes('/logos/')).length,1);
  assert.equal((await call('brands')).data.brands[0].slug,'otra-marca');
});


test('all link mutations work even when the download has no ETag',async()=>{
  const original=fake.get;
  fake.get=async(...args)=>{const result=await original(...args);if(result)result.blob.etag='';return result;};
  try{
    await setup();
    let r=await call('save',brand({logoData:purgePng}));assert.equal(r.statusCode,200);revision=r.data.revision;const id=r.data.brand.id;
    r=await call('save',brand({id,name:'Edited'}));assert.equal(r.statusCode,200);revision=r.data.revision;
    for(const action of ['pause','activate','trash','restore','trash','purge']){
      r=await call(action,{id,revision,confirm:true});assert.equal(r.statusCode,200,action);revision=r.data.revision;
    }
    const list=await call('brands');assert.deepEqual(list.data.brands,[]);assert.deepEqual(list.data.trash,[]);
    assert.equal([...files.keys()].filter(x=>x.includes('/logos/')).length,0);
  }finally{fake.get=original;}
});
test('a change during download is reread rather than pairing old data with newer metadata',async()=>{
  await setup();const original=fake.get;let changed=false;
  fake.get=async(path,options)=>{
    const result=await original(path,options);
    if(!changed&&path===prefix+'registry.json'){
      changed=true;const f=files.get(path);const data=JSON.parse(f.bytes);data.revision++;
      files.set(path,{...f,etag:'etag-'+(++etag),bytes:Buffer.from(JSON.stringify(data))});
    }
    return result;
  };
  try{assert.equal((await call('save',brand())).statusCode,409);}
  finally{fake.get=original;}
  const list=await call('brands');assert.equal(list.data.revision,2);assert.equal(list.data.brands.length,0);
});
test('missing canonical metadata cannot trigger an unconditional overwrite',async()=>{
  await setup();const original=fake.head;
  fake.head=async(path)=>({...await original(path),etag:''});
  try{assert.equal((await call('save',brand())).statusCode,503);}
  finally{fake.head=original;}
  assert.equal((await call('brands')).data.revision,1);
});


const clickOptions=(slug,more={})=>({public:true,query:{slug},headers:{'user-agent':'Mozilla/5.0 (Linux; Android 14; Mobile) Chrome/131.0','x-vercel-ip-country':'PE','x-vercel-ip-city':'Ica','x-forwarded-for':'192.0.2.88',referer:'https://l.facebook.com/path?private=secret',...more}});
test('private click analytics isolate links and avoid exposing IP or full referrer',async()=>{
  await setup();let r=await call('save',brand());revision=r.data.revision;const id=r.data.brand.id;
  r=await call('save',brand({slug:'otra-marca'}));revision=r.data.revision;const other=r.data.brand.id;
  for(let i=0;i<2;i++)assert.equal((await call('',null,clickOptions('zapatos-pepito'))).statusCode,302);
  assert.equal((await call('',null,clickOptions('otra-marca',{'x-vercel-ip-country':'CU','x-vercel-ip-city':'La%20Habana'}))).statusCode,302);
  let report=(await call('statistics',null,{query:{id,period:7}})).data;
  assert.equal(report.total,2);assert.equal(report.today,2);assert.equal(report.uniqueToday,1);assert.equal(report.clicks,2);assert.equal(report.daily.length,7);assert.deepEqual(report.countries,[{name:'PE',count:2}]);assert.deepEqual(report.sources,[{name:'Facebook',count:2}]);
  assert.equal(report.recent[0].city,'Ica');assert.equal(report.recent[0].os,'Android');assert.equal(report.recent[0].device,'Móvil');assert.doesNotMatch(JSON.stringify(report),/192\.0\.2\.88|private=secret|uniqueKeys|Mozilla/);
  assert.equal((await call('statistics',null,{query:{id:other,period:30}})).data.total,1);
  for(const [k,f] of files)if(k.includes('/statistics/'))assert.doesNotMatch(f.bytes.toString(),/192\.0\.2\.88|private=secret|Mozilla/);
  assert.equal((await call('statistics',null,{query:{id,period:1000}})).statusCode,400);
  const saved=cookie;cookie='';assert.equal((await call('statistics',null,{query:{id}})).statusCode,401);cookie=saved;
});
test('previews bots HEAD and prefetch do not count; outage still redirects',async()=>{
  await setup();const r=await call('save',brand());revision=r.data.revision;const id=r.data.brand.id;
  for(const ua of ['facebookexternalhit/1.1','WhatsApp/1.0','Googlebot','curl/7'])await call('',null,clickOptions('zapatos-pepito',{'user-agent':ua}));
  await call('',null,{...clickOptions('zapatos-pepito'),method:'HEAD'});
  await call('',null,clickOptions('zapatos-pepito',{'sec-purpose':'prefetch'}));
  assert.equal((await call('statistics',null,{query:{id}})).data.total,0);
  const put=fake.put;fake.put=async(path,...args)=>{if(path.includes('/statistics/'))throw Error('unavailable');return put(path,...args);};
  try{const r=await call('',null,clickOptions('zapatos-pepito'));assert.equal(r.statusCode,302);assert.match(r.headers.location,/wa.me/);}finally{fake.put=put;}
  assert.equal((await call('statistics',null,{query:{id}})).data.total,0);
});
test('concurrent click writes preserve counts and purge removes only its own statistics',async()=>{
  await setup();let r=await call('save',brand());revision=r.data.revision;const id=r.data.brand.id;
  r=await call('save',brand({slug:'otra-marca'}));revision=r.data.revision;const other=r.data.brand.id;
  await Promise.all([call('',null,clickOptions('zapatos-pepito')),call('',null,clickOptions('zapatos-pepito'))]);
  await call('',null,clickOptions('otra-marca'));assert.equal((await call('statistics',null,{query:{id}})).data.total,2);
  r=await call('trash',{id,revision});revision=r.data.revision;assert.equal((await call('statistics',null,{query:{id}})).statusCode,404);
  r=await call('purge',{id,revision,confirm:true});assert.equal(r.statusCode,200);
  assert.equal([...files.keys()].filter(x=>x.includes('/statistics/')).length,1);
  assert.equal((await call('statistics',null,{query:{id:other}})).data.total,1);
});


test('international locations and social app attribution are independent of Lima reporting time',async()=>{
  await setup();const r=await call('save',brand());const id=r.data.brand.id;
  const samples=[
    ['CN','Beijing','Mozilla/5.0 Android Mobile Instagram','Instagram'],
    ['ES','Madrid','Mozilla/5.0 Android Mobile FBAV/123','Facebook'],
    ['US','Miami','Mozilla/5.0 Android Mobile TikTok','TikTok'],
    ['PR','San%20Juan','Mozilla/5.0 Android Mobile YouTube','YouTube']
  ];
  for(const [cc,city,ua] of samples){assert.equal((await call('',null,clickOptions('zapatos-pepito',{'x-vercel-ip-country':cc,'x-vercel-ip-city':city,'user-agent':ua,referer:''}))).statusCode,302);}
  const report=(await call('statistics',null,{query:{id}})).data;
  assert.equal(report.total,4);assert.deepEqual(new Set(report.countries.map(x=>x.name)),new Set(samples.map(x=>x[0])));
  assert.deepEqual(new Set(report.sources.map(x=>x.name)),new Set(samples.map(x=>x[3])));
  assert.equal(report.recent[0].city,'San Juan');
});


test('subdomains resolve the brand from the hostname and preserve old links and shared statistics',async()=>{
  await setup();let r=await call('save',brand({phone:'+51 999 999 999'}));revision=r.data.revision;const id=r.data.brand.id;assert.equal(r.data.brand.subdomainAvailable,true);
  r=await call('save',brand({slug:'otra-marca',phone:'+53 51234567'}));revision=r.data.revision;
  const old=await call('',null,clickOptions('zapatos-pepito'));
  const sub=await call('',null,clickOptions('otra-marca',{host:'zapatos-pepito.elbellocubano.com'}));
  assert.equal(sub.statusCode,302);assert.equal(sub.headers.location,old.headers.location);
  assert.equal((await call('statistics',null,{query:{id}})).data.total,2);
  const preview=await call('',null,{public:true,headers:{host:'zapatos-pepito.elbellocubano.com'},query:{slug:'otra-marca'}});
  assert.match(preview.body,/https:\/\/zapatos-pepito\.elbellocubano\.com\//);
  assert.match(preview.headers['content-security-policy'],/https:\/\/elbellocubano\.com/);
  assert.equal((await call('',null,{public:true,headers:{host:'marca-inexistente.elbellocubano.com'},query:{slug:'zapatos-pepito'}})).statusCode,404);
  assert.equal((await call('',null,{public:true,headers:{host:'zapatos-pepito.elbellocubano.com'},query:{subdomainPath:'panel'}})).statusCode,404);
  assert.equal((await call('brands',null,{headers:{host:'zapatos-pepito.elbellocubano.com'}})).statusCode,404);
  r=await call('pause',{id,revision});revision=r.data.revision;
  assert.equal((await call('',null,clickOptions('zapatos-pepito',{host:'zapatos-pepito.elbellocubano.com'}))).statusCode,404);
});
test('mail and platform DNS labels cannot be used as newly created brands',async()=>{
  await setup();
  for(const slug of ['send','rsend','www','resend','mail','tracking','admin'])assert.equal((await call('save',brand({slug}))).statusCode,400,slug);
});

test('duplicate name distinguishes created, paused, trashed, restored and purged links',async()=>{
  await setup();
  let r=await call('save',brand());revision=r.data.revision;const id=r.data.brand.id;
  const duplicate=async(code,pattern)=>{const result=await call('save',brand());assert.equal(result.statusCode,409);assert.equal(result.data.code,code);assert.match(result.data.error,pattern);};
  await duplicate('SLUG_EXISTS',/ya está creado/);
  r=await call('pause',{id,revision});revision=r.data.revision;
  await duplicate('SLUG_EXISTS',/ya está creado/);
  r=await call('trash',{id,revision});revision=r.data.revision;
  await duplicate('SLUG_IN_TRASH',/papelera/);
  r=await call('restore',{id,revision});revision=r.data.revision;
  await duplicate('SLUG_EXISTS',/ya está creado/);
  r=await call('trash',{id,revision});revision=r.data.revision;
  r=await call('purge',{id,revision,confirm:true});assert.equal(r.statusCode,200);revision=r.data.revision;
  assert.equal((await call('save',brand())).statusCode,200);
});

test('routing proxy intercepts brand root before homepage, preserves source and blocks tenant panel',async()=>{
  const {default:proxy}=await import('../brand-proxy.js');
  const r=proxy(new Request('https://zapatos-pepito.elbellocubano.com/?utm_source=instagram&slug=otro&asset=logo'));
  const destination=new URL(r.headers.get('x-middleware-rewrite'));
  assert.equal(destination.hostname,'zapatos-pepito.elbellocubano.com');
  assert.equal(destination.pathname,'/api/link');
  assert.equal(destination.searchParams.get('slug'),'zapatos-pepito');
  assert.equal(destination.searchParams.get('utm_source'),'instagram');
  assert.equal(destination.searchParams.has('asset'),false);
  assert.equal(proxy(new Request('https://zapatos-pepito.elbellocubano.com/enlaces')).status,404);
  for(const host of ['elbellocubano.com','www.elbellocubano.com','preview.vercel.app'])assert.equal(proxy(new Request('https://'+host+'/')).headers.get('x-middleware-next'),'1');
});

test('today is the default statistics range and filters access logs at Lima midnight',async()=>{
  await setup();const r=await call('save',brand());const id=r.data.brand.id;
  const originalNow=Date.now;
  try{
    // Same UTC date, different local dates in Peru.
    Date.now=()=>Date.parse('2026-12-19T04:59:00Z');
    await call('',null,clickOptions('zapatos-pepito'));
    Date.now=()=>Date.parse('2026-12-19T05:01:00Z');
    await call('',null,clickOptions('zapatos-pepito',{'x-vercel-ip-country':'ES'}));
    // Query with the real session clock but keep a fixed analytics date.
    const data=JSON.parse(files.get([...files.keys()].find(k=>k.includes('/statistics/'))).bytes);
    assert.equal(data.days['2026-12-18'].clicks,1);
    assert.equal(data.days['2026-12-19'].clicks,1);
  }finally{Date.now=originalNow;}
  // Add events relative to the current date for authenticated API range checks.
  const now=Date.now();
  try{Date.now=()=>now-86400000;await call('',null,clickOptions('zapatos-pepito'));}finally{Date.now=originalNow;}
  await call('',null,clickOptions('zapatos-pepito'));
  const today=(await call('statistics',null,{query:{id,period:1}})).data;
  const defaults=(await call('statistics',null,{query:{id}})).data;
  const week=(await call('statistics',null,{query:{id,period:7}})).data;
  assert.equal(today.period,1);assert.deepEqual(defaults,today);
  assert.equal(today.daily.length,1);assert.equal(today.clicks,today.today);
  assert(today.recent.every(event=>new Date(Date.parse(event.at)-5*3600000).toISOString().slice(0,10)===today.daily[0].day));
  assert(week.clicks>today.clicks);assert(week.recent.length>today.recent.length);
});

test('username-only links use the official wa.me path without storing a phone',async()=>{
  await setup();let r=await call('save',brand({contactType:'username',whatsappUsername:'@Mi.Marca_2026',phone:undefined,country:undefined}));
  assert.equal(r.statusCode,200);revision=r.data.revision;const id=r.data.brand.id;
  assert.equal(r.data.brand.contactType,'username');assert.equal(r.data.brand.whatsappUsername,'mi.marca_2026');assert.equal(r.data.brand.phone,null);assert.equal(r.data.brand.country,null);
  const stored=JSON.parse(files.get(prefix+'registry.json').bytes).brands[0];assert.equal(stored.phone,null);
  const result=await call('',null,clickOptions('zapatos-pepito'));
  assert.equal(result.statusCode,302);assert.equal(result.headers.location,'https://wa.me/mi.marca_2026?text='+encodeURIComponent(brand().message));
  const sub=await call('',null,clickOptions('zapatos-pepito',{host:'zapatos-pepito.elbellocubano.com'}));assert.equal(sub.headers.location,result.headers.location);
  const preview=await call('',null,{public:true,query:{slug:'zapatos-pepito'}});assert.match(preview.body,/wa\.me\/mi\.marca_2026/);
  assert.equal((await call('statistics',null,{query:{id}})).data.total,2);
  r=await call('save',brand({id,contactType:'phone',phone:'+51 999 999 999',country:'PE'}));assert.equal(r.statusCode,200);revision=r.data.revision;assert.equal(r.data.brand.whatsappUsername,null);
  assert.match((await call('',null,clickOptions('zapatos-pepito'))).headers.location,/wa\.me\/51999999999/);
  r=await call('save',brand({id,contactType:'username',whatsappUsername:'@otra_marca',phone:'+51 999 999 999',country:'PE'}));assert.equal(r.statusCode,200);revision=r.data.revision;assert.equal(r.data.brand.phone,null);assert.equal(r.data.brand.country,null);
  assert.doesNotMatch(JSON.stringify(JSON.parse(files.get(prefix+'registry.json').bytes).brands),/51999999999/);
  r=await call('pause',{id,revision});revision=r.data.revision;assert.equal((await call('',null,clickOptions('zapatos-pepito'))).statusCode,404);
});
test('username validation rejects malformed, numeric-only and external URL recipients',async()=>{
  await setup();for(const whatsappUsername of ['', '12','12345678','x'.repeat(36),'https://example.com','../../evil','a?b','a#b','@foo@bar','a b','abc%2fxyz']){
    assert.equal((await call('save',brand({contactType:'username',whatsappUsername,phone:undefined}))).statusCode,400,whatsappUsername);
  }
  assert.equal((await call('save',brand({contactType:'external'}))).statusCode,400);
});

test('site-wide redirects remove ChatGPT attribution without changing real link parameters or social sources',async()=>{
  const {default:proxy}=await import('../brand-proxy.js');
  for(const base of ['https://elbellocubano.com/','https://elbellocubano.com/enlaces','https://www.elbellocubano.com/promociones.html','https://zapatos-pepito.elbellocubano.com/']){
    const response=proxy(new Request(base+'?utm_source=chatgpt.com&utm_medium=referral&utm_campaign=test'));
    assert.equal(response.status,307);assert.equal(response.headers.get('location'),base);assert.equal(response.headers.get('cache-control'),'no-store');
  }
  const r=proxy(new Request('https://elbellocubano.com/enlaces?x=chatgpt.com&Y=ChatGPT&ref=https%3A%2F%2Fchatgpt.com%2F&chatgpt_tracking=1&utm_source=instagram&keep=abc'));
  assert.equal(r.status,307);assert.equal(r.headers.get('location'),'https://elbellocubano.com/enlaces?utm_source=instagram&keep=abc');
  const social=proxy(new Request('https://zapatos-pepito.elbellocubano.com/?utm_source=instagram'));
  assert.equal(new URL(social.headers.get('x-middleware-rewrite')).searchParams.get('utm_source'),'instagram');
  for(const url of ['https://elbellocubano.com/api/link?slug=chatgpt','https://elbellocubano.com/enlaces?q=chatgpt','https://elbellocubano.com/api/enlaces?utm_source=chatgpt.com']){
    assert.equal(proxy(new Request(url)).headers.get('x-middleware-next'),'1');
  }
  assert.equal(proxy(new Request('https://elbellocubano.com/enlaces?utm_source=chatgpt.com',{method:'POST'})).headers.get('x-middleware-next'),'1');
});


test('personal WhatsApp uses fixed wa slug, keeps independent stats, cannot be deleted and can be paused',async()=>{
  await setup();
  let r=await call('save',brand({slug:'otra-marca'}));assert.equal(r.statusCode,200);revision=r.data.revision;const other=r.data.brand;
  assert.equal((await call('save',brand({slug:'wa'}))).statusCode,400);
  assert.equal((await call('save',brand({id:other.id,personal:true}))).statusCode,400);
  assert.equal((await call('save',brand({personal:true,contactType:'username',whatsappUsername:'https://example.com'}))).statusCode,400);
  assert.equal((await call('save',brand({personal:true}),{headers:{'x-csrf-token':'invalid'}})).statusCode,403);
  r=await call('save',brand({personal:true,phone:'+53 51234567',message:'Hola'}));
  assert.equal(r.statusCode,200);revision=r.data.revision;const personal=r.data.brand;
  assert.equal(personal.slug,'wa');assert.equal(personal.personal,true);assert.equal(personal.name,'El Bello Cubano');
  assert.equal((await call('save',brand({personal:true}))).statusCode,409);
  const click=await call('',null,clickOptions('otra-marca',{host:'wa.elbellocubano.com'}));
  assert.equal(click.statusCode,302);assert.equal(click.headers.location,'https://wa.me/5351234567?text=Hola');
  assert.equal((await call('statistics',null,{query:{id:personal.id}})).data.total,1);
  assert.equal((await call('statistics',null,{query:{id:other.id}})).data.total,0);
  for(const action of ['trash','purge'])assert.equal((await call(action,{id:personal.id,revision,confirm:true})).statusCode,403);
  r=await call('pause',{id:personal.id,revision});assert.equal(r.statusCode,200);revision=r.data.revision;
  assert.equal((await call('',null,clickOptions('wa',{host:'wa.elbellocubano.com'}))).statusCode,404);
  r=await call('activate',{id:personal.id,revision});assert.equal(r.statusCode,200);revision=r.data.revision;
  r=await call('save',brand({id:personal.id,phone:'+51 999 999 998',message:''}));assert.equal(r.statusCode,200);revision=r.data.revision;
  assert.equal(r.data.brand.slug,'wa');assert.equal(r.data.brand.personal,true);
  assert.equal((await call('',null,clickOptions('wa',{host:'wa.elbellocubano.com'}))).headers.location,'https://wa.me/51999999998');
  assert.deepEqual((await call('brands')).data.brands.find(b=>b.id===other.id),other);
});
test('a pre-existing nonpersonal wa record cannot be replaced by personal setup',()=>{
  const legacy={...cleanBrand(brand()),slug:'wa'};
  assert.throws(()=>cleanBrand(brand({personal:true}),legacy),e=>e.status===400);
  assert.equal(cleanBrand(brand({slug:'wa'}),legacy).personal,undefined);
});

test('personal WhatsApp can upload, replace and remove a photo without deleting the link or its statistics',async()=>{
  await setup();
  const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a9sAAAAASUVORK5CYII=';
  let r=await call('save',brand({personal:true,logoData:png}));assert.equal(r.statusCode,200);revision=r.data.revision;
  const id=r.data.brand.id;assert.equal(r.data.brand.hasLogo,true);
  const logo=await call('',null,{public:true,headers:{host:'wa.elbellocubano.com'},query:{asset:'logo'}});
  assert.equal(logo.statusCode,200);assert.equal(logo.headers['content-type'],'image/png');
  await call('',null,clickOptions('wa',{host:'wa.elbellocubano.com'}));
  r=await call('save',brand({id,personal:true,logoData:png}));assert.equal(r.statusCode,200);revision=r.data.revision;
  assert.equal([...files.keys()].filter(x=>x.includes('/logos/')).length,1);
  r=await call('save',brand({id,personal:true,logoData:null}));assert.equal(r.statusCode,200);revision=r.data.revision;
  assert.equal(r.data.brand.hasLogo,false);assert.equal(r.data.brand.slug,'wa');assert.equal(r.data.brand.personal,true);
  assert.equal([...files.keys()].filter(x=>x.includes('/logos/')).length,0);
  assert.equal((await call('statistics',null,{query:{id}})).data.total,1);
  assert.equal((await call('trash',{id,revision})).statusCode,403);
});

test('personal WhatsApp accepts username instead of phone and preserves the fixed link and statistics when switching',async()=>{
  await setup();
  let r=await call('save',brand({personal:true,contactType:'username',whatsappUsername:'@Mi.Usuario',message:'Hola'}));assert.equal(r.statusCode,200);revision=r.data.revision;
  const id=r.data.brand.id;assert.equal(r.data.brand.slug,'wa');assert.equal(r.data.brand.phone,null);assert.equal(r.data.brand.whatsappUsername,'mi.usuario');
  const click=()=>call('',null,clickOptions('wa',{host:'wa.elbellocubano.com'}));
  assert.equal((await click()).headers.location,'https://wa.me/mi.usuario?text=Hola');
  r=await call('save',brand({id,personal:true,contactType:'phone',phone:'+51 999 999 998',message:''}));assert.equal(r.statusCode,200);revision=r.data.revision;
  assert.equal(r.data.brand.whatsappUsername,null);assert.equal((await click()).headers.location,'https://wa.me/51999999998');
  r=await call('save',brand({id,personal:true,contactType:'username',whatsappUsername:'nuevo.usuario',message:''}));assert.equal(r.statusCode,200);revision=r.data.revision;
  assert.equal(r.data.brand.id,id);assert.equal(r.data.brand.slug,'wa');assert.equal((await click()).headers.location,'https://wa.me/nuevo.usuario');
  assert.equal((await call('statistics',null,{query:{id}})).data.total,3);
  assert.equal((await call('trash',{id,revision})).statusCode,403);
});


test('both personal links work simultaneously from creation and share statistics, destination and pause state',async()=>{
  await setup();
  let r=await call('save',brand({personal:true,personalAlias:'wa',message:''}));assert.equal(r.statusCode,200);revision=r.data.revision;
  const id=r.data.brand.id;assert.equal(r.data.brand.personalAlias,'wa');
  const visit=alias=>call('',null,clickOptions(alias,{host:alias+'.elbellocubano.com'}));
  for(const alias of ['wa','wasap'])assert.equal((await visit(alias)).headers.location,'https://wa.me/51999999999');
  for(const alias of ['whatsapp','whasap'])assert.equal((await visit(alias)).statusCode,404);
  r=await call('save',brand({id,personal:true,personalAlias:'wasap',phone:'+53 51234567',message:''}));assert.equal(r.statusCode,200);revision=r.data.revision;
  assert.equal(r.data.brand.id,id);assert.equal(r.data.brand.personalAlias,'wasap');
  for(const alias of ['wa','wasap'])assert.equal((await visit(alias)).headers.location,'https://wa.me/5351234567');
  assert.equal((await call('statistics',null,{query:{id}})).data.total,4);
  for(const alias of ['whatsapp','whasap','bad-alias'])assert.equal((await call('save',brand({id,personal:true,personalAlias:alias}))).statusCode,400);
  assert.equal((await call('save',brand({slug:'wasap'}))).statusCode,400);
  r=await call('pause',{id,revision});assert.equal(r.statusCode,200);revision=r.data.revision;
  for(const alias of ['wa','wasap'])assert.equal((await visit(alias)).statusCode,404);
  r=await call('activate',{id,revision});assert.equal(r.statusCode,200);revision=r.data.revision;
  for(const alias of ['wa','wasap'])assert.equal((await visit(alias)).headers.location,'https://wa.me/5351234567');
});

test('existing personal records get both aliases without resaving and previously issued names stay valid',async()=>{
  await setup();const saved=files.get(prefix+'registry.json');const state=JSON.parse(saved.bytes.toString());
  const old={...cleanBrand(brand({personal:true})),personalAlias:'whatsapp',personalAliases:['wa','whatsapp']};
  state.brands.push(old);files.set(prefix+'registry.json',{...saved,bytes:Buffer.from(JSON.stringify(state))});
  for(const alias of ['wa','wasap','whatsapp'])assert.equal((await call('',null,clickOptions(alias,{host:alias+'.elbellocubano.com'}))).statusCode,302);
  const list=await call('brands');assert.equal(list.data.brands[0].personalAlias,'wa');
  let r=await call('save',brand({id:old.id,personal:true,personalAlias:'wasap'}));assert.equal(r.statusCode,200);revision=r.data.revision;
  assert.equal((await call('',null,clickOptions('whatsapp',{host:'whatsapp.elbellocubano.com'}))).statusCode,302);
  assert.equal((await call('save',brand({slug:'whatsapp'}))).statusCode,409);
});

test('legacy brands with a personal alias name remain intact, including a name in the trash',async()=>{
  await setup();
  const state=JSON.parse(files.get(prefix+'registry.json').bytes.toString());
  const legacy={...cleanBrand(brand()),slug:'wasap'};
  state.brands.push(legacy);const saved=files.get(prefix+'registry.json');
  files.set(prefix+'registry.json',{...saved,bytes:Buffer.from(JSON.stringify(state))});
  let r=await call('save',brand({personal:true,personalAlias:'wasap'}));assert.equal(r.statusCode,409);assert.equal(r.data.code,'SLUG_EXISTS');
  r=await call('save',brand({personal:true,personalAlias:'wa'}));assert.equal(r.statusCode,200);revision=r.data.revision;const id=r.data.brand.id;
  assert.equal((await call('',null,clickOptions('wasap',{host:'wasap.elbellocubano.com'}))).headers.location,'https://wa.me/51999999999?text=Hola%2C%20quiero%20zapatos%20%F0%9F%91%9E%20%26%20tallas');
  r=await call('trash',{id:legacy.id,revision});assert.equal(r.statusCode,200);revision=r.data.revision;
  r=await call('save',brand({id,personal:true,personalAlias:'wasap'}));assert.equal(r.statusCode,409);assert.equal(r.data.code,'SLUG_IN_TRASH');
  assert.equal((await call('',null,clickOptions('wasap',{host:'wasap.elbellocubano.com'}))).statusCode,404);
});



test('global statistics are admin-only and aggregate existing links without duplicating data',async()=>{
  await setup();
  let r=await call('save',brand());revision=r.data.revision;const first=r.data.brand.id;
  r=await call('save',brand({name:'Segunda marca',slug:'otra-marca'}));revision=r.data.revision;const second=r.data.brand.id;
  r=await call('save',brand({personal:true,personalAlias:'wa',name:'El Bello Cubano',slug:'wa'}));assert.equal(r.statusCode,200);revision=r.data.revision;const personal=r.data.brand.id;
  await call('',null,clickOptions('zapatos-pepito'));
  await call('',null,clickOptions('otra-marca',{'x-vercel-ip-country':'ES','referer':'https://instagram.com/'}));
  await call('',null,clickOptions('wa'));await call('',null,clickOptions('wasap'));
  for(const period of [1,7,30,90]){
    const result=await call('global-statistics',null,{query:{period}});assert.equal(result.statusCode,200);
    const d=result.data;assert.equal(d.total,4);assert.equal(d.today,4);assert.equal(d.clicks,4);assert.equal(d.daily.length,period);assert.equal(d.linkCount,3);
    assert.equal(d.links.find(x=>x.id===personal).clicks,2);assert.equal(d.links.find(x=>x.id===first).clicks,1);
    assert.equal(d.recent.length,4);assert.ok(d.recent.some(x=>x.brand==='El Bello Cubano'));assert.equal(d.uniqueToday,undefined);
    assert.deepEqual(d.countries,[{name:'PE',count:3},{name:'ES',count:1}]);
    assert.doesNotMatch(JSON.stringify(d),/192\.0\.2\.88|private=secret|uniqueKeys|Mozilla|51999999999/);
    assert.match(result.headers['cache-control'],/no-store/);
  }
  assert.equal((await call('global-statistics',null,{query:{period:2}})).statusCode,400);
  const saved=cookie;cookie='';assert.equal((await call('global-statistics')).statusCode,401);cookie=saved;
  assert.equal((await call('global-statistics',null,{headers:{host:'wa.elbellocubano.com'}})).statusCode,404);
  const count=()=>[...files.keys()].filter(k=>k.includes('/statistics/')).length;
  assert.equal(count(),3);
  r=await call('trash',{id:first,revision});revision=r.data.revision;
  let report=(await call('global-statistics')).data;assert.equal(report.total,3);assert.equal(report.linkCount,2);assert.ok(!report.links.some(x=>x.id===first));
  r=await call('restore',{id:first,revision});revision=r.data.revision;assert.equal((await call('global-statistics')).data.total,4);
  r=await call('trash',{id:first,revision});revision=r.data.revision;r=await call('purge',{id:first,revision,confirm:true});revision=r.data.revision;
  assert.equal(r.statusCode,200);assert.equal(count(),2);assert.equal((await call('global-statistics')).data.total,3);
  r=await call('pause',{id:second,revision});assert.equal(r.statusCode,200);report=(await call('global-statistics')).data;assert.equal(report.total,3);assert.equal(report.links.find(x=>x.id===second).active,false);
});
test('public website analytics exclude the panel, brand links, and deployment previews',()=>{
  const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
  const root=path.join(__dirname,'..'),source=fs.readFileSync(path.join(root,'assets/public-analytics.js'),'utf8');
  function run(url){
    const location=new URL(url),window={},scripts=[];
    vm.runInNewContext(source,{URL,Set,location,window,document:{createElement:()=>({}),head:{append:node=>scripts.push(node)}}});
    return {window,scripts};
  }
  const pages=['/','/index.html','/promociones.html','/enviar-dinero.html','/tienda-de-instrumentos.html','/masajes-profesionales.html','/limpieza-de-tanques.html'];
  for(const page of pages){
    const {scripts,window}=run('https://elbellocubano.com'+page);
    assert.equal(scripts.length,1);assert.equal(scripts[0].src,'/_vercel/insights/script.js');
    const filter=window.vaq[0][1];assert.equal(filter({url:'https://elbellocubano.com'+page}).url,'https://elbellocubano.com'+page);
    for(const u of ['/enlaces','/panel.html','/mi-marca','/api/enlaces','https://wa.elbellocubano.com/'])assert.equal(filter({url:u}),null);
  }
  for(const u of ['https://elbellocubano.com/enlaces','https://wa.elbellocubano.com/','https://preview.vercel.app/','https://elbellocubano.com/marca'])assert.equal(run(u).scripts.length,0);
  assert.doesNotMatch(fs.readFileSync(path.join(root,'panel.html'),'utf8'),/public-analytics|_vercel\/insights|googletagmanager/);
});


test('detect social app referrals and campaign markers for both personal aliases without inventing unknown sources',async()=>{
  await setup();const r=await call('save',brand({personal:true,personalAlias:'wa',name:'El Bello Cubano',slug:'wa'}));assert.equal(r.statusCode,200);const id=r.data.brand.id;
  const sources=[
    ['wa',{'referer':'android-app://com.zhiliaoapp.musically'}, {},'TikTok'],
    ['wasap',{'referer':'android-app://com.instagram.android'}, {},'Instagram'],
    ['wa',{'referer':'','user-agent':'Mozilla/5.0 Android Mobile AppName/musical_ly'}, {},'TikTok'],
    ['wasap',{'referer':'https://l.facebook.com/','user-agent':'Mozilla/5.0 Android Instagram'}, {},'Instagram'],
    ['wa',{'referer':''},{utm_source:'youtube'},'YouTube'],
    ['wasap',{'referer':''},{ttclid:'private-click-id'},'TikTok'],
    ['wa',{'referer':''},{fbclid:'private-meta-id'},'Meta (Facebook/Instagram)'],
    ['wasap',{'referer':'https://elbellocubano.com/'},{},'El Bello Cubano'],
    ['wa',{'referer':''},{},'Directo / desconocido']
  ];
  for(const [slug,headers,query,source] of sources){
    const opt=clickOptions(slug,headers);opt.query={...opt.query,...query};
    assert.equal((await call('',null,opt)).statusCode,302);
    const report=(await call('statistics',null,{query:{id}})).data;
    assert.equal(report.recent[0].source,source);
  }
  const report=(await call('statistics',null,{query:{id}})).data;
  assert.equal(report.total,sources.length);
  assert.doesNotMatch(JSON.stringify(report),/private-click-id|private-meta-id|android-app:\/\//);
  const global=(await call('global-statistics')).data;assert.equal(global.links[0].name,'El Bello Cubano');
});


test('campaign payment choices preserve its recipient, generic greeting, and other brand links',async()=>{
  await setup();
  const donation=await call('save',brand({name:'Ayuda para Cuba',slug:'ayuda-cuba',message:'Hola, quiero apoyar a Cuba.'}));assert.equal(donation.statusCode,200);revision=donation.data.revision;
  const other=await call('save',brand({slug:'otro-negocio',message:'Hola, otra marca.'}));assert.equal(other.statusCode,200);
  const headers={host:'ayuda-cuba.elbellocubano.com','user-agent':'Mozilla/5.0'};
  const initial=await call('',null,{public:true,headers,query:{}});assert.equal(initial.statusCode,302);
  const original=new URL(initial.headers.location);assert.equal(original.searchParams.get('text'),'Hola, quiero apoyar a Cuba.');
  for(const [method,label] of [['yape','Yape'],['paypal','PayPal'],['transferencia','transferencia bancaria']]){
    const r=await call('',null,{public:true,headers,query:{metodo:method,text:'Do not forward this'}});assert.equal(r.statusCode,302);
    const u=new URL(r.headers.location);assert.equal(u.origin,original.origin);assert.equal(u.pathname,original.pathname);
    assert.equal(u.searchParams.get('text'),'Hola, quiero apoyar a Ayuda para Cuba por '+label+'. ¿Me indican cómo aportar?');
    const preview=await call('',null,{public:true,headers:{...headers,'user-agent':'facebookexternalhit/1.1'},query:{metodo:method}});assert.equal(preview.statusCode,200);assert.ok(preview.body.includes(r.headers.location));
  }
  for(const metodo of ['__proto__','arbitrary',['yape','paypal']]){
    const r=await call('',null,{public:true,headers,query:{metodo}});assert.equal(r.headers.location,initial.headers.location);
  }
  for(const query of [{slug:'ayuda-cuba',metodo:'paypal'},{slug:'otro-negocio',metodo:'paypal'}]){
    const r=await call('',null,{public:true,headers:{host:'elbellocubano.com','user-agent':'Mozilla/5.0'},query});assert.equal(new URL(r.headers.location).searchParams.get('text'),query.slug==='ayuda-cuba'?'Hola, quiero apoyar a Cuba.':'Hola, otra marca.');
  }
  const otherHost=await call('',null,{public:true,headers:{host:'otro-negocio.elbellocubano.com','user-agent':'Mozilla/5.0'},query:{metodo:'paypal'}});assert.equal(new URL(otherHost.headers.location).searchParams.get('text'),'Hola, otra marca.');
  const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../ayuda-pa-cuba.html'),'utf8');
  const urls=[...html.matchAll(/class="payment-choice" href="([^"]+)"/g)].map(m=>new URL(m[1]));
  assert.deepEqual(urls.map(u=>[u.host,u.searchParams.get('metodo')]),[['ayuda-cuba.elbellocubano.com','yape'],['ayuda-cuba.elbellocubano.com','paypal'],['ayuda-cuba.elbellocubano.com','transferencia']]);
});
