import {fetchKmaWindMap,KMA_WIND_OBS_PAGE,KMA_WIND_FC_PAGE} from './kma-wind-map.js';
import {fetchKmaCloud,KMA_SKY_API_PAGE} from './kma-cloud-map.js';
import {fetchKmaPrediction,KMA_RAIN_PAGE} from './kma-rain-map.js';
import {fetchRainFrames,RAIN_BANDS,RAIN_STEP,rainBand} from './rain-map.js';
import {setupMapPlayer,setMapMessage} from './map-player.js';
import {forecastMapURL,validateForecastMap,closestForecastFrame,forecastStamp} from './forecast-map.js';
import {radarMapURL,validateRadarMap,radarImageURL} from './radar-map.js';
import {satelliteMapURL,validateSatelliteMap} from './satellite-map.js';
import {windURL,validateWind,windColor,windBearing,windArrowSize,windGridSpacing,smoothWindRotation,WIND_COLORS} from './wind-map.js';

const modes={air:['obs','fc'],rain:['obs','fc'],cloud:['obs','fc'],wind:['obs','fc']};
const pick=(v,allowed,fallback)=>allowed.includes(v)?v:fallback;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const format=t=>forecastStamp(t)+' KST';
export function normalizeUnifiedSelection(s={}){
 const topic=pick(s?.topic,Object.keys(modes),'air');
 return {topic,mode:pick(s?.mode,modes[topic],modes[topic][0]),pm:pick(s?.pm,['pm10','pm25'],'pm25'),region:pick(s?.region,['korea','asia'],'korea'),rainSource:pick(s?.rainSource,['kma','model'],'kma'),windSource:pick(s?.windSource,['kma','model'],'kma'),radar:pick(s?.radar,['hsr','snow'],'hsr'),sat:pick(s?.sat,['rgb-cs','ir105'],'rgb-cs'),area:pick(s?.area,['ko020lc','ea020lc'],'ko020lc')};
}
export function unifiedLayer(s){
 if(s.topic==='air'&&s.mode==='obs')return {id:'airObs',title:'실측 대기질',provider:'에어코리아',geo:true,ttl:300000,source:'에어코리아 · 측정소별 시간 관측 · 서버 저장 자료'};
 if(s.topic==='air')return {id:'airFc',title:'미세먼지 예측',provider:'에어코리아',ttl:600000,source:'국립환경과학원 · 모델 예측 · 원본 영상 (배경 포함)'};
 if(s.topic==='rain'&&s.mode==='fc'&&s.rainSource==='kma')return {id:'kmaRain',title:'초단기 강수 예측',provider:'기상청',ttl:120000,source:'기상청 API허브 · 초단기 강수예측 분포도 · 블렌딩 · 원본 지도'};
 if(s.topic==='rain'&&s.mode==='fc')return {id:'rainFc',title:'시간별 강수 예측',provider:'Open-Meteo',geo:true,ttl:3600000,source:'Open-Meteo · 시간별 모델 강수량 · 약 0.5° 간격 표본 · 표시 시각까지 1시간 누적 (레이더 관측 아님)'};
 if(s.topic==='rain')return {id:'radar',title:'강수 레이더',provider:'기상청',ttl:120000,source:'기상청 기상레이더센터 · 관측 원본 영상 (배경 포함)'};
 if(s.topic==='cloud'&&s.mode==='fc')return {id:'cloudFc',title:'하늘상태 예측',provider:'기상청',ttl:300000,source:'기상청 API허브 · 초단기예보 SKY 분포도 · 원본 지도 (위성 예측 영상 아님)'};
 if(s.topic==='cloud')return {id:'sat',title:'위성 관측',provider:'기상청',ttl:300000,source:'기상청 · 천리안 2A호 · 관측 원본 영상 (배경 포함)'};
 if(s.topic==='wind'&&s.mode==='obs')return {id:'windObs',title:'바람 관측',provider:'기상청',ttl:300000,source:'기상청 API허브 · AWS 지상 바람 관측 기반 객관분석 · 원본 지도'};
 if(s.topic==='wind'&&s.mode==='fc'&&s.windSource==='kma')return {id:'windFc',title:'초단기 바람 예측',provider:'기상청',ttl:300000,source:'기상청 API허브 · 초단기예보 분포도 · 원본 지도'};
 return {id:'wind',title:'바람 예보',provider:'Open-Meteo',geo:true,ttl:1800000,source:'Open-Meteo · 지상 10m 모델 예보 · 약 1° 간격 · 화살표는 불어가는 방향'};
}
// KMA AWS official observation legend, sampled from the original PNG.
// The forecast WSD PNG has the identical ordered palette, but its numerical
// thresholds are not published in the forecast API specification: reference only.
const KMA_WIND_REFERENCE_COLORS=['#ffea6e','#ffdc1f','#f9cd00','#e0b900','#ccaa00','#69fc69','#1ef31e','#00d500','#00a400','#008000','#87d9ff','#3ec1ff','#07abff','#008dde','#0077b3','#b3b4de','#8081c7','#4c4eb1','#1f219d','#000390','#da87ff','#c23eff','#ad07ff','#9200e4','#7f00bf','#fa8585','#f63e3e','#ee0b0b','#d50000','#bf0000','#333333'];
export function kmaWindReferenceLegend(variable){
 if(variable!=='WSD')return '원본 영상에 범례 미제공';
 const ticks=[[0,'0'],[5,'1'],[10,'3.5'],[15,'6'],[20,'10'],[25,'35'],[30,'60']];
 return '<div class="kma-wind-reference"><div class="kma-wind-reference-title">풍속 (m/s) · 관측 범례 참고 <span>예측 구간 미확인</span></div><div class="kma-wind-reference-bar" aria-hidden="true">'+KMA_WIND_REFERENCE_COLORS.map(c=>'<i style="background:'+c+'"></i>').join('')+'</div><div class="kma-wind-reference-ticks">'+ticks.map(([i,v])=>'<span style="left:'+(i/31*100)+'%">'+v+'</span>').join('')+'</div></div>';
}
const OBS_HOUR=3600000;
export function validateAirHistoryMap(d,validMapPayload,now=Date.now()){
 if(d?.source!=='AirKorea'||!Number.isFinite(d.fetchedAt)||!Array.isArray(d.frames)||d.frames.length>24)return null;
 const frames=d.frames.filter(f=>Number.isSafeInteger(f.time)&&f.time%OBS_HOUR===0&&f.time<=now&&f.time>now-24*OBS_HOUR&&validMapPayload({source:'AirKorea',fetchedAt:d.fetchedAt,stations:f.stations})&&f.stations.every(s=>s.ts===f.time)).map(f=>({...f,observationTime:f.time})).sort((a,b)=>a.time-b.time);
 const unique=[...new Map(frames.map(f=>[f.time,f])).values()];
 return unique.length||validMapPayload(d)?{...d,frames:unique}:null;
}
async function fetchAirHistory(proxy,air,signal){
 const url=air.mapURL(proxy);url.search='mapHistory=1';
 try{const r=await fetch(url,{signal});if(r.ok){const result=validateAirHistoryMap(await r.json(),air.validMapPayload);if(result)return result}}catch(e){if(signal.aborted)throw e}
 const r=await fetch(air.mapURL(proxy),{signal});
 if(!r.ok)throw Error('Air map unavailable');const data=await r.json();if(!air.validMapPayload(data))throw Error('Invalid air map');
 return {...data,frames:[],historyEnabled:false,legacy:true,liveAvailable:true};
}
export function setupUnifiedMap({loadLeaflet,getProxy,getScale,getPlace,read,write,air}){
 const $=id=>document.getElementById(id),geo=$('unified-geo-stage'),image=$('unified-map-stage'),status=$('unified-map-status'),stamp=$('unified-map-stamp'),refreshButton=$('unified-refresh');
 let selection=normalizeUnifiedSelection(read('unifiedMapSelection',{})),active=false,map,L,layer,currentFrame=null,serial=0,abort=null,loading=null,windMarkers=new Map(),rainCells=new Map(),stationMarkers=[],stationLookup=new Map(),rainRenderer=null,objectURLs=[];
 const cache=new Map();
 const player=setupMapPlayer({prefix:'unified-map',format:t=>unifiedLayer(selection).id==='kmaRain'&&t<100?'영상 '+t+'번':format(t),renderData});
 function releaseURLs(){for(const url of objectURLs)URL.revokeObjectURL(url);objectURLs=[]}
 function objectURL(blob){const url=URL.createObjectURL(blob);objectURLs.push(url);return url}
 function group(key,values){
  const el=document.createElement('div');el.className='hourly-view-switch';el.setAttribute('role','group');el.setAttribute('aria-label',({pm:'미세먼지 종류',region:'지도 범위',rainSource:'강수 예측 출처',windSource:'바람 예측 출처',radar:'레이더 종류',sat:'위성 종류',area:'위성 범위'})[key]);
  for(const [v,label] of values){const b=document.createElement('button');b.type='button';b.textContent=label;b.setAttribute('aria-pressed',String(selection[key]===v));b.onclick=()=>change({[key]:v});el.append(b)}
  return el;
 }
 function legend(){
  const id=unifiedLayer(selection).id,el=$('unified-legend');
  if(id==='airObs'){const scale=getScale();el.innerHTML=scale.labels.map((v,i)=>'<span><i style="background:var(--'+esc(scale.colors[i])+')"></i>'+esc(v)+'</span>').join('')+'<span><i class="map-missing"></i>이전 관측 / 미제공</span>'}
  else if(id==='rainFc')el.innerHTML=RAIN_BANDS.map(b=>'<span><i style="background:'+b.color+';border:1px solid #80939a"></i>'+b.label+'</span>').join('')+'<span>mm</span><span><i style="background:#9ca3a8"></i>미제공</span>';
  else if(id==='wind')el.innerHTML=['0–2','2–5','5–9','9–14','14+'].map((v,i)=>'<span><i style="background:'+WIND_COLORS[i]+'"></i>'+v+'</span>').join('')+'<span>m/s</span>';
  else if(id==='windFc'||id==='cloudFc')el.textContent='원본 영상에 범례 미제공';
  else el.textContent='색상 범례는 원본 영상에 표시됩니다.';
 }
 function controls(){
  const spec=unifiedLayer(selection);$('unified-title').textContent=spec.title;$('unified-provider').textContent=spec.provider;$('unified-source').textContent=spec.source;if(['kmaRain','cloudFc'].includes(spec.id)){const a=document.createElement('a');a.href=spec.id==='cloudFc'?KMA_SKY_API_PAGE:KMA_RAIN_PAGE;a.target='_blank';a.rel='noopener';a.textContent=spec.id==='cloudFc'?'API 안내':'원본';$('unified-source').append(' · ',a)}
  if(['windObs','windFc'].includes(spec.id)){const a=document.createElement('a');a.href=spec.id==='windObs'?KMA_WIND_OBS_PAGE:KMA_WIND_FC_PAGE;a.target='_blank';a.rel='noopener';a.textContent='API 안내';$('unified-source').append(' · ',a)}
  document.querySelectorAll('[data-unified-topic]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.unifiedTopic===selection.topic)));
  document.querySelectorAll('[data-unified-mode]').forEach(b=>{b.disabled=!modes[selection.topic].includes(b.dataset.unifiedMode);b.setAttribute('aria-pressed',String(b.dataset.unifiedMode===selection.mode));b.title=b.disabled?'자료 미연결':'';});
  const options=[];
  if(selection.topic==='air')options.push(group('pm',[['pm10','PM10'],['pm25','PM2.5']]));
  if(spec.id==='airFc')options.push(group('region',[['korea','한반도'],['asia','동아시아']]));
  if(selection.topic==='rain'&&selection.mode==='fc')options.push(group('rainSource',[['kma','기상청 · 초단기'],['model','Open-Meteo · 시간별']]));
  if(selection.topic==='wind'&&selection.mode==='fc')options.push(group('windSource',[['kma','기상청 · 초단기'],['model','Open-Meteo · 시간별']]));
  if(spec.id==='radar')options.push(group('radar',[['hsr','강수강도'],['snow','눈·비 구분']]));
  if(spec.id==='sat')options.push(group('sat',[['rgb-cs','구름 강조'],['ir105','적외']]),group('area',[['ko020lc','한반도'],['ea020lc','동아시아']]));
  $('unified-options').replaceChildren(...options);geo.hidden=!spec.geo;image.hidden=!!spec.geo;$('unified-nav').hidden=!spec.geo;legend();
  $('unified-info').textContent=spec.id==='airObs'?'최근 24시간 · 수집된 관측만 표시':spec.id==='kmaRain'?'10분 간격 · 최대 2시간 예측':spec.id==='cloudFc'?'1시간 간격 · 최대 6시간 하늘상태 예측':spec.id==='windObs'?'최근 6시간 · 30분 간격 및 최신 관측':spec.id==='windFc'?'1시간 간격 · 최대 6시간 예측':modes[selection.topic].length===1?(selection.mode==='obs'?'예측 자료 연결 예정':'관측 자료 연결 예정'):'';
 }
 function nationwide(){map?.fitBounds([[33.1,125],[38.65,130.2]],{padding:[12,12],animate:false})}
 function local(){const p=getPlace();if(p&&p.lat>=32&&p.lat<=39.5&&p.lon>=124&&p.lon<=132)map?.setView([p.lat,p.lon],12,{animate:false});else nationwide()}
 function nameLayout(){
  if(!map||geo.hidden)return;
  const z=map.getZoom();geo.classList.toggle('map-show-values',z>=9);geo.classList.toggle('map-show-names',z>=12);
  if(z<12)return;
  const size=map.getSize(),points=[];
  for(const [id,entry] of stationMarkers.entries()){
   const el=entry.marker.getElement(),label=el?.querySelector('.map-station-name');if(!label)continue;
   el.classList.remove('map-name-suppressed');const p=map.latLngToContainerPoint(entry.marker.getLatLng());
   if(p.x<-100||p.y<-40||p.x>size.x+100||p.y>size.y+40){el.classList.add('map-name-suppressed');continue}
   points.push({id,x:p.x,y:p.y,width:label.offsetWidth||entry.name.length*11+6,height:label.offsetHeight||16,distance:(p.x-size.x/2)**2+(p.y-size.y/2)**2,el});
  }
  const allowed=air.visibleStationLabels(points);for(const p of points)p.el.classList.toggle('map-name-suppressed',!allowed.has(p.id));
 }
 async function ensureMap(){
  if(!map){L=await loadLeaflet();if(!active||geo.hidden)return;if(!map){
   map=L.map(geo,{minZoom:4,maxZoom:16,maxBounds:[[26,115],[46,142]],maxBoundsViscosity:.6});map.attributionControl.setPrefix(false);
   L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:16,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',keepBuffer:1,updateWhenIdle:true}).addTo(map);
   layer=L.layerGroup().addTo(map);map.on('zoomend resize',()=>{nameLayout();if(currentFrame?.points&&active&&!geo.hidden)renderData(currentFrame)});map.on('moveend',nameLayout);nationwide();
  }}
  if(map&&active&&!geo.hidden)map.invalidateSize({pan:false});
 }
 function resetLayer(){layer?.clearLayers();windMarkers.clear();rainCells.clear();stationMarkers=[];stationLookup.clear();currentFrame=null}
 function renderData(f){
  if(!map||geo.hidden)return;currentFrame=f;
  if(f.stations){const seen=new Set();stationMarkers=[];const scale=getScale(),reference=f.observationTime??Date.now();
   for(const s of f.stations){const g=air.mapGrade(s,selection.pm,scale,reference),bg=g.color==='map-missing'?'#879296':'var(--'+g.color+')',id=[s.region,s.name,s.network,s.lat,s.lon].join('|'),title=s.name+' · '+(g.value??'미제공')+' '+g.label,popup=air.mapPopup(s,scale,reference);
    let marker=stationLookup.get(id);seen.add(id);
    if(marker){
     const el=marker.getElement(),dot=el?.querySelector('.map-station-dot');
     if(dot){dot.style.setProperty('--marker-color',bg);dot.firstElementChild.textContent=g.value??'–';el.title=title}
     marker.options.title=title;marker.setPopupContent(popup);
    }else{
     const icon=L.divIcon({className:'map-station-icon',html:'<span class="map-station-dot" style="--marker-color:'+esc(bg)+'"><span>'+esc(g.value??'–')+'</span></span><span class="map-station-name">'+esc(s.name)+'</span>',iconSize:[34,34],iconAnchor:[17,17]});
     marker=L.marker([s.lat,s.lon],{icon,title}).bindPopup(popup,{maxWidth:260}).addTo(layer);stationLookup.set(id,marker);
    }
    stationMarkers.push({marker,name:s.name});
   }for(const [id,marker] of stationLookup)if(!seen.has(id)){layer.removeLayer(marker);stationLookup.delete(id)}
   nameLayout();setMapMessage(stamp,f.stations.length+'개 측정소'+(f.observationTime?' · 관측':' · 조회 시각'));
  }else if(f.rain){
   if(!rainRenderer)rainRenderer=L.canvas({padding:.5});
   const half=RAIN_STEP/2;let wet=0,missing=0;
   for(const p of f.rain){
    const key=p.lat+','+p.lon,band=rainBand(p.amount),color=band?.color||'#9ca3a8',dry=p.amount===0;
    if(p.amount===null)missing++;else if(!dry)wet++;
    const style={renderer:rainRenderer,color:'#6d8086',weight:band?0:.6,dashArray:band?null:'2 3',fillColor:color,fillOpacity:dry?0:band?.color ? .58 : .25,opacity:band?0:.7,interactive:true};
    const popup=p.lat.toFixed(1)+'°, '+p.lon.toFixed(1)+'°<br>'+(p.amount===null?'자료 미제공':'<b>'+esc(p.amount.toFixed(1))+' mm</b> / 1시간')+'<br>Open-Meteo 모델 표본';
    let cell=rainCells.get(key);
    if(cell){cell.setStyle(style);cell.setPopupContent(popup)}
    else{cell=L.rectangle([[p.lat-half,p.lon-half],[p.lat+half,p.lon+half]],style).bindPopup(popup).addTo(layer);rainCells.set(key,cell)}
   }
   setMapMessage(stamp,wet?'강수 '+wet+'개 격자'+(missing?' · 미제공 '+missing:''):(missing?'제공된 격자 강수 없음 · 미제공 '+missing:'표시 범위 강수 없음'));
  }else if(f.points){const z=map.getZoom(),spacing=windGridSpacing(f.points,z,map.project.bind(map)),seen=new Set();
   for(const p of f.points){const key=p.lat+','+p.lon;seen.add(key);const old=windMarkers.get(key),deg=old?smoothWindRotation(old.rotation,windBearing(p.direction)):windBearing(p.direction),size=windArrowSize(p.speed,z,geo.clientWidth||800,spacing,globalThis.matchMedia?.('(pointer: coarse)')?.matches),color=windColor(p.speed),calm=p.speed<.3,title=p.speed.toFixed(1)+' m/s · 풍향 '+Math.round(p.direction)+'°';
    const icon=L.divIcon({className:'wind-grid-icon',html:'<span class="wind-grid-arrow'+(calm?' wind-grid-calm':'')+'" style="--wind-color:'+color+';--wind-size:'+size+'px;transform:rotate('+deg+'deg)"><span></span></span>',iconSize:[34,34],iconAnchor:[17,17]});
    if(old){const el=old.marker.getElement(),arrow=el?.querySelector('.wind-grid-arrow');if(arrow){arrow.style.setProperty('--wind-color',color);arrow.style.setProperty('--wind-size',size+'px');arrow.style.transform='rotate('+deg+'deg)';arrow.classList.toggle('wind-grid-calm',calm);el.title=title}else old.marker.setIcon(icon);old.rotation=deg;old.marker.setPopupContent('<b>'+esc(p.speed.toFixed(1))+' m/s</b><br>풍향 '+esc(Math.round(p.direction))+'° (불어오는 방향)<br>지상 10m 모델 예보')}
    else{const marker=L.marker([p.lat,p.lon],{icon,title}).bindPopup('<b>'+esc(p.speed.toFixed(1))+' m/s</b><br>풍향 '+esc(Math.round(p.direction))+'° (불어오는 방향)<br>지상 10m 모델 예보').addTo(layer);windMarkers.set(key,{marker,rotation:deg})}
   }for(const [k,v] of windMarkers)if(!seen.has(k)){layer.removeLayer(v.marker);windMarkers.delete(k)}
  }
 }
 function render(data,s,spec,failed=false){
  let frames=[],detail='',position=0;
  if(spec.id==='kmaRain'){
   player.clear();releaseURLs();const sourceTime=format(data.issue);
   if(data.kind==='qpf'){
    frames=data.frames.filter(f=>f.time>=Date.now());
    if(!frames.length){setMapMessage(status,'예측 유효 시각 경과 · 갱신 필요','error');return}
    $('unified-source').textContent=spec.source;
    $('unified-provider').textContent='기상청';
    $('unified-info').textContent='10분 간격 · 예측 전용';
    setMapMessage(stamp,'기준 '+sourceTime);player.setFrames(frames,0);
    $('unified-start').textContent=forecastStamp(frames[0].time);$('unified-end').textContent=forecastStamp(frames.at(-1).time);
    setMapMessage(status,failed?'저장 예측 · 갱신 실패':'',failed?'error':'normal');return;
   }
   $('unified-source').textContent='기상청 날씨누리 · 원본 GIF (실황 및 예측)';
   $('unified-provider').textContent='기상청 · GIF';
   if(data.frames?.length){
    frames=data.frames.map((blob,i)=>({time:i+1,url:objectURL(blob),alt:'기상청 원본 예측 영상 '+(i+1)+'/'+data.frames.length}));
    setMapMessage(stamp,'기준 '+sourceTime);
    player.setFrames(frames,0);
    $('unified-start').textContent='1 / '+frames.length;$('unified-end').textContent=frames.length+' / '+frames.length;
    $('unified-info').textContent='영상 내 시각 확인 · 첫 장은 실황';
   }else{
    const img=new Image();img.alt='기상청 원본 자동 재생 강수 예측 영상';img.src=data.blob?objectURL(data.blob):data.url;
    image.replaceChildren(img);$('unified-map-time').textContent='기준 '+forecastStamp(data.issue);
    $('unified-start').textContent='';$('unified-end').textContent='';setMapMessage(stamp,'원본 자동 반복');
    $('unified-info').textContent='원본 GIF 재생 · 1회·시간 이동은 중계 서버 및 GIF 분해 지원 필요';
    img.onerror=()=>{if(active&&image.contains(img))setMapMessage(status,'원본 영상 로딩 실패 · 갱신하여 재시도','error')};
   }
   setMapMessage(status,(failed?'저장 영상 · ': '')+(data.reason||'원본 GIF'),failed?'error':'normal');
   return;
  }
  if(spec.id==='airObs'){
   frames=data.frames?.length?data.frames:[{time:data.fetchedAt,stations:data.stations}];position=frames.length-1;
   detail=frames[position].stations.length+'개 측정소 · '+(frames[position].observationTime?'관측':'조회 시각');
   $('unified-info').textContent=data.historyEnabled?(data.archiveError?'일부 저장 자료 조회 실패':frames.length<2?'과거 관측 수집 중 · 시간별 자동 저장':'최근 24시간 · 수집된 관측만 표시'):data.legacy?'중계 서버 업데이트 후 과거 관측 제공':'과거 관측 저장소 연결 필요';
   if(!data.liveAvailable)failed=true;
  }
  else if(spec.id==='airFc'){frames=data.series[s.region]?.[s.pm]||[];detail='발표 '+format(data.issuedAt);position=closestForecastFrame(frames,Date.now())}
  else if(spec.id==='radar'){frames=data.frames.map(t=>({time:t,url:radarImageURL(s.radar,t)}));position=frames.length-1;detail='최근 관측'}
  else if(spec.id==='sat'){frames=data;position=frames.length-1;detail='최근 관측'}
  else if(spec.id==='cloudFc'){frames=data.frames.filter(f=>f.time>=Date.now());detail='발표 '+format(data.issue);position=0}
  else if(spec.id==='windObs'){frames=data.frames.filter(f=>f.time>=Date.now()-6*OBS_HOUR);position=frames.length-1;detail='최근 관측 · AWS 객관분석'}
  else if(spec.id==='windFc'){
   frames=data.frames.filter(f=>f.time>=Date.now());detail='발표 '+format(data.issue);position=0;
   $('unified-title').textContent=data.variable==='WSD'?'초단기 풍속 예측':spec.title;
   $('unified-legend').innerHTML=kmaWindReferenceLegend(data.variable);
   $('unified-info').textContent=data.variable==='WSD'?'바람 벡터 미제공 · 풍속 분포도 · 최대 6시간':'1시간 간격 · 최대 6시간 예측';
  }
  else if(spec.id==='rainFc'){frames=data;detail='1시간 누적 강수량';position=0}
  else{frames=data;detail='지상 10m · 모델 예측';position=closestForecastFrame(frames,Date.now())}
  if(!frames.length){player.clear();setMapMessage(status,'선택한 자료가 없습니다.','error');return}
  setMapMessage(stamp,detail);player.setFrames(frames,position);setMapMessage(status,failed?'저장 자료 · 갱신 실패 · '+format(data.fetchedAt??frames.at(-1).time):'',failed?'error':'normal');
  $('unified-start').textContent=frames.length>1?forecastStamp(frames[0].time):'';$('unified-end').textContent=frames.length>1?forecastStamp(frames.at(-1).time):'';
 }
 function request(s,spec){const proxy=getProxy();switch(spec.id){
  case 'airObs':return {key:spec.id+proxy,load:signal=>fetchAirHistory(proxy,air,signal)};
  case 'airFc':return {key:spec.id+proxy,url:()=>forecastMapURL(proxy),validate:validateForecastMap};
  case 'kmaRain':return {key:spec.id+proxy,load:signal=>fetchKmaPrediction(proxy,signal)};
  case 'rainFc':return {key:spec.id,load:fetchRainFrames};
  case 'radar':return {key:spec.id+proxy+s.radar,url:()=>radarMapURL(proxy,s.radar),validate:d=>validateRadarMap(d,s.radar)};
  case 'cloudFc':return {key:spec.id+proxy,load:signal=>fetchKmaCloud(proxy,signal)};
  case 'windObs':return {key:spec.id+proxy,load:signal=>fetchKmaWindMap(proxy,'obs',signal)};
  case 'windFc':return {key:spec.id+proxy,load:signal=>fetchKmaWindMap(proxy,'fc',signal)};
  case 'sat':return {key:spec.id+proxy+s.area+s.sat,url:()=>satelliteMapURL(proxy,s.area,s.sat),validate:d=>validateSatelliteMap(d,s.area,s.sat)};
  default:return {key:spec.id,url:windURL,validate:validateWind};
 }}
 async function refresh(force=false){
  if(!active)return;if(loading&&!force)return loading;
  const id=++serial,s={...selection},spec=unifiedLayer(s),req=request(s,spec),saved=cache.get(req.key);abort?.abort();abort=new AbortController();const controller=abort;
  refreshButton.disabled=true;setMapMessage(status,'자료 준비 중…','loading');
  const work=(async()=>{try{
   await Promise.resolve();
   if(spec.geo)await ensureMap();if(id!==serial||!active)return;
   if(!force&&saved&&Date.now()-saved.at<spec.ttl){if((!player.frames.length&&!(spec.id==='kmaRain'&&image.querySelector('img')))||spec.geo)render(saved.data,s,spec);else setMapMessage(status,'');return}
   const timer=setTimeout(()=>controller.abort(),spec.id==='kmaRain'?58000:['windObs','windFc'].includes(spec.id)?45000:32000);let data;
   try{if(req.load)data=await req.load(controller.signal);else{const r=await fetch(req.url(),{signal:controller.signal});if(!r.ok)throw Error('자료 조회 실패');data=req.validate(await r.json());if(!data)throw Error('유효한 자료가 없습니다.')}}finally{clearTimeout(timer)}
   if(id!==serial||!active)return;cache.set(req.key,{data,at:Date.now()});if(cache.size>10)cache.delete(cache.keys().next().value);render(data,s,spec);
  }catch(e){if(id!==serial||!active)return;if(saved)render(saved.data,s,spec,true);else setMapMessage(status,e?.name==='AbortError'?'자료 조회 시간 초과':['cloudFc','windObs','windFc'].includes(spec.id)&&e?.message?.startsWith('기상청 API허브')?e.message:['cloudFc','windObs','windFc'].includes(spec.id)&&e?.message?.startsWith('중계 서버')?e.message:'자료 조회 실패 · 갱신하여 재시도','error')}
  finally{if(id===serial){loading=null;refreshButton.disabled=false}}})();loading=work;return work;
 }
 function clear(){serial++;abort?.abort();loading=null;player.clear();releaseURLs();resetLayer();$('unified-start').textContent='';$('unified-end').textContent='';setMapMessage(stamp,'');setMapMessage(status,'')}
 function change(patch){clear();selection=normalizeUnifiedSelection({...selection,...patch});write('unifiedMapSelection',selection);controls();void refresh()}
 document.querySelectorAll('[data-unified-topic]').forEach(b=>b.onclick=()=>{if(b.dataset.unifiedTopic!==selection.topic)change({topic:b.dataset.unifiedTopic,mode:undefined})});
 document.querySelectorAll('[data-unified-mode]').forEach(b=>b.onclick=()=>{if(b.dataset.unifiedMode!==selection.mode)change({mode:b.dataset.unifiedMode})});
 $('unified-nation').onclick=nationwide;$('unified-local').onclick=local;refreshButton.onclick=()=>void refresh(true);controls();
 return {setActive(on){if(active===on)return;active=on;if(on){controls();void refresh()}else clear()},refresh};
}
