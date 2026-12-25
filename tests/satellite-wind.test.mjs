import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker,{satelliteManifest,radarKstStamp} from '../worker/index.js';
import {satelliteFrame,validateSatelliteMap,satelliteMapURL,setupSatelliteMap} from '../satellite-map.js';
import {windURL,validateWind,windBearing,smoothWindRotation,windColor,windArrowSize,windGridSpacing,WIND_COORDS,setupWindMap} from '../wind-map.js';
const now=Date.now(),last=Math.floor(now/120000)*120000;
const row=(time,area='ko020lc',kind='rgb-cs')=>{const a=area.slice(0,2),utc=new Date(time).toISOString().slice(0,16).replace(/\D/g,'');return {tm:radarKstStamp(time),url:'/w/repositary/image/sat/gk2a/'+a.toUpperCase()+'/gk2a_ami_le1b_'+kind+'_'+a+(kind==='rgb-cs'?'005':'020')+'lc_'+utc+(kind==='rgb-cs'?'.thn.jpg':'.png')}};
const rows=Array.from({length:24},(_,i)=>row(last-i*120000));
const m=satelliteManifest([...rows,{...rows[0],url:'https://evil.test/image.jpg'},row(last+3600000)],'ko020lc','rgb-cs',now);
assert.equal(m.frames.length,12);assert.equal(m.frames.at(-1).tm,radarKstStamp(last));
assert.equal(validateSatelliteMap(m,'ko020lc','rgb-cs',now).at(-1).time,last);
assert.equal(satelliteFrame({...rows[0],url:rows[0].url.replace('KO/','EA/')},'ko020lc','rgb-cs'),null);
assert.equal(satelliteFrame({...rows[0],tm:radarKstStamp(last-120000)},'ko020lc','rgb-cs'),null);
assert.equal(satelliteManifest([row(last-7200000)],'ko020lc','rgb-cs',now),null);
assert.equal(satelliteMapURL('https://worker.test','ko020lc','rgb-cs').searchParams.get('satelliteMap'),'1');
assert.throws(()=>satelliteMapURL('https://worker.test','unknown','rgb-cs'));
const ir=Array.from({length:24},(_,i)=>row(last-i*600000,'ea020lc','ir105'));
const a=satelliteManifest(ir,'ea020lc','ir105',now);assert.equal(a.frames.length,13);assert.ok(validateSatelliteMap(a,'ea020lc','ir105',now));
const url=windURL();assert.equal(url.searchParams.get('latitude').split(',').length,63);assert.equal(url.searchParams.get('wind_speed_unit'),'ms');assert.equal(windBearing(0),180);assert.equal(windBearing(270),90);assert.equal(smoothWindRotation(350,10),370);assert.equal(smoothWindRotation(10,350),-10);assert.notEqual(windColor(1),windColor(20));assert.ok(windArrowSize(15,6)>windArrowSize(1,6));assert.ok(windArrowSize(10,6)>windArrowSize(10,4));
for(const zoom of [4,5,6,7,8,9])for(const width of [320,420,650,1100]){
 const spacing=256*2**zoom/360,strong=windArrowSize(15,zoom,width),weak=windArrowSize(1,zoom,width);
 assert.ok(strong<=spacing*(width<480?.70:.81));assert.ok(strong<= (width<480?22:33));assert.ok(weak<strong);
}
assert.ok(windArrowSize(15,6,350)<windArrowSize(15,6,900));
for(const zoom of [4,5,6,7,8,9])for(const width of [320,420,650,1100])for(const speed of [1,5,10,15]){
 const spacing=256*2**zoom/360,oldCap=Math.min(width<480?22:29,spacing*(width<480?.70:.76)),previous=Math.max(2,Math.floor(oldCap*(.62+.38*speed/15)));
 assert.equal(windArrowSize(speed,zoom,width,spacing,true),previous);
 if(width<480)assert.equal(windArrowSize(speed,zoom,width),previous);
 else assert.ok(windArrowSize(speed,zoom,width)>=previous);
}
assert.ok(windArrowSize(15,6,900)>windArrowSize(15,6,900,undefined,true));
for(const zoom of [4,5,6,7,8,9])for(const width of [320,420,650,1100])for(const speed of [1,5,10,15]){
 const oldCap=Math.min(width<480?18:24,256*2**zoom/360*(width<480?.60:.66));
 const previous=Math.max(2,Math.floor(oldCap*(.58+.42*speed/15)));
 assert.ok(windArrowSize(speed,zoom,width)>previous);
}
const closePoints=[{lat:35,lon:127},{lat:35,lon:128}];
assert.equal(windGridSpacing(closePoints,6,([lat,lon])=>({x:lon*20,y:lat*20})),20);
assert.ok(windArrowSize(15,6,350,20)<=14);
const t=Math.floor(now/3600000)*3600000,times=Array.from({length:25},(_,i)=>new Date(t+i*3600000).toISOString().slice(0,16));
const wind=WIND_COORDS.map(([latitude,longitude])=>({latitude,longitude,utc_offset_seconds:0,hourly_units:{wind_speed_10m:'m/s',wind_direction_10m:'°'},hourly:{time:times,wind_speed_10m:times.map(()=>4),wind_direction_10m:times.map(()=>270)}}));
assert.equal(validateWind(wind,now).length,25);assert.equal(validateWind(wind,now)[0].points.length,63);
wind[0].hourly.wind_speed_10m[0]=null;assert.equal(validateWind(wind,now)[0].points.length,62);
assert.equal(validateWind(wind.slice(1),now),null);
const orig={fetch:globalThis.fetch,caches:globalThis.caches,document:globalThis.document,Image:globalThis.Image};let calls=0;
const cache=new Map();globalThis.caches={default:{match:async k=>cache.get(k.url)?.clone(),put:async(k,r)=>cache.set(k.url,r.clone())}};
globalThis.fetch=async u=>{calls++;assert.equal(new URL(u).hostname,'www.weather.go.kr');return new Response(JSON.stringify(rows))};
try{
 const run=async()=>{const waits=[],r=await worker.fetch(new Request('https://worker.test/api?satelliteMap=1&area=ko020lc&kind=rgb-cs'),{},{waitUntil:p=>waits.push(p)});await Promise.all(waits);return r};
 const r=await run();assert.equal(r.status,200);assert.ok(validateSatelliteMap(await r.json(),'ko020lc','rgb-cs'));await run();assert.equal(calls,1);
 const els=new Map(),el=id=>{if(!els.has(id))els.set(id,{attrs:{},children:[],setAttribute(k,v){this.attrs[k]=v},replaceChildren(...a){this.children=a}});return els.get(id)};
 const buttons=[{dataset:{satelliteArea:'ko020lc'},setAttribute(){}},{dataset:{satelliteArea:'ea020lc'},setAttribute(){}}],images=[],saved=new Map();
 globalThis.document={getElementById:el,querySelectorAll:()=>buttons,addEventListener(){}};
 globalThis.Image=class {set src(v){this.url=v;images.push(this)}};
 globalThis.fetch=async()=>new Response(JSON.stringify(m));
 const sat=setupSatelliteMap({getProxy:()=>'https://worker.test',read:(k,d)=>saved.get(k)??d,write:(k,v)=>saved.set(k,v)});
 sat.setActive(true);await new Promise(r=>setImmediate(r));assert.equal(images.length,4);assert.match(images[0].url,/gk2a_ami/);for(let i=0;i<images.length;i++)if(images[i].onload)images[i].onload();assert.equal(el('satellite-map-play').disabled,false);sat.setActive(false);
 let markers=0,icons=[],updates=0;const mapEvents={};const layer={removeLayer(){markers--},addTo(){return this}},map={attributionControl:{setPrefix(){}},fitBounds(){},invalidateSize(){},on(event,cb){mapEvents[event]=cb}};
 const L={map:()=>map,tileLayer:()=>({addTo(){}}),layerGroup:()=>layer,divIcon:x=>{icons.push(x);return x},marker:()=>({options:{},getElement(){return {querySelector(){return {style:{setProperty(){updates++}},classList:{toggle(){}}}},setAttribute(){}}},setPopupContent(){},bindPopup(){return this},addTo(){markers++;return this}})};
 globalThis.fetch=async()=>new Response(JSON.stringify(wind));
 const w=setupWindMap({loadLeaflet:async()=>L});w.setActive(true);await new Promise(r=>setImmediate(r));assert.equal(markers,62);assert.match(icons[0].html,/wind-grid-arrow/);assert.match(icons[0].html,/--wind-size/);assert.doesNotMatch(icons[0].html,/↑/);assert.equal(el('wind-map-play').disabled,false);el('wind-map-next').onclick();assert.equal(markers,63);assert.equal(icons.length,63);assert.ok(updates>=62);const beforeResize=updates;mapEvents['zoomend resize']();assert.ok(updates>beforeResize);el('wind-map-loop').onclick();assert.equal(el('wind-map-loop').attrs['aria-pressed'],'true');w.setActive(false);assert.equal(el('wind-map-loop').attrs['aria-pressed'],'false');
 const style=fs.readFileSync(new URL('../style.css',import.meta.url),'utf8');assert.match(style,/\.wind-grid-arrow>span\{[^}]*clip-path:polygon/);assert.match(style,/\.wind-grid-arrow\{[^}]*drop-shadow/);
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'),js=fs.readFileSync(new URL('../air-map.js',import.meta.url),'utf8'),v=JSON.parse(fs.readFileSync(new URL('../version.json',import.meta.url),'utf8'));
 for(const name of ['satellite','wind']){assert.match(html,new RegExp('data-map-view="'+name+'"'));assert.match(js,new RegExp(name+"\\.setActive\\(mapOpen&&view==='"+name+"'\\)"));assert.ok(v.files.includes(name+'-map.js'))}
 console.log('PASS: official satellite paths/time validation, sampling, proxy/cache, satellite playback, wind coordinates/time/units/direction/missing values, wind map controls and integration');
}finally{for(const [k,v] of Object.entries(orig)){if(v===undefined)delete globalThis[k];else globalThis[k]=v}}
