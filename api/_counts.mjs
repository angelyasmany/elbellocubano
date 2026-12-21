// Fuente de YouTube sin cambios. Facebook e Instagram tienen rutas propias de Meta.
const CHANNEL='UCVvsVVbc0W8KIL1kRkIqWxQ';
import socialCache from '../server/social-cache.cjs';
const {createCounter}=socialCache;
const defaultCounter=createCounter('youtube:'+CHANNEL);
const customCounters=new WeakMap();
export function integer(value){
 const raw=String(value??'').trim();
 if(!/^(?:\d+|\d{1,3}(?:[, .\u00a0\u202f]\d{3})+)$/.test(raw))throw Error('Cifra incompleta');
 const n=Number(raw.replace(/[, .\u00a0\u202f]/g,''));
 if(!Number.isSafeInteger(n)||n<0)throw Error('Cifra inválida');return n;
}
export function youtubeReading(data){
 const metric=data?.counts?.find(item=>item.value==='subscribers');
 if(!metric)throw Error('La fuente no entregó suscriptores');
 const stamp=Number(data.updatedAt);
 return {count:integer(metric.count),fuente:'Mixerno.Space',source_stale:data.isStale===true,updated_at:Number.isFinite(stamp)&&stamp>0&&stamp<=Date.now()+60000?new Date(stamp).toISOString():null};
}
async function fetchValue(url,json,fetchImpl,timeoutMs){
 const controller=new AbortController();let timer;
 const work=(async()=>{const r=await fetchImpl(url,{signal:controller.signal,headers:{Accept:json?'application/json':'text/html'}});if(!r.ok)throw Error('La fuente respondió HTTP '+r.status);return json?r.json():r.text()})();
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('La fuente tardó demasiado'))},timeoutMs)});
 try{return await Promise.race([work,deadline])}finally{clearTimeout(timer)}
}
export async function countResponse(network,{fetchImpl=fetch,env={},timeoutMs=5000,store,now=Date.now}={}){
 if(network!=='youtube')return Response.json({consulta_ok:false},{status:404});
 const account=CHANNEL;
 let counter=defaultCounter;
 if(store){
  if(!customCounters.has(store))customCounters.set(store,createCounter('youtube:'+CHANNEL,{store,now,getShared:async()=>null}));
  counter=customCounters.get(store);
 }
 try{
  const {data,cacheControl}=await counter(async()=>{
   const queried_at=new Date(now()).toISOString();
   let reading;
   if(env.YOUTUBE_API_KEY){try{const data=await fetchValue('https://www.googleapis.com/youtube/v3/channels?part=statistics&id='+CHANNEL+'&key='+encodeURIComponent(env.YOUTUBE_API_KEY),true,fetchImpl,timeoutMs);const item=data.items?.find(item=>item.id===CHANNEL);if(!item||item.statistics?.hiddenSubscriberCount)throw Error('Canal no confirmado');reading={count:integer(item.statistics.subscriberCount),fuente:'YouTube Data API',source_stale:false,updated_at:queried_at}}catch{}}
   if(!reading)reading=youtubeReading(await fetchValue('https://mixerno.space/api/youtube-channel-counter/user/'+CHANNEL,true,fetchImpl,timeoutMs));
   return {...reading,queried_at};
  });
  return Response.json({consulta_ok:true,platform:network,cuenta:account,...data},{headers:{'Cache-Control':cacheControl}});
 }catch(error){
  return Response.json({consulta_ok:false,platform:network,cuenta:account,count:null,updated_at:null,nota:error.message},{status:502,headers:{'Cache-Control':'no-store'}});
 }
}
