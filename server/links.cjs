'use strict';
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);
const blob = require('@vercel/blob');
const {parsePhoneNumberFromString, getCountryCallingCode, getCountries} = require('libphonenumber-js/min');
const COUNTRIES = new Set(getCountries());
// Keep the existing private namespace so main retains the administrator and brands.
const ROOT = 'enlaces-prueba/v1/';
const COOKIE = '__Host-bello_admin';
const RESERVED = new Set(['panel','enlaces','api','index','assets','datos','promociones','robots','sitemap','admin','login','favicon','enviar-dinero','tienda-de-instrumentos','limpieza-de-tanques','masajes-profesionales']);
// Existing mail and platform DNS labels are never assigned to customer brands.
const SUBDOMAIN_RESERVED=new Set([...RESERVED,'www','mail','send','rsend','resend','smtp','imap','pop','tracking','track','autodiscover','ftp','cdn','status','ns1','ns2']);
const MAIN_DOMAIN='elbellocubano.com';
const PERSONAL_CHOICES=new Set(['wa','wasap']);
// Preserve any previously issued alias, but only the two preferred URLs
// can be chosen from now on. Both are active for every existing personal link.
const PERSONAL_ALIASES=new Set([...PERSONAL_CHOICES,'whatsapp','whasap']);
const personalNames=b=>b?.personal===true?[...new Set([...PERSONAL_CHOICES,b.personalAlias,...(Array.isArray(b.personalAliases)?b.personalAliases:[])].filter(x=>PERSONAL_ALIASES.has(x)))]:[];
const preferredAlias=b=>PERSONAL_CHOICES.has(b?.personalAlias)?b.personalAlias:'wa';
const linkNames=b=>[b.slug,...personalNames(b)];
const validSlug=s=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])$/.test(s);
const canUseSubdomain=s=>validSlug(s)&&!SUBDOMAIN_RESERVED.has(s);
function requestHost(req){return String(req.headers.host||'').toLowerCase().replace(/:[0-9]+$/,'');}
function tenantHost(req){
  const host=requestHost(req),suffix='.'+MAIN_DOMAIN;
  if(!host.endsWith(suffix))return null;
  return host.slice(0,-suffix.length);
}
const fail = (status, message) => Object.assign(new Error(message), { status });
const safeEqual = (a,b) => { const x=Buffer.from(String(a)),y=Buffer.from(String(b)); return x.length===y.length && crypto.timingSafeEqual(x,y); };
const escape = s => String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// The download response's HTTP ETag may be missing or differ from the
// storage API's conditional-write ETag. Read canonical metadata around the
// uncached download, so a concurrent overwrite cannot pair old data with a
// newer write token. Never fall back to an unconditional overwrite.
async function metadata(path,abortSignal) {
  try {
    const info=await blob.head(ROOT+path,{abortSignal});
    if(typeof info.etag!=='string'||!info.etag.trim())throw fail(503,'No se pudo comprobar la versión del almacenamiento. Inténtalo de nuevo.');
    return info.etag;
  } catch(e) {
    if(e instanceof blob.BlobNotFoundError)return null;
    throw e;
  }
}
async function download(path,abortSignal) {
  const r=await blob.get(ROOT+path,{access:'private',useCache:false,abortSignal});
  if(!r)return null;
  if(r.statusCode!==200)throw fail(503,'No se pudo leer el almacenamiento.');
  return JSON.parse(await new Response(r.stream).text());
}
async function read(path,forWrite=true,abortSignal) {
  if(!forWrite){const data=await download(path,abortSignal);return data===null?null:{data};}
  for(let i=0;i<3;i++){
    const before=await metadata(path,abortSignal);
    const data=await download(path,abortSignal);
    const after=await metadata(path,abortSignal);
    if(before===after&&((before===null)===(data===null)))
      return data===null?null:{data,etag:after};
  }
  throw fail(409,'Los datos cambiaron durante la lectura. Inténtalo de nuevo.');
}
async function write(path,data,etag,abortSignal) {
  try { return await blob.put(ROOT+path,JSON.stringify(data),{access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:!!etag,abortSignal,...(etag?{ifMatch:etag}:{})}); }
  catch(e) { if(e instanceof blob.BlobPreconditionFailedError||/already exists|already_exists/i.test(e.message)) throw fail(409,'Los datos cambiaron. Actualiza el panel y vuelve a intentarlo.'); throw e; }
}
// Analytics stay separate from the registry and never store raw IPs, URLs,
 // phone numbers, cookie identifiers or full user-agent strings.
const STATS_DAYS=90, STATS_RECENT=500, STATS_UNIQUE=2000;
const statsPath=id=>'statistics/'+crypto.createHash('sha256').update(String(id)).digest('hex')+'.json';
const limaDay=ms=>new Date(ms-5*3600000).toISOString().slice(0,10);
const dayAgo=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')-n*86400000).toISOString().slice(0,10);
const emptyStats=()=>({total:0,days:{},recent:[],uniqueDay:'',uniqueKeys:[]});
function clickMetadata(req,now){
  const h=req.headers,ua=String(h['user-agent']||'').slice(0,512);
  if(req.method!=='GET'||!ua||/bot|crawl|spider|preview|facebookexternalhit|facebot|meta-externalagent|whatsapp|slack|discord|telegram|skypeuripreview|headless|curl|wget/i.test(ua)||/prefetch|prerender/i.test(String(h.purpose||'')+' '+String(h['sec-purpose']||'')))return null;
  const country=String(h['x-vercel-ip-country']||'').toUpperCase();
  let city='';try{city=decodeURIComponent(String(h['x-vercel-ip-city']||'')).normalize('NFC').replace(/[^\p{L}\p{M} .'-]/gu,'').trim().slice(0,60);}catch{}
  const os=/android/i.test(ua)?'Android':/iPhone|iPad|iPod/i.test(ua)?'iOS':/Windows/i.test(ua)?'Windows':/Macintosh|Mac OS/i.test(ua)?'macOS':/Linux/i.test(ua)?'Linux':'Otro';
  const device=/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)?'Tablet':/Mobile|iPhone|Android/i.test(ua)?'Móvil':/Windows|Macintosh|Linux/i.test(ua)?'Computadora':'Otro';
  const browser=/Edg/i.test(ua)?'Edge':/Firefox|FxiOS/i.test(ua)?'Firefox':/Chrome|CriOS/i.test(ua)?'Chrome':/Safari/i.test(ua)?'Safari':/Opera|OPR/i.test(ua)?'Opera':'Otro';
  let host='';try{host=new URL(String(h.referer||'')).hostname.toLowerCase().replace(/\.$/,'');}catch{}
  const q=req.query||{},u=typeof q.utm_source==='string'?q.utm_source.trim().toLowerCase().slice(0,60):'';
  const known=[
    ['Facebook',['facebook.com','fb.com','fb.me','com.facebook.katana','com.facebook.lite','com.facebook.orca'],['facebook','fb','facebook.com']],
    ['Instagram',['instagram.com','instagr.am','com.instagram.android'],['instagram','ig','instagram.com']],
    ['TikTok',['tiktok.com','tiktokv.com','tiktok.net','com.zhiliaoapp.musically','com.ss.android.ugc.trill','com.ss.android.ugc.aweme'],['tiktok','tik_tok','tiktok.com']],
    ['WhatsApp',['whatsapp.com','wa.me','com.whatsapp','com.whatsapp.w4b'],['whatsapp','wasap','wa','whatsapp.com']],
    ['YouTube',['youtube.com','youtu.be','youtube-nocookie.com','com.google.android.youtube'],['youtube','yt','youtube.com']],
    ['Google',['google.com','google.com.pe','com.google.android.googlequicksearchbox'],['google','google.com']],
    ['X',['x.com','twitter.com','t.co','com.twitter.android'],['twitter','x','x.com']],
    ['El Bello Cubano',['elbellocubano.com'],['elbellocubano','el-bello-cubano','web']]
  ];
  const tagged=known.find(([name,domains,aliases])=>aliases.includes(u))?.[0];
  const referred=known.find(([name,domains])=>name==='El Bello Cubano'?(host===MAIN_DOMAIN||host==='www.'+MAIN_DOMAIN):domains.some(d=>host===d||host.endsWith('.'+d)))?.[0];
  // Native apps may send a package URL instead of a web referrer, or an app token in their browser.
  const app=/Instagram/i.test(ua)?'Instagram':/FBAN|FBAV|FB_IAB|com\.facebook\.(?:katana|lite|orca)/i.test(ua)?'Facebook':/TikTok|BytedanceWebview|musical[._]ly|Aweme|com\.zhiliaoapp\.musically|com\.ss\.android\.ugc\.trill/i.test(ua)?'TikTok':/com\.google\.android\.youtube|YouTube/i.test(ua)?'YouTube':/Twitter(?:Android| for iPhone)|com\.twitter\.android/i.test(ua)?'X':null;
  // Click identifiers can indicate a platform, but fbclid alone cannot distinguish Facebook and Instagram.
  // Store only the category, not the identifier or the raw referrer.
  const hasId=key=>typeof q[key]==='string'&&q[key].length>0;
  const marker=hasId('ttclid')?'TikTok':hasId('twclid')?'X':hasId('gclid')||hasId('wbraid')||hasId('gbraid')?'Google':hasId('fbclid')?'Meta (Facebook/Instagram)':null;
  const source=tagged||app||referred||marker||(host?'Otro sitio':'Directo / desconocido');
  return {at:new Date(now).toISOString(),country:/^[A-Z]{2}$/.test(country)&&COUNTRIES.has(country)?country:'Desconocido',city:city||'Desconocida',device,os,browser,source};
}
function countBy(map,key){map[key]=(map[key]||0)+1;}
async function recordClick(req,brand){
  const now=Date.now(),event=clickMetadata(req,now);if(!event)return;
  const path=statsPath(brand.id),day=limaDay(now),cutoff=dayAgo(day,STATS_DAYS-1);
  // A bounded deadline prevents storage outages from blocking the redirect.
  const signal=AbortSignal.timeout(2500);
  for(let attempt=0;attempt<3&&!signal.aborted;attempt++){
    try{
      let old=await read(path,true,signal);
      if(!old){
        // Create only an empty sentinel; a deleted brand cannot gain new click data.
        const created=await write(path,emptyStats(),undefined,signal);
        old={data:emptyStats(),etag:created.etag};
        if(!old.etag)continue;
      }
      // Validate after obtaining the analytics ETag. Purge removes the blob,
      // so any in-flight conditional write using the old ETag cannot recreate it.
      const registry=await read('registry.json',false,signal);
      const current=registry?.data.brands.find(b=>b.id===brand.id);
      if(!current||current.purgingAt){
        await blob.del(ROOT+path,{ifMatch:old.etag,abortSignal:signal}).catch(()=>{});
        return;
      }
      if(current.deletedAt||!current.active)return;
      const d=old.data;
      d.total++;for(const k of Object.keys(d.days))if(k<cutoff)delete d.days[k];
      const bucket=d.days[day]??={clicks:0,unique:0,countries:{},devices:{},sources:{}};
      bucket.clicks++;countBy(bucket.countries,event.country);countBy(bucket.devices,event.device);countBy(bucket.sources,event.source);
      if(d.uniqueDay!==day){d.uniqueDay=day;d.uniqueKeys=[];}
      const ip=String(req.headers['x-forwarded-for']||'').split(',')[0].trim().slice(0,64);
      if(ip&&d.uniqueKeys.length<STATS_UNIQUE){
        const key=sign('stats:'+brand.id+':'+day+':'+ip+':'+String(req.headers['user-agent']||'').slice(0,512)).slice(0,22);
        if(!d.uniqueKeys.includes(key)){d.uniqueKeys.push(key);bucket.unique++;}
      }
      d.recent=[event,...d.recent.filter(x=>limaDay(Date.parse(x.at))>=cutoff)].slice(0,STATS_RECENT);
      await write(path,d,old.etag,signal);return;
    }catch(e){if(e.status!==409)throw e;}
  }
}
async function readStatistics(brand,period,today=limaDay(Date.now())){
  const d=(await read(statsPath(brand.id),false))?.data||emptyStats(),cutoff=dayAgo(today,period-1);
  const countries={},devices={},sources={},daily=[];
  for(let i=period-1;i>=0;i--){
    const day=dayAgo(today,i),b=d.days[day];daily.push({day,clicks:b?.clicks||0});
    for(const [target,counts] of [[countries,b?.countries],[devices,b?.devices],[sources,b?.sources]])for(const [k,v] of Object.entries(counts||{}))target[k]=(target[k]||0)+v;
  }
  const ranked=m=>Object.entries(m).map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count);
  return {total:d.total,today:d.days[today]?.clicks||0,uniqueToday:d.days[today]?.unique||0,uniqueCapped:d.uniqueDay===today&&d.uniqueKeys.length>=STATS_UNIQUE,period,clicks:daily.reduce((sum,x)=>sum+x.clicks,0),daily,countries:ranked(countries),devices:ranked(devices),sources:ranked(sources),recent:d.recent.filter(x=>limaDay(Date.parse(x.at))>=cutoff),retentionDays:STATS_DAYS,recentLimit:STATS_RECENT};
}
// Read the individual histories; never create a second copy of click records.
async function readGlobalStatistics(state,period){
  const today=limaDay(Date.now()), brands=state.data.brands.filter(b=>!b.deletedAt&&!b.purgingAt);
  const reports=[];
  for(let i=0;i<brands.length;i+=8){
    reports.push(...await Promise.all(brands.slice(i,i+8).map(async b=>({brand:b,report:await readStatistics(b,period,today)}))));
  }
  // A deletion during this request must not leak a removed link's history.
  const current=await read('registry.json',false);
  if(!current||current.data.revision!==state.data.revision)throw fail(409,'Los enlaces cambiaron. Actualiza las estadísticas.');
  const daily=Array.from({length:period},(_,i)=>({day:dayAgo(today,period-1-i),clicks:0}));
  const groups={countries:new Map(),devices:new Map(),sources:new Map()},links=[],recent=[];
  let total=0,todayClicks=0,clicks=0;
  for(const {brand:b,report:r} of reports){
    const name=b.personal?'El Bello Cubano':b.name;
    total+=r.total;todayClicks+=r.today;clicks+=r.clicks;
    for(let i=0;i<period;i++)daily[i].clicks+=r.daily[i].clicks;
    for(const key of Object.keys(groups))for(const {name,count} of r[key])groups[key].set(name,(groups[key].get(name)||0)+count);
    links.push({id:b.id,name,clicks:r.clicks,today:r.today,total:r.total,active:!!b.active});
    for(const event of r.recent)recent.push({...event,brand:name});
  }
  const ranked=m=>Array.from(m,([name,count])=>({name,count})).sort((a,b)=>b.count-a.count);
  links.sort((a,b)=>b.clicks-a.clicks||a.name.localeCompare(b.name,'es'));
  recent.sort((a,b)=>b.at.localeCompare(a.at));
  return {total,today:todayClicks,clicks,period,linkCount:links.length,daily,links,
    countries:ranked(groups.countries),devices:ranked(groups.devices),sources:ranked(groups.sources),
    recent:recent.slice(0,STATS_RECENT),retentionDays:STATS_DAYS,recentLimit:STATS_RECENT};
}
function headers(res) {
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  res.setHeader('Referrer-Policy','no-referrer');
}
function json(res,status,data) { res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(data)); }
function secret() { const s=process.env.BELLO_SESSION_SECRET; if(!s||s.length<32) throw fail(503,'El acceso de administrador aún no está configurado.');return s; }
function sign(value) { return crypto.createHmac('sha256',secret()).update(value).digest('base64url'); }
function session(req,state) {
  const raw=String(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
  if(!raw||!state?.data.admin) return null;
  const [payload,sig,...rest]=raw.split('.');
  if(rest.length||!sig||!safeEqual(sign(payload),sig)) return null;
  try {const s=JSON.parse(Buffer.from(payload,'base64url').toString());return s.exp>Date.now()&&s.version===state.data.admin.version?s:null;}catch{return null;}
}
function setSession(res,admin) {
  const s={exp:Date.now()+8*60*60*1000,version:admin.version,csrf:crypto.randomBytes(24).toString('base64url')};
  const payload=Buffer.from(JSON.stringify(s)).toString('base64url');
  res.setHeader('Set-Cookie',`${COOKIE}=${payload}.${sign(payload)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800`);return s;
}
function sameOrigin(req) {
  try {if(new URL(req.headers.origin).host!==req.headers.host) throw new Error();}catch{throw fail(403,'Abre el panel desde su dirección original y vuelve a intentarlo.');}
  if(!String(req.headers['content-type']||'').startsWith('application/json')) throw fail(415,'Se requiere JSON.');
}
async function body(req) {
  if(req.body && typeof req.body==='object') {if(Buffer.byteLength(JSON.stringify(req.body))>400000) throw fail(413,'La imagen es demasiado grande.');return req.body;}
  if(typeof req.body==='string') {if(Buffer.byteLength(req.body)>400000)throw fail(413,'La imagen es demasiado grande.');try{return JSON.parse(req.body);}catch{throw fail(400,'Datos no válidos.');}}
  let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>400000)throw fail(413,'La imagen es demasiado grande.');}try{return JSON.parse(raw);}catch{throw fail(400,'Datos no válidos.');}
}
async function throttle(req, scope='', limit=10, windowMs=15*60*1000, global=false) {
  const ip=String(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0].trim();
  const key='attempts/'+sign(scope ? scope+':'+(global?'account':ip) : ip)+'.json';
  for(let i=0;i<3;i++) {
    const old=await read(key);const now=Date.now();const d=old?.data.until>now?old.data:{count:0,until:now+windowMs};
    if(d.count>=limit) throw fail(429,'Demasiados intentos. Espera unos minutos antes de volver a intentarlo.');
    try{await write(key,{count:d.count+1,until:d.until},old?.etag);return;}catch(e){if(e.status!==409)throw e;}
  }throw fail(429,'Espera un momento y vuelve a intentarlo.');
}
const recovery = require('./recovery.cjs')({read,write,sign,safeEqual,fail,throttle});
function cleanBrand(input,old) {
  if(input.personal===true&&old&&old.personal!==true)throw fail(400,'No se puede convertir una marca existente en tu WhatsApp personal.');
  const personal=old?.personal===true||(!old&&input.personal===true);
  const name=personal?'El Bello Cubano':String(input.name||'').trim();const slug=personal?'wa':String(input.slug||'').trim();
  if(!personal&&!old&&PERSONAL_CHOICES.has(slug))throw fail(400,'Esa dirección está reservada para Mi WhatsApp.');
  const personalAlias=personal?(input.personalAlias??preferredAlias(old)):null;
  if(personal&&!PERSONAL_CHOICES.has(personalAlias))throw fail(400,'Elige una dirección válida para Mi WhatsApp.');
  const contactType=input.contactType??'phone';const message=String(input.message||'').trim();
  if(!['phone','username'].includes(contactType))throw fail(400,'Elige un tipo de contacto válido.');
  if(name.length<2||name.length>80)throw fail(400,'El nombre debe tener entre 2 y 80 caracteres.');
  if(!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])$/.test(slug)||RESERVED.has(slug)||(!old&&SUBDOMAIN_RESERVED.has(slug)))throw fail(400,'Elige una ruta de 2 a 63 letras minúsculas, números o guiones. Esa ruta puede estar reservada.');
  if(old&&slug!==old.slug)throw fail(400,'La ruta es permanente. Puedes cambiar los demás datos.');
  if(message.length>1500)throw fail(400,'El mensaje puede tener hasta 1500 caracteres.');
  if(typeof input.active!=='boolean')throw fail(400,'El estado no es válido.');
  let phone=null,country=null,whatsappUsername=null;
  if(contactType==='username'){
    whatsappUsername=String(input.whatsappUsername||'').trim().replace(/^@/,'').toLowerCase();
    if(!/^[a-z0-9_.]{3,35}$/.test(whatsappUsername)||/^\d+$/.test(whatsappUsername))throw fail(400,'Escribe un nombre de usuario de WhatsApp válido: 3 a 35 letras, números, puntos o guiones bajos, no solo números.');
  }else{
    phone=String(input.phone||'').replace(/[\s()+-]/g,'');
    if(!/^[1-9]\d{7,14}$/.test(phone))throw fail(400,'Incluye el código de país y un número válido, sin el cero inicial.');
    country=input.country||(phone===old?.phone?old?.country:null)||parsePhoneNumberFromString('+'+phone)?.country||null;
    if(country&&(!COUNTRIES.has(country)||!phone.startsWith(getCountryCallingCode(country))))throw fail(400,'El código de país no coincide con el teléfono.');
  }
  return {id:old?.id||crypto.randomUUID(),name,slug,...(personal?{personal:true,personalAlias,personalAliases:[...new Set([...personalNames(old),...PERSONAL_CHOICES,personalAlias])]}:{}),contactType,phone,country,whatsappUsername,message,active:input.active,logoPath:old?.logoPath||null,createdAt:old?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
}
function decodeLogo(value) {
  if(typeof value!=='string')throw fail(400,'La imagen no es válida.');
  const m=value.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if(!m)throw fail(400,'Usa una imagen PNG, JPG o WebP.');
  const bytes=Buffer.from(m[2],'base64');
  if(bytes.length>250000||bytes.length<12)throw fail(400,'La imagen debe ocupar menos de 250 KB.');
  const valid=m[1]==='png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):m[1]==='jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
  if(!valid)throw fail(400,'El contenido de la imagen no coincide con su formato.');
  return {bytes,type:'image/'+m[1],extension:m[1]};
}
function publicBrand(b) {const {logoPath,...safe}=b;return {...safe,...(b.personal?{personalAlias:preferredAlias(b)}:{}),contactType:b.contactType==='username'?'username':'phone',country:b.contactType==='username'?null:(b.country||parsePhoneNumberFromString('+'+b.phone)?.country||null),hasLogo:!!logoPath,subdomainAvailable:canUseSubdomain(b.slug)};}
async function serveLogo(res,b) {
  if(!b?.logoPath)throw fail(404,'No hay imagen disponible.');
  const r=await blob.get(b.logoPath,{access:'private',useCache:false});if(!r||r.statusCode!==200)throw fail(404,'Imagen no disponible.');
  res.setHeader('Content-Type',r.blob.contentType);res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");res.statusCode=200;res.end(Buffer.from(await new Response(r.stream).arrayBuffer()));
}
async function serveShareImage(req,res,b) {
  if(!b.logoPath)throw fail(404,'No hay imagen disponible.');
  const r=await blob.get(b.logoPath,{access:'private',useCache:false});
  if(!r||r.statusCode!==200)throw fail(404,'Imagen no disponible.');
  const source=Buffer.from(await new Response(r.stream).arrayBuffer());
  // Keep the complete uploaded artwork, with no cropping, in a social-card JPEG.
  const jpeg=await require('sharp')(source,{limitInputPixels:20000000})
    .rotate().resize(1200,630,{fit:'contain',background:'#ffffff'})
    .flatten({background:'#ffffff'}).jpeg({quality:88}).toBuffer();
  res.setHeader('Content-Type','image/jpeg');
  res.setHeader('Content-Length',String(jpeg.length));
  res.statusCode=200;res.end(req.method==='HEAD'?undefined:jpeg);
}
async function adminHandler(req,res) {
  headers(res);
  try {
    const donationPublic=req.method==='GET' && requestHost(req)==='ayuda-pa-cuba.elbellocubano.com' && String(req.query?.action||'')==='donation-total';
    if(tenantHost(req)!==null&&!donationPublic)throw fail(404,'Operación no disponible.');
    secret();const state=await read('registry.json',req.method==='POST');const s=session(req,state);const action=String(req.query?.action||'status');
    if(req.method==='GET') {
      if(action==='donation-total'){const saved=await read('ayuda-cuba-total.json',false);const cents=saved?.data?.cents??0;if(!Number.isSafeInteger(cents)||cents<0)throw fail(503,'El total no está disponible.');return json(res,200,{meta:1000,recaudado:cents/100});}
      if(action==='status')return json(res,200,{configured:!!state?.data.admin,authenticated:!!s,recoveryChannels:recovery.status().channels,...(s?{username:state.data.admin.username,csrf:s.csrf,role:'owner'}:{})});
      if(action==='jobs-public'){
        const saved=await read('trabajos.json',false);
        const items=(saved?.data?.items||[]).filter(item=>item?.id&&item?.title&&item?.description&&(item?.photoPaths?.length||item?.photoPath)).map(item=>{
          const photoPaths=Array.isArray(item.photoPaths)&&item.photoPaths.length?item.photoPaths:[item.photoPath];
          const photoUrls=photoPaths.map((_,index)=>'https://elbellocubano.com/api/enlaces?action=job-photo&id='+encodeURIComponent(item.id)+'&index='+index);
          return {id:item.id,title:item.title,description:item.description,pay:item.pay||'',city:item.city||'',whatsappUrl:item.phone?'https://wa.me/'+encodeURIComponent(item.phone):'',photoUrl:photoUrls[0],photoUrls};
        });
        res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Methods','GET, HEAD');return json(res,200,{items});
      }
      if(action==='job-photo'){
        const saved=await read('trabajos.json',false),item=(saved?.data?.items||[]).find(row=>row.id===String(req.query.id||''));
        const photoPaths=Array.isArray(item?.photoPaths)&&item.photoPaths.length?item.photoPaths:(item?.photoPath?[item.photoPath]:[]);
        const index=Number(req.query.index||0);if(!Number.isInteger(index)||index<0||index>=photoPaths.length)throw fail(404,'Imagen no disponible.');
        const path=photoPaths[index];if(!path?.startsWith(ROOT+'job-photos/')||path.includes('..'))throw fail(404,'Imagen no disponible.');
        const photo=await blob.get(path,{access:'private',useCache:false});if(!photo||photo.statusCode!==200)throw fail(404,'Imagen no disponible.');
        res.setHeader('Content-Type',photo.blob.contentType);res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");res.statusCode=200;return res.end(Buffer.from(await new Response(photo.stream).arrayBuffer()));
      }
      if(!s)throw fail(401,'Inicia sesión para continuar.');
      if(action==='recovery-settings')return json(res,200,recovery.status(state.data.admin));
      if(action==='jobs'){const saved=await read('trabajos.json',false);const items=(saved?.data?.items||[]).map(item=>{const photoPaths=Array.isArray(item.photoPaths)&&item.photoPaths.length?item.photoPaths:(item.photoPath?[item.photoPath]:[]);const photoUrls=photoPaths.map((_,index)=>'/api/enlaces?action=job-photo&id='+encodeURIComponent(item.id)+'&index='+index);return {id:item.id,title:item.title,description:item.description,pay:item.pay||'',city:item.city||'',phone:item.phone||'',photoUrl:photoUrls[0]||'',photoUrls,createdAt:item.createdAt};});return json(res,200,{items});}
      if(action==='brands')return json(res,200,{revision:state.data.revision,brands:state.data.brands.filter(b=>!b.deletedAt).map(publicBrand),trash:state.data.brands.filter(b=>b.deletedAt).map(publicBrand)});
      if(action==='global-statistics'){
        const period=Number(req.query.period||1);if(![1,7,30,90].includes(period))throw fail(400,'Período no válido.');
        return json(res,200,await readGlobalStatistics(state,period));
      }
      if(action==='statistics'){
        const b=state.data.brands.find(x=>x.id===String(req.query.id||'')&&!x.deletedAt);
        if(!b)throw fail(404,'No se encontró el enlace.');
        const period=Number(req.query.period||1);if(![1,7,30,90].includes(period))throw fail(400,'Período no válido.');
        return json(res,200,await readStatistics(b,period));
      }
      if(action==='logo')return await serveLogo(res,state.data.brands.find(b=>b.slug===req.query.slug));
      throw fail(404,'Operación no disponible.');
    }
    if(req.method!=='POST'){res.setHeader('Allow','GET, POST');throw fail(405,'Método no permitido.');}
    sameOrigin(req);const input=await body(req);
    if(action==='recovery-start')return json(res,200,await recovery.start(req,input,state,'reset'));
    if(action==='recovery-resend')return json(res,200,await recovery.resend(req,input,state,'reset'));
    if(action==='recovery-finish')return json(res,200,await recovery.finish(req,input,state,'reset'));
    if(action==='setup') {
      if(state?.data.admin)throw fail(409,'El administrador ya está creado. Inicia sesión.');
      const token=process.env.BELLO_SETUP_TOKEN;
      if(!token||!safeEqual(token,input.token||''))throw fail(403,'Necesitas el enlace privado de configuración inicial.');
      const username=String(input.username||'').trim();const password=String(input.password||'');
      if(!/^[a-zA-Z0-9_.-]{3,40}$/.test(username)||password.length<12||password.length>128)throw fail(400,'Usa un usuario de 3 a 40 caracteres y una contraseña de 12 a 128 caracteres.');
      const salt=crypto.randomBytes(24).toString('hex');const hash=(await scrypt(password,salt,64)).toString('hex');
      const admin={username,salt,hash,version:crypto.randomUUID()};await write('registry.json',{version:1,revision:1,admin,brands:[]});const created=setSession(res,admin);return json(res,201,{username,csrf:created.csrf,role:'owner'});
    }
    if(action==='login') {
      if(!state?.data.admin)throw fail(409,'Primero configura tu cuenta con el enlace privado.');
      await throttle(req);const a=state.data.admin;const pass=String(input.password||'');if(pass.length>128)throw fail(401,'Usuario o contraseña incorrectos.');
      const hash=(await scrypt(pass,a.salt,64)).toString('hex');if(!safeEqual(a.username,String(input.username||''))||!safeEqual(hash,a.hash))throw fail(401,'Usuario o contraseña incorrectos.');
      const logged=setSession(res,a);return json(res,200,{username:a.username,csrf:logged.csrf,role:'owner'});
    }
    if(!s)throw fail(401,'Inicia sesión para continuar.');
    if(!safeEqual(s.csrf,req.headers['x-csrf-token']||''))throw fail(403,'Tu sesión cambió. Actualiza el panel.');
    if(action==='job-create'){
      const title=String(input.title||'').trim(),description=String(input.description||'').trim(),pay=String(input.pay||'').trim(),city=String(input.city||'').trim(),phoneDigits=String(input.phone||'').replace(/\D/g,'');
      if(title.length<2||title.length>100||description.length<5||description.length>1200||pay.length<1||pay.length>80||city.length<2||city.length>80||phoneDigits.length<8||phoneDigits.length>15)throw fail(400,'Completa el título, la descripción, el pago y la ciudad, e ingresa un WhatsApp válido.');
      if(!Array.isArray(input.photos)||input.photos.length<1||input.photos.length>5)throw fail(400,'Selecciona entre 1 y 5 imágenes.');
      const photos=input.photos.map(decodeLogo);const id=crypto.randomUUID(),photoPaths=photos.map((photo,index)=>ROOT+'job-photos/'+id+'-'+index+'.'+photo.extension);
      const uploaded=[];
      try{
        for(let index=0;index<photos.length;index++){const photo=photos[index];await blob.put(photoPaths[index],photo.bytes,{access:'private',contentType:photo.type,addRandomSuffix:false});uploaded.push(photoPaths[index]);}
        const old=await read('trabajos.json');const items=old?.data?.items||[];const next={version:1,items:[{id,title,description,pay,city,phone:phoneDigits,photoPaths,createdAt:new Date().toISOString()},...items]};await write('trabajos.json',next,old?.etag);return json(res,201,{ok:true,id});
      }catch(err){for(const path of uploaded)try{await blob.del(path);}catch{}throw err;}
    }
    if(action==='job-update'){
      const id=String(input.id||'');if(!id)throw fail(400,'No se encontró el trabajo.');
      const title=String(input.title||'').trim(),description=String(input.description||'').trim(),pay=String(input.pay||'').trim(),city=String(input.city||'').trim(),phoneDigits=String(input.phone||'').replace(/\D/g,'');
      if(title.length<2||title.length>100||description.length<5||description.length>1200||pay.length<1||pay.length>80||city.length<2||city.length>80||phoneDigits.length<8||phoneDigits.length>15)throw fail(400,'Completa el título, la descripción, el pago y la ciudad, e ingresa un WhatsApp válido.');
      const old=await read('trabajos.json');const items=old?.data?.items||[];const item=items.find(row=>row.id===id);if(!item)throw fail(404,'El trabajo ya no está disponible.');
      let photoPaths=Array.isArray(item.photoPaths)&&item.photoPaths.length?item.photoPaths:(item.photoPath?[item.photoPath]:[]),uploaded=[];
      if(input.photos!==undefined){
        if(!Array.isArray(input.photos)||input.photos.length<1||input.photos.length>5)throw fail(400,'Selecciona entre 1 y 5 imágenes.');
        const photos=input.photos.map(decodeLogo),stamp=Date.now();photoPaths=photos.map((photo,index)=>ROOT+'job-photos/'+id+'-edit-'+stamp+'-'+index+'.'+photo.extension);
        try{for(let index=0;index<photos.length;index++){const photo=photos[index];await blob.put(photoPaths[index],photo.bytes,{access:'private',contentType:photo.type,addRandomSuffix:false});uploaded.push(photoPaths[index]);}}
        catch(err){for(const path of uploaded)try{await blob.del(path);}catch{}throw err;}
      }
      const updated={...item,title,description,pay,city,phone:phoneDigits,photoPaths,updatedAt:new Date().toISOString()};delete updated.photoPath;
      try{await write('trabajos.json',{version:1,items:items.map(row=>row.id===id?updated:row)},old?.etag);}
      catch(err){for(const path of uploaded)try{await blob.del(path);}catch{}throw err;}
      if(uploaded.length){const oldPaths=Array.isArray(item.photoPaths)?item.photoPaths:(item.photoPath?[item.photoPath]:[]);for(const path of oldPaths)if(path?.startsWith(ROOT+'job-photos/')&&!path.includes('..'))try{await blob.del(path);}catch{}}
      return json(res,200,{ok:true,id});
    }
    if(action==='job-delete'){
      const id=String(input.id||'');if(!id)throw fail(400,'No se encontró el trabajo.');
      const old=await read('trabajos.json');const items=old?.data?.items||[];const item=items.find(row=>row.id===id);if(!item)throw fail(404,'El trabajo ya no está disponible.');
      const next=items.filter(row=>row.id!==id);await write('trabajos.json',{version:1,items:next},old?.etag);
      const paths=Array.isArray(item.photoPaths)?item.photoPaths:(item.photoPath?[item.photoPath]:[]);
      for(const path of paths)if(path?.startsWith(ROOT+'job-photos/')&&!path.includes('..'))try{await blob.del(path);}catch{}
      return json(res,200,{ok:true});
    }
    if(action==='donation-correct'){
      const cents=input.cents,expected=input.expectedCents;
      if(!Number.isSafeInteger(cents)||cents<0||cents>100000000||!Number.isSafeInteger(expected)||expected<0)throw fail(400,'Escribe un total válido.');
      const old=await read('ayuda-cuba-total.json');const previous=old?.data?.cents??0;
      if(!Number.isSafeInteger(previous)||previous<0)throw fail(503,'El total no está disponible.');
      if(previous!==expected)throw fail(409,'El total cambió. Actualiza antes de corregirlo.');
      await write('ayuda-cuba-total.json',{cents,updatedAt:new Date().toISOString()},old?.etag);return json(res,200,{recaudado:cents/100});
    }
    if(action==='donation-add'){
      const cents=Number(input.cents);if(!Number.isSafeInteger(cents)||cents<=0||cents>100000000)throw fail(400,'Escribe un aporte válido mayor que cero.');
      const old=await read('ayuda-cuba-total.json');const previous=old?.data?.cents??0;if(!Number.isSafeInteger(previous)||previous<0||!Number.isSafeInteger(previous+cents))throw fail(503,'El total no está disponible.');
      const updated={cents:previous+cents,updatedAt:new Date().toISOString()};await write('ayuda-cuba-total.json',updated,old?.etag);return json(res,200,{recaudado:updated.cents/100});
    }
    if(action==='recovery-enroll-start')return json(res,200,await recovery.start(req,input,state,'enroll'));
    if(action==='recovery-enroll-resend')return json(res,200,await recovery.resend(req,input,state,'enroll'));
    if(action==='recovery-enroll-finish')return json(res,200,await recovery.finish(req,input,state,'enroll'));
    if(action==='logout'){res.setHeader('Set-Cookie',`${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`);return json(res,200,{ok:true});}
    if(!['save','trash','restore','purge','pause','activate'].includes(action))throw fail(404,'Operación no disponible.');
    if(input.revision!==state.data.revision)throw fail(409,'Los datos cambiaron. Actualiza antes de guardar.');
    const old=input.id?state.data.brands.find(b=>b.id===input.id):null;
    if(input.id&&!old)throw fail(404,'La marca ya no está disponible.');
    if(old?.personal===true&&['trash','purge'].includes(action))throw fail(403,'Mi WhatsApp no se puede eliminar. Puedes pausarlo.');
    if(action==='purge'){
      if(!old)throw fail(404,'No se encontró la marca.');
      if(!old.deletedAt)throw fail(409,'Mueve primero la marca a la papelera.');
      if(input.confirm!==true)throw fail(400,'Confirma la eliminación definitiva.');
      if(old.logoPath&&(!old.logoPath.startsWith(ROOT+'logos/')||old.logoPath.includes('..')||
          state.data.brands.some(b=>b.id!==old.id&&b.logoPath===old.logoPath)))
        throw fail(409,'No se puede eliminar la imagen de forma segura.');
      // Keep a durable pending record until the image is gone. Never restore
      // a brand whose image may already have been deleted.
      if(!old.purgingAt){
        await write('registry.json',{...state.data,revision:state.data.revision+1,
          brands:state.data.brands.map(b=>b.id===old.id?{...b,purgingAt:new Date().toISOString()}:b)},state.etag);
      }
      if(old.logoPath){
        try{await blob.del(old.logoPath);}catch{
          // A previous attempt may have deleted the image before the registry
          // update failed. Only continue if it is confirmed absent.
          const remaining=await blob.get(old.logoPath,{access:'private',useCache:false});
          if(remaining)throw fail(503,'No se pudo borrar la imagen. La eliminación quedó pendiente; vuelve a intentarlo.');
        }
      }
      const analytics=statsPath(old.id);
      try{await blob.del(ROOT+analytics);}catch{
        if(await read(analytics,false))throw fail(503,'No se pudo borrar el historial. La eliminación quedó pendiente; vuelve a intentarlo.');
      }
      // Reload to preserve other brands and any concurrent account changes.
      const latest=await read('registry.json');
      const pending=latest?.data.brands.find(b=>b.id===old.id);
      if(!pending)return json(res,200,{ok:true,revision:latest.data.revision});
      if(!pending.deletedAt||!pending.purgingAt||pending.logoPath!==old.logoPath)
        throw fail(409,'Los datos cambiaron. Actualiza y vuelve a intentarlo.');
      await write('registry.json',{...latest.data,revision:latest.data.revision+1,
        brands:latest.data.brands.filter(b=>b.id!==old.id)},latest.etag);
      return json(res,200,{ok:true,revision:latest.data.revision+1});
    }
    if(action!=='save'){
      if(!old)throw fail(404,'No se encontró la marca.');
      if(old.purgingAt)throw fail(409,'La eliminación definitiva está pendiente. Complétala desde la papelera.');
      if(action==='restore'&&!old.deletedAt)throw fail(409,'La marca ya está fuera de la papelera.');
      if(action!=='restore'&&old.deletedAt)throw fail(409,'Restaura primero la marca desde la papelera.');
      const updated={...old,updatedAt:new Date().toISOString()};
      if(action==='trash'){updated.deletedAt=updated.updatedAt;updated.active=false;}
      if(action==='restore'){delete updated.deletedAt;updated.active=false;}
      if(action==='pause')updated.active=false;
      if(action==='activate')updated.active=true;
      await write('registry.json',{...state.data,brands:state.data.brands.map(b=>b.id===old.id?updated:b),revision:state.data.revision+1},state.etag);
      return json(res,200,{brand:publicBrand(updated),revision:state.data.revision+1});
    }
    if(old?.deletedAt)throw fail(409,'Restaura primero la marca desde la papelera.');
    const b=cleanBrand(input,old);
    // A legacy ordinary brand always owns its exact slug (even in trash).
    // Do not overwrite it or block its own edits; selecting that name is rejected.
    const duplicate=state.data.brands.find(x=>x.id!==b.id&&(
      b.personal ? x.slug===b.slug||x.slug===b.personalAlias
      : old ? x.slug===b.slug
      : linkNames(x).includes(b.slug)
    ));
    if(duplicate)throw Object.assign(fail(409,duplicate.deletedAt?'Ese enlace está en la papelera. Restáuralo o elimínalo definitivamente para volver a usar ese nombre.':'Ese enlace ya está creado. Elige otro nombre.'),{code:duplicate.deletedAt?'SLUG_IN_TRASH':'SLUG_EXISTS'});
    if(!old&&state.data.brands.filter(b=>!b.deletedAt).length>=100)throw fail(400,'El panel admite hasta 100 marcas fuera de la papelera.');
    if(input.logoData===null)b.logoPath=null;
    else if(input.logoData!==undefined){const img=decodeLogo(input.logoData);const uploaded=await blob.put(ROOT+'logos/'+crypto.randomUUID()+'.'+img.extension,img.bytes,{access:'private',contentType:img.type,addRandomSuffix:false});b.logoPath=uploaded.pathname;}
    const brands=old?state.data.brands.map(x=>x.id===b.id?b:x):[b,...state.data.brands];
    try{await write('registry.json',{...state.data,brands,revision:state.data.revision+1},state.etag);}catch(e){if(b.logoPath&&b.logoPath!==old?.logoPath)await blob.del(b.logoPath).catch(()=>{});throw e;}
    if(old?.logoPath&&old.logoPath!==b.logoPath)await blob.del(old.logoPath).catch(()=>{});
    return json(res,200,{brand:publicBrand(b),revision:state.data.revision+1});
  } catch(e){if(!e.status)console.error('Enlaces: operación no disponible',e.name);return json(res,e.status||503,{error:e.status?e.message:'No se pudo acceder al almacenamiento. Inténtalo de nuevo.',...(['SLUG_IN_TRASH','SLUG_EXISTS'].includes(e.code)?{code:e.code}:{})});}
}
async function publicHandler(req,res) {
  headers(res);
  try {
    if(!['GET','HEAD'].includes(req.method)){res.setHeader('Allow','GET, HEAD');throw fail(405,'Método no permitido.');}
    const tenant=tenantHost(req);
    // Resolve tenant from the actual hostname, never a caller-selected query value.
    if(tenant!==null&&(!canUseSubdomain(tenant)||req.query?.subdomainPath!==undefined))throw fail(404,'Enlace no disponible.');
    const slug=tenant??String(req.query?.slug||'');if(!validSlug(slug))throw fail(404,'Enlace no disponible.');
    const state=await read('registry.json',false);const b=state?.data.brands.find(x=>x.slug===slug)??state?.data.brands.find(x=>personalNames(x).includes(slug));
    if(!b||!b.active||b.deletedAt)throw fail(404,'Este enlace no está disponible en este momento.');
    if(req.query.asset==='logo')return req.method==='HEAD'?res.end():await serveLogo(res,b);
    if(req.query.asset==='share')return await serveShareImage(req,res,b);
    const recipient=b.contactType==='username'?b.whatsappUsername:b.phone;
    // Only the personal WhatsApp alias used by the backpack shop accepts a product selection.
    // Fixed messages prevent changes to the configured text of other links.
    const backpackProducts={cu:'una mochila cubana',pe:'una mochila de Perú',ve:'una mochila de Venezuela',us:'una mochila de Estados Unidos',co:'una mochila de Colombia',es:'una mochila de España',custom:'una mochila personalizada'};
    const backpack=typeof req.query?.mochila==='string'?req.query.mochila:'';
    // Donation choices use a fixed message only on the campaign's WhatsApp subdomain.
    const donationMethods={yape:'Yape',paypal:'PayPal',transferencia:'transferencia bancaria'};
    const donationMethod=typeof req.query?.metodo==='string'?req.query.metodo:'';
    const message=tenant==='ayuda-cuba'&&b.slug==='ayuda-cuba'&&Object.hasOwn(donationMethods,donationMethod)
      ? 'Hola, quiero apoyar a Ayuda para Cuba por '+donationMethods[donationMethod]+'. ¿Me indican cómo aportar?'
      : tenant==='wa'&&b.personal===true&&Object.hasOwn(backpackProducts,backpack)
      ? 'Estoy interesado en '+backpackProducts[backpack]+'. ¿Cuál es el precio?'
      : b.message;
    const target='https://wa.me/'+encodeURIComponent(recipient)+(message?'?text='+encodeURIComponent(message):'');
    // Preview services need metadata; visitors go straight to WhatsApp without rendering HTML.
    res.setHeader('Vary','User-Agent');
    const preview=/facebookexternalhit|Facebot|meta-externalagent|WhatsApp|Twitterbot|LinkedInBot|Slackbot|Discordbot|TelegramBot|SkypeUriPreview/i.test(req.headers['user-agent']||'');
    if(!preview){try{await recordClick(req,b);}catch{console.warn('Enlaces: registro de clic no disponible');}res.statusCode=302;res.setHeader('Location',target);return res.end();}
    const nonce=crypto.randomBytes(18).toString('base64');
    const origin=tenant!==null||process.env.VERCEL_ENV==='production'?'https://elbellocubano.com':'https://'+req.headers.host;
    const canonical=(tenant!==null||process.env.VERCEL_ENV==='production')&&canUseSubdomain(slug)?'https://'+slug+'.'+MAIN_DOMAIN+'/':origin+'/'+slug;
    const logo=origin+'/api/link?slug='+encodeURIComponent(slug)+'&asset=logo';
    const share=origin+'/api/link?slug='+encodeURIComponent(slug)+'&asset=share&v='+encodeURIComponent(b.updatedAt||b.createdAt);
    const social=`<link rel="canonical" href="${escape(canonical)}"><meta name="description" content="Escríbenos por WhatsApp"><meta property="og:url" content="${escape(canonical)}"><meta property="og:type" content="website"><meta property="og:locale" content="es_PE"><meta name="twitter:card" content="${b.logoPath?'summary_large_image':'summary'}"><meta name="twitter:title" content="${escape(b.name)}">`+(b.logoPath?`<meta property="og:image" content="${escape(share)}"><meta property="og:image:secure_url" content="${escape(share)}"><meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Imagen de ${escape(b.name)}"><meta name="twitter:image" content="${escape(share)}">`:'');
    res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Content-Security-Policy',`default-src 'none'; img-src 'self' https://elbellocubano.com; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'`);
    if(req.method==='HEAD')return res.end();
    res.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(b.name)} · WhatsApp</title><meta property="og:title" content="${escape(b.name)}"><meta property="og:description" content="Escríbenos por WhatsApp">${social}<style nonce="${nonce}">body{margin:0;min-height:100svh;display:grid;place-items:center;background:#f1f7f3;color:#173c2b;font:18px system-ui}main{text-align:center;padding:32px;max-width:420px}img{width:112px;height:112px;object-fit:contain;border-radius:24px;background:white}a{display:block;padding:16px 24px;background:#176d43;color:white;border-radius:14px;text-decoration:none;margin:24px 0}p{line-height:1.5}</style></head><body><main>${b.logoPath?`<img src="${escape(logo)}" alt="Logo de ${escape(b.name)}">`:''}<h1>${escape(b.name)}</h1><p>Abriendo WhatsApp…</p><a href="${escape(target)}" rel="noreferrer">Abrir WhatsApp</a><p>Si no se abre automáticamente, toca el botón.</p></main><script nonce="${nonce}">location.replace(${JSON.stringify(target).replace(/</g,'\\u003c')});</script></body></html>`);
  }catch(e){res.setHeader('Content-Type','text/html; charset=utf-8');res.statusCode=e.status||503;res.end(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Enlace no disponible</title><body><h1>${escape(e.status?e.message:'Servicio temporalmente no disponible.')}</h1></body></html>`);}
}
module.exports={adminHandler,publicHandler,cleanBrand,decodeLogo};










