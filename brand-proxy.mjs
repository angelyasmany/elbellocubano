import { next, rewrite } from '@vercel/functions';

const suffix='.elbellocubano.com';
export default function brandProxy(request) {
  const url=new URL(request.url);
  const host=url.hostname.toLowerCase();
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
