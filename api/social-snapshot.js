'use strict';
// Promociones solo lee la última consulta válida de los contadores de portada.
const {readCachedCounter}=require('../server/social-cache.cjs');
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 if(req.method&&req.method!=='GET'){
  res.setHeader('Allow','GET');
  return res.status(405).json({consulta_ok:false});
 }
 const sources=[
  ['TikTok','tiktok:elbellocubano7','tiktok','elbellocubano7'],
  ['Facebook','facebook:'+(process.env.FACEBOOK_PAGE_ID||'120936420978175'),'count','elbellocubano'],
  ['Instagram','instagram:'+(process.env.INSTAGRAM_USER_ID||'17841405500604008'),'count','elbellocubano'],
  ['YouTube','youtube:UCVvsVVbc0W8KIL1kRkIqWxQ','count',null]
 ];
 const readings=await Promise.all(sources.map(async([name,key,field,account])=>{
  const entry=await readCachedCounter(key);
  const data=entry?.data;
  if(!data||data.estimated===true||(account&&(data.cuenta!==account||data.consulta_ok!==true))||
     !Number.isSafeInteger(data[field])||data[field]<0)return [name,null];
  const stamp=Date.parse(data.updated_at);
  if(data.source_stale===true&&!Number.isFinite(stamp))return [name,null];
  return [name,{value:data[field],checked:entry.time,updated:data.updated_at||null}];
 }));
 return res.status(200).json({consulta_ok:true,counts:Object.fromEntries(readings)});
};
