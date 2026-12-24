import assert from 'node:assert/strict';
import worker from '../worker/index.js';
const oldFetch=globalThis.fetch,oldCache=globalThis.caches;
const calls=[],cache=new Map();
globalThis.caches={default:{match:async k=>cache.get(k.url)?.clone(),put:async(k,r)=>cache.set(k.url,r.clone())}};
globalThis.fetch=async url=>{
 calls.push(url);if(url.pathname.includes('AsosDaly'))return new Response(JSON.stringify({response:{header:{resultCode:'30'}}}));
 const item=url.pathname.includes('AsosHourly')?[{tm:'2026-12-24 23:00',ta:'2'}]:[{dataTime:'2026-12-24 23:00',pm10Value:'20'}];
 return new Response(JSON.stringify({response:{header:{resultCode:'00'},body:{items:{item}}}}));
};
const run=async(q='hours=12&days=3&asos=108')=>{const waits=[];const r=await worker.fetch(new Request('https://worker.test/api?lat=37.57&lon=126.93&station=서울&history=1&'+q),{DATA_GO_KR_KEY:'fixture-secret'},{waitUntil:p=>waits.push(p)});await Promise.all(waits);return {status:r.status,data:await r.json()}};
try{const r=await run();assert.equal(r.status,200);assert.equal(calls.length,3);assert.equal(r.data.hourly.length,1);assert.equal(r.data.air.length,1);assert.equal(r.data.diagnostics.daily,'API 30');assert.equal(calls.find(u=>u.pathname.includes('Arpltn')).searchParams.get('dataTerm'),'MONTH');assert.ok(!JSON.stringify(r).includes('fixture-secret'));await run();assert.equal(calls.length,3);assert.equal((await run('hours=100&days=30&asos=foo')).status,400);console.log('PASS: history upstreams, isolated optional failure, cache, validation, secret protection')}finally{globalThis.fetch=oldFetch;globalThis.caches=oldCache}
