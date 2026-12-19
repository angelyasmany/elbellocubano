'use strict';
const {test,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const files=new Map();let etag=0,conflict=false;
class BlobPreconditionFailedError extends Error {}
const fake={BlobPreconditionFailedError,
  async get(path,options){assert.equal(options.access,'private');assert.equal(options.useCache,false);const f=files.get(path);if(!f)return null;return {statusCode:200,blob:{etag:f.etag,contentType:f.type},stream:new Response(f.bytes).body};},
  async put(path,body,options){assert.equal(options.access,'private');const old=files.get(path);if(conflict===true||conflict===path||options.ifMatch&&options.ifMatch!==old?.etag||!options.allowOverwrite&&old){conflict=false;throw new BlobPreconditionFailedError('Precondition failed');}const f={etag:'etag-'+(++etag),bytes:Buffer.from(body),type:options.contentType};files.set(path,f);return {pathname:path,etag:f.etag};},
  async del(path){files.delete(path);}
};
const sdkPath=require.resolve('@vercel/blob');require.cache[sdkPath]={id:sdkPath,filename:sdkPath,loaded:true,exports:fake};
const {adminHandler,publicHandler,cleanBrand,decodeLogo}=require('../server/links.cjs');
const prefix='enlaces-prueba/v1/';
let cookie='',csrf='',revision=1;
let messages=[],checks=[],nextCode=100000;
global.fetch=async(url,options)=>{
  assert.match(url,/^https:\/\/verify.twilio.com\/v2\/Services\/VA/);
  assert.equal(options.redirect,'error');
  const params=new URLSearchParams(options.body);
  if(url.endsWith('/Verifications')){
    const sid='VE'+(++nextCode).toString(16).padStart(32,'0');
    const sent={sid,to:params.get('To'),channel:params.get('Channel'),code:String(nextCode),approved:false};messages.push(sent);
    return Response.json({sid,status:'pending'});
  }
  checks.push(params.get('VerificationSid'));
  const sent=messages.find(m=>m.sid===params.get('VerificationSid'));
  if(!sent||sent.approved)return Response.json({}, {status:404});
  const valid=sent.code===params.get('Code');if(valid)sent.approved=true;
  return Response.json({sid:sent.sid,to:sent.to,status:valid?'approved':'pending'});
};
process.env.BELLO_SESSION_SECRET=crypto.randomBytes(32).toString('hex');process.env.BELLO_SETUP_TOKEN=crypto.randomBytes(32).toString('hex');
async function call(action,body,options={}){const headers={host:'test.local',origin:'https://test.local','content-type':'application/json','user-agent':'facebookexternalhit/1.1','x-csrf-token':csrf,cookie,...options.headers};const req={method:options.method||(body?'POST':'GET'),query:{action,...options.query},body,headers,socket:{remoteAddress:'192.0.2.1'}};const result={statusCode:200,headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v;},end(value){this.body=value;}};await (options.public?publicHandler:adminHandler)(req,result);try{result.data=JSON.parse(result.body);}catch{}return result;}
async function setup(){const r=await call('setup',{username:'bello',password:'una-clave-larga-de-prueba',token:process.env.BELLO_SETUP_TOKEN});assert.equal(r.statusCode,201);cookie=r.headers['set-cookie'].split(';')[0];csrf=r.data.csrf;return r;}
function brand(extra={}){return {name:'Zapatos Pepito',slug:'zapatos-pepito',phone:'+51 999 999 999',message:'Hola, quiero zapatos 👞 & tallas',active:true,revision,...extra};}
beforeEach(()=>{files.clear();etag=0;cookie='';csrf='';revision=1;conflict=false;messages=[];checks=[];delete process.env.TWILIO_ACCOUNT_SID;delete process.env.TWILIO_AUTH_TOKEN;delete process.env.TWILIO_VERIFY_SERVICE_SID;delete process.env.BELLO_RECOVERY_CHANNELS;});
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

function configureDelivery(channels='email,sms') {
  process.env.TWILIO_ACCOUNT_SID='AC'+'a'.repeat(32);
  process.env.TWILIO_AUTH_TOKEN='test-provider-credential';
  process.env.TWILIO_VERIFY_SERVICE_SID='VA'+'b'.repeat(32);
  process.env.BELLO_RECOVERY_CHANNELS=channels;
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
  assert.equal((await call('recovery-enroll-finish',{challenge:started.data.challenge,code:'999999'})).statusCode,400);
  const savedCookie=cookie;cookie='';
  assert.equal((await call('recovery-enroll-finish',{challenge:started.data.challenge,code:messages.at(-1).code})).statusCode,401);
  cookie=savedCookie;
  assert.equal((await call('recovery-enroll-finish',{challenge:started.data.challenge,code:messages.at(-1).code},{headers:{'x-csrf-token':'wrong'}})).statusCode,403);
  assert.equal((await call('recovery-enroll-finish',{challenge:started.data.challenge,code:messages.at(-1).code})).statusCode,200);
  assert.equal((await call('recovery-settings')).data.contacts.email,'bello@example.com');
});
test('email and phone can both be enrolled and either can reset the password',async()=>{
  for(const [channel,contact] of [['email','bello@example.com'],['sms','+51 999 999 999']]){
    files.clear();cookie='';csrf='';messages=[];await setup();configureDelivery();
    await enroll('email','bello@example.com');await enroll('sms','+51 999 999 999');
    const settings=(await call('recovery-settings')).data;
    assert.equal(settings.contacts.email,'bello@example.com');assert.equal(settings.contacts.sms,'+51999999999');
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
  assert.equal(checks.length,1); // enrollment only
});
test('expired, cross-purpose and exhausted challenges cannot reset credentials',async()=>{
  await setup();configureDelivery();const enrollment=await enroll();cookie='';
  assert.equal((await call('recovery-finish',{challenge:enrollment.challenge,code:messages[0].code,newPassword:'mi-nueva-clave-segura'})).statusCode,400);
  const start=await call('recovery-start',{channel:'email',contact:'bello@example.com'});
  for(let i=0;i<5;i++)assert.equal((await call('recovery-finish',{challenge:start.data.challenge,code:'999999',newPassword:'mi-nueva-clave-segura'})).statusCode,400);
  const calls=checks.length;
  assert.equal((await call('recovery-finish',{challenge:start.data.challenge,code:messages.at(-1).code,newPassword:'mi-nueva-clave-segura'})).statusCode,400);
  assert.equal(checks.length,calls);
  const expiry=await call('recovery-start',{channel:'email',contact:'bello@example.com'});
  const file=files.get(prefix+'recovery/'+expiry.data.challenge+'.json');const data=JSON.parse(file.bytes);data.expires=0;file.bytes=Buffer.from(JSON.stringify(data));
  assert.equal((await call('recovery-finish',{challenge:expiry.data.challenge,code:messages.at(-1).code,newPassword:'mi-nueva-clave-segura'})).statusCode,400);
});
test('code is tied to recipient, and conflicts do not reset the password',async()=>{
  await setup();configureDelivery();await enroll();cookie='';
  const start=await call('recovery-start',{channel:'email',contact:'bello@example.com'});
  const original=files.get(prefix+'registry.json').bytes;
  const sent=messages.at(-1);sent.to='another@example.com';
  assert.equal((await call('recovery-finish',{challenge:start.data.challenge,code:sent.code,newPassword:'mi-nueva-clave-segura'})).statusCode,400);
  assert.deepEqual(files.get(prefix+'registry.json').bytes,original);
  const retry=await call('recovery-start',{channel:'email',contact:'bello@example.com'});
  conflict=prefix+'recovery/'+retry.data.challenge+'.json';
  assert.equal((await call('recovery-finish',{challenge:retry.data.challenge,code:messages.at(-1).code,newPassword:'mi-nueva-clave-segura'})).statusCode,409);
  assert.deepEqual(files.get(prefix+'registry.json').bytes,original);
});
test('delivery request limits persist and unsupported channels stay disabled',async()=>{
  await setup();configureDelivery('email');
  assert.equal((await call('recovery-start',{channel:'sms',contact:'+51999999999'})).statusCode,503);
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
