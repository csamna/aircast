import {setupUnifiedMap} from './unified-map.js';
import {setMapMessage} from './map-player.js';
import {setupSatelliteMap} from './satellite-map.js';
import {setupWindMap} from './wind-map.js';
import {setupRadarMap} from './radar-map.js';
import {setupForecastMap} from './forecast-map.js';
// Load the map only when requested; the regular dashboard remains independent.
const LIB='https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/';
const TILES='https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TTL=5*60*1000,STALE=3*60*60*1000;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const value=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
export function mapGrade(station,key,scale,now=Date.now()){
 const v=value(station[key]),ts=Number(station.ts),stale=!Number.isFinite(ts)||ts>now||now-ts>STALE;
 if(v===null)return {value:null,label:'미제공',color:'map-missing',stale};
 if(stale)return {value:v,label:'이전 관측',color:'map-missing',stale};
 const bounds=key==='pm25'?scale.pm25:scale.pm10,i=bounds.findIndex(b=>v<=b),idx=i<0?bounds.length:i;
 return {value:v,label:scale.labels[idx],color:scale.colors[idx],stale};
}
export function mapURL(proxy){
 const u=new URL(proxy);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('Invalid server');
 u.pathname=u.pathname.replace(/\/$/,'')+'/api';u.search='map=1';return u;
}
export function mapPopup(s,scale,now=Date.now()){
 const part=(key,label)=>{const g=mapGrade(s,key,scale,now);return '<div><span>'+label+'</span><b class="'+esc(g.color)+'">'+(g.value===null?'미제공':esc(g.value)+' ㎍/㎥')+'</b><small>'+esc(g.label)+'</small></div>'};
 return '<div class="map-popup"><strong>'+esc(s.name)+'</strong><small>'+esc(s.network||'측정소')+' · '+esc(s.region)+'</small>'+part('pm10','PM10')+part('pm25','PM2.5')+'<small>관측 '+esc(s.time)+' (KST)</small><small>'+esc(s.addr)+'</small></div>';
}
function loadAsset(tag,attrs){
 return new Promise((resolve,reject)=>{
  const el=document.createElement(tag);Object.assign(el,attrs);el.crossOrigin='anonymous';
  const timer=setTimeout(()=>{el.remove();reject(Error('Map load timeout'))},15000);
  el.onload=()=>{clearTimeout(timer);resolve()};el.onerror=()=>{clearTimeout(timer);el.remove();reject(Error('Map load failed'))};document.head.append(el);
 });
}
let leafletPromise;
function leaflet(){
 if(!leafletPromise)leafletPromise=Promise.all([
  loadAsset('link',{rel:'stylesheet',href:LIB+'leaflet.css',integrity:'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='}),
  loadAsset('script',{src:LIB+'leaflet.js',integrity:'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='})
 ]).then(()=>{if(!window.L)throw Error('Map unavailable');return window.L}).catch(e=>{leafletPromise=null;throw e});
 return leafletPromise;
}
export const markerMode=zoom=>zoom>=12?'names':zoom>=9?'values':'dots';
const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
// Labels that would cover another label or station are suppressed until the next zoom.
export function visibleStationLabels(points){
 const allowed=new Set(),boxes=[];
 const markerBoxes=points.map(p=>({id:p.id,left:p.x-17,right:p.x+17,top:p.y-13,bottom:p.y+13}));
 for(const p of [...points].sort((a,b)=>a.distance-b.distance)){
  const box={left:p.x-p.width/2-2,right:p.x+p.width/2+2,top:p.y+15,bottom:p.y+15+p.height+2};
  if(boxes.some(b=>overlaps(box,b))||markerBoxes.some(b=>b.id!==p.id&&overlaps(box,b)))continue;
  boxes.push(box);allowed.add(p.id);
 }
 return allowed;
}
export function validMapPayload(data){
 return data?.source==='AirKorea'&&Number.isFinite(data.fetchedAt)&&Array.isArray(data.stations)&&data.stations.length>0&&data.stations.every(s=>typeof s.name==='string'&&typeof s.region==='string'&&Number.isFinite(s.lat)&&Number.isFinite(s.lon)&&s.lat>=32&&s.lat<=39.5&&s.lon>=124&&s.lon<=132);
}
export function setupAirMap({getProxy,getScale,getPlace,read,write,onDashboard,canRefresh=()=>true}){
 const $=id=>document.getElementById(id),tabs=[$('view-dashboard'),$('view-map')],panel=$('map-panel'),deck=$('air-map'),status=$('map-status'),refreshButton=$('map-observed-refresh');
 const forecast=setupForecastMap({getProxy,read,write});
 const radar=setupRadarMap({getProxy,read,write});
 const satellite=setupSatelliteMap({getProxy,read,write});
 const wind=setupWindMap({loadLeaflet:leaflet});
 const unified=setupUnifiedMap({loadLeaflet:leaflet,getProxy,getScale,getPlace,read,write,air:{mapURL,validMapPayload,mapGrade,mapPopup,visibleStationLabels}});
 const mapViews=['unified','observed','forecast','radar','satellite','wind'];
 let mapOpen=false,view=read('mapView','observed');if(!mapViews.includes(view))view='observed';
 let active=false,map=null,L=null,markers=null,layer=null,loading=null,cache=null,requestProxy='',serial=0,pollutant=read('mapPollutant','pm25')==='pm10'?'pm10':'pm25',tileFailed=false,markerEntries=[],lastError=null;
 function displayControls(){
  document.querySelectorAll('[data-map-pollutant]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mapPollutant===pollutant)));
  const scale=getScale();$('map-legend').innerHTML=scale.labels.map((label,i)=>'<span><i style="background:var(--'+esc(scale.colors[i])+')"></i>'+esc(label)+'</span>').join('')+'<span><i class="map-missing"></i>이전 관측 / 미제공</span>';
 }
 function nameLayout(){
  if(!map||markerMode(map.getZoom())!=='names')return;
  const size=map.getSize(),points=[];
  for(const [id,entry] of markerEntries.entries()){
   const el=entry.marker.getElement(),label=el?.querySelector('.map-station-name');if(!label)continue;
   el.classList.remove('map-name-suppressed');
   const p=map.latLngToContainerPoint(entry.marker.getLatLng());
   if(p.x<-100||p.y<-40||p.x>size.x+100||p.y>size.y+40){el.classList.add('map-name-suppressed');continue;}
   points.push({id,x:p.x,y:p.y,width:label.offsetWidth||entry.name.length*11+6,height:label.offsetHeight||16,distance:(p.x-size.x/2)**2+(p.y-size.y/2)**2,el});
  }
  const visible=visibleStationLabels(points);
  for(const p of points)p.el.classList.toggle('map-name-suppressed',!visible.has(p.id));
 }
 function zoomStyle(){const mode=markerMode(map.getZoom());deck.classList.toggle('map-show-values',mode!=='dots');deck.classList.toggle('map-show-names',mode==='names');nameLayout()}
 function nationwide(){map?.fitBounds([[33.1,125],[38.65,130.2]],{padding:[12,12],animate:false})}
 function nearPlace(){const p=getPlace();if(p&&p.lat>=32&&p.lat<=39.5&&p.lon>=124&&p.lon<=132)map?.setView([p.lat,p.lon],12,{animate:false});else nationwide()}
 async function ensureMap(){
  if(map)return;
  L=await leaflet();if(map||!active)return;
  map=L.map(deck,{minZoom:6,maxZoom:16,worldCopyJump:false,maxBounds:[[30,120],[42,135]],maxBoundsViscosity:.6,zoomControl:true,attributionControl:true});
  map.attributionControl.setPrefix(false);
  layer=L.tileLayer(TILES,{maxZoom:16,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',keepBuffer:1,updateWhenIdle:true,referrerPolicy:'strict-origin-when-cross-origin'}).addTo(map);
  layer.on('tileerror',()=>{tileFailed=true;$('map-tile-status').hidden=false});
  layer.on('load',()=>{if(!tileFailed)$('map-tile-status').hidden=true;tileFailed=false});
  markers=L.layerGroup().addTo(map);map.on('zoomend',zoomStyle);map.on('moveend resize',nameLayout);
  nationwide();zoomStyle();
 }
 function render(){
  displayControls();if(!map||!cache||cache.proxy!==getProxy())return;
  markers.clearLayers();markerEntries=[];const scale=getScale(),now=Date.now();
  const summary={valid:0,old:0,missing:0};
  for(const s of cache.data.stations){
   const g=mapGrade(s,pollutant,scale,now);
   if(g.value===null)summary.missing++;else if(g.stale)summary.old++;else summary.valid++;
   const bg=g.color==='map-missing'?'#879296':'var(--'+g.color+')';
   const icon=L.divIcon({className:'map-station-icon',html:'<span class="map-station-dot" style="--marker-color:'+esc(bg)+'"><span>'+esc(g.value??'–')+'</span></span><span class="map-station-name" aria-hidden="true">'+esc(s.name)+'</span>',iconSize:[34,34],iconAnchor:[17,17]});
   const marker=L.marker([s.lat,s.lon],{icon,title:s.name+' · '+(g.value??'미제공')+' '+g.label,alt:s.name+' '+g.label,keyboard:true,riseOnHover:true}).bindPopup(mapPopup(s,scale,now),{maxWidth:260}).addTo(markers);
   markerEntries.push({marker,name:s.name});
  }
  nameLayout();
  const data=cache.data,fetched=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(data.fetchedAt);
  setMapMessage(status,(lastError?'저장 자료 · ':'에어코리아 실측 · ')+summary.valid+'개소'+(summary.old?' · 이전 '+summary.old+'개소':'')+(summary.missing?' · 미제공 '+summary.missing+'개소':'')+' · 조회 '+fetched+(data.received>data.matched?' · 좌표 미확인 '+(data.received-data.matched)+'개 제외':'')+(lastError?' · 갱신 실패':''),lastError?'error':'normal');
 }
 async function refresh(force=false){
  if(!active)return;const proxy=getProxy();displayControls();
  if(loading&&requestProxy===proxy)return loading;
  if(cache?.proxy!==proxy){cache=null;lastError=null;markers?.clearLayers();markerEntries=[]}
  if(!force&&!lastError&&cache&&Date.now()-cache.loadedAt<TTL){render();return;}
  const id=++serial;requestProxy=proxy;
  setMapMessage(status,'에어코리아 자료 불러오는 중…','loading');refreshButton.disabled=true;
  const work=(async()=>{
   try{
    await ensureMap();if(id!==serial||!active||!map)return;
    if(active)map.invalidateSize({pan:false});
    if(!proxy)throw Error('중계 서버 주소를 설정해 주세요.');
    const r=await fetch(mapURL(proxy),{signal:AbortSignal.timeout(25000)});
    if(r.status===400||r.status===404)throw Error('Cloudflare 중계 서버의 지도 기능 업데이트가 필요합니다.');
    const data=await r.json();
    if(!r.ok){if(data.error==='Station metadata unavailable')throw Error('측정소정보 API 연결을 확인해 주세요. (공공데이터포털 활용 신청 필요)');throw Error('에어코리아 측정자료를 불러오지 못했습니다.')}
    if(!validMapPayload(data))throw Error('유효한 에어코리아 측정소 자료가 없습니다.');
    if(id!==serial)return;
    cache={proxy,data,loadedAt:Date.now()};lastError=null;render();
   }catch(e){if(id===serial){lastError=e?.name==='TypeError'?'네트워크 연결을 확인해 주세요.':e?.name==='TimeoutError'?'지도 자료 응답 시간이 초과되었습니다.':e?.message||'지도 자료를 불러오지 못했습니다.';if(cache)render();else setMapMessage(status,lastError,'error')}}
   finally{if(id===serial){loading=null;refreshButton.disabled=false}}
  })();loading=work;return work;
 }
 function selectMapView(mode,remember=false){
  view=mapViews.includes(mode)?mode:'observed';if(remember)write('mapView',view);
  active=mapOpen&&view==='observed';
  $('map-unified-panel').hidden=view!=='unified';$('map-observed-panel').hidden=view!=='observed';$('map-forecast-panel').hidden=view!=='forecast';$('map-radar-panel').hidden=view!=='radar';$('map-satellite-panel').hidden=view!=='satellite';$('map-wind-panel').hidden=view!=='wind';
  document.querySelectorAll('[data-map-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mapView===view)));
  unified.setActive(mapOpen&&view==='unified');forecast.setActive(mapOpen&&view==='forecast');radar.setActive(mapOpen&&view==='radar');satellite.setActive(mapOpen&&view==='satellite');wind.setActive(mapOpen&&view==='wind');
  if(active){displayControls();if(map)requestAnimationFrame(()=>{if(active){map.invalidateSize({pan:false});nameLayout()}});refresh()}
 }
 function refreshSelected(force=false){if(!mapOpen)return;return view==='unified'?unified.refresh(force):view==='wind'?wind.refresh(force):view==='satellite'?satellite.refresh(force):view==='radar'?radar.refresh(force):view==='forecast'?forecast.refresh(force):refresh(force)}
 function show(mode){
  mapOpen=mode==='map';panel.hidden=!mapOpen;$('dashboard-panel').hidden=mapOpen;
  tabs.forEach(t=>{const chosen=t.id==='view-'+mode;t.setAttribute('aria-selected',String(chosen));t.tabIndex=chosen?0:-1});
  selectMapView(view);if(!mapOpen)onDashboard?.();
 }
 document.querySelectorAll('[data-map-view]').forEach(b=>b.onclick=()=>selectMapView(b.dataset.mapView,true));
 selectMapView(view);
 tabs.forEach((t,i)=>{t.onclick=()=>show(i?'map':'dashboard');t.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const idx=e.key==='Home'?0:e.key==='End'?1:1-i;show(idx?'map':'dashboard');tabs[idx].focus()}}});
 document.querySelectorAll('[data-map-pollutant]').forEach(b=>b.onclick=()=>{pollutant=b.dataset.mapPollutant;write('mapPollutant',pollutant);render();if(loading)setMapMessage(status,'에어코리아 자료 불러오는 중…','loading')});
 refreshButton.onclick=()=>{if(canRefresh()&&!refreshButton.disabled)void refresh(true)};
 $('map-nation').onclick=nationwide;$('map-local').onclick=nearPlace;
 return {isActive:()=>mapOpen,refresh:refreshSelected,update:()=>{if(mapOpen){if(active)displayControls();refreshSelected()}}};
}

