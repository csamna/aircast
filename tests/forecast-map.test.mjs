import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker,{forecastMapManifest} from '../worker/index.js';
import {forecastMapURL,frameInfo,validateForecastMap,closestForecastFrame,forecastStamp} from '../forecast-map.js';
const issued='2026/12/25/05',old='2026/12/24/23';
const frame=(r,p,i,date=issued,host='airkorea.or.kr')=>`https://${host}/dustImage/${date}/${r}km/AQF.${date.slice(0,10).replaceAll('/','')}.NIER_${r}_01.${p}.2days.ani.gif_${i}.gif`;
const tags=[];
for(const r of ['09','27'])for(const p of ['PM10','PM2P5'])for(const i of [2,0,1,1])tags.push('<img src="'+frame(r,p,i)+'">');
tags.push('<img src="'+frame('09','PM10',0,old)+'">','<img src="'+frame('09','PM10',3,issued,'evil.test')+'">','<img src="'+frame('09','PM10',99)+'">');
const html=tags.join('\n'),now=Date.parse('2026-12-25T07:45:00+09:00'),manifest=forecastMapManifest(html,now);
assert.equal(manifest.issuedAt,Date.parse('2026-12-25T05:00:00+09:00'));
assert.equal(manifest.fetchedAt,now);
assert.deepEqual(manifest.series.korea.pm10,[0,1,2].map(i=>frame('09','PM10',i)));
assert.equal(manifest.series.asia.pm25.length,3);
assert.equal(forecastMapManifest('<img src="https://evil.test/a.gif">'),null);
assert.equal(frameInfo(frame('09','PM10',0)).time,Date.parse('2026-12-25T06:00:00+09:00'));
assert.equal(frameInfo(frame('27','PM2P5',0,old)).time,Date.parse('2026-12-25T00:00:00+09:00'));
assert.equal(frameInfo(frame('09','PM10',0)+'?x=1'),null);
assert.equal(frameInfo(frame('09','PM10',0,issued,'evil.test')),null);
assert.equal(frameInfo(frame('09','PM10',0).replace('NIER_09','NIER_27')),null);
assert.equal(frameInfo(frame('09','PM10',0).replace('20261225','20261224')),null);
assert.equal(frameInfo(frame('09','PM10',0).replace('https:','http:')),null);
const data=validateForecastMap(manifest);assert.equal(data.series.korea.pm10.length,3);
assert.equal(closestForecastFrame(data.series.korea.pm10,now),2);
assert.equal(closestForecastFrame(data.series.korea.pm10,0),0);
assert.equal(closestForecastFrame(data.series.korea.pm10,now+86400000),2);
assert.match(forecastStamp(data.series.korea.pm10[0].time),/06:00/);
assert.equal(validateForecastMap({...manifest,issuedAt:0}),null);
assert.equal(forecastMapURL('https://proxy.test').href,'https://proxy.test/api?forecastMap=1');assert.throws(()=>forecastMapURL('https://x:y@proxy.test'));
const oldFetch=globalThis.fetch,oldCaches=globalThis.caches,cache=new Map(),calls=[];
globalThis.caches={default:{match:async k=>cache.get(k.url)?.clone(),put:async(k,r)=>cache.set(k.url,r.clone())}};
let fail=false;globalThis.fetch=async u=>{calls.push(String(u));return new Response(fail?'No image':html,{status:200})};
try{
 const run=async()=>{const waits=[],r=await worker.fetch(new Request('https://worker.test/api?forecastMap=1'),{DATA_GO_KR_KEY:'fixture-secret'},{waitUntil:p=>waits.push(p)});await Promise.all(waits);return {r,data:await r.json()}};
 let x=await run();assert.equal(x.r.status,200);assert.equal(x.data.series.asia.pm25.length,3);assert.equal(x.r.headers.get('Cache-Control'),'public, max-age=300');
 assert.equal(calls.length,1);assert.equal(calls[0],'https://www.airkorea.or.kr/web/dustForecast');
 assert.ok(!JSON.stringify(x.data).includes('fixture-secret'));await run();assert.equal(calls.length,1);
 cache.clear();fail=true;x=await run();assert.equal(x.r.status,502);assert.equal(x.data.error,'Forecast frames unavailable');
}finally{globalThis.fetch=oldFetch;globalThis.caches=oldCaches}
const index=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'),js=fs.readFileSync(new URL('../air-map.js',import.meta.url),'utf8'),v=JSON.parse(fs.readFileSync(new URL('../version.json',import.meta.url),'utf8'));
assert.match(index,/data-map-view="observed"/);assert.match(index,/data-map-view="forecast"/);assert.match(index,/id="map-forecast-panel"[^>]* hidden/);assert.match(index,/id="forecast-map-slider"/);assert.match(js,/view==='forecast'\?forecast.refresh\(force\):refresh\(force\)/);assert.ok(v.files.includes('forecast-map.js'));
console.log('PASS: official manifest discovery, all four map types, hourly targets, gap/duplicate handling, URL validation, cache isolation, lazy map view, version asset');
// Exercise the player with DOM and image lifecycle doubles. Real official URLs are
// tested separately; fake images are never displayed to a user or used as weather data.
const {setupForecastMap}=await import('../forecast-map.js');
const els=new Map(),element=()=>({dataset:{},attrs:{},disabled:false,textContent:'',value:'',children:[],setAttribute(k,v){this.attrs[k]=v},replaceChildren(...children){this.children=children}});
const el=id=>{if(!els.has(id))els.set(id,element());return els.get(id)};
const opts=['korea','asia'].map(forecastRegion=>Object.assign(element(),{dataset:{forecastRegion}})).concat(['pm10','pm25'].map(forecastPollutant=>Object.assign(element(),{dataset:{forecastPollutant}})));
const saved=new Map(),images=[],eventHandlers={},originals={document:globalThis.document,Image:globalThis.Image,fetch:globalThis.fetch};
let requestCount=0,fetchMode='ok';
globalThis.document={visibilityState:'visible',getElementById:el,querySelectorAll:()=>opts,addEventListener:(e,f)=>eventHandlers[e]=f};
globalThis.Image=class {set src(v){this.url=v;images.push(this)}};
globalThis.fetch=async()=>{requestCount++;return new Response(JSON.stringify(manifest),{status:fetchMode==='ok'?200:400})};
const tick=()=>new Promise(r=>setImmediate(r)),wait=ms=>new Promise(r=>setTimeout(r,ms));
try{
 const player=setupForecastMap({getProxy:()=>'https://worker.test',read:(k,d)=>saved.get(k)??d,write:(k,v)=>saved.set(k,v)});
 assert.equal(requestCount,0);player.setActive(true);await tick();
 assert.equal(requestCount,1);assert.ok(images.at(-1).url.includes('PM2P5'));
 images.at(-1).onload();assert.equal(el('forecast-map-stage').children.length,1);
 const slider=el('forecast-map-slider'),play=el('forecast-map-play'),prev=el('forecast-map-prev'),next=el('forecast-map-next');
 slider.value='0';slider.oninput();images.at(-1).onload();assert.match(el('forecast-map-time').textContent,/06:00/);
 next.onclick();images.at(-1).onload();assert.match(el('forecast-map-time').textContent,/07:00/);
 prev.onclick();images.at(-1).onload();assert.match(el('forecast-map-time').textContent,/06:00/);
 // Region and pollutant changes preserve the requested time.
 opts[1].onclick();assert.ok(images.at(-1).url.includes('/27km/'));images.at(-1).onload();
 opts[2].onclick();assert.ok(images.at(-1).url.includes('.PM10.'));images.at(-1).onload();
 assert.equal(saved.get('forecastMapRegion'),'asia');assert.equal(saved.get('forecastMapPollutant'),'pm10');
 assert.match(el('forecast-map-time').textContent,/06:00/);
 play.onclick();assert.equal(play.attrs['aria-label'],'재생 정지');await wait(640);images.at(-1).onload();assert.match(el('forecast-map-time').textContent,/07:00/);
 play.onclick();assert.equal(play.attrs['aria-label'],'재생');
 next.onclick();images.at(-1).onerror();assert.match(el('forecast-map-status').textContent,/불러오지 못했습니다/);assert.match(el('forecast-map-time').textContent,/07:00/);
 await player.refresh(true);images.at(-1).onload();assert.match(el('forecast-map-time').textContent,/08:00/);
 play.onclick();player.setActive(false);assert.equal(play.attrs['aria-label'],'재생');assert.equal(el('forecast-map-stage').children.length,0);
 player.setActive(true);await tick();assert.equal(requestCount,2);images.at(-1).onload();
 fetchMode='missing';await player.refresh(true);assert.match(el('forecast-map-status').textContent,/중계 서버 업데이트/);
 player.setActive(false);
 console.log('PASS: lazy fetch, time slider, previous/next, play/pause, remembered options, image error/retry and hidden-view cleanup');
}finally{for(const [k,v] of Object.entries(originals)){if(v===undefined)delete globalThis[k];else globalThis[k]=v}}
