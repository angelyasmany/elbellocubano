(function(root){
  'use strict';
  function inApp(ua){return /TikTok|musical[_\. ]?ly|Bytedance|aweme|trill|ttwebview|musicalite|Instagram|FBAN|FBAV|FB_IAB|FB4A|FBIOS|Snapchat/i.test(ua||'');}
  function parseContact(href){
    try{
      const url=new URL(href);
      if(url.protocol!=='https:'||url.hostname!=='wa.me'||url.username||url.password)return null;
      const value=decodeURIComponent(url.pathname.replace(/^\/+|\/+$/g,''));
      if(/^[1-9]\d{7,14}$/.test(value)){
        if(value.startsWith('51')&&![10,11].includes(value.length))return null;
        const display=value.length===11&&value.startsWith('51')?value.replace(/^(51)(\d{3})(\d{3})(\d{3})$/,'+$1 $2 $3 $4'):'+'+value;
        return {value:'+'+value,display,url:url.href,kind:'number'};
      }
      if(/^[a-zA-Z0-9_.]{3,35}$/.test(value)&&!/^[0-9]+$/.test(value))return {value:'@'+value,display:'@'+value,url:url.href,kind:'username'};
    }catch(_){}
    return null;
  }
  if(typeof module==='object'&&module.exports){module.exports={inApp,parseContact};return;}
  if(!inApp(root.navigator.userAgent))return;
  const doc=root.document;
  doc.documentElement.classList.add('ebc-inapp-wa');
  const modal=doc.createElement('div');
  modal.id='ebc-wa-overlay';modal.className='ebc-wa-overlay';modal.hidden=true;
  modal.innerHTML='<section class="ebc-wa-dialog" role="dialog" aria-modal="true" aria-labelledby="ebc-wa-status"><button type="button" class="ebc-wa-close" aria-label="Cerrar">×</button><div class="ebc-wa-check" aria-hidden="true" hidden>✓</div><h2 id="ebc-wa-status" role="status" aria-live="polite">Copiar número</h2><input class="ebc-wa-value" readonly aria-label="Contacto de WhatsApp" autocomplete="off"><button class="ebc-wa-copy" type="button" hidden>Copiar número</button><a class="ebc-wa-action" target="_blank" rel="noopener noreferrer">Escríbenos al WhatsApp</a></section>';
  doc.body.append(modal);
  const close=modal.querySelector('.ebc-wa-close'),check=modal.querySelector('.ebc-wa-check'),status=modal.querySelector('#ebc-wa-status'),field=modal.querySelector('.ebc-wa-value'),copy=modal.querySelector('.ebc-wa-copy'),action=modal.querySelector('.ebc-wa-action');
  let current=null,previous=null,sequence=0;
  function legacyCopy(text){
    const node=doc.createElement('textarea');node.value=text;node.readOnly=true;node.style.cssText='position:fixed;top:0;left:-9999px;opacity:0;font-size:16px';doc.body.append(node);node.focus();node.select();let ok=false;
    try{ok=doc.execCommand('copy')===true;}catch(_){}node.remove();return ok;
  }
  function result(ok,seq){
    if(seq!==sequence||!current||modal.hidden)return;
    const name=current.kind==='number'?'Número':'Usuario';
    status.textContent=ok?name+' copiado':'Copia '+(current.kind==='number'?'el número':'el usuario');
    check.hidden=!ok;copy.hidden=ok;copy.textContent='Copiar '+(current.kind==='number'?'número':'usuario');
  }
  function copyContact(){
    if(!current)return;
    const seq=++sequence, value=current.value;
    if(legacyCopy(value)){result(true,seq);return;}
    if(root.navigator.clipboard?.writeText){root.navigator.clipboard.writeText(value).then(()=>result(true,seq),()=>result(false,seq));}
    else result(false,seq);
  }
  function show(href,cta){
    const parsed=parseContact(href);if(!parsed)return false;
    previous=modal.hidden?doc.activeElement:previous;current=parsed;modal.hidden=false;field.value=parsed.display;
    action.href=parsed.url;action.textContent=cta||'Escríbenos al WhatsApp';
    result(false,sequence);copyContact();close.focus({preventScroll:true});return true;
  }
  function hide(){modal.hidden=true;sequence++;current=null;if(previous?.focus)previous.focus({preventScroll:true});}
  close.addEventListener('click',hide);copy.addEventListener('click',copyContact);field.addEventListener('click',()=>{field.focus();field.select();});
  modal.addEventListener('click',e=>{if(e.target===modal)hide();});
  doc.addEventListener('keydown',e=>{
    if(modal.hidden)return;
    if(e.key==='Escape'){e.preventDefault();hide();}
    if(e.key==='Tab'){
      const items=[close,field,...(copy.hidden?[]:[copy]),action];
      if(e.shiftKey&&doc.activeElement===items[0]){e.preventDefault();items[items.length-1].focus();}
      else if(!e.shiftKey&&doc.activeElement===items[items.length-1]){e.preventDefault();items[0].focus();}
    }
  });
  root.BelloWhatsAppContact={show,inApp:true};
  function linkFor(target){
    if(!target?.closest||target.closest('#ebc-wa-overlay'))return null;
    const service=target.closest('#services .service');
    if(service){
      const kind=service.dataset.kind;
      // Keep the money service navigating to its calculator, not a generic chat.
      if(kind==='envio')return null;
      if(kind==='promocion')return {href:'https://wa.me/51964912979?text='+encodeURIComponent('Hola, Bello Cubano. Quiero promocionar mi negocio.'),cta:'Escríbeme al WhatsApp y promociónate'};
      const a=service.querySelector('a.action');if(a&&parseContact(a.href))return {href:a.href,cta:kind==='musica'?'Escríbeme al WhatsApp y matricúlate':kind==='paquetes'?'Escríbenos al WhatsApp y envía':a.dataset.waCta};
    }
    const a=target.closest('a[href]');if(a&&parseContact(a.href))return {href:a.href,cta:a.dataset.waCta||'Escríbenos al WhatsApp'};
    return null;
  }
  doc.addEventListener('click',e=>{
    if(!modal.hidden||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    const link=linkFor(e.target);if(link&&show(link.href,link.cta)){e.preventDefault();e.stopImmediatePropagation();}
  },true);
  doc.addEventListener('keydown',e=>{
    if(!modal.hidden||!['Enter',' '].includes(e.key))return;
    const card=e.target.closest?.('#services .service');if(!card||card!==e.target)return;
    const link=linkFor(card);if(link&&show(link.href,link.cta)){e.preventDefault();e.stopImmediatePropagation();}
  },true);
})(typeof window==='undefined'?globalThis:window);
