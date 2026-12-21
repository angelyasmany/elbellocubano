(function(root){
  'use strict';
  function inApp(ua){return /TikTok|musical[_\. ]?ly|Bytedance|aweme|trill|ttwebview|musicalite/i.test(ua||'');}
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
  modal.innerHTML='<section class="ebc-wa-dialog" role="dialog" aria-modal="true" aria-labelledby="ebc-wa-status"><button type="button" class="ebc-wa-close" aria-label="Cerrar">×</button><div class="ebc-wa-check" aria-hidden="true" hidden>✓</div><h2 id="ebc-wa-status" role="status" aria-live="polite">Copiar número</h2><div class="ebc-wa-contact"><svg class="ebc-wa-contact-icon" focusable="false" aria-hidden="true" viewBox="0 0 32 32"><path fill="currentColor" d="M16 2.5A13.4 13.4 0 0 0 4.5 22.8L2.6 29l6.5-1.8A13.5 13.5 0 1 0 16 2.5Zm0 24.3a10.8 10.8 0 0 1-5.5-1.5l-.4-.2-3.8 1.1 1.1-3.7-.3-.4A10.8 10.8 0 1 1 16 26.8Zm6.1-8.1c-.3-.2-1.8-.9-2.1-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-.9 1.1-.2.1-.4.1-.7 0-.3-.2-1.2-.5-2.2-1.4-.8-.7-1.4-1.6-1.6-1.9-.2-.3 0-.5.2-.6l.5-.6c.1-.2.2-.4.1-.6l-.9-2.2c-.2-.5-.4-.4-.7-.4h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.6s1.2 2.9 1.3 3.1c.2.2 2.4 3.7 5.8 5.1.8.4 1.4.5 1.9.6.8.1 1.5.1 2.1-.1.6-.2 1.8-.8 2.1-1.6.3-.7.3-1.4.2-1.6-.1-.2-.3-.3-.6-.5Z"/></svg><input class="ebc-wa-value" readonly aria-label="Contacto de WhatsApp" autocomplete="off"></div><button class="ebc-wa-action" type="button">Copiar número</button></section>';
  doc.body.append(modal);
  const close=modal.querySelector('.ebc-wa-close'),check=modal.querySelector('.ebc-wa-check'),status=modal.querySelector('#ebc-wa-status'),field=modal.querySelector('.ebc-wa-value'),action=modal.querySelector('.ebc-wa-action');
  let current=null,previous=null,sequence=0;
  function legacyCopy(text){
    const node=doc.createElement('textarea');node.value=text;node.readOnly=true;node.style.cssText='position:fixed;top:0;left:-9999px;opacity:0;font-size:16px';doc.body.append(node);node.focus();node.select();let ok=false;
    try{ok=doc.execCommand('copy')===true;}catch(_){}node.remove();return ok;
  }
  function result(ok,seq){
    if(seq!==sequence||!current||modal.hidden)return;
    const name=current.kind==='number'?'Número':'Usuario';
    status.textContent=ok?name+' copiado':'Copia '+(current.kind==='number'?'el número':'el usuario');
    check.hidden=!ok;action.textContent=ok?current.cta:'Copiar '+(current.kind==='number'?'número':'usuario');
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
    previous=modal.hidden?doc.activeElement:previous;current={...parsed,cta:(cta||'Escríbenos').replace(/ al WhatsApp\b/gi,'')};modal.hidden=false;field.value=parsed.display;field.style.width=(parsed.display.length+1)+'ch';
    action.title='Copiar '+(parsed.kind==='number'?'número':'usuario')+' de WhatsApp';
    result(false,sequence);copyContact();close.focus({preventScroll:true});return true;
  }
  function hide(){modal.hidden=true;sequence++;current=null;if(previous?.focus)previous.focus({preventScroll:true});}
  close.addEventListener('click',hide);action.addEventListener('click',copyContact);field.addEventListener('click',()=>{field.focus();field.select();});
  modal.addEventListener('click',e=>{if(e.target===modal)hide();});
  doc.addEventListener('keydown',e=>{
    if(modal.hidden)return;
    if(e.key==='Escape'){e.preventDefault();hide();}
    if(e.key==='Tab'){
      const items=[close,field,action];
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
      // TikTok blocks secondary links; copy the agency contact directly on the home card.
      if(kind==='envio')return {href:'https://wa.me/51972580509',cta:'Escríbenos y envía'};
      if(kind==='promocion')return {href:'https://wa.me/51964912979?text='+encodeURIComponent('Hola, Bello Cubano. Quiero promocionar mi negocio.'),cta:'Escríbeme y promociónate'};
      const a=service.querySelector('a.action');if(a&&parseContact(a.href))return {href:a.href,cta:kind==='musica'?'Escríbeme y matricula':kind==='paquetes'?'Escríbenos y envía':a.dataset.waCta};
    }
    const a=target.closest('a[href]');if(a&&parseContact(a.href))return {href:a.href,cta:a.dataset.waCta||'Escríbenos'};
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
