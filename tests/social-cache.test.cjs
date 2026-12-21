'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createCounter,FRESH_MS,RETAIN_MS}=require('../server/social-cache.cjs');

function fixture(){
 let time=Date.UTC(2026,0,1),calls=0,fail=false;
 const sharedStore=new Map();
 const shared={async get(key){return sharedStore.get(key)},async set(key,value,options){assert.equal(options.ttl,86400);sharedStore.set(key,value)}};
 const reader=()=>createCounter('test',{now:()=>time,store:new Map(),getShared:async()=>shared});
 const query=async()=>{calls++;if(fail)throw Error('offline');return {count:100+calls,source_stale:false,updated_at:new Date(time).toISOString()}};
 return {reader,query,advance:ms=>{time+=ms},fail:()=>{fail=true},calls:()=>calls,time:()=>time};
}

test('same instance and cold instances reuse the verified value for exactly five minutes',async()=>{
 const f=fixture(),read=f.reader();
 const [a,b]=await Promise.all([read(f.query),read(f.query)]);
 assert.equal(a.data.count,101);assert.deepEqual(a,b);assert.equal(f.calls(),1);
 assert.equal(a.cacheControl,'public, max-age=0, s-maxage=300');
 f.advance(FRESH_MS-1000);
 const c=await f.reader()(f.query);
 assert.equal(c.data.count,101);assert.equal(c.cacheControl,'public, max-age=0, s-maxage=1');assert.equal(f.calls(),1);
 f.advance(1000);
 const d=await f.reader()(f.query);
 assert.equal(d.data.count,102);assert.equal(f.calls(),2);
});

test('cache retains original reading and date when the social provider fails',async()=>{
 const f=fixture(),first=await f.reader()(f.query);
 f.advance(FRESH_MS);f.fail();
 const result=await f.reader()(f.query);
 assert.equal(result.data.count,first.data.count);assert.equal(result.data.updated_at,first.data.updated_at);
 assert.equal(result.data.source_stale,true);assert.equal(f.calls(),2);
 await f.reader()(f.query);assert.equal(f.calls(),2);
 f.advance(RETAIN_MS);
 await assert.rejects(f.reader()(f.query),/No hay una cifra/);
});

test('failure with no verified figure is not represented as zero and respects retry interval',async()=>{
 const f=fixture();f.fail();
 await assert.rejects(f.reader()(f.query),/No hay una cifra/);
 await assert.rejects(f.reader()(f.query),/No hay una cifra/);
 assert.equal(f.calls(),1);
 f.advance(FRESH_MS);
 await assert.rejects(f.reader()(f.query),/No hay una cifra/);
 assert.equal(f.calls(),2);
});

test('an older provider reading cannot replace the more recent verified figure',async()=>{
 const f=fixture(),read=f.reader(),initial=await read(f.query);
 f.advance(FRESH_MS);
 const res=await read(async()=>({count:999,source_stale:true,updated_at:new Date(f.time()-FRESH_MS-1000).toISOString()}));
 assert.equal(res.data.count,initial.data.count);assert.equal(res.data.source_stale,true);
});

test('a disabled or failing shared cache does not prevent serving counts',async()=>{
 const read=createCounter('unavailable',{store:new Map(),getShared:async()=>{throw Error('disabled')}});
 const result=await read(async()=>({count:42,source_stale:false,updated_at:new Date().toISOString()}));
 assert.equal(result.data.count,42);
});

test('all four API routes serve their existing fields and cache repeated requests',async()=>{
 const oldFetch=global.fetch,oldToken=process.env.FACEBOOK_PAGE_ACCESS_TOKEN,oldKey=process.env.YOUTUBE_API_KEY;
 process.env.FACEBOOK_PAGE_ACCESS_TOKEN='fake-test-token';process.env.YOUTUBE_API_KEY='fake-test-key';
 const calls=[];
 global.fetch=async url=>{
  const u=String(url);calls.push(u);
  if(u.includes('graph.facebook.com')){
   if(u.includes('120936420978175'))return Response.json({id:'120936420978175',followers_count:123});
   return Response.json({id:'17841405500604008',username:'elbellocubano',followers_count:456});
  }
  if(u.includes('/user/data/'))return Response.json({success:true,id:'elbellocubano7',userId:'1234'});
  if(u.includes('/user/stats/'))return Response.json({success:true,followerCount:1000});
  if(u.includes('googleapis.com'))return Response.json({items:[{id:'UCVvsVVbc0W8KIL1kRkIqWxQ',statistics:{subscriberCount:'789'}}]});
  throw Error('Unexpected fetch '+u);
 };
 try{
  const routes=[['facebook','count',123],['instagram','count',456],['tiktok','tiktok',1000],['youtube','count',789]];
  for(const [route,field,expected] of routes){
   const handler=require('../api/'+route+'.js');
   const invoke=async()=>{
    const response={headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v},status(v){this.code=v;return this},json(v){this.body=v;return this}};
    await handler({method:'GET'},response);return response;
   };
   const a=await invoke(),count=calls.length,b=await invoke();
   assert.equal(a.code,200,route);assert.equal(a.body[field],expected,route);
   assert.equal(a.body.consulta_ok,true);assert.equal(b.body[field],expected);
   assert.match(a.headers['cache-control'],/s-maxage=(299|300)$/);
   assert.equal(calls.length,count,route+' made an extra upstream request');
  }
  assert.equal(calls.length,5);
 }finally{
  global.fetch=oldFetch;
  if(oldToken===undefined)delete process.env.FACEBOOK_PAGE_ACCESS_TOKEN;else process.env.FACEBOOK_PAGE_ACCESS_TOKEN=oldToken;
  if(oldKey===undefined)delete process.env.YOUTUBE_API_KEY;else process.env.YOUTUBE_API_KEY=oldKey;
 }
});
