/* Promociones: jamás consulta los proveedores ni escribe en la caché de portada. */
(()=>{'use strict';
 const fmt=new Intl.NumberFormat('es-PE');
 const REFRESH=5*60*1000,VALID_FOR=30*24*60*60*1000;
 const sources=[
  ['TikTok','tt-followers','elbellocubano7'],
  ['Facebook','fb-followers','elbellocubano'],
  ['Instagram','ig-followers','elbellocubano'],
  ['YouTube','yt-subscribers','UCVvsVVbc0W8KIL1kRkIqWxQ']
 ].map(([name,id,account])=>({name,node:document.getElementById(id),account,item:null,
  link:document.querySelector('[data-social="'+name+'"]')})).filter(s=>s.node);
 const valid=item=>item&&Number.isSafeInteger(item.value)&&item.value>=0&&Number.isFinite(item.checked)&&
  item.checked<=Date.now()+60000&&Date.now()-item.checked<=VALID_FOR;
 const stamp=item=>{const date=Date.parse(item.updated);return Number.isFinite(date)&&date<=Date.now()+60000?date:item.checked;};
 function accept(s,item){
  if(!valid(item))return;
  if(valid(s.item)&&(stamp(item)<stamp(s.item)||
    (stamp(item)===stamp(s.item)&&item.checked<s.item.checked)))return;
  s.item=item;
 }
 function display(s){
  const known=valid(s.item);
  const suffix=s.name==='YouTube'?'suscriptores':'seguidores';
  s.node.hidden=false;
  s.node.textContent=known?fmt.format(s.item.value):'—';
  const label=known?fmt.format(s.item.value)+' '+suffix+' · Última cifra guardada':'Sin cifra guardada todavía';
  s.node.title=label;
  s.node.dataset.state=known?'ready':'unavailable';
  if(s.link)s.link.setAttribute('aria-label','Abrir '+s.name+' · '+label);
 }
 function restore(){
  for(const s of sources){
   try{accept(s,JSON.parse(localStorage.getItem('ebc-verified-v2:'+s.name+':'+s.account)));}catch{}
   display(s);
  }
 }
 let busy=false,lastRead=0;
 async function read(){
  restore();
  if(busy||document.hidden||Date.now()-lastRead<REFRESH-200)return;
  busy=true;lastRead=Date.now();
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),7000);
  try{
   const response=await fetch('/api/social-snapshot',{signal:controller.signal,cache:'no-store',headers:{Accept:'application/json'}});
   if(!response.ok)throw Error('Caché no disponible');
   const data=await response.json();
   if(data.consulta_ok===true)for(const s of sources){accept(s,data.counts?.[s.name]);display(s);}
  }catch{/* Mantener las cifras de la portada recuperadas del navegador. */}
  finally{busy=false;clearTimeout(timeout);}
 }
 restore();document.documentElement.classList.add('counters-ready');read();
 setInterval(read,REFRESH);
 window.addEventListener('storage',restore);
 window.addEventListener('pageshow',read);
 window.addEventListener('online',read);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)read();});
})();
