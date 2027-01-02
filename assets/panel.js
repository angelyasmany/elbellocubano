'use strict';
const $=id=>document.getElementById(id);
const initialToken=new URLSearchParams(location.hash.slice(1)).get('configurar');
// The panel does not need chat attribution; leave public brand tracking intact.
const panelUrl=new URL(location.href);
const chatAttribution=panelUrl.searchParams.getAll('utm_source').filter(value=>value.toLowerCase()==='chatgpt.com');
for(const value of chatAttribution)panelUrl.searchParams.delete('utm_source',value);
if(location.hash||chatAttribution.length)history.replaceState(history.state,'',panelUrl.pathname+panelUrl.search);
let csrf='',revision=0,brands=[],trash=[],currentView='brands',deleting=null,purgeTarget=null,purgeBusy=false,editing=null,personalMode=false,logoData,logoBusy=false,slugChanged=false,setupMode=false,toastTimer,jobPhotos=[],jobCoverIndex=0,jobItems=[],editingJobId=null;
const show=(id,visible=true)=>{const node=$(id);node.hidden=!visible;if(node.parentElement?.classList.contains('password-field'))node.parentElement.hidden=!visible;};
function toast(message){$('toast').textContent=message;show('toast');clearTimeout(toastTimer);toastTimer=setTimeout(()=>show('toast',false),5000);}
function error(id,message){$(id).textContent=message;show(id,!!message);}
async function api(action,data){const res=await fetch('/api/enlaces?action='+action,{method:data?'POST':'GET',credentials:'same-origin',headers:data?{'Content-Type':'application/json','X-CSRF-Token':csrf}:{Accept:'application/json'},...(data?{body:JSON.stringify(data)}:{})});let payload;try{payload=await res.json();}catch{throw new Error('No se pudo leer la respuesta del servidor.');}if(!res.ok){const e=new Error(payload.error||'No se pudo completar la operación.');e.status=res.status;e.code=payload.code;if(res.status===401&&action!=='login'&&!action.startsWith('recovery-'))showAuth(false);throw e;}return payload;}
function showAuth(setup){closeAccountMenu();statisticsBrand=null;statisticsRequest++;if($('brand-statistics').open)$('brand-statistics').close();setupMode=setup;show('app',false);show('auth-screen');show('auth-loading',false);show('auth-form');$('auth-title').textContent=setup?'Crea tu acceso privado':'Bienvenido';$('auth-description').textContent=setup?'Elige el usuario y la contraseña del administrador principal.':'';show('auth-description',setup);$('auth-submit').textContent=setup?'Crear mi cuenta':'Entrar';$('password').minLength=setup?12:1;$('password').autocomplete=setup?'new-password':'current-password';show('confirm-label',setup);show('confirm-password',setup);$('confirm-password').required=setup;show('forgot-password',!setup);hidePasswords();}
async function load(){const result=await api('brands');brands=result.brands;trash=result.trash||[];revision=result.revision;render();}
async function enter(result){csrf=result.csrf;$('admin-name').textContent=result.username;show('auth-screen',false);show('app');show('admin-navigation',result.role==='owner');await load();await loadSecurity();await loadDonationTotal();await loadJobs();}
function initials(name){return name.trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase()||'BC';}
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function linkFor(b){const slug=b.personal?(b.personalAlias||b.slug):b.slug;return location.hostname==='elbellocubano.com'&&b.subdomainAvailable!==false?'https://'+slug+'.elbellocubano.com':location.origin+'/'+slug;}
function render(){
  const inTrash=currentView==='trash',query=$('search').value.trim().toLocaleLowerCase('es');
  show('brands-heading',!inTrash);show('brand-stats',!inTrash);show('view-tabs',!inTrash);show('trash-toolbar',inTrash);
  $('search').placeholder=inTrash?'Buscar en la papelera…':'Buscar marca o enlace…';
  $('search').setAttribute('aria-label',inTrash?'Buscar en la papelera':'Buscar marca o enlace');
  $('empty-symbol').textContent=inTrash?'🗑':'＋';
  const list=$('brand-list');list.replaceChildren();
  $('total-count').textContent=brands.filter(b=>!b.personal).length;$('active-count').textContent=brands.filter(b=>b.active).length;$('paused-count').textContent=brands.filter(b=>!b.active).length;$('trash-count').textContent=trash.length;
  $('view-trash').setAttribute('aria-pressed',String(inTrash));$('list-heading').textContent=inTrash?'Papelera':'Marcas';
  const source=inTrash?trash:[...brands.filter(b=>b.personal),...brands.filter(b=>!b.personal)];const filtered=source.filter(b=>((b.personal?'Mi WhatsApp ':'')+b.name+' '+b.slug+' '+(b.personalAlias||'')+' '+(b.phone||'')+' '+(b.whatsappUsername?'@'+b.whatsappUsername:'')).toLocaleLowerCase('es').includes(query));
  show('empty',!source.length);$('empty-heading').textContent=inTrash?'La papelera está vacía':'Crea tu primera marca';show('empty-create',!inTrash);show('no-results',!!source.length&&!filtered.length);
  for(const b of filtered){
    const row=el('article','brand-row'+(inTrash?' trash-row':'')+(b.personal?' personal-row':''));let logo;
    if(b.hasLogo&&!b.purgingAt){logo=el('img','brand-logo');logo.src='/api/enlaces?action=logo&slug='+encodeURIComponent(b.slug)+'&v='+encodeURIComponent(b.updatedAt);logo.alt='Logo de '+b.name;}
    else logo=el('span','brand-logo',initials(b.name));
    const info=el('div','brand-info'),title=el('div','brand-title');const heading=el('h3','',b.personal?'Mi WhatsApp':b.name);if(b.personal)heading.append($('my-whatsapp').querySelector('.personal-crown').cloneNode(true));title.append(heading);
    if(!inTrash){
      const details=el('button','brand-statistics-button');details.type='button';details.title='Estadísticas';
      details.setAttribute('aria-label','Estadísticas de '+b.name);details.setAttribute('aria-haspopup','dialog');
      const symbol=el('span','brand-statistics-icon','i');symbol.setAttribute('aria-hidden','true');details.append(symbol);
      details.onclick=()=>openStatistics(b);
      title.append(details);
    }
    info.append(title);
    const url=el(inTrash?'span':'a','brand-url',linkFor(b).replace(/^https?:\/\//,''));
    if(!inTrash){url.href=linkFor(b);url.target='_blank';url.rel='noopener noreferrer';}
    info.append(url,el('div','brand-phone',b.contactType==='username'?'@'+b.whatsappUsername:'+'+b.phone));
    const actions=el('div','row-actions');
    const button=(label,action,cls='')=>{const btn=el('button',cls,label);btn.type='button';btn.setAttribute('aria-label',label+' '+b.name);btn.onclick=()=>action(btn);actions.append(btn);return btn;};
    if(inTrash){
      if(!b.purgingAt)button('Restaurar',btn=>changeBrandState(b,'restore',btn));
      else info.append(el('div','purge-pending','Eliminación pendiente'));
      button(b.purgingAt?'Completar eliminación':'Eliminar definitivamente',()=>{
        purgeTarget=b;error('purge-error','');$('purge-confirm-name').textContent=b.name;
        $('purge-confirm').showModal();
      },'delete-button');
    }
    else{
      const toggle=button(b.active?'Activo':'En pausa',btn=>changeBrandState(b,b.active?'pause':'activate',btn),'state-toggle '+(b.active?'is-active':'is-paused'));
      toggle.setAttribute('aria-label',(b.active?'Pausar ':'Activar ')+b.name);
      const icon=el('span','toggle-icon '+(b.active?'active-indicator':'pause-indicator'));icon.setAttribute('aria-hidden','true');toggle.prepend(icon);
      toggle.setAttribute('aria-pressed',String(b.active));toggle.title=b.active?'Pausar el enlace':'Activar el enlace';
      button('Editar',()=>openEditor(b),'edit-button');button('Copiar',()=>copyLink(b),'copy-button');
      if(!b.personal)button('Eliminar',()=>{deleting=b;error('trash-error','');$('trash-confirm-name').textContent=b.name;$('trash-confirm').showModal();},'delete-button');
    }
    row.append(logo,info,actions);list.append(row);
  }
}
let statisticsBrand=null,statisticsRequest=0;
const countryNames=new Intl.DisplayNames(['es'],{type:'region'});
function countryName(value){try{return /^[A-Z]{2}$/.test(value)?countryNames.of(value):value;}catch{return value;}}
function openStatistics(b){statisticsBrand=b;$('brand-statistics-title').textContent=b.global?'Estadísticas generales':'Estadísticas';$('statistics-brand-name').textContent=b.global?'Todos los enlaces':b.personal?'El Bello Cubano':b.name;show('statistics-share-source',!b.global);$('statistics-share-source').open=false;$('statistics-copy-status').textContent='';$('statistics-period').value='1';$('statistics-accesses').open=false;$('brand-statistics').showModal();loadStatistics();}
async function loadStatistics(){
  if(!statisticsBrand)return;const id=statisticsBrand.id,global=statisticsBrand.global===true,seq=++statisticsRequest,period=$('statistics-period').value;
  show('statistics-results',false);$('statistics-status').textContent='Cargando estadísticas…';$('refresh-statistics').disabled=true;
  try{
    const d=await api((global?'global-statistics':'statistics&id='+encodeURIComponent(id))+'&period='+encodeURIComponent(period));
    if(seq!==statisticsRequest)return;
    $('statistics-unique-label').textContent=global?'Enlaces registrados':'Visitantes hoy (estim.)';show('statistics-links-section',global);show('statistics-brand-column',global);
    for(const [key,value] of [['total',d.total],['today',d.today],['unique',global?d.linkCount:(d.uniqueCapped?'≥ ':'')+d.uniqueToday],['clicks',d.clicks]])$('statistics-'+key).textContent=value;
    const breakdown=$('statistics-links');breakdown.replaceChildren();if(global){for(const item of d.links){const li=el('li');li.append(el('span','',item.name),el('strong','',String(item.clicks)));breakdown.append(li);}if(!d.links.length)breakdown.append(el('li','statistics-empty','Sin enlaces registrados.'));}
    const chart=$('statistics-chart');chart.replaceChildren();const activeDays=d.daily.filter(x=>x.clicks>0).reverse(),max=Math.max(1,...activeDays.map(x=>x.clicks));
    const dayFormat=new Intl.DateTimeFormat('es-PE',{day:'numeric',month:'short',timeZone:'UTC'});
    for(const day of activeDays){const row=el('div','statistics-chart-row');const bar=el('span','statistics-bar');bar.style.width=(day.clicks/max*100)+'%';const track=el('span','statistics-track');track.append(bar);row.append(el('span','',dayFormat.format(new Date(day.day+'T00:00:00Z'))),track,el('strong','',String(day.clicks)));chart.append(row);}
    if(!activeDays.length)chart.append(el('p','statistics-empty','Sin clics en este período.'));
    for(const key of ['sources','countries','devices']){
      const list=$('statistics-'+key);list.replaceChildren();
      const items=d[key].slice(0,20);
      if(key==='sources'){
        const networks=['Facebook','Instagram','TikTok','WhatsApp','YouTube','X','Desconocido'];
        const counts=new Map();
        for(const item of d[key]){
          const name=['Directo / desconocido','Desconocido'].includes(item.name)?'Desconocido':item.name==='El Bello Cubano'?'Página web':item.name;
          counts.set(name,(counts.get(name)||0)+item.count);
        }
        const ordered=networks.map(name=>({name,count:counts.get(name)||0}));
        ordered.push(...Array.from(counts,([name,count])=>({name,count})).filter(x=>!networks.includes(x.name)&&x.count>0).slice(0,20-networks.length));
        items.length=0;items.push(...ordered);
      }
      for(const item of items){const li=el('li','');li.append(el('span','',key==='countries'?countryName(item.name):item.name),el('strong','',String(item.count)));list.append(li);}
      if(!items.length)list.append(el('li','statistics-empty','Sin registros'));
    }
    const table=$('statistics-recent');table.replaceChildren();const format=new Intl.DateTimeFormat('es-PE',{timeZone:'America/Lima',dateStyle:'short',timeStyle:'short'});
    for(const event of d.recent){const row=el('tr','');for(const value of [format.format(new Date(event.at)),...(global?[event.brand]:[]),countryName(event.country)+(event.city==='Desconocida'?'':' · '+event.city),event.device+' · '+event.os+' · '+event.browser,event.source])row.append(el('td','',value));table.append(row);}
    if(!d.recent.length){const row=el('tr',''),cell=el('td','','Aún no hay clics registrados en este período.');cell.colSpan=global?5:4;row.append(cell);table.append(row);}
    $('statistics-status').textContent='';show('statistics-results');
  }catch(e){if(seq===statisticsRequest)$('statistics-status').textContent=e.message||'No se pudieron cargar las estadísticas.';}
  finally{if(seq===statisticsRequest)$('refresh-statistics').disabled=false;}
}
async function changeBrandState(b,action,button){
  button.disabled=true;try{
    await api(action,{id:b.id,revision});await load();
    const messages={trash:'Marca movida a la papelera.',restore:'Marca restaurada en pausa. Puedes activarla cuando quieras.',pause:'Enlace en pausa.',activate:'Enlace activo.'};toast(messages[action]);
    if(action==='trash')$('trash-confirm').close();
  }catch(e){if(action==='trash')error('trash-error',e.message);else toast(e.message);if(e.status===409)await load();}
  finally{button.disabled=false;}
}
async function purgeBrand(){
  if(!purgeTarget||purgeBusy)return;
  const target=purgeTarget;purgeBusy=true;
  const submit=$('confirm-purge'),cancel=$('cancel-purge');submit.disabled=cancel.disabled=true;
  error('purge-error','');
  try{
    await api('purge',{id:target.id,revision,confirm:true});
    $('purge-confirm').close();purgeTarget=null;
    await load();toast('Enlace e imagen eliminados definitivamente.');
  }catch(e){
    error('purge-error',e.message);
    try{
      await load();
      const latest=trash.find(b=>b.id===target.id);
      if(latest)purgeTarget=latest;
      else {$('purge-confirm').close();purgeTarget=null;toast('El enlace ya no está en la papelera.');}
    }catch{ /* Keep the error and retry available. */ }
  }finally{purgeBusy=false;submit.disabled=cancel.disabled=false;}
}
function setView(view){currentView=view;$('search').value='';render();if(view==='trash')$('back-to-links').focus({preventScroll:true});}
async function copyLink(b){try{await navigator.clipboard.writeText(linkFor(b));toast('Enlace copiado. Ya puedes compartirlo.');}catch{const input=document.createElement('textarea');input.value=linkFor(b);document.body.append(input);input.select();const copied=document.execCommand('copy');input.remove();toast(copied?'Enlace copiado.':'No se pudo copiar. Mantén pulsado el enlace para copiarlo.');}}
function normalizeSlug(name){return name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,63).replace(/-$/,'');}
function openEditor(brand=null,personal=false){editing=brand;personalMode=personal||brand?.personal===true;$('editor').classList.toggle('personal-editor',personalMode);$('brand-logo-label').textContent=personalMode?'Tu foto':'Imagen de la marca';logoData=undefined;logoBusy=false;slugChanged=!!brand;error('editor-error','');$('brand-form').reset();show('personal-alias-fields',personalMode);
  const aliasSelect=$('personal-alias');for(const option of aliasSelect.options){const taken=brands.find(b=>b.slug===option.value&&!b.personal),deleted=trash.find(b=>b.slug===option.value);option.disabled=!!(taken||deleted);option.textContent=option.value+'.elbellocubano.com'+(deleted?' (en papelera)':taken?' (ocupado)':'');}
  aliasSelect.value=['wa','wasap'].includes(brand?.personalAlias)?brand.personalAlias:'wa';$('brand-id').value=brand?.id||'';$('brand-name').value=personalMode?'El Bello Cubano':brand?.name||'';$('brand-name').readOnly=personalMode;$('brand-slug').value=personalMode?'wa':brand?.slug||'';$('brand-slug').readOnly=personalMode||!!brand;setBrandPhone(brand);$('brand-contact-type').value=brand?.contactType==='username'?'username':'phone';$('brand-whatsapp-username').value=brand?.whatsappUsername||'';updateContactMode();$('brand-message').value=brand?.message||'';$('brand-active').checked=brand?.active??true;$('editor-title').textContent=personalMode?'Mi WhatsApp':brand?'Editar marca':'Nueva marca';$('editor-eyebrow').textContent=personalMode?'Tu enlace personal':brand?'Editar marca en WhatsApp':'Crear marca en WhatsApp';$('save-brand').textContent=brand?'Guardar cambios':'Crear enlace';const suffix=location.hostname==='elbellocubano.com'&&brand?.subdomainAvailable!==false;const slugOrigin=$('slug-origin');slugOrigin.textContent=suffix?'.elbellocubano.com':location.host+'/';if(suffix)$('brand-slug').after(slugOrigin);else $('brand-slug').before(slugOrigin);slugOrigin.parentElement.classList.toggle('slug-suffix',suffix);$('slug-note').textContent=brand?'Dirección permanente.':'Solo letras, números y guiones.';show('remove-logo',!!brand?.hasLogo);$('preview-logo').removeAttribute('src');if(brand?.hasLogo)$('preview-logo').src='/api/enlaces?action=logo&slug='+encodeURIComponent(brand.slug)+'&v='+encodeURIComponent(brand.updatedAt);updatePreview();$('editor').showModal();(personalMode?($('brand-contact-type').value==='username'?$('brand-whatsapp-username'):$('brand-phone')):$('brand-name')).focus();}
function openPersonal(){
  const existing=brands.find(b=>b.slug==='wa');
  if(existing&&!existing.personal)return toast('La dirección wa ya corresponde a otro enlace. No se modificó.');
  if(trash.some(b=>b.slug==='wa'))return toast('La dirección wa está en la papelera. Revísala antes de continuar.');
  openEditor(existing||null,true);
}
function closeEditor(){$('editor').close();}
function updatePreview(){const name=$('brand-name').value.trim()||'Tu marca';$('preview-name').textContent=name;$('preview-initials').textContent=initials(name);$('preview-message').textContent=$('brand-message').value.trim()||'Tu mensaje de bienvenida aparecerá aquí.';const has=!!$('preview-logo').getAttribute('src');show('preview-logo',has);show('preview-initials',!has);const photo=$('personal-photo-preview');if(personalMode&&has){photo.src=$('preview-logo').getAttribute('src');show('personal-photo-preview');}else{photo.removeAttribute('src');show('personal-photo-preview',false);}}
async function prepareLogo(file){if(!file)return;if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Elige una imagen PNG, JPG o WebP.');if(file.size>8*1024*1024)throw new Error('El archivo debe ocupar menos de 8 MB.');const bitmap=await createImageBitmap(file);try{const scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);let data=canvas.toDataURL('image/webp',.85);if(data.length>300000)data=canvas.toDataURL('image/webp',.55);if(data.length>330000)throw new Error('La imagen sigue siendo muy grande. Usa una imagen más sencilla.');logoData=data;$('preview-logo').src=data;show('remove-logo');updatePreview();}finally{bitmap.close();}}
$('auth-form').addEventListener('submit',async e=>{e.preventDefault();error('auth-error','');if(setupMode&&$('password').value!==$('confirm-password').value)return error('auth-error','Las contraseñas no coinciden.');$('auth-submit').disabled=true;try{const data={username:$('username').value.trim(),password:$('password').value,...(setupMode?{token:initialToken}:{})};const result=await api(setupMode?'setup':'login',data);$('password').value='';$('confirm-password').value='';await enter(result);}catch(err){error('auth-error',err.message);}finally{$('auth-submit').disabled=false;}});
$('logout').onclick=async()=>{try{await api('logout',{});csrf='';brands=[];showAuth(false);toast('Sesión cerrada.');}catch(e){toast(e.message);}};
let themeMode='auto',autoThemeTimer=0;
try{const saved=localStorage.getItem('bello-theme-mode');if(['auto','light','dark'].includes(saved))themeMode=saved;}catch{}
function resolveAutomaticTheme(){
  const hour=new Date().getHours();
  return hour<6||hour>=18?'dark':'light';
}
function scheduleAutomaticThemeChange(){
  clearTimeout(autoThemeTimer);
  if(themeMode!=='auto')return;
  const now=new Date(),next=new Date(now);
  if(now.getHours()<6)next.setHours(6,0,0,0);
  else if(now.getHours()<18)next.setHours(18,0,0,0);
  else{next.setDate(next.getDate()+1);next.setHours(6,0,0,0);}
  autoThemeTimer=setTimeout(applyTheme,Math.max(1000,next-now));
}
function applyTheme(){
  document.documentElement.dataset.theme=themeMode==='auto'?resolveAutomaticTheme():themeMode;
  document.querySelectorAll('.theme-option').forEach(button=>{
    const selected=button.dataset.themeMode===themeMode;
    button.setAttribute('aria-pressed',String(selected));
  });
  scheduleAutomaticThemeChange();
}
applyTheme();
document.querySelectorAll('.theme-option').forEach(button=>button.addEventListener('click',()=>{
  themeMode=button.dataset.themeMode;
  try{localStorage.setItem('bello-theme-mode',themeMode);}catch{}
  applyTheme();
}));
function closeAccountMenu(){show('account-menu',false);$('settings-toggle').setAttribute('aria-expanded','false');}
$('settings-toggle').onclick=()=>{const open=$('account-menu').hidden;show('account-menu',open);$('settings-toggle').setAttribute('aria-expanded',String(open));};
$('account-menu').addEventListener('click',e=>{if(e.target.closest('button')&&!e.target.closest('.theme-option'))closeAccountMenu();});
document.addEventListener('click',e=>{if(!$('account-settings').contains(e.target))closeAccountMenu();});
$('account-settings').addEventListener('keydown',e=>{if(e.key==='Escape'){closeAccountMenu();$('settings-toggle').focus();}});
$('back-to-links').onclick=()=>{setView('brands');$('new-brand').focus({preventScroll:true});};
$('view-trash').onclick=()=>{setView('trash');closeAccountMenu();};
$('close-brand-statistics').onclick=$('done-brand-statistics').onclick=()=>$('brand-statistics').close();
$('admin-menu-info').onclick=()=>{closeAdminMenu();openStatistics({global:true});};
$('admin-menu-toggle').onclick=()=>{const open=$('admin-menu').hidden;show('admin-menu',open);$('admin-menu-toggle').setAttribute('aria-expanded',String(open));};
function closeAdminMenu(){show('admin-menu',false);$('admin-menu-toggle').setAttribute('aria-expanded','false');}
function setAdminView(view){closeAdminMenu();show('brands-panel',view==='brands');show('jobs-panel',view==='jobs');show('donation-panel',view==='donations');document.querySelectorAll('[data-admin-view]').forEach(button=>button.setAttribute('aria-current',String(button.dataset.adminView===view)));if(view==='jobs')loadJobs();if(view==='donations')loadDonationTotal();}
document.querySelectorAll('[data-admin-view]').forEach(button=>button.onclick=()=>setAdminView(button.dataset.adminView));
document.addEventListener('click',event=>{if(!event.target.closest('#admin-navigation'))closeAdminMenu();});
$('admin-navigation').addEventListener('keydown',event=>{if(event.key==='Escape'){closeAdminMenu();$('admin-menu-toggle').focus();}});
$('statistics-copy-source').onclick=async()=>{
  const b=statisticsBrand;if(!b||b.global)return;
  const url=new URL(linkFor(b));url.searchParams.set('utm_source',$('statistics-source-select').value);
  const message=$('statistics-copy-status');
  try{await navigator.clipboard.writeText(url.toString());message.textContent='Enlace copiado.';}
  catch{const input=el('textarea');input.value=url.toString();$('statistics-share-source').append(input);input.select();const copied=document.execCommand('copy');input.remove();message.textContent=copied?'Enlace copiado.':url.toString();}
};

$('brand-statistics').addEventListener('close',()=>{if(!$('brand-statistics').open){statisticsBrand=null;statisticsRequest++;}});
$('statistics-period').onchange=loadStatistics;$('refresh-statistics').onclick=loadStatistics;
$('brand-statistics').addEventListener('close',()=>{statisticsRequest++;statisticsBrand=null;});
$('cancel-trash').onclick=()=>{$('trash-confirm').close();deleting=null;};
$('confirm-trash').onclick=()=>{if(deleting)changeBrandState(deleting,'trash',$('confirm-trash'));};
$('cancel-purge').onclick=()=>{if(!purgeBusy){$('purge-confirm').close();purgeTarget=null;}};
$('confirm-purge').onclick=purgeBrand;
$('purge-confirm').addEventListener('cancel',e=>{if(purgeBusy)e.preventDefault();else purgeTarget=null;});
const countrySelect=$('brand-country');
for(const country of BELLO_COUNTRIES){const option=el('option','',country.flag+' '+country.name+' ('+country.code+')');option.value=country.iso;countrySelect.append(option);}
countrySelect.value='PE';
function selectedCountry(){return BELLO_COUNTRIES.find(c=>c.iso===countrySelect.value)||BELLO_COUNTRIES.find(c=>c.iso==='PE');}
function updatePhoneCountry(){const country=selectedCountry();$('phone-flag').textContent=country.flag;$('phone-prefix').textContent=country.code;}
updatePhoneCountry();
function updateContactMode(){
  const username=$('brand-contact-type').value==='username';
  show('brand-phone-fields',!username);show('brand-username-fields',username);show('username-message-note',username);
  $('brand-phone').disabled=username;$('brand-country').disabled=username;$('brand-whatsapp-username').disabled=!username;$('brand-whatsapp-username').required=username;
}
$('brand-contact-type').onchange=updateContactMode;
function contactPayload(){
  if($('brand-contact-type').value==='username'){
    const whatsappUsername=$('brand-whatsapp-username').value.trim().replace(/^@/,'').toLowerCase();
    if(!/^[a-z0-9_.]{3,35}$/.test(whatsappUsername)||/^\d+$/.test(whatsappUsername))throw new Error('Escribe un @usuario válido de WhatsApp: 3 a 35 caracteres, no solo números.');
    return {contactType:'username',whatsappUsername};
  }
  const phone=fullBrandPhone();
  if(!/^\+[1-9]\d{7,14}$/.test(phone))throw new Error('Escribe un número de WhatsApp válido con su código de país.');
  return {contactType:'phone',phone,country:$('brand-country').value};
}
function fullBrandPhone(){return selectedCountry().code+$('brand-phone').value.replace(/[^0-9]/g,'');}
function setBrandPhone(brand){
  const phone=brand?.phone?'+'+brand.phone:'';
  let country=BELLO_COUNTRIES.find(c=>c.iso===brand?.country);
  if(!country&&phone){country=BELLO_COUNTRIES.filter(c=>phone.startsWith(c.code)).sort((a,b)=>b.code.length-a.code.length).find(c=>c.iso==='PE')||BELLO_COUNTRIES.filter(c=>phone.startsWith(c.code)).sort((a,b)=>b.code.length-a.code.length)[0];}
  countrySelect.value=country?.iso||'PE';updatePhoneCountry();
  $('brand-phone').value=phone?phone.slice(selectedCountry().code.length):'';
}
countrySelect.onchange=updatePhoneCountry;
$('brand-phone').addEventListener('input',()=>{
  const raw=$('brand-phone').value.trim();if(!raw.startsWith('+'))return;
  const digits='+'+raw.replace(/[^0-9]/g,'');const selected=selectedCountry();
  const match=digits.startsWith(selected.code)?selected:BELLO_COUNTRIES.filter(c=>digits.startsWith(c.code)).sort((a,b)=>b.code.length-a.code.length)[0];
  if(match){countrySelect.value=match.iso;updatePhoneCountry();$('brand-phone').value=digits.slice(match.code.length);}
});
$('my-whatsapp').onclick=openPersonal;$('new-brand').onclick=()=>openEditor();$('empty-create').onclick=()=>openEditor();$('close-editor').onclick=closeEditor;$('cancel-editor').onclick=closeEditor;$('search').oninput=render;
$('brand-name').oninput=()=>{if(!slugChanged)$('brand-slug').value=normalizeSlug($('brand-name').value);updatePreview();};$('brand-slug').oninput=()=>{slugChanged=true;};$('brand-message').oninput=updatePreview;
$('brand-logo').onchange=async()=>{error('editor-error','');logoBusy=true;$('save-brand').disabled=true;try{await prepareLogo($('brand-logo').files[0]);}catch(e){error('editor-error',e.message);$('brand-logo').value='';}finally{logoBusy=false;$('save-brand').disabled=false;}};
$('remove-logo').onclick=()=>{logoData=null;$('brand-logo').value='';$('preview-logo').removeAttribute('src');show('remove-logo',false);updatePreview();};
$('try-whatsapp').onclick=()=>{try{const contact=contactPayload(),recipient=contact.contactType==='username'?contact.whatsappUsername:contact.phone.slice(1);const target='https://wa.me/'+encodeURIComponent(recipient)+'?text='+encodeURIComponent($('brand-message').value);window.open(target,'_blank','noopener,noreferrer');}catch(e){error('editor-error',e.message);}};
$('brand-form').addEventListener('submit',async e=>{e.preventDefault();if(logoBusy)return;error('editor-error','');$('save-brand').disabled=true;try{const data={revision,...(personalMode?{personal:true,personalAlias:$('personal-alias').value}:{}),id:$('brand-id').value||undefined,name:$('brand-name').value,slug:$('brand-slug').value.trim(),...contactPayload(),message:$('brand-message').value,active:$('brand-active').checked,...(logoData!==undefined?{logoData}:{})};await api('save',data);closeEditor();currentView='brands';await load();toast(personalMode?'Tu WhatsApp personal está guardado.':editing?'Cambios guardados. Tu enlace sigue siendo el mismo.':'Marca creada. Ya puedes copiar y compartir su enlace.');}catch(err){error('editor-error',err.message);if(err.status===409&&!['SLUG_IN_TRASH','SLUG_EXISTS'].includes(err.code)){await load();closeEditor();toast(err.message+' Abre la marca de nuevo para editarla.');}}finally{$('save-brand').disabled=false;}});
async function prepareJobPhoto(file){
 if(!file)return null;
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Elige imágenes PNG, JPG o WebP.');
 if(file.size>8*1024*1024)throw new Error('Cada imagen debe ocupar menos de 8 MB.');
 const bitmap=await createImageBitmap(file);
 try{
  let scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height)),data='';
  for(let attempt=0;attempt<7;attempt++){
   const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
   const quality=[.82,.68,.54,.4,.4,.4,.4][attempt];data=canvas.toDataURL('image/webp',quality);
   if(data.length<=70000)return data;
   scale*=.78;
  }
  throw new Error('Una imagen quedó demasiado pesada. Elige una imagen más sencilla.');
 }finally{bitmap.close();}
}
function renderJobPreviews(){
 const area=$('job-photo-previews');area.replaceChildren();
 if(!jobPhotos.length){area.hidden=true;return;}
 area.hidden=false;
 jobPhotos.forEach((data,index)=>{
  const label=el('label','job-photo-choice'+(index===jobCoverIndex?' is-cover':''));
  const image=el('img','job-photo-choice-image');image.src=data;image.alt='Imagen '+(index+1)+' del trabajo';
  const radio=document.createElement('input');radio.type='radio';radio.name='job-cover';radio.value=String(index);radio.checked=index===jobCoverIndex;radio.setAttribute('aria-label','Usar imagen '+(index+1)+' como portada');
  const caption=el('span','job-photo-choice-caption',index===jobCoverIndex?'Portada principal':'Elegir como portada');
  label.append(image,radio,caption);area.append(label);
 });
}
function renderJobs(){
 const list=$('jobs-list'),toolbar=$('jobs-edit-toolbar');list.replaceChildren();toolbar.replaceChildren();
 $('jobs-status').textContent=jobItems.length?jobItems.length+' trabajo'+(jobItems.length===1?'':'s')+' publicado'+(jobItems.length===1?'':'s')+'.':'Todavía no hay trabajos publicados.';
 if(jobItems.length){
  const edit=el('button','button secondary','Editar');edit.type='button';edit.dataset.editJob=jobItems[0].id;
  if(jobItems.length>1){
   const select=document.createElement('select');select.className='job-edit-select';select.setAttribute('aria-label','Seleccionar publicación para editar');
   jobItems.forEach(job=>{const option=document.createElement('option');option.value=job.id;option.textContent=job.title;select.append(option);});
   select.addEventListener('change',()=>{edit.dataset.editJob=select.value;});
   toolbar.append(select);
  }
  toolbar.append(edit);
 }
 for(const job of jobItems){
  const card=el('article','job-admin-card'),gallery=el('div','job-admin-gallery');
  const urls=Array.isArray(job.photoUrls)&&job.photoUrls.length?job.photoUrls:[job.photoUrl];
  urls.filter(Boolean).forEach((url,index)=>{const photo=el('img',index===0?'job-admin-photo is-cover':'job-admin-photo');photo.src=url;photo.alt=(index===0?'Portada del trabajo: ':'Imagen adicional de ')+job.title;gallery.append(photo);});
  const body=el('div','job-admin-copy'),title=el('h3','',job.title),description=el('p','',job.description);
  const actions=el('div','job-admin-actions'),remove=el('button','button danger','Quitar publicación');
  remove.type='button';remove.dataset.removeJob=job.id;
  body.append(title,description);if(job.pay||job.city){const details=el('p','job-admin-meta',[job.pay,job.city].filter(Boolean).join(' · '));body.append(details);}
  actions.append(remove);body.append(actions);card.append(gallery,body);list.append(card);
 }
}
async function loadJobs(){
 $('jobs-status').textContent='Cargando…';
 try{const data=await api('jobs');jobItems=data.items||[];renderJobs();}
 catch(err){$('jobs-status').textContent=err.message;}
}
function clearJobEditor(){
 $('job-form').reset();jobPhotos=[];jobCoverIndex=0;editingJobId=null;renderJobPreviews();
 $('job-current-photo-list').replaceChildren();show('job-current-photos',false);
 $('job-photos').required=true;$('job-form-heading').textContent='Publicar una oportunidad';$('job-submit').textContent='Publicar trabajo';show('job-cancel-edit',false);
 $('job-message').textContent='';error('job-error','');
}
function editJob(job){
 editingJobId=job.id;$('job-title').value=job.title||'';$('job-description').value=job.description||'';
 $('job-pay').value=job.pay||'';$('job-city').value=job.city||'';$('job-phone').value=job.phone||'';
 jobPhotos=[];jobCoverIndex=0;renderJobPreviews();
 const urls=Array.isArray(job.photoUrls)&&job.photoUrls.length?job.photoUrls:[job.photoUrl];
 const list=$('job-current-photo-list');list.replaceChildren();
 urls.filter(Boolean).forEach((url,index)=>{const image=el('img','job-current-photo');image.src=url;image.alt=(index===0?'Portada actual: ':'Imagen actual: ')+job.title;list.append(image);});
 show('job-current-photos',list.childElementCount>0);$('job-photos').required=false;
 $('job-form-heading').textContent='Editar publicación';$('job-submit').textContent='Guardar cambios';show('job-cancel-edit');
 $('job-message').textContent='Puedes editar los datos o elegir nuevas imágenes. Si no las reemplazas, se conservarán.';$('job-form').scrollIntoView({behavior:'smooth',block:'start'});
}
$('job-photos').addEventListener('change',async event=>{
 error('job-error','');const files=Array.from(event.target.files||[]);
 if(files.length>5){jobPhotos=[];jobCoverIndex=0;renderJobPreviews();event.target.value='';return error('job-error','Puedes agregar hasta 5 imágenes por trabajo.');}
 try{jobPhotos=await Promise.all(files.map(prepareJobPhoto));jobCoverIndex=0;renderJobPreviews();}
 catch(err){jobPhotos=[];jobCoverIndex=0;renderJobPreviews();event.target.value='';error('job-error',err.message);}
});
$('job-photo-previews').addEventListener('change',event=>{
 const radio=event.target.closest('input[name="job-cover"]');if(!radio)return;
 jobCoverIndex=Number(radio.value);renderJobPreviews();
});
$('job-cancel-edit').addEventListener('click',clearJobEditor);
$('job-form').addEventListener('submit',async event=>{
 event.preventDefault();error('job-error','');
 if(!editingJobId&&!jobPhotos.length)return error('job-error','Selecciona al menos una imagen para el trabajo.');
 const payload={title:$('job-title').value.trim(),description:$('job-description').value.trim(),pay:$('job-pay').value.trim(),city:$('job-city').value.trim(),phone:$('job-phone').value.trim()};
 if(jobPhotos.length)payload.photos=[jobPhotos[jobCoverIndex],...jobPhotos.filter((_,index)=>index!==jobCoverIndex)];
 if(editingJobId)payload.id=editingJobId;
 const button=$('job-submit');button.disabled=true;$('job-message').textContent=editingJobId?'Guardando cambios…':'Publicando…';
 try{const wasEditing=!!editingJobId;await api(wasEditing?'job-update':'job-create',payload);clearJobEditor();if(!wasEditing)$('job-message').textContent='Trabajo publicado.';toast(wasEditing?'Publicación actualizada.':'Trabajo publicado.');await loadJobs();}
 catch(err){error('job-error',err.message);$('job-message').textContent='';}
 finally{button.disabled=false;}
});
$('jobs-panel').addEventListener('click',async event=>{
 const editButton=event.target.closest('[data-edit-job]');
 if(editButton){const job=jobItems.find(item=>item.id===editButton.dataset.editJob);if(job)editJob(job);return;}
 const button=event.target.closest('[data-remove-job]');if(!button)return;
 const job=jobItems.find(item=>item.id===button.dataset.removeJob);if(!job||!confirm('¿Quitar la publicación “'+job.title+'”?'))return;
 button.disabled=true;try{await api('job-delete',{id:job.id});jobItems=jobItems.filter(item=>item.id!==job.id);renderJobs();toast('Publicación quitada.');}catch(err){button.disabled=false;toast(err.message);}
});
let donationCurrentCents=null;
const donationFormat=new Intl.NumberFormat('es-PE',{minimumFractionDigits:2,maximumFractionDigits:2});
async function loadDonationTotal(){try{const data=await api('donation-total');donationCurrentCents=Math.round(data.recaudado*100);$('donation-total').textContent='S/ '+donationFormat.format(data.recaudado);}catch(e){donationCurrentCents=null;$('donation-total').textContent='No disponible';$('donation-message').textContent=e.message;}}
$('donation-form').addEventListener('submit',async e=>{e.preventDefault();const field=$('donation-amount'),button=$('donation-submit'),msg=$('donation-message');const raw=field.value;if(!/^\d+(?:\.\d{1,2})?$/.test(raw)){msg.textContent='Escribe un monto válido.';return;}const parts=raw.split('.'),cents=Number(parts[0])*100+Number((parts[1]||'').padEnd(2,'0'));if(!Number.isSafeInteger(cents)||cents<=0){msg.textContent='Escribe un monto mayor que cero.';return;}button.disabled=true;msg.textContent='Guardando…';try{const result=await api('donation-add',{cents});donationCurrentCents=Math.round(result.recaudado*100);$('donation-total').textContent='S/ '+donationFormat.format(result.recaudado);field.value='';msg.textContent='Aporte registrado.';}catch(err){msg.textContent=err.message+' Comprueba el total antes de volver a intentar.';await loadDonationTotal();}finally{button.disabled=false;}});
$('donation-correct-form').addEventListener('submit',async e=>{e.preventDefault();const field=$('donation-correct-amount'),button=$('donation-correct-submit'),msg=$('donation-correct-message'),raw=field.value;if(!/^\d+(?:\.\d{1,2})?$/.test(raw)||donationCurrentCents===null){msg.textContent='Verifica el total actual y escribe un monto válido.';return;}const parts=raw.split('.'),cents=Number(parts[0])*100+Number((parts[1]||'').padEnd(2,'0'));if(!Number.isSafeInteger(cents)||cents<0||cents>100000000){msg.textContent='Escribe un total válido.';return;}if(!confirm('¿Cambiar el total de S/ '+donationFormat.format(donationCurrentCents/100)+' a S/ '+donationFormat.format(cents/100)+'?'))return;button.disabled=true;msg.textContent='Guardando…';try{const result=await api('donation-correct',{cents,expectedCents:donationCurrentCents});donationCurrentCents=Math.round(result.recaudado*100);$('donation-total').textContent='S/ '+donationFormat.format(result.recaudado);field.value='';msg.textContent='Total corregido.';}catch(err){msg.textContent=err.message;await loadDonationTotal();}finally{button.disabled=false;}});
async function initPanel(){try{const status=await api('status');recoveryChannels=status.recoveryChannels||{email:false,sms:false};if(status.authenticated)await enter(status);else if(status.configured)showAuth(false);else if(initialToken)showAuth(true);else{$('auth-loading').replaceChildren(el('h2','','Configuración privada'),el('p','','Abre el enlace privado de configuración inicial para crear tu cuenta de administrador.'));}}catch(e){$('auth-loading').replaceChildren(el('h2','','No se pudo abrir Enlaces'),el('p','',e.message));}}
document.addEventListener('DOMContentLoaded',initPanel,{once:true});









