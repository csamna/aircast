import assert from 'node:assert/strict';
import worker from '../worker/index.js';
const oldFetch=globalThis.fetch,oldCache=globalThis.caches,calls=[],cache=new Map();
const now=Date.now(),t=new Date(now-3600000+9*3600000).toISOString().slice(0,13).replace('T',' ')+':00';
globalThis.caches={default:{match:async k=>cache.get(k.url)?.clone(),put:async(k,r)=>cache.set(k.url,r.clone())}};
const stations=[
 {stationName:'중구',addr:'서울 중구',mangName:'도시대기',dmX:'37.56',dmY:'126.98'},
 {stationName:'중구',addr:'부산 중구',mangName:'도시대기',dmX:'35.1',dmY:'129.03'},
 {stationName:'서대문구',addr:'서울 서대문구',mangName:'도시대기',dmX:'37.58',dmY:'126.94'},
 {stationName:'오류',addr:'서울',mangName:'도시대기',dmX:'126',dmY:'37'}
];
const obs=[
 {stationName:'중구',sidoName:'부산',mangName:'도시대기',dataTime:t,pm10Value:'42',pm25Value:'19'},
 {stationName:'중구',mangName:'도시대기',dataTime:t,pm10Value:'99',pm25Value:'99'},
 {stationName:'서대문구',sidoName:'서울',mangName:'도시대기',dataTime:t,pm10Value:'-',pm25Value:'20',pm25Flag:'장비점검'},
 {stationName:'오류',sidoName:'서울',dataTime:t,pm10Value:'30'},
 {stationName:'서대문구',sidoName:'서울',mangName:'도시대기',dataTime:'2099-01-01 00:00',pm10Value:'22'}
];
let fail=false;
globalThis.fetch=async url=>{
 calls.push(url);
 if(fail)return new Response(JSON.stringify({response:{header:{resultCode:'30'}}}));
 const rows=url.pathname.includes('getMsrstnList')?stations:obs;
 return new Response(JSON.stringify({response:{header:{resultCode:'00'},body:{items:rows,totalCount:rows.length}}}));
};
async function run(env={DATA_GO_KR_KEY:'fixture-secret'}){
 const waits=[],r=await worker.fetch(new Request('https://worker.test/api?map=1'),env,{waitUntil:p=>waits.push(p)});
 await Promise.all(waits);return {status:r.status,data:await r.json()};
}
try{
 const r=await run();assert.equal(r.status,200);assert.equal(r.data.stations.length,2);
 assert.equal(r.data.stations[0].region,'부산');assert.equal(r.data.stations[0].pm10,42);assert.equal(r.data.stations[0].lat,35.1);
 assert.equal(r.data.stations[1].pm10,null);assert.equal(r.data.stations[1].pm25,null);
 assert.equal(r.data.received,5);assert.ok(!JSON.stringify(r).includes('fixture-secret'));
 assert.equal(calls.length,2);assert.equal(calls[1].searchParams.get('sidoName'),'전국');
 await run();assert.equal(calls.length,2);
 cache.delete('https://worker.test/cache/air-map-v1');await run();assert.equal(calls.length,3);assert.match(calls[2].pathname,/getCtprvnRltmMesureDnsty/);
 cache.clear();fail=true;const e=await run();assert.equal(e.status,502);assert.equal(e.data.error,'Station metadata unavailable');assert.ok(!JSON.stringify(e).includes('fixture-secret'));
 assert.equal((await run({})).status,503);
 console.log('PASS: nationwide bulk observations, accurate station join, ambiguous and invalid exclusion, flags, cache separation, safe error');
}finally{globalThis.fetch=oldFetch;globalThis.caches=oldCache}
