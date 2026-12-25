import assert from 'node:assert/strict';
import {kmaRainImageURL,kmaRainProxyURL,validRainIssue,rainCandidateTimes,isKmaRainGIF,fetchKmaRain} from '../kma-rain-map.js';
import worker,{kmaRainCandidates,kmaRainUpstream,validKmaRainGif} from '../worker/index.js';
const now=Date.parse('2026-12-26T00:23:00Z'),issued=Date.parse('2026-12-26T00:10:00Z');
assert.equal(kmaRainImageURL(issued),'https://www.weather.go.kr/w/repositary/image/rdr/img/qpr_202612260910.gif');
assert.equal(kmaRainUpstream(issued),kmaRainImageURL(issued));
assert.deepEqual(kmaRainCandidates(now),rainCandidateTimes(now));assert.equal(rainCandidateTimes(now).length,6);
assert.equal(validRainIssue(issued,now),true);assert.equal(validRainIssue(now+60000,now),false);assert.equal(validRainIssue(issued-3600000,now),false);
assert.equal(kmaRainProxyURL('https://aircast.example').href,'https://aircast.example/api?kmaRain=1');assert.throws(()=>kmaRainProxyURL('http://example.com'));
const bytes=new Uint8Array([71,73,70,56,57,97,244,1,8,2,0,0,0,59]);
assert.ok(isKmaRainGIF(bytes)&&validKmaRainGif(bytes));assert.ok(!validKmaRainGif(new Uint8Array(14)));
const realFetch=globalThis.fetch,realImage=globalThis.Image,realCache=globalThis.caches,realNow=Date.now,realDecoder=globalThis.ImageDecoder;
try{
 Date.now=()=>now;let calls=0,cacheWrites=[];
 globalThis.caches={default:{match:async()=>null,put:async(k,v)=>{cacheWrites.push(v)}}};
 globalThis.fetch=async url=>{calls++;assert.ok(String(url).startsWith('https://www.weather.go.kr/w/repositary/image/rdr/img/qpr_'));return calls===1?new Response('not found',{status:404}):new Response(bytes,{headers:{'Content-Type':'image/gif'}})};
 let waits=[];const response=await worker.fetch(new Request('https://aircast.example/api?kmaRain=1'),{}, {waitUntil(p){waits.push(p)}});
 await Promise.all(waits);assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/gif');assert.equal(response.headers.get('X-Aircast-Issued-At'),String(issued));assert.equal(response.headers.get('Access-Control-Expose-Headers'),'X-Aircast-Issued-At');assert.equal(cacheWrites.length,1);assert.equal(calls,2);
 globalThis.ImageDecoder=undefined;globalThis.fetch=async()=>new Response(bytes,{headers:{'Content-Type':'image/gif','X-Aircast-Issued-At':String(issued)}});
 const direct=await fetchKmaRain('https://aircast.example',undefined,now);assert.equal(direct.issue,issued);assert.equal(direct.blob.type,'image/gif');
 globalThis.fetch=async()=>new Response('old worker',{status:400});let attempted=[];
 globalThis.Image=class {set src(url){attempted.push(url);queueMicrotask(()=>{this.naturalWidth=attempted.length===1?1:500;this.naturalHeight=520;this.onload?.()})}removeAttribute(){}};
 const fallback=await fetchKmaRain('https://aircast.example',undefined,now);assert.equal(fallback.issue,issued);assert.equal(fallback.url,kmaRainImageURL(issued));assert.equal(attempted.length,2);
}finally{globalThis.fetch=realFetch;globalThis.Image=realImage;globalThis.caches=realCache;globalThis.ImageDecoder=realDecoder;Date.now=realNow}
console.log('PASS: verified-source URL, issue validation, bounded lookup, worker CORS and cache, native GIF fallback');
