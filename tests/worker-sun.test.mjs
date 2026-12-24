import assert from 'node:assert/strict';
import worker from '../worker/index.js';
const RealDate=Date,realFetch=globalThis.fetch,realCaches=globalThis.caches;
let clock=RealDate.parse('2026-12-24T22:40:00+09:00'),calls=[],entries=new Map(),mode='xml';
globalThis.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[clock]))}static now(){return clock}};
globalThis.caches={default:{match:async req=>{const e=entries.get(req.url);return e&&e.expires>clock?e.response.clone():undefined},put:async(req,response)=>{const sec=Number(response.headers.get('Cache-Control').split('=')[1]);entries.set(req.url,{response:response.clone(),expires:clock+sec*1000})}}};
globalThis.fetch=async url=>{
 assert.match(url.pathname,/RiseSetInfoService\/getLCRiseSetInfo$/);
 const date=url.searchParams.get('locdate');calls.push({date,lat:url.searchParams.get('latitude'),lon:url.searchParams.get('longitude'),dnYn:url.searchParams.get('dnYn')});
 assert.equal(url.searchParams.get('serviceKey'),'fixture-secret');
 if(mode==='http')return new Response('unavailable',{status:503});
 if(mode==='json')return new Response(JSON.stringify({response:{header:{resultCode:'00'},body:{items:{item:{locdate:Number(date),sunrise:74400,sunset:171900,location:'서울'}}}}}));
 const resultCode=mode==='error'?'30':'00',sunrise=mode==='invalid'?'999999':'074400',dateValue=mode==='wrongDate'?'20261201':date;
 return new Response(`<?xml version="1.0" encoding="UTF-8"?><response><header><resultCode>${resultCode}</resultCode></header><body><items><item><locdate>${dateValue}</locdate><location>서울</location><sunrise> ${sunrise} </sunrise><sunset>171900</sunset></item></items></body></response>`);
};
const run=async (lat=37.5791,lon=126.9368,sun=1)=>{const pending=[];const r=await worker.fetch(new Request(`https://worker.test/api?lat=${lat}&lon=${lon}&weather=0&forecast=0&sun=${sun}`),{DATA_GO_KR_KEY:'fixture-secret'},{waitUntil:p=>pending.push(p)});await Promise.all(pending);return {data:await r.json(),ttl:Number(r.headers.get('Cache-Control').split('=')[1])}};
try{
 let r=await run();assert.deepEqual(r.data.sun,{date:'2026-12-24',sunrise:'07:44',sunset:'17:19',location:'서울',lat:'37.5791',lon:'126.9368'});assert.equal(r.data.workerVersion,'0.1.132');assert.equal(calls[0].dnYn,'Y');assert.equal(calls.length,1);
 clock+=15*60000;await run();assert.equal(calls.length,1,'independent solar cache outlives weather cache');
 await run(37.5792);assert.equal(calls.length,2,'different coordinate in same weather grid must not use prior cache');
 await run(26.21,127.68);assert.equal(calls.length,2,'overseas bypass');
 await run(37.5791,126.9368,0);assert.equal(calls.length,2,'disabled bypass');
 clock=RealDate.parse('2026-12-25T00:00:01+09:00');r=await run();assert.equal(r.data.sun.date,'2026-12-25');assert.equal(calls.length,3,'date rollover');
 mode='json';entries.clear();r=await run();assert.equal(r.data.sun.sunrise,'07:44');
 for(const scenario of ['http','error','invalid','wrongDate']){mode=scenario;entries.clear();r=await run();assert.equal(r.data.sun,undefined);assert.equal(r.data.errors.length,0,'optional astronomy failure does not invalidate other data');assert.ok(r.data.diagnostics.sun);assert.equal(r.ttl,120);assert.ok(!JSON.stringify(r).includes('fixture-secret'))}
 console.log('PASS: KASI request, XML/JSON, same-day coordinate cache, date rollover, optional failure, invalid response rejection, no credential leakage');
}finally{globalThis.Date=RealDate;globalThis.fetch=realFetch;globalThis.caches=realCaches}
