// Fuente de YouTube sin cambios. Facebook e Instagram tienen rutas propias de Meta.
const CHANNEL='UCVvsVVbc0W8KIL1kRkIqWxQ';
const cache=new Map();
const FRESH=20000, RETAIN=86400000;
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
export async function countResponse(network,{fetchImpl=fetch,env={},timeoutMs=5000,store=cache,now=Date.now}={}){
 if(network!=='youtube')return Response.json({consulta_ok:false},{status:404});
 const account=CHANNEL,cached=store.get(network),queried_at=new Date(now()).toISOString();
 const respond=reading=>Response.json({consulta_ok:true,platform:network,cuenta:account,queried_at,...reading},{headers:{'Cache-Control':'public, max-age=0, s-maxage=5'}});
 if(cached&&now()-cached.time<FRESH)return respond(cached.reading);
 try{
  let reading;
  if(env.YOUTUBE_API_KEY){try{const data=await fetchValue('https://www.googleapis.com/youtube/v3/channels?part=statistics&id='+CHANNEL+'&key='+encodeURIComponent(env.YOUTUBE_API_KEY),true,fetchImpl,timeoutMs);const item=data.items?.find(item=>item.id===CHANNEL);if(!item||item.statistics?.hiddenSubscriberCount)throw Error('Canal no confirmado');reading={count:integer(item.statistics.subscriberCount),fuente:'YouTube Data API',source_stale:false,updated_at:queried_at}}catch{}}
  if(!reading)reading=youtubeReading(await fetchValue('https://mixerno.space/api/youtube-channel-counter/user/'+CHANNEL,true,fetchImpl,timeoutMs));
  store.set(network,{reading,time:now()});return respond(reading);
 }catch(error){
  if(cached&&now()-cached.time<RETAIN)return respond({...cached.reading,source_stale:true,nota:'Último dato verificado; la fuente no responde ahora'});
  return Response.json({consulta_ok:false,platform:network,cuenta:account,count:null,updated_at:null,nota:error.message},{status:502,headers:{'Cache-Control':'no-store'}});
 }
}
