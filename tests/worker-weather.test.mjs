import assert from 'node:assert/strict';
import worker from '../worker/index.js';
const RealDate=Date,realFetch=globalThis.fetch,realCaches=globalThis.caches;
let clock=RealDate.parse('2026-12-24T22:40:00+09:00'),calls=[],entries=new Map(),mode='latest';
globalThis.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[clock]))}static now(){return clock}};
globalThis.caches={default:{match:async req=>{const entry=entries.get(req.url);return entry&&entry.expires>clock?entry.response.clone():undefined},put:async(req,response)=>{const seconds=Number(response.headers.get('Cache-Control').split('=')[1]);entries.set(req.url,{response:response.clone(),expires:clock+seconds*1000})}}};
globalThis.fetch=async url=>{
 assert.ok(url.pathname.endsWith('getUltraSrtNcst'));
 const d=url.searchParams.get('base_date'),h=url.searchParams.get('base_time');calls.push([d,h]);
 const latest=new RealDate(clock+9*3600000).getUTCHours().toString().padStart(2,'0')+'00';
 if(mode==='error'&&h===latest)throw Error('temporary failure');
 const items=mode==='missing'||mode==='fallback'&&h===latest?[]:[{baseDate:d,baseTime:mode==='mismatch'&&h===latest?'0100':h,category:'T1H',obsrValue:mode==='invalid'&&h===latest?'-999':'4.5'}];
 return new Response(JSON.stringify({response:{header:{resultCode:'00'},body:{items:{item:items}}}}));
};
const run=async()=>{const pending=[];const r=await worker.fetch(new Request('https://worker.test/api?lat=37.57&lon=126.93&weather=1&forecast=0'),{DATA_GO_KR_KEY:'fixture-secret'},{waitUntil:p=>pending.push(p)});await Promise.all(pending);return {data:await r.json(),ttl:Number(r.headers.get('Cache-Control').split('=')[1])}};
try{
 let r=await run();assert.deepEqual(calls,[['20261224','2200']]);assert.equal(r.data.weatherTime,'2026-12-24 22:00');assert.equal(r.ttl,600);assert.equal(r.data.workerVersion,'0.1.132');
 await run();assert.equal(calls.length,1);
 for(const scenario of ['fallback','error','mismatch','invalid']){
  mode=scenario;entries.clear();calls=[];r=await run();assert.deepEqual(calls,[['20261224','2200'],['20261224','2100']]);assert.equal(r.data.weatherTime,'2026-12-24 21:00');assert.equal(r.data.errors.length,0);assert.equal(r.ttl,120);assert.ok(r.data.diagnostics.weather.attempts.length);
 }
 mode='missing';entries.clear();calls=[];r=await run();assert.equal(r.data.weatherTime,undefined);assert.deepEqual(r.data.errors,['weather']);assert.equal(r.ttl,60);
 mode='latest';clock=RealDate.parse('2026-12-24T22:59:40+09:00');entries.clear();calls=[];r=await run();assert.equal(r.ttl,20);
 clock=RealDate.parse('2026-12-24T23:00:00+09:00');r=await run();assert.equal(r.data.weatherTime,'2026-12-24 23:00');assert.equal(calls.length,2);
 mode='fallback';clock=RealDate.parse('2026-12-25T00:02:00+09:00');entries.clear();calls=[];r=await run();assert.deepEqual(calls,[['20261225','0000'],['20261224','2300']]);assert.equal(r.data.weatherTime,'2026-12-24 23:00');assert.equal(r.ttl,120);
 assert.ok(!JSON.stringify(r).includes('fixture-secret'));
 console.log('PASS: latest hour, fallback on no data/errors/invalid time or temperature, missing, cache reuse and boundary, midnight, no credential leakage');
}finally{globalThis.Date=RealDate;globalThis.fetch=realFetch;globalThis.caches=realCaches}
