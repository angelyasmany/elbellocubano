'use strict';
// Cache compartida por red; conserva la última lectura válida aunque falle la fuente.
const FRESH_MS=5*60*1000;
const RETAIN_MS=24*60*60*1000;
const memory=new Map();

async function runtimeCache(){
 if(!process.env.VERCEL)return null;
 try{const {getCache}=await import('@vercel/functions');return getCache();}catch{return null;}
}

function createCounter(key,{now=Date.now,store=memory,getShared=runtimeCache}={}){
 const cacheKey='elbellocubano:social:v1:'+key;
 let pending=null;
 const usable=(entry,t)=>entry&&Number.isFinite(entry.time)&&t-entry.time<RETAIN_MS;
 const fresh=(record,t)=>record&&Number.isFinite(record.attemptedAt)&&t-record.attemptedAt<FRESH_MS;
 function result(record){
  const t=now(),entry=record.lastGood;
  if(!usable(entry,t))throw Error('No hay una cifra reciente verificada');
  const data=record.failed
    ? {...entry.data,source_stale:true,nota:'Última cifra verificada; la fuente no responde ahora'}
    : entry.data;
  const ttl=Math.max(0,Math.floor(Math.min(record.attemptedAt+FRESH_MS-t,entry.time+RETAIN_MS-t)/1000));
  return {data,cacheControl:'public, max-age=0, s-maxage='+ttl};
 }
 async function resolve(query){
  let record=store.get(cacheKey);
  if(fresh(record,now()))return result(record);
  let shared=null;
  try{
   shared=await getShared();
   const stored=shared&&await shared.get(cacheKey);
   if(stored&&Number.isFinite(stored.attemptedAt)&&(!record||stored.attemptedAt>record.attemptedAt)){
    record=stored;store.set(cacheKey,record);
   }
  }catch{/* La caché local y el CDN siguen funcionando. */}
  if(fresh(record,now()))return result(record);
  const attemptedAt=now();
  let next;
  try{
   const data=await query();
   const time=now();
   // No reemplazar una lectura comprobada por un dato antiguo o sin fecha.
   const stamp=Date.parse(data.updated_at);
   if(data.source_stale===true&&usable(record?.lastGood,time)&&
     (!Number.isFinite(stamp)||stamp<=Date.parse(record.lastGood.data.updated_at))){
    next={attemptedAt,failed:true,lastGood:record.lastGood};
   }else{
    // Si el proveedor ya advierte que el dato es antiguo, no reiniciar su antigüedad.
    const readingTime=data.source_stale===true&&Number.isFinite(stamp)?Math.min(stamp,time):time;
    next={attemptedAt,failed:false,lastGood:{data,time:readingTime}};
   }
  }catch{
   next={attemptedAt,failed:true,lastGood:usable(record?.lastGood,now())?record.lastGood:null};
  }
  store.set(cacheKey,next);
  try{if(shared)await shared.set(cacheKey,next,{ttl:RETAIN_MS/1000});}catch{/* Respaldo en memoria. */}
  return result(next);
 }
 return async query=>{
  if(!pending)pending=resolve(query).finally(()=>{pending=null;});
  return pending;
 };
}

// Solo lectura: no recibe una función de consulta ni actualiza la caducidad.
async function readCachedCounter(key,{now=Date.now,store=memory,getShared=runtimeCache}={}){
 const cacheKey='elbellocubano:social:v1:'+key;
 const records=[store.get(cacheKey)];
 try{
  const shared=await getShared();
  if(shared)records.push(await shared.get(cacheKey));
 }catch{/* El lector conserva el respaldo disponible en memoria. */}
 const t=now();
 const entries=records.map(record=>record?.lastGood).filter(entry=>
  entry&&entry.data&&Number.isFinite(entry.time)&&entry.time<=t+60000&&t-entry.time<RETAIN_MS);
 return entries.sort((a,b)=>b.time-a.time)[0]||null;
}

module.exports={createCounter,readCachedCounter,FRESH_MS,RETAIN_MS};
