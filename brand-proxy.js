import { next, rewrite } from '@vercel/functions';

const suffix='.elbellocubano.com';
export default function brandProxy(request) {
  const url=new URL(request.url);
  const host=url.hostname.toLowerCase();
  // Clean ChatGPT attribution only on navigable site URLs; never alter API calls or POST bodies.
  // Match tracking names/values and equivalent standalone referral values, not business data.
  const siteHost=host==='elbellocubano.com'||host.endsWith(suffix);
  if(siteHost&&['GET','HEAD'].includes(request.method)&&!/^\/api(?:\/|$)/i.test(url.pathname)){
    const entries=[...url.searchParams.entries()];
    const chat=/chat[\s_-]*gpt/i;
    const standalone=/^(?:https?:\/\/)?(?:www\.)?chat[\s_-]*gpt(?:\.com)?(?:[\/?#].*)?$/i;
    const tracking=/^(?:utm(?:_|$)|ref(?:errer|erral)?(?:_|$)|source(?:_|$)|from(?:_|$)|origin(?:_|$)|campaign(?:_|$)|medium(?:_|$))/i;
    let cleaned=false,chatUtm=false;
    for(const [key,value] of entries){
      // Keep operational query parameters even when a user has a literal username or search term "chatgpt".
      if(/^(?:slug|action|id|asset|v|period|text|q|query|search|token|code|key|configurar|redirect|return|next)$/i.test(key))continue;
      if(chat.test(key)||(tracking.test(key)&&chat.test(value))||standalone.test(value.trim())){
        if(/^utm_/i.test(key))chatUtm=true;
        url.searchParams.delete(key,value);cleaned=true;
      }
    }
    // If the only source was ChatGPT, remove its remaining UTM campaign tags as well.
    if(chatUtm&&!entries.some(([key,value])=>/^utm_source$/i.test(key)&&!chat.test(value))){
      for(const key of [...url.searchParams.keys()])if(/^utm_/i.test(key))url.searchParams.delete(key);
    }
    if(cleaned)return new Response(null,{status:307,headers:{Location:url.toString(),'Cache-Control':'no-store'}});
  }
  // Serve the donation page on its own hostname while keeping other subdomains intact.
  if(host==='ayuda-pa-cuba.elbellocubano.com') {
    if(!['GET','HEAD'].includes(request.method))return new Response('No disponible.',{status:405});
    let campaignPath=url.pathname;try{campaignPath=decodeURIComponent(campaignPath);}catch{}
    if(/^\/[\u200b-\u200d\u2060\ufeff]*\/?$/.test(campaignPath)){url.pathname='/ayuda-pa-cuba.html';return rewrite(url);}
    if(url.pathname.startsWith('/assets/') || (url.pathname==='/api/enlaces' && url.searchParams.get('action')==='donation-total'))return next();
    const destination=new URL(url.pathname+url.search,'https://elbellocubano.com');
    return new Response(null,{status:307,headers:{Location:destination.toString(),'Cache-Control':'no-store'}});
  }
  // The canonical site, www, and deployment previews keep their existing routes.
  if(!host.endsWith(suffix)||host==='www'+suffix)return next();
  const slug=host.slice(0,-suffix.length);
  if(!/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/.test(slug)||url.pathname!=='/') {
    return new Response('Enlace no disponible.',{status:404,headers:{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'}});
  }
  // Run before static files/cache so the host root reaches the public link API.
  url.pathname='/api/link';
  url.searchParams.delete('asset');
  url.searchParams.delete('subdomainPath');
  url.searchParams.set('slug',slug);
  return rewrite(url);
}
