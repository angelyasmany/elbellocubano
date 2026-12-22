'use strict';
(() => {
  // Only the public website sends Vercel Web Analytics page views.
  // The links panel and brand domains use their own server-side analytics.
  const hosts=new Set(['elbellocubano.com','www.elbellocubano.com']);
  const pages=new Set(['/','/index','/index.html','/promociones','/promociones.html','/enviar-dinero','/enviar-dinero.html','/tienda-de-instrumentos','/tienda-de-instrumentos.html','/masajes-profesionales','/masajes-profesionales.html','/limpieza-de-tanques','/limpieza-de-tanques.html']);
  function allowed(raw){
    try{
      const u=new URL(raw,location.origin);
      return u.protocol==='https:'&&hosts.has(u.hostname)&&pages.has(u.pathname.replace(/\/$/,'')||'/');
    }catch{return false;}
  }
  if(!allowed(location.href))return;
  window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments);};
  window.va('beforeSend',event=>event&&typeof event.url==='string'&&allowed(event.url)?event:null);
  const script=document.createElement('script');
  script.src='/_vercel/insights/script.js';script.defer=true;
  document.head.append(script);
})();
