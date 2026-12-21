const USERNAME='elbellocubano7';
const BASE='https://tiktok-api.tokcounter.com';
let userId=null;
const {createCounter}=require('../server/social-cache.cjs');
const counter=createCounter('tiktok:'+USERNAME);
function display(count) {
  // Transformación de TokCounter que ya utilizabas.
  if(count>=10050&&count<=1049000)return count+50;
  if(count>=1050000&&count<=0x5fd821f)return count+50000;
  if(count>=100500000&&count<=0x3e95ba7f)return count+50000;
  if(count>=1050000000)return count+50000000;
  return count;
}
async function boundedJSON(url,timeout=7000){const controller=new AbortController();let timer;const work=(async()=>{const response=await fetch(url,{signal:controller.signal,headers:{Accept:'application/json'}});if(!response.ok)throw new Error(`Fuente respondió ${response.status}`);return response.json()})();const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error('La fuente tardó demasiado'))},timeout)});try{return await Promise.race([work,deadline])}finally{clearTimeout(timer)}}
async function query(){
  async function json(path){const data=await boundedJSON(BASE+path);if(data.success!==true)throw new Error('La fuente no pudo obtener el perfil');return data}
  try {
    if(!userId){
      const profile=await json(`/user/data/${USERNAME}`);
      if(typeof profile.id!=='string'||profile.id.toLowerCase()!==USERNAME||!/^\d+$/.test(String(profile.userId)))throw new Error('La fuente no confirmó la cuenta solicitada');
      userId=String(profile.userId);
    }
    const stats=await json(`/user/stats/${userId}`),raw=stats.followerCount;
    if(!/^\d+$/.test(String(raw)))throw new Error('Contador inválido');
    const count=Number(raw),value=display(count);
    if(!Number.isSafeInteger(count)||count<0||!Number.isSafeInteger(value))throw new Error('Contador inválido');
    return {tiktok:value,fuente:'TokCounter',cuenta:USERNAME,consulta_ok:true,fuente_cache:stats.cache===true,source_stale:false,updated_at:new Date().toISOString()};
  }catch(primaryError){
    if(!process.env.VERCEL){const data=await boundedJSON('https://elbellocubano.vercel.app/api/tiktok');if(data.consulta_ok===true&&data.cuenta===USERNAME&&Number.isSafeInteger(data.tiktok)&&data.tiktok>=0)return {...data,fuente:'API principal en Vercel'};}
    throw primaryError;
  }
}
module.exports=async(req,res)=>{
  if(req.method&&req.method!=='GET')return res.status(405).json({consulta_ok:false,nota:'Solo GET'});
  try {
    const {data,cacheControl}=await counter(query);
    res.setHeader('Cache-Control',cacheControl);
    return res.status(200).json(data);
  }catch(error){res.setHeader('Cache-Control','no-store');return res.status(502).json({tiktok:null,consulta_ok:false,updated_at:null,nota:error.message})}
};
