import assert from 'node:assert/strict';
import worker,{qpfURL,qpfLeads,qpfImageType} from '../worker/index.js';
import {kmaQpfURL,validateKmaQpf,fetchKmaPrediction} from '../kma-rain-map.js';
const now=Date.parse('2026-12-26T00:23:00Z'),issued=Date.parse('2026-12-26T00:10:00Z'),proxy='https://aircast.example';
const u=qpfURL(issued,60,'test-hub-key');
assert.equal(u.origin,'https://apihub.kma.go.kr');assert.equal(u.pathname,'/api/typ03/cgi/rdr/nph-qpf_ana_img');
assert.equal(u.searchParams.get('tm'),'202612260910');assert.equal(u.searchParams.get('qpf'),'B');assert.equal(u.searchParams.get('ef'),'60');assert.equal(u.searchParams.get('authKey'),'test-hub-key');
assert.equal(qpfLeads(issued,now)[0],20);assert.equal(qpfLeads(issued,now).at(-1),120);
const png=new Uint8Array(24);png.set([137,80,78,71,13,10,26,10]);new DataView(png.buffer).setUint32(16,600);new DataView(png.buffer).setUint32(20,640);
assert.equal(qpfImageType(png),'image/png');assert.equal(qpfImageType(new Uint8Array(24)),null);
const old={fetch:globalThis.fetch,caches:globalThis.caches,now:Date.now,Image:globalThis.Image,decoder:globalThis.ImageDecoder};
try{
 Date.now=()=>now;const cache=new Map(),waits=[];const ctx={waitUntil(p){waits.push(p)}};
 globalThis.caches={default:{match:async k=>cache.get(k.url)?.clone(),put:async(k,v)=>{cache.set(k.url,v.clone())}}};
 let requests=[];
 globalThis.fetch=async url=>{requests.push(String(url));return new Response(png,{headers:{'Content-Type':'image/png'}})};
 let res=await worker.fetch(new Request(proxy+'/api?kmaQpf=1'),{},ctx);assert.equal(res.status,503);assert.equal(requests.length,0);
 res=await worker.fetch(new Request(proxy+'/api?kmaQpf=1'),{KMA_API_HUB_KEY:'test-hub-key'},ctx);assert.equal(res.status,200);
 const data=await res.json();assert.equal(data.issuedAt,issued);assert.equal(data.leads[0],20);assert.equal(requests.length,1);
 assert.ok(!JSON.stringify(data).includes('test-hub-key'));await Promise.all(waits);
 const validated=validateKmaQpf(data,proxy,now);assert.equal(validated.kind,'qpf');assert.equal(validated.frames[0].time,issued+20*60000);assert.equal(validated.frames.at(-1).time,issued+120*60000);assert.equal(validated.frames.length,11);
 assert(!validated.frames.some(f=>f.time<now||f.url.includes('authKey')));
 assert.equal(validateKmaQpf({...data,model:'M'},proxy,now),null);
 res=await worker.fetch(new Request(kmaQpfURL(proxy,issued,20)),{KMA_API_HUB_KEY:'test-hub-key'},ctx);assert.equal(res.status,200);assert.equal(res.headers.get('content-type'),'image/png');assert.equal(requests.length,1,'frame cache reuse');
 res=await worker.fetch(new Request(kmaQpfURL(proxy,issued,0)),{KMA_API_HUB_KEY:'test-hub-key'},ctx);assert.equal(res.status,400);
 res=await worker.fetch(new Request(kmaQpfURL(proxy,issued,130)),{KMA_API_HUB_KEY:'test-hub-key'},ctx);assert.equal(res.status,400);
 globalThis.fetch=async()=>new Response(JSON.stringify(data));assert.equal((await fetchKmaPrediction(proxy,undefined,now)).kind,'qpf');
 // Missing-key fallback remains explicitly labelled with original GIF and no invented valid times.
 globalThis.ImageDecoder=undefined;const gif=new Uint8Array([71,73,70,56,57,97,244,1,8,2,0,0,0,59]);
 globalThis.fetch=async url=>String(url).includes('kmaQpf=1')?new Response('{}',{status:503}):new Response(gif,{headers:{'Content-Type':'image/gif','X-Aircast-Issued-At':String(issued)}});
 const fallback=await fetchKmaPrediction(proxy,undefined,now);assert.equal(fallback.kind,'gif');assert.match(fallback.reason,/인증키/);assert.equal(fallback.blob.type,'image/gif');
 // Auth rejection cannot expose upstream key in the response.
 globalThis.caches={default:{match:async()=>null,put:async()=>{}}};globalThis.fetch=async()=>new Response('denied',{status:403});
 res=await worker.fetch(new Request(proxy+'/api?kmaQpf=1'),{KMA_API_HUB_KEY:'test-hub-key'},ctx);assert.equal(res.status,403);assert(!((await res.text()).includes('test-hub-key')));
}finally{globalThis.fetch=old.fetch;globalThis.caches=old.caches;Date.now=old.now;globalThis.Image=old.Image;globalThis.ImageDecoder=old.decoder}
console.log('PASS: QPF API request, valid forecast times, image checks, server-only credentials, frame cache, boundaries, GIF fallback');
