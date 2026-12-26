import {setMapMessage} from './map-player.js';
const TTL=30*60000,TILES='https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const WIND_COORDS=Array.from({length:7},(_,i)=>33+i).flatMap(lat=>Array.from({length:9},(_,j)=>[lat,124+j]));
export const WIND_COLORS=['#2874aa','#218c77','#927521','#c46a32','#ad3748'];
export function windColor(v){return WIND_COLORS[v<2?0:v<5?1:v<9?2:v<14?3:4]}
export function windBearing(from){return (from+180)%360}
export function smoothWindRotation(previous,next){return previous+((next-previous+180)%360+360)%360-180}
// Reserve enough visible map between grid points, even on small/zoomed-out screens.
const nominalGridSpacing=zoom=>256*2**zoom/360;
export function windGridSpacing(points,zoom,project){
 let spacing=nominalGridSpacing(zoom);
 if(typeof project!=='function')return spacing;
 const px=points.map(p=>project([p.lat,p.lon],zoom));
 for(let i=0;i<px.length;i++)for(let j=0;j<i;j++){
  const d=Math.hypot(px[i].x-px[j].x,px[i].y-px[j].y);
  if(Number.isFinite(d)&&d>0)spacing=Math.min(spacing,d);
 }
 return spacing;
}
export function windArrowSize(speed,zoom=6,width=800,spacing=nominalGridSpacing(zoom),touch=false){
 const narrow=width<480,cap=Math.min(narrow?22:touch?29:33,spacing*(narrow?.70:touch?.76:.81));
 return Math.max(2,Math.floor(cap*(.62+.38*Math.min(Math.max(speed,0),15)/15)));
}
export function windURL(){
 const u=new URL('https://api.open-meteo.com/v1/forecast');
 u.search=new URLSearchParams({latitude:WIND_COORDS.map(p=>p[0]).join(','),longitude:WIND_COORDS.map(p=>p[1]).join(','),hourly:'wind_speed_10m,wind_direction_10m',wind_speed_unit:'ms',timezone:'GMT',forecast_hours:'25',cell_selection:'nearest'});return u;
}
export function validateWind(data,now=Date.now()){
 if(!Array.isArray(data)||data.length!==WIND_COORDS.length)return null;
 const byTime=new Map();
 for(const [i,row] of data.entries()){
  const [lat,lon]=WIND_COORDS[i],h=row?.hourly;
  if(!Number.isFinite(row?.latitude)||!Number.isFinite(row?.longitude)||Math.abs(row.latitude-lat)>.5||Math.abs(row.longitude-lon)>.5||row.utc_offset_seconds!==0||row.hourly_units?.wind_speed_10m!=='m/s'||row.hourly_units?.wind_direction_10m!=='°'||!Array.isArray(h?.time)||h.time.length>25||!Array.isArray(h.wind_speed_10m)||!Array.isArray(h.wind_direction_10m))continue;
  const seen=new Set();
  h.time.forEach((stamp,j)=>{
   if(typeof stamp!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:00$/.test(stamp))return;
   const time=Date.parse(stamp+'Z'),speed=h.wind_speed_10m[j],direction=h.wind_direction_10m[j];
   if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,16)!==stamp||time<Math.floor(now/3600000)*3600000-3600000||time>now+25*3600000||seen.has(time)||!Number.isFinite(speed)||speed<0||speed>150||!Number.isFinite(direction)||direction<0||direction>360)return;
   seen.add(time);if(!byTime.has(time))byTime.set(time,[]);byTime.get(time).push({lat:row.latitude,lon:row.longitude,speed,direction:direction%360});
  });
 }
 const frames=[...byTime].sort((a,b)=>a[0]-b[0]).filter(([,points])=>points.length>=WIND_COORDS.length/2).map(([time,points])=>({time,points}));
 return frames.length?frames:null;
}
const format=t=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t)+' KST';
export function setupWindMap({loadLeaflet}){
 const $=id=>document.getElementById('wind-map-'+id),stage=$('stage'),time=$('time'),status=$('status'),slider=$('slider'),once=$('play'),loop=$('loop'),prev=$('prev'),next=$('next');
 let active=false,map=null,L=null,layer=null,frames=[],index=0,loadedAt=0,loading=null,timer=null,mode=null,serial=0;const markers=new Map();
 function controls(){
  slider.disabled=frames.length<2;slider.max=String(Math.max(0,frames.length-1));slider.value=String(index);slider.setAttribute('aria-valuetext',frames[index]?format(frames[index].time):'자료 없음');
  for(const [b,k,label] of [[once,'once','1회'],[loop,'loop','반복']]){b.disabled=frames.length<2;b.textContent=mode===k?'❚❚ 정지':(k==='once'?'▶ ':'↻ ')+label;b.setAttribute('aria-pressed',String(mode===k));b.setAttribute('aria-label',label+' 재생'+(mode===k?' 정지':''))}
  prev.disabled=!frames.length||index===0;next.disabled=!frames.length||index===frames.length-1;
 }
 function stop(){mode=null;clearTimeout(timer);timer=null;controls()}
 function render(){
  if(!active||!map||!frames[index])return;const f=frames[index],seen=new Set(),zoom=map.getZoom?.()??6,width=stage.clientWidth||800,spacing=windGridSpacing(f.points,zoom,map.project?.bind(map)),touch=globalThis.matchMedia?.('(pointer: coarse)')?.matches??false;time.textContent=format(f.time);
  for(const p of f.points){
   const key=p.lat+','+p.lon,color=windColor(p.speed),bearing=windBearing(p.direction),size=windArrowSize(p.speed,zoom,width,spacing,touch),calm=p.speed<.3;
   const existing=markers.get(key),deg=existing?smoothWindRotation(existing.rotation,bearing):bearing;
   const title=p.speed.toFixed(1)+' m/s · 풍향 '+Math.round(p.direction)+'°',popup='<b>'+p.speed.toFixed(1)+' m/s</b><br>풍향 '+Math.round(p.direction)+'° (불어오는 방향)<br>지상 10m 모델 예보';
   seen.add(key);
   if(existing){
    const {marker}=existing,el=marker.getElement?.(),arrow=el?.querySelector('.wind-grid-arrow');existing.rotation=deg;
    if(arrow){arrow.style.setProperty('--wind-color',color);arrow.style.setProperty('--wind-size',size+'px');arrow.style.transform='rotate('+deg+'deg)';arrow.classList.toggle('wind-grid-calm',calm);el.title=title;el.setAttribute('aria-label',title)}
    if(marker.options)marker.options.title=title;marker.setPopupContent?.(popup);
   }else{
    const icon=L.divIcon({className:'wind-grid-icon',html:'<span class="wind-grid-arrow'+(calm?' wind-grid-calm':'')+'" style="--wind-color:'+color+';--wind-size:'+size+'px;transform:rotate('+deg+'deg)"><span></span></span>',iconSize:[34,34],iconAnchor:[17,17]});
    const marker=L.marker([p.lat,p.lon],{icon,title,keyboard:true}).bindPopup(popup).addTo(layer);markers.set(key,{marker,rotation:deg});
   }
  }
  for(const [key,record] of markers)if(!seen.has(key)){layer.removeLayer(record.marker);markers.delete(key)}
  setMapMessage($('stamp'),f.points.length+'개 표본 · 지상 10m');controls();
 }
 async function ensureMap(){
  if(map)return;L=await loadLeaflet();if(!active||map)return;
  map=L.map(stage,{minZoom:4,maxZoom:9,maxBounds:[[29,119],[43,137]],maxBoundsViscosity:.7});
  map.attributionControl.setPrefix(false);L.tileLayer(TILES,{attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',maxZoom:9,keepBuffer:1,updateWhenIdle:true}).addTo(map);
  layer=L.layerGroup().addTo(map);map.on?.('zoomend resize',render);map.fitBounds([[33,124],[39,132]],{padding:[16,16],animate:false});
 }
 function seek(i){if(!frames.length)return;index=Math.max(0,Math.min(frames.length-1,Math.trunc(Number(i)||0)));render()}
 function schedule(){clearTimeout(timer);if(!mode||!active)return;if(mode==='once'&&index===frames.length-1){stop();return}timer=setTimeout(()=>{seek((index+1)%frames.length);schedule()},600)}
 function start(k){if(mode===k){stop();return}if(frames.length<2)return;stop();mode=k;seek(0);schedule()}
 async function refresh(force=false){
  if(!active)return;if(loading)return loading;
  const id=++serial;setMapMessage(status,'바람 예보 불러오는 중…','loading');const work=(async()=>{try{
   await ensureMap();if(!active||id!==serial||!map)return;map.invalidateSize({pan:false});
   if(!force&&frames.length&&Date.now()-loadedAt<TTL){setMapMessage(status,'');render();return}
   const r=await fetch(windURL(),{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('바람 예보 연결 실패');
   const result=validateWind(await r.json());if(!result)throw Error('유효한 바람 예보 없음');
   if(id!==serial||!active)return;
   stop();frames=result;index=0;loadedAt=Date.now();setMapMessage(status,'');render();
  }catch(e){if(id===serial&&active)setMapMessage(status,(frames.length?'이전 예보 · ':'')+(e?.message||'바람 예보 조회 실패'),'error')}
  finally{if(id===serial)loading=null}})();loading=work;return work;
 }
 slider.oninput=()=>{const i=Number(slider.value);stop();seek(i)};prev.onclick=()=>{stop();seek(index-1)};next.onclick=()=>{stop();seek(index+1)};once.onclick=()=>start('once');loop.onclick=()=>start('loop');
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')stop()});controls();
 return {setActive(on){if(active===on)return;active=on;if(on){void refresh()}else{stop();serial++;loading=null}},refresh};
}
