// Deploy to Cloudflare Workers; put decoded public-data API key in secret DATA_GO_KR_KEY.
// Never publish the key. Paths and upstream arguments are fixed, not arbitrary proxy URLs.
const ORIGIN='https://csamna.github.io';
const UP='https://apis.data.go.kr';
const AIR='/B552584/ArpltnInforInqireSvc/getMsrstnAcctoRltmMesureDnsty';
const AIR_MAP='/B552584/ArpltnInforInqireSvc/getCtprvnRltmMesureDnsty';
const AIR_STATIONS='/B552584/MsrstnInfoInqireSvc/getMsrstnList';
const AIR_FORECAST='/B552584/ArpltnInforInqireSvc/getMinuDustFrcstDspth';
const REGIONS=['서울','인천','경기북부','경기남부','영서','영동','대전','세종','충북','충남','광주','전북','전남','대구','경북','부산','울산','경남','제주'];
const KMA='/1360000/VilageFcstInfoService_2.0/';
const SUN='/B090041/openapi/service/RiseSetInfoService/getLCRiseSetInfo';
const POLLEN='/1360000/HealthWthrIdxServiceV3/';
function kst(d=new Date()){const t=new Date(d.getTime()+9*3600000);return {date:t.toISOString().slice(0,10).replace(/-/g,''),h:t.getUTCHours(),m:t.getUTCMinutes(),month:t.getUTCMonth()+1}}
function grid(lat,lon){const r=Math.PI/180, re=6371.00877/5, sl1=30*r,sl2=60*r,olat=38*r,olon=126*r;let sn=Math.log(Math.cos(sl1)/Math.cos(sl2))/Math.log(Math.tan(Math.PI*.25+sl2*.5)/Math.tan(Math.PI*.25+sl1*.5));let sf=Math.tan(Math.PI*.25+sl1*.5)**sn*Math.cos(sl1)/sn,ro=re*sf/Math.tan(Math.PI*.25+olat*.5)**sn,ra=re*sf/Math.tan(Math.PI*.25+lat*r*.5)**sn,th=lon*r-olon;if(th>Math.PI)th-=2*Math.PI;if(th< -Math.PI)th+=2*Math.PI;th*=sn;return {nx:Math.floor(ra*Math.sin(th)+43+.5),ny:Math.floor(ro-ra*Math.cos(th)+136+.5)}}
function headers(){return {'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Vary':'Origin'}}
function reply(x,status=200){return new Response(JSON.stringify(x),{status,headers:headers()})}
async function upstream(path,params,key,paged=false){const u=new URL(UP+path);u.search=new URLSearchParams({serviceKey:key,pageNo:1,numOfRows:1000,...params});const r=await fetch(u,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('HTTP '+r.status);const raw=await r.text();let j;try{j=JSON.parse(raw)}catch{let code=raw.match(/<(?:returnReasonCode|resultCode)>\s*(\d{1,4})\s*<\//)?.[1];throw Error(code?'API '+code:'Non-JSON response')}const a=j.response;const code=String(a?.header?.resultCode??'');if(!a||!['00','0'].includes(code))throw Error(/^\d{1,4}$/.test(code)?'API '+code:'Invalid API response');let items=a.body?.items;const rows=Array.isArray(items)?items:Array.isArray(items?.item)?items.item:items?.item?[items.item]:[];return paged?{rows,total:Number(a.body?.totalCount)}:rows}
const safeError=e=>/^(HTTP \d{3}|API \d{1,4}|Non-JSON response|Invalid API response)$/.test(e?.message)?e.message:e?.name==='TimeoutError'||e?.name==='AbortError'?'Request timeout':'Request failed';
const pad=n=>String(n).padStart(2,'0');
const isoDate=d=>d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6);
const forecastHours=[2,5,8,11,14,17,20,23];
const validTemp=x=>x!==null&&x!==undefined&&String(x).trim()!==''&&Number.isFinite(Number(x))&&Number(x)>-80&&Number(x)<70;
const issueStamp=(d,h)=>isoDate(d)+' '+pad(h)+':00';
// Prefer the latest KST observation hour; never label an older value as the latest.
async function latestWeather(g,key,now){
 const attempts=[];
 for(const offset of [0,1]){
  const t=kst(new Date(now-offset*3600000)),stamp=issueStamp(t.date,t.h),baseTime=pad(t.h)+'00';
  try{
   const rows=await upstream(KMA+'getUltraSrtNcst',{...g,base_date:t.date,base_time:baseTime,dataType:'JSON',numOfRows:100},key);
   const matching=rows.filter(i=>(i.baseDate==null||String(i.baseDate)===t.date)&&(i.baseTime==null||String(i.baseTime).padStart(4,'0')===baseTime));
   const weather=Object.fromEntries(matching.map(i=>[i.category,i.obsrValue]));
   if(validTemp(weather.T1H))return {weather,weatherTime:stamp,fallback:offset>0,attempts};
   attempts.push({issue:stamp,status:'No valid observations'});
  }catch(e){attempts.push({issue:stamp,status:safeError(e)})}
 }
 return {weather:null,weatherTime:null,fallback:false,attempts};
}
async function kmaForecast(g,d,h,key){return upstream(KMA+'getVilageFcst',{...g,base_date:d,base_time:pad(h)+'00',dataType:'JSON',numOfRows:1000},key)}
function collectExtremes(items,date,h,target){const out={};for(const row of items){if(String(row.fcstDate)!==target||!['TMN','TMX'].includes(row.category)||!validTemp(row.fcstValue))continue;const k=row.category==='TMN'?'min':'max';out[k]=Number(row.fcstValue);out[k+'Time']=issueStamp(date,h)}return out}
function gradeMap(s){const out={};for(const pair of String(s||'').split(/[,，]/)){const m=pair.match(/^\s*([^:：]+)\s*[:：]\s*(좋음|보통|나쁨|매우\s*나쁨)\s*$/);if(m)out[m[1].trim()]=m[2].replace(/\s/g,'')}return out}
function airForecastRows(items,region,today){const days={};for(const row of items){const date=String(row.informData||'').slice(0,10),code=row.informCode,raw=String(row.dataTime||''),m=raw.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{1,2})/);if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<today||!['PM10','PM25'].includes(code)||!m||Number(m[2])>23)continue;const grades=gradeMap(row.informGrade),alias=region==='영서'?'강원영서':region==='영동'?'강원영동':region,grade=grades[region]||grades[alias];if(!grade)continue;const issued=m[1]+' '+pad(Number(m[2]))+':00',day=days[date]??={};if(!day[code]||issued>day[code].issued)day[code]={grade,issued}}
return days}
// KASI returns XML by default; JSON is also supported. Extract only known fields.
const sunCoord=v=>Number(v).toFixed(4);
function sunTime(v){
 let text=String(v??'').trim();
 if(typeof v==='number'&&Number.isInteger(v)&&v>=0){if(text.length===3)text=text.padStart(4,'0');else if(text.length===5)text=text.padStart(6,'0')}
 if(!/^\d{4}(?:\d{2})?$/.test(text)||Number(text.slice(0,2))>23||Number(text.slice(2,4))>59||(text.length===6&&Number(text.slice(4))>59))return null;
 return text.slice(0,2)+':'+text.slice(2,4);
}
function parseSun(raw,locdate){
 let code,item;
 if(raw.trim().startsWith('{')){
  let obj;try{obj=JSON.parse(raw)}catch{throw Error('Invalid API response')}
  code=String(obj?.response?.header?.resultCode??'');
  const rows=obj?.response?.body?.items?.item;item=Array.isArray(rows)?rows.find(row=>String(row?.locdate)===locdate):rows;
 }else{
  const tag=(text,name)=>text.match(new RegExp('<'+name+'(?:\\s[^>]*)?>\\s*([^<]*?)\\s*</'+name+'>','i'))?.[1]?.trim()??'';
  code=tag(raw,'resultCode')||tag(raw,'returnReasonCode');
  const rows=[...raw.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].map(m=>m[1]);
  const row=rows.find(r=>tag(r,'locdate')===locdate);
  if(row)item=Object.fromEntries(['locdate','sunrise','sunset','location'].map(name=>[name,tag(row,name)]));
 }
 if(!['00','0'].includes(code))throw Error(/^\d{1,4}$/.test(code)?'API '+code:'Invalid API response');
 const sunrise=sunTime(item?.sunrise),sunset=sunTime(item?.sunset);
 if(String(item?.locdate)!==locdate||!sunrise||!sunset)throw Error('Invalid API response');
 const location=String(item?.location??'').replace(/[^\p{L}\p{N}\s().·-]/gu,'').trim().slice(0,40);
 return {date:isoDate(locdate),sunrise,sunset,location};
}
async function fetchSun(origin,lat,lon,locdate,key,cache,ctx){
 const latKey=sunCoord(lat),lonKey=sunCoord(lon),cacheURL=new URL(origin+'/cache/sun');
 cacheURL.search=new URLSearchParams({date:locdate,lat:latKey,lon:lonKey,v:'1'});
 const cacheKey=new Request(cacheURL.href),cached=await cache.match(cacheKey);
 if(cached)return cached.json();
 const url=new URL(UP+SUN);url.search=new URLSearchParams({serviceKey:key,locdate,longitude:lonKey,latitude:latKey,dnYn:'Y'});
 const response=await fetch(url,{signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error('HTTP '+response.status);
 const result={...parseSun(await response.text(),locdate),lat:latKey,lon:lonKey};
 // Date + coordinate key: astronomy does not need polling on every weather refresh.
 const saved=reply(result);saved.headers.set('Cache-Control','public, max-age=86400');
 ctx.waitUntil(cache.put(cacheKey,saved));return result;
}
// Optional historical observations are isolated from the normal forecast response.
async function historical(req,u,env,ctx,station){
 const h=Number(u.searchParams.get('hours')),days=Number(u.searchParams.get('days')),asos=u.searchParams.get('asos')||'';
 if(![0,6,12,24,48].includes(h)||![0,1,3,7,14].includes(days)||(asos&&!/^\d{3}$/.test(asos)))return reply({error:'Invalid history parameters'},400);
 const now=Date.now(),end=kst(new Date(now-3600000)),today=kst(new Date(now)).date,start=kst(new Date(now-Math.max(h,days*24)*3600000)).date;
 const url=new URL(u.origin+'/cache/history');url.search=new URLSearchParams({station,asos,hours:h,days,at:end.date+pad(end.h),v:'135'});
 const key=new Request(url.href),cache=caches.default,cached=await cache.match(key);if(cached)return cached;
 if(env.API_LIMIT){const lim=await env.API_LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});if(!lim.success)return reply({error:'Rate limit'},429)}
 const result={station,asos,air:[],hourly:[],daily:[],diagnostics:{}},jobs=[];
 const get=(name,path,params)=>jobs.push((async()=>{try{result[name]=await upstream(path,params,env.DATA_GO_KR_KEY)}catch(e){result.diagnostics[name]=safeError(e)}})());
 if(station&&(h||days))get('air',AIR,{stationName:station,dataTerm:'MONTH',returnType:'json',numOfRows:744,ver:'1.3'});
 if(asos&&(h||days))get('hourly','/1360000/AsosHourlyInfoService/getWthrDataList',{dataType:'JSON',dataCd:'ASOS',dateCd:'HR',stnIds:asos,startDt:start,startHh:'00',endDt:end.date,endHh:pad(end.h)});
 if(asos&&days)get('daily','/1360000/AsosDalyInfoService/getWthrDataList',{dataType:'JSON',dataCd:'ASOS',dateCd:'DAY',stnIds:asos,startDt:kst(new Date(now-days*86400000)).date,endDt:kst(new Date(now-86400000)).date});
 await Promise.all(jobs);const response=reply(result);response.headers.set('Cache-Control','public, max-age='+ (Object.keys(result.diagnostics).length?300:1800));ctx.waitUntil(cache.put(key,response.clone()));return response;
}
// Nationwide map: one bulk measurement query and independently cached station metadata.
const mapRegions=['서울','부산','대구','인천','광주','대전','울산','경기','강원','충북','충남','전북','전남','경북','경남','제주','세종'];
const mapRegion=v=>{const text=String(v??'').trim();const aliases={'충청북도':'충북','충청남도':'충남','전라북도':'전북','전라남도':'전남','경상북도':'경북','경상남도':'경남'};return aliases[text.split(/\s/)[0]]||mapRegions.find(r=>text.startsWith(r))||''};
const mapName=v=>String(v??'').trim();
const mapNumber=v=>v===null||v===undefined||String(v).trim()===''?null:Number.isFinite(Number(v))?Number(v):null;
const measured=(v,flag)=>{const n=mapNumber(v);return n!==null&&n>=0&&['','-','정상'].includes(mapName(flag))?n:null};
async function mapPages(path,params,key){
 const all=[];for(let pageNo=1;pageNo<=4;pageNo++){
  const {rows,total}=await upstream(path,{returnType:'json',numOfRows:1000,pageNo,...params},key,true);
  all.push(...rows);
  if((Number.isFinite(total)&&all.length>=total)||(!Number.isFinite(total)&&rows.length<1000))return all;
  if(!rows.length)break;
 }
 throw Error('Invalid API response');
}
function mapLocations(rows){
 return rows.flatMap(r=>{
  const lat=mapNumber(r.dmX),lon=mapNumber(r.dmY),name=mapName(r.stationName),region=mapRegion(r.addr),network=mapName(r.mangName);
  return name&&region&&lat!==null&&lon!==null&&lat>=32&&lat<=39.5&&lon>=124&&lon<=132?[{name,region,network,lat,lon,addr:mapName(r.addr)}]:[];
 });
}
function joinMapRows(locations,rows,now){
 const points=new Map(),byName=new Map();
 for(const r of locations){const a=byName.get(r.name)||[];a.push(r);byName.set(r.name,a)}
 for(const row of rows){
  const name=mapName(row.stationName),region=mapRegion(row.sidoName),network=mapName(row.mangName);
  let matches=byName.get(name)||[];
  if(region)matches=matches.filter(r=>r.region===region);
  if(network)matches=matches.filter(r=>r.network===network);
  // Never guess between identically named stations.
  if(matches.length!==1)continue;
  const loc=matches[0],time=mapName(row.dataTime);
  if(!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(time))continue;
  const ts=Date.parse(time.replace(' ','T')+'+09:00');if(!Number.isFinite(ts)||ts>now)continue;
  const pm10=measured(row.pm10Value,row.pm10Flag),pm25=measured(row.pm25Value,row.pm25Flag);
  const id=[loc.region,loc.name,loc.network,loc.lat,loc.lon].join('|');
  if(points.has(id)&&points.get(id).ts>=ts)continue;
  points.set(id,{...loc,time,ts,pm10,pm25});
 }
 return [...points.values()];
}
async function airMap(req,u,env,ctx){
 const cache=caches.default,cacheKey=new Request(u.origin+'/cache/air-map-v1'),locationKey=new Request(u.origin+'/cache/air-map-stations-v1');
 const cached=await cache.match(cacheKey);if(cached)return cached;
 if(env.API_LIMIT){const lim=await env.API_LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});if(!lim.success)return reply({error:'Rate limit'},429)}
 try{
  let locations;const saved=await cache.match(locationKey);
  if(saved)locations=await saved.json();
  else{
   try{locations=mapLocations(await mapPages(AIR_STATIONS,{},env.DATA_GO_KR_KEY));}
   catch(e){return reply({error:'Station metadata unavailable',diagnostic:safeError(e)},502)}
   if(!locations.length)return reply({error:'Station metadata unavailable'},502);
   const response=reply(locations);response.headers.set('Cache-Control','public, max-age=86400');ctx.waitUntil(cache.put(locationKey,response));
  }
  const rows=await mapPages(AIR_MAP,{sidoName:'전국',ver:'1.3'},env.DATA_GO_KR_KEY),now=Date.now(),stations=joinMapRows(locations,rows,now);
  if(!stations.length)return reply({error:'No matching station measurements'},502);
  const response=reply({source:'AirKorea',workerVersion:'0.1.142',fetchedAt:now,stations,matched:stations.length,received:rows.length});
  response.headers.set('Cache-Control','public, max-age=300');ctx.waitUntil(cache.put(cacheKey,response.clone()));return response;
 }catch(e){return reply({error:'Air quality map unavailable',diagnostic:safeError(e)},502)}
}
// Accumulate actual nationwide hourly observations. KV is optional and independent
// of dashboard/legacy map. Never use a station value from another observation hour.
const AIR_HOUR=3600000,AIR_HISTORY_HOURS=24,AIR_ARCHIVE_PREFIX='air-observation-v1:';
export function airObservationFrames(stations,now){
 const byTime=new Map(),min=Math.max(1,Math.ceil(stations.length*.25));
 for(const station of stations){
  const t=station.ts;if(!Number.isSafeInteger(t)||t%AIR_HOUR!==0||t>now||t<now-3*AIR_HOUR)continue;
  const arr=byTime.get(t)||[];arr.push(station);byTime.set(t,arr);
 }
 // Exclude isolated delayed readings; retain only real qualifying observations.
 return [...byTime].filter(([,rows])=>rows.length>=min&&rows.some(s=>s.pm10!==null||s.pm25!==null)).sort((a,b)=>a[0]-b[0]).map(([time,stations])=>({time,stations}));
}
const archiveKey=t=>AIR_ARCHIVE_PREFIX+t;
function airArchiveFrame(frame,t){
 return frame?.time===t&&Array.isArray(frame.stations)&&frame.stations.length>0&&frame.stations.every(s=>s.ts===t&&typeof s.name==='string'&&Number.isFinite(s.lat)&&Number.isFinite(s.lon)&&s.lat>=32&&s.lat<=39.5&&s.lon>=124&&s.lon<=132)?frame:null;
}
const stationKey=s=>[s.region,s.name,s.network,s.lat,s.lon].join('|');
export function mergeAirArchive(old,latest){
 if(!old||old.time!==latest.time)return latest;
 const rows=new Map(old.stations.map(s=>[stationKey(s),s]));
 for(const s of latest.stations){rows.set(stationKey(s),s)}
 return {time:latest.time,stations:[...rows.values()]};
}
async function storeAirFrames(kv,frames){
 for(const frame of frames){
  let old=null;try{old=airArchiveFrame(await kv.get(archiveKey(frame.time),'json'),frame.time)}catch{}
  const merged=mergeAirArchive(old,frame);
  if(old&&JSON.stringify(old)===JSON.stringify(merged))continue;
  await kv.put(archiveKey(frame.time),JSON.stringify(merged),{expirationTtl:48*3600});
 }
}
async function collectAirMap(env,ctx){
 if(!env.AIR_MAP_HISTORY||!env.DATA_GO_KR_KEY)return;
 const url=new URL('https://aircast-api.csam-na.workers.dev/api?map=1');
 const response=await airMap(new Request(url),url,{...env,API_LIMIT:undefined},ctx);
 if(response.ok){const data=await response.json();await storeAirFrames(env.AIR_MAP_HISTORY,airObservationFrames(data.stations,Date.now()))}
}
async function airHistoryMap(req,u,env,ctx){
 const now=Date.now(),end=Math.floor(now/AIR_HOUR)*AIR_HOUR;
 const kv=env.AIR_MAP_HISTORY,frames=new Map();
 let live=null,archiveError=false;
 try{const r=await airMap(req,u,env,ctx);if(r.ok)live=await r.json()}catch{}
 const current=live?airObservationFrames(live.stations,now):[];
 if(kv){
  const targets=Array.from({length:AIR_HISTORY_HOURS},(_,i)=>end-i*AIR_HOUR);
  for(let i=0;i<targets.length;i+=6){
   const batch=targets.slice(i,i+6),results=await Promise.allSettled(batch.map(t=>kv.get(archiveKey(t),'json')));
   results.forEach((r,j)=>{if(r.status!=='fulfilled'){archiveError=true;return}const f=airArchiveFrame(r.value,batch[j]);if(f)frames.set(f.time,f)});
  }
  // Seed a newly configured archive on the first map visit, but do not make
  // continuous writes for web traffic. Cron updates the observations later.
  const missing=current.filter(f=>!frames.has(f.time));
  if(missing.length)ctx.waitUntil(storeAirFrames(kv,missing).catch(()=>{}));
 }
 for(const f of current)frames.set(f.time,mergeAirArchive(frames.get(f.time),f));
 const ordered=[...frames.values()].sort((a,b)=>a.time-b.time);
 if(!ordered.length&&!live)return reply({error:'Air quality map unavailable'},502);
 const response=reply({source:'AirKorea',fetchedAt:live?.fetchedAt??ordered.at(-1)?.time??now,historyEnabled:!!kv,archiveError,liveAvailable:!!live,frames:ordered,stations:live?.stations??[]});
 response.headers.set('Cache-Control','public, max-age=120');return response;
}
// AirKorea's forecast page lists the individual GIF frames used by its own player.
// Read the actual source URLs; never guess missing frames or proxy arbitrary user URLs.
const FORECAST_PAGE='https://www.airkorea.or.kr/web/dustForecast';
const FORECAST_FRAME=/https:\/\/(?:www\.)?airkorea\.or\.kr\/dustImage\/(\d{4})\/(\d{2})\/(\d{2})\/(05|11|17|23)\/(09|27)km\/AQF\.(\d{8})\.NIER_(09|27)_\d{2}\.(PM10|PM2P5)\.\d{1,2}days\.ani\.gif_(\d{1,2})\.gif(?=["'\s<>])/g;
export function forecastMapManifest(html,now=Date.now()){
 const groups=new Map();
 for(const m of html.matchAll(FORECAST_FRAME)){
  const [url,y,mo,d,h,area,ymd,model,p,index]=m;
  if(y+mo+d!==ymd||area!==model||Number(index)>71)continue;
  const issuedAt=Date.parse(y+'-'+mo+'-'+d+'T'+h+':00:00+09:00');
  if(!Number.isFinite(issuedAt)||new Date(issuedAt+9*3600000).toISOString().slice(0,10)!==y+'-'+mo+'-'+d)continue;
  if(!groups.has(issuedAt))groups.set(issuedAt,{korea:{},asia:{}});
  const region=area==='09'?'korea':'asia',pollutant=p==='PM10'?'pm10':'pm25',series=groups.get(issuedAt)[region];
  (series[pollutant]??=new Map()).set(Number(index),url);
 }
 if(!groups.size)return null;
 const issuedAt=Math.max(...groups.keys()),series=groups.get(issuedAt);
 for(const r of Object.values(series))for(const k of Object.keys(r))r[k]=[...r[k]].sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
 return {source:'AirKorea',issuedAt,fetchedAt:now,series};
}
async function airForecastMap(req,u,env,ctx){
 const cache=caches.default,key=new Request(u.origin+'/cache/air-forecast-map-v1'),cached=await cache.match(key);
 if(cached)return cached;
 if(env.API_LIMIT){const lim=await env.API_LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});if(!lim.success)return reply({error:'Rate limit'},429)}
 try{
  const r=await fetch(FORECAST_PAGE,{signal:AbortSignal.timeout(15000),headers:{Accept:'text/html','Accept-Language':'ko-KR,ko;q=0.9'}});
  if(!r.ok)throw Error('HTTP '+r.status);
  const html=await r.text();if(html.length>2_000_000)throw Error('Invalid API response');
  const data=forecastMapManifest(html);if(!data)return reply({error:'Forecast frames unavailable'},502);
  const response=reply(data);response.headers.set('Cache-Control','public, max-age=300');ctx.waitUntil(cache.put(key,response.clone()));return response;
 }catch(e){return reply({error:'Forecast map unavailable',diagnostic:safeError(e)},502)}
}

// Public KMA Radar Center availability service. Never guess missing observation times.
const RADAR_CHECK='https://radar.kma.go.kr/radar/fileChkAjax.do',RADAR_MIN=60000;
export function radarKstStamp(t){return new Date(t+9*3600000).toISOString().slice(0,16).replace(/\D/g,'')}
export function radarObservationTime(value){
 if(typeof value!=='string'||!/^\d{12}$/.test(value))return null;
 const t=Date.parse(value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6,8)+'T'+value.slice(8,10)+':'+value.slice(10,12)+':00+09:00');
 return Number.isFinite(t)&&t%(5*RADAR_MIN)===0&&radarKstStamp(t)===value?t:null;
}
async function radarAvailable(kind,t){
 const u=new URL(RADAR_CHECK);u.search=new URLSearchParams({tm:radarKstStamp(t),cgiId:kind==='snow'?'SNRN':'HSR',prId:'gif',siteCd:''});
 const r=await fetch(u,{signal:AbortSignal.timeout(5000),headers:{Accept:'application/json'}});
 if(!r.ok)throw Error('HTTP '+r.status);
 const rows=await r.json();if(!Array.isArray(rows))throw Error('Invalid API response');
 const dates=rows.filter(x=>String(x?.result)==='1').map(x=>radarObservationTime(x.recDate)).filter(n=>n!==null&&n<=t);
 return dates.length?Math.max(...dates):null;
}
async function radarMap(req,u,env,ctx){
 const kind=u.searchParams.get('kind')||'hsr';if(!['hsr','snow'].includes(kind))return reply({error:'Invalid radar kind'},400);
 const cache=caches.default,key=new Request(u.origin+'/cache/radar-map-v1/'+kind),cached=await cache.match(key);if(cached)return cached;
 if(env.API_LIMIT){const lim=await env.API_LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});if(!lim.success)return reply({error:'Rate limit'},429)}
 try{
  const now=Date.now(),requested=Math.floor(now/(5*RADAR_MIN))*5*RADAR_MIN;
  const latest=await radarAvailable(kind,requested);
  if(latest===null||latest<now-60*RADAR_MIN)return reply({error:'Recent radar observations unavailable'},502);
  const frames=[latest],targets=Array.from({length:12},(_,i)=>latest-(i+1)*10*RADAR_MIN);
  // Stay below Workers' simultaneous upstream connection limit. Missing images are skipped.
  for(let i=0;i<targets.length;i+=4){
   const batch=targets.slice(i,i+4),found=await Promise.allSettled(batch.map(t=>radarAvailable(kind,t)));
   found.forEach((r,j)=>{if(r.status==='fulfilled'&&r.value===batch[j])frames.push(r.value)});
  }
  const response=reply({source:'KMA',kind,fetchedAt:now,frames:frames.sort((a,b)=>a-b)});
  response.headers.set('Cache-Control','public, max-age='+(frames.length>=10?120:60));ctx.waitUntil(cache.put(key,response.clone()));return response;
 }catch(e){return reply({error:'Radar map unavailable',diagnostic:safeError(e)},502)}
}

// GK2A public image manifest, preserving its published paths and observation timestamps.
const SAT_PAGE='https://www.weather.go.kr/w/wnuri-img/rest/sat/images/gk2a.do';
export function satelliteManifest(rows,area,kind,now=Date.now()){
 if(!['ko020lc','ea020lc'].includes(area)||!['rgb-cs','ir105'].includes(kind)||!Array.isArray(rows))return null;
 const found=new Map(),region=area.slice(0,2).toUpperCase(),resolution=kind==='rgb-cs'?'005':'020';
 for(const row of rows){
  const tm=row?.tm;if(typeof tm!=='string'||!/^\d{12}$/.test(tm)||typeof row.url!=='string')continue;
  const time=Date.parse(tm.slice(0,4)+'-'+tm.slice(4,6)+'-'+tm.slice(6,8)+'T'+tm.slice(8,10)+':'+tm.slice(10,12)+':00+09:00');
  if(!Number.isFinite(time)||radarKstStamp(time)!==tm||time>now+60000||time<now-5*3600000)continue;
  const utc=new Date(time).toISOString().slice(0,16).replace(/\D/g,''),stem='/w/repositary/image/sat/gk2a/'+region+'/gk2a_ami_le1b_'+kind+'_'+area.slice(0,2)+resolution+'lc_'+utc;
  const allowed=kind==='rgb-cs'?[stem+'.thn.jpg',stem+'.jpg']:[stem+'.png',stem+'.thn.png'];if(!allowed.includes(row.url))continue;
  found.set(time,{tm,path:row.url});
 }
 let frames=[...found].sort((a,b)=>a[0]-b[0]);
 if(!frames.length||frames.at(-1)[0]<now-60*60000)return null;
 // Keep the latest image and at most 13 observations; sample every other KO frame.
 if(area==='ko020lc')frames=frames.reverse().filter((_,i)=>i%2===0).reverse();
 return {source:'KMA-GK2A',area,kind,fetchedAt:now,frames:frames.slice(-13).map(x=>x[1])};
}
async function satelliteMap(req,u,env,ctx){
 const area=u.searchParams.get('area')||'ko020lc',kind=u.searchParams.get('kind')||'rgb-cs';
 if(!['ko020lc','ea020lc'].includes(area)||!['rgb-cs','ir105'].includes(kind))return reply({error:'Invalid satellite selection'},400);
 const cache=caches.default,key=new Request(u.origin+'/cache/satellite-map-v1/'+area+'/'+kind),cached=await cache.match(key);if(cached)return cached;
 if(env.API_LIMIT){const lim=await env.API_LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});if(!lim.success)return reply({error:'Rate limit'},429)}
 try{
  const url=new URL(SAT_PAGE);url.search=new URLSearchParams({mapType:'img',area,data:kind,tm:'',leaflet:'0',kmap:'0',unit:'km/h'});
  const r=await fetch(url,{signal:AbortSignal.timeout(12000),headers:{Accept:'application/json'}});
  if(!r.ok)throw Error('HTTP '+r.status);
  const raw=await r.text();if(raw.length>500000)throw Error('Invalid API response');
  const data=satelliteManifest(JSON.parse(raw),area,kind);if(!data)return reply({error:'Recent satellite observations unavailable'},502);
  const response=reply(data);response.headers.set('Cache-Control','public, max-age=120');ctx.waitUntil(cache.put(key,response.clone()));return response;
 }catch(e){return reply({error:'Satellite map unavailable',diagnostic:safeError(e)},502)}
}
// Weather Nuri publishes a timestamped, animated 500×520 radar prediction GIF.
// Fixed public source only; bounded lookback, content checks and shared cache.
const KMA_RAIN_STEP=10*60000,KMA_RAIN_LIMIT=12*1024*1024;
export function kmaRainCandidates(now){const t=Math.floor(now/KMA_RAIN_STEP)*KMA_RAIN_STEP;return Array.from({length:6},(_,i)=>t-i*KMA_RAIN_STEP)}
export function kmaRainUpstream(t){return 'https://www.weather.go.kr/w/repositary/image/rdr/img/qpr_'+radarKstStamp(t)+'.gif'}
export function validKmaRainGif(bytes){
 return bytes.length>=14&&bytes.length<=KMA_RAIN_LIMIT&&bytes[0]===71&&bytes[1]===73&&bytes[2]===70&&bytes[3]===56&&(bytes[4]===55||bytes[4]===57)&&bytes[5]===97&&(bytes[6]|bytes[7]<<8)===500&&(bytes[8]|bytes[9]<<8)===520;
}
async function kmaRainMap(req,u,env,ctx){
 const cache=caches.default,key=new Request(u.origin+'/cache/kma-rain-gif-v1'),cached=await cache.match(key);if(cached)return cached;
 if(env.API_LIMIT){const lim=await env.API_LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});if(!lim.success)return reply({error:'Rate limit'},429)}
 for(const issue of kmaRainCandidates(Date.now())){
  try{
   const r=await fetch(kmaRainUpstream(issue),{signal:AbortSignal.timeout(3000),headers:{Accept:'image/gif'}});
   if(!r.ok||!/^image\/gif/i.test(r.headers.get('Content-Type')||'')||Number(r.headers.get('Content-Length'))>KMA_RAIN_LIMIT)continue;
   const bytes=new Uint8Array(await r.arrayBuffer());if(!validKmaRainGif(bytes))continue;
   const h={...headers(),'Content-Type':'image/gif','Access-Control-Expose-Headers':'X-Aircast-Issued-At','X-Aircast-Issued-At':String(issue),'Cache-Control':'public, max-age=120'};
   const response=new Response(bytes,{headers:h});ctx.waitUntil(cache.put(key,response.clone()));return response;
  }catch(e){}
 }
 return reply({error:'KMA rain prediction unavailable'},502);
}

// KMA API Hub QPF (single forecast image, original map and legend).
// The Hub key is separate from the public data portal key; never return its URL to clients.
const QPF_MIN=60000,QPF_STEP=10*QPF_MIN,QPF_LIMIT=3*1024*1024;
export function qpfLeads(issue,now){return Array.from({length:12},(_,i)=>(i+1)*10).filter(lead=>issue+lead*QPF_MIN>=now)}
export function qpfURL(issue,lead,key){
 const u=new URL('https://apihub.kma.go.kr/api/typ03/cgi/rdr/nph-qpf_ana_img');
 u.search=new URLSearchParams({tm:radarKstStamp(issue),qpf:'B',eva:'1',option:'1',ef:String(lead),map:'HR',grid:'2',legend:'1',size:'600',itv:'5',zoom_level:'0',zoom_x:'0000000',zoom_y:'0000000',gov:'',authKey:key});
 return u;
}
function qpfIssueValid(issue,now){return Number.isSafeInteger(issue)&&issue%QPF_STEP===0&&issue<=now&&issue>=now-60*QPF_MIN}
function qpfLeadValid(lead){return Number.isInteger(lead)&&lead>=10&&lead<=120&&lead%10===0}
export function qpfImageType(bytes){
 if(bytes.length<24||bytes.length>QPF_LIMIT)return null;
 const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10&&dv.getUint32(16)>=300&&dv.getUint32(20)>=300&&dv.getUint32(16)<=2000&&dv.getUint32(20)<=2000)return 'image/png';
 if(bytes[0]===71&&bytes[1]===73&&bytes[2]===70&&bytes[3]===56&&(bytes[4]===55||bytes[4]===57)&&bytes[5]===97&&dv.getUint16(6,true)>=300&&dv.getUint16(8,true)>=300&&dv.getUint16(6,true)<=2000&&dv.getUint16(8,true)<=2000)return 'image/gif';
 return null;
}
async function qpfFrame(origin,issue,lead,env,ctx){
 const cache=caches.default,cacheKey=new Request(origin+'/cache/kma-qpf-b-v1/'+issue+'/'+lead),cached=await cache.match(cacheKey);if(cached)return cached;
 const r=await fetch(qpfURL(issue,lead,env.KMA_API_HUB_KEY),{signal:AbortSignal.timeout(4500),redirect:'error',headers:{Accept:'image/png,image/gif'}});
 if(r.status===401||r.status===403)throw Error('auth');
 if(!r.ok||Number(r.headers.get('Content-Length'))>QPF_LIMIT||!/^image\/(?:png|gif)(?:;|$)/i.test(r.headers.get('Content-Type')||''))return null;
 const bytes=new Uint8Array(await r.arrayBuffer()),type=qpfImageType(bytes);if(!type)return null;
 const response=new Response(bytes,{headers:{...headers(),'Content-Type':type,'Cache-Control':'public, max-age=600'}});
 ctx.waitUntil(cache.put(cacheKey,response.clone()));return response;
}
async function kmaQpf(req,u,env,ctx){
 if(!env.KMA_API_HUB_KEY)return reply({error:'KMA_API_HUB_KEY not configured'},503);
 const now=Date.now(),frame=u.searchParams.has('issue')||u.searchParams.has('lead');
 if(frame){
  const issue=Number(u.searchParams.get('issue')),lead=Number(u.searchParams.get('lead'));
  if(!qpfIssueValid(issue,now)||!qpfLeadValid(lead))return reply({error:'Invalid QPF frame'},400);
  try{return await qpfFrame(u.origin,issue,lead,env,ctx)||reply({error:'Forecast image unavailable'},502)}catch(e){return reply({error:e.message==='auth'?'KMA API authorization required':'Forecast image unavailable'},e.message==='auth'?403:502)}
 }
 const cache=caches.default,key=new Request(u.origin+'/cache/kma-qpf-list-v1'),cached=await cache.match(key);if(cached)return cached;
 if(env.API_LIMIT){const lim=await env.API_LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});if(!lim.success)return reply({error:'Rate limit'},429)}
 // Probe a recent issue with sufficient preparation time; verify its first future frame.
 // Every image is separately validated and cached, only future valid times enter the manifest.
 for(const issue of kmaRainCandidates(now).slice(1,5)){
  const leads=qpfLeads(issue,now);if(leads.length<2)continue;
  try{
   const first=await qpfFrame(u.origin,issue,leads[0],env,ctx);if(!first)continue;
   const response=reply({source:'KMA',model:'B',issuedAt:issue,fetchedAt:now,leads});
   response.headers.set('Cache-Control','public,max-age=60');ctx.waitUntil(cache.put(key,response.clone()));return response;
  }catch(e){if(e.message==='auth')return reply({error:'KMA API authorization required'},403)}
 }
 return reply({error:'Recent QPF images unavailable'},502);
}

// KMA API Hub official SKY distribution chart. Both issue/valid times use the
// KST convention in the documented ultra-short-range example (not satellite).
const SKY_HOUR=3600000,SKY_STEP=600000;
export function skyTimes(issue,now){
 const first=(Math.floor(issue/SKY_HOUR)+1)*SKY_HOUR;
 return Array.from({length:6},(_,i)=>first+i*SKY_HOUR).filter(t=>t>=now&&t<=issue+6*SKY_HOUR);
}
export function skyURL(issue,time,key,variable='SKY'){
 const u=new URL('https://apihub.kma.go.kr/api/typ03/cgi/dfs/nph-dfs_vsrt_ana2');
 u.search=new URLSearchParams({data0:'GEMD',data1:variable,tm_fc:radarKstStamp(issue),tm_ef:radarKstStamp(time),dtm:'H0',map:'G1',mask:'M',color:'E',size:'600',effect:'GTL',overlay:'S',zoom_rate:'2',zoom_level:'0',zoom_x:'0000000',zoom_y:'0000000',auto_man:'m',mode:'I',rand:'2937',authKey:key});
 return u;
}
function skyTimeValid(issue,time,now){return Number.isSafeInteger(issue)&&issue%SKY_STEP===0&&issue<=now&&issue>=now-2*SKY_HOUR&&Number.isSafeInteger(time)&&time%SKY_HOUR===0&&time>issue&&time<=issue+6*SKY_HOUR}
async function skyFrame(origin,issue,time,env,ctx,variable='SKY'){
 const cache=caches.default,key=new Request(origin+'/cache/'+(variable==='SKY'?'kma-sky-v1':'kma-wind-fc-v1/'+variable)+'/'+issue+'/'+time),cached=await cache.match(key);
 if(cached)return cached;
 const r=await fetch(skyURL(issue,time,env.KMA_API_HUB_KEY,variable),{signal:AbortSignal.timeout(4500),redirect:'error',headers:{Accept:'image/png'}});
 if(r.status===401||r.status===403)throw Error('auth');
 if(!r.ok||Number(r.headers.get('Content-Length'))>QPF_LIMIT||!/^image\/png(?:;|$)/i.test(r.headers.get('Content-Type')||''))return null;
 const bytes=new Uint8Array(await r.arrayBuffer());if(qpfImageType(bytes)!=='image/png')return null;
 const response=new Response(bytes,{headers:{...headers(),'Content-Type':'image/png','Cache-Control':'public,max-age=900'}});
 ctx.waitUntil(cache.put(key,response.clone()));return response;
}
async function kmaCloud(req,u,env,ctx){
 if(!env.KMA_API_HUB_KEY)return reply({error:'KMA_API_HUB_KEY not configured'},503);
 const now=Date.now();
 if(u.searchParams.has('issue')||u.searchParams.has('time')){
  const issue=Number(u.searchParams.get('issue')),time=Number(u.searchParams.get('time'));
  if(!skyTimeValid(issue,time,now))return reply({error:'Invalid SKY frame'},400);
  try{return await skyFrame(u.origin,issue,time,env,ctx)||reply({error:'SKY image unavailable'},502)}catch(e){return reply({error:e.message==='auth'?'KMA API authorization required':'SKY image unavailable'},e.message==='auth'?403:502)}
 }
 const key=new Request(u.origin+'/cache/kma-sky-list-v1'),cache=caches.default,cached=await cache.match(key);if(cached)return cached;
 if(env.API_LIMIT){const lim=await env.API_LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});if(!lim.success)return reply({error:'Rate limit'},429)}
 // 10-minute issue cycle, allow preparation time. Probe a bounded set of issues.
 for(const issue of kmaRainCandidates(now).slice(2,5)){
  const times=skyTimes(issue,now);if(!times.length)continue;
  try{
   // Check first frame before parallel fetching the remainder; list only successful PNGs.
   const first=await skyFrame(u.origin,issue,times[0],env,ctx);if(!first)continue;
   const rest=await Promise.allSettled(times.slice(1).map(async time=>await skyFrame(u.origin,issue,time,env,ctx)?time:null));
   const available=[times[0],...rest.filter(r=>r.status==='fulfilled'&&r.value!==null).map(r=>r.value)];
   const response=reply({source:'KMA',variable:'SKY',issuedAt:issue,fetchedAt:now,times:available});
   response.headers.set('Cache-Control','public,max-age=120');ctx.waitUntil(cache.put(key,response.clone()));return response;
  }catch(e){if(e.message==='auth')return reply({error:'KMA API authorization required'},403)}
 }
 return reply({error:'Recent SKY images unavailable'},502);
}

// Wind forecast: use the same authorized ultra-short forecast distribution API
// as SKY. Its documented wv variable is requested first; WSD (speed only) is
// disclosed explicitly if the wind vector image cannot be retrieved.
const WIND_FC_VARS=['wv','WSD'];
async function kmaWindForecast(req,u,env,ctx){
 if(!env.KMA_API_HUB_KEY)return reply({error:'KMA_API_HUB_KEY not configured'},503);
 const now=Date.now();
 if(u.searchParams.has('issue')||u.searchParams.has('time')||u.searchParams.has('variable')){
  const issue=Number(u.searchParams.get('issue')),time=Number(u.searchParams.get('time')),variable=u.searchParams.get('variable');
  if(!WIND_FC_VARS.includes(variable)||!skyTimeValid(issue,time,now))return reply({error:'Invalid wind forecast frame'},400);
  try{return await skyFrame(u.origin,issue,time,env,ctx,variable)||reply({error:'Wind forecast image unavailable'},502)}catch(e){return reply({error:e.message==='auth'?'KMA API authorization required':'Wind forecast image unavailable'},e.message==='auth'?403:502)}
 }
 const cache=caches.default,key=new Request(u.origin+'/cache/kma-wind-fc-list-v1'),cached=await cache.match(key);if(cached)return cached;
 if(env.API_LIMIT){const lim=await env.API_LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});if(!lim.success)return reply({error:'Rate limit'},429)}
 // Probe recent publication times; do not mix speed-only and vector frames.
 for(const issue of kmaRainCandidates(now).slice(2,5)){
  const times=skyTimes(issue,now);if(!times.length)continue;
  for(const variable of WIND_FC_VARS){
   try{
    const first=await skyFrame(u.origin,issue,times[0],env,ctx,variable);if(!first)continue;
    const rest=await Promise.allSettled(times.slice(1).map(async time=>await skyFrame(u.origin,issue,time,env,ctx,variable)?time:null));
    const available=[times[0],...rest.filter(r=>r.status==='fulfilled'&&r.value!==null).map(r=>r.value)];
    const response=reply({source:'KMA',variable,issuedAt:issue,fetchedAt:now,times:available});
    response.headers.set('Cache-Control','public,max-age=120');ctx.waitUntil(cache.put(key,response.clone()));return response;
   }catch(e){if(e.message==='auth')return reply({error:'KMA API authorization required'},403)}
  }
 }
 return reply({error:'Recent wind forecast images unavailable'},502);
}

// Historic AWS wind-vector originals by observation time. No archive or cron
// required. Fixed map and units; use official objective-analysis image.
const WIND_OBS_STEP=10*60000,WIND_OBS_INTERVAL=30*60000,WIND_OBS_RANGE=6*3600000;
export function awsWindCandidates(now){
 const t=Math.floor((now-5*60000)/WIND_OBS_STEP)*WIND_OBS_STEP;
 return [t,t-WIND_OBS_STEP,t-2*WIND_OBS_STEP];
}
export function awsWindTimes(latest,now){
 const t=Math.floor(latest/WIND_OBS_INTERVAL)*WIND_OBS_INTERVAL;
 return [...new Set([latest,...Array.from({length:12},(_,i)=>t-i*WIND_OBS_INTERVAL)])].filter(v=>v>=now-WIND_OBS_RANGE&&v<=latest).sort((a,b)=>a-b);
}
export function awsWindURL(time,key){
 const u=new URL('https://apihub.kma.go.kr/api/typ03/cgi/aws3/nph-aws_min_img2');
 u.search=new URLSearchParams({obs:'wv_10m',tm:radarKstStamp(time),val:'1',stn:'1',obj:'mq',ws_ms:'ms',map:'D3',grid:'2',legend:'1',size:'600',authKey:key});return u;
}
function awsWindTimeValid(time,now){
 return Number.isSafeInteger(time)&&time%WIND_OBS_STEP===0&&time<=now&&time>=now-WIND_OBS_RANGE-10*60000&&(time%WIND_OBS_INTERVAL===0||time>=now-60*60000);
}
async function awsWindFrame(origin,time,env,ctx){
 const cache=caches.default,key=new Request(origin+'/cache/kma-wind-obs-v1/'+time),cached=await cache.match(key);if(cached)return cached;
 const r=await fetch(awsWindURL(time,env.KMA_API_HUB_KEY),{signal:AbortSignal.timeout(4500),redirect:'error',headers:{Accept:'image/png'}});
 if(r.status===401||r.status===403)throw Error('auth');
 if(!r.ok||Number(r.headers.get('Content-Length'))>QPF_LIMIT||!/^image\/png(?:;|$)/i.test(r.headers.get('Content-Type')||''))return null;
 const bytes=new Uint8Array(await r.arrayBuffer());if(qpfImageType(bytes)!=='image/png')return null;
 const response=new Response(bytes,{headers:{...headers(),'Content-Type':'image/png','Cache-Control':'public,max-age=21600'}});
 ctx.waitUntil(cache.put(key,response.clone()));return response;
}
async function kmaWindObservation(req,u,env,ctx){
 if(!env.KMA_API_HUB_KEY)return reply({error:'KMA_API_HUB_KEY not configured'},503);
 const now=Date.now();
 if(u.searchParams.has('time')){
  const time=Number(u.searchParams.get('time'));
  if(!awsWindTimeValid(time,now))return reply({error:'Invalid wind observation frame'},400);
  try{return await awsWindFrame(u.origin,time,env,ctx)||reply({error:'Wind observation image unavailable'},502)}catch(e){return reply({error:e.message==='auth'?'KMA API authorization required':'Wind observation image unavailable'},e.message==='auth'?403:502)}
 }
 const cache=caches.default,key=new Request(u.origin+'/cache/kma-wind-obs-list-v1'),cached=await cache.match(key);if(cached)return cached;
 if(env.API_LIMIT){const lim=await env.API_LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});if(!lim.success)return reply({error:'Rate limit'},429)}
 for(const latest of awsWindCandidates(now)){
  try{
   if(!await awsWindFrame(u.origin,latest,env,ctx))continue;
   const available=[latest],targets=awsWindTimes(latest,now).filter(t=>t!==latest);
   // Only verified images enter the list; bounded simultaneous connections.
   for(let i=0;i<targets.length;i+=4){
    const batch=targets.slice(i,i+4),found=await Promise.allSettled(batch.map(async t=>await awsWindFrame(u.origin,t,env,ctx)?t:null));
    available.push(...found.filter(r=>r.status==='fulfilled'&&r.value!==null).map(r=>r.value));
   }
   const response=reply({source:'KMA-AWS',variable:'wv_10m',fetchedAt:now,times:available.sort((a,b)=>a-b)});
   response.headers.set('Cache-Control','public,max-age=120');ctx.waitUntil(cache.put(key,response.clone()));return response;
  }catch(e){if(e.message==='auth')return reply({error:'KMA API authorization required'},403)}
 }
 return reply({error:'Recent wind observation images unavailable'},502);
}

export default {async scheduled(event,env,ctx){ctx.waitUntil(collectAirMap(env,ctx))},async fetch(req,env,ctx){const u=new URL(req.url);if(req.method==='OPTIONS')return new Response(null,{headers:headers()});if(req.method!=='GET'||u.pathname!=='/api')return reply({error:'Not found'},404);
 if(u.searchParams.get('kmaWindObs')==='1')return kmaWindObservation(req,u,env,ctx);
 if(u.searchParams.get('kmaWindFc')==='1')return kmaWindForecast(req,u,env,ctx);
 if(u.searchParams.get('kmaCloud')==='1')return kmaCloud(req,u,env,ctx);
 if(u.searchParams.get('kmaQpf')==='1')return kmaQpf(req,u,env,ctx);
 if(u.searchParams.get('kmaRain')==='1')return kmaRainMap(req,u,env,ctx);
 if(u.searchParams.get('satelliteMap')==='1')return satelliteMap(req,u,env,ctx);
 if(u.searchParams.get('radarMap')==='1')return radarMap(req,u,env,ctx);
 if(!env.DATA_GO_KR_KEY)return reply({error:'DATA_GO_KR_KEY not configured'},503);
 if(u.searchParams.get('forecastMap')==='1')return airForecastMap(req,u,env,ctx);
 if(u.searchParams.get('mapHistory')==='1')return airHistoryMap(req,u,env,ctx);
 if(u.searchParams.get('map')==='1')return airMap(req,u,env,ctx);
 const station=(u.searchParams.get('station')||'').trim(),area=u.searchParams.get('area')||'',lat=Number(u.searchParams.get('lat')),lon=Number(u.searchParams.get('lon'));
 if(!u.searchParams.has('lat')||!u.searchParams.has('lon')||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180||station.length>40||(area&&!/^\d{10}$/.test(area)))return reply({error:'Invalid parameters'},400);
 if(u.searchParams.get('history')==='1')return historical(req,u,env,ctx,station);
 const wantWeather=u.searchParams.get('weather')!=='0',wantForecast=u.searchParams.get('forecast')!=='0',region=u.searchParams.get('airRegion')||'';
 if(region&&!REGIONS.includes(region))return reply({error:'Invalid forecast region'},400);
 const wantAirForecast=u.searchParams.get('airForecast')==='1'&&!!region;
 const korea=lat>=32&&lat<=39.5&&lon>=124&&lon<=132, g=korea?grid(lat,lon):null;
 const requestNow=Date.now(), observationHour=kst(new Date(requestNow)),wantSun=korea&&u.searchParams.get('sun')==='1';
 const cacheURL=new URL(u.origin+'/cache');cacheURL.search=new URLSearchParams({station,area,nx:g?.nx??'',ny:g?.ny??'',weather:wantWeather?'1':'0',forecast:wantForecast?'1':'0',airForecast:wantAirForecast?'1':'0',region:wantAirForecast?region:'',weatherHour:wantWeather&&g?observationHour.date+pad(observationHour.h):'',sunDate:wantSun?observationHour.date:'',sunLat:wantSun?sunCoord(lat):'',sunLon:wantSun?sunCoord(lon):'',v:'135'});
 const cacheKey=new Request(cacheURL.href), cache=caches.default, cached=await cache.match(cacheKey);if(cached)return cached;
 // Optional Cloudflare Rate Limiting binding API_LIMIT (configure before public rollout).
 if(env.API_LIMIT){const lim=await env.API_LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});if(!lim.success)return reply({error:'Rate limit'},429)}
 let result={workerVersion:'0.1.135',errors:[],pollen:{},diagnostics:{}}, jobs=[];
 if(station)jobs.push((async()=>{try{const a=await upstream(AIR,{stationName:station,dataTerm:'DAILY',returnType:'json',numOfRows:24,ver:'1.3'},env.DATA_GO_KR_KEY);result.air=a[0]||null;if(!result.air){result.errors.push('air');result.diagnostics.air='No matching measurements'}}catch(e){result.errors.push('air');result.diagnostics.air=/^(HTTP \d{3}|API \d{1,4}|Non-JSON response|Invalid API response)$/.test(e?.message)?e.message:'Request failed'}})());
 if(korea&&g.nx>=1&&g.nx<=149&&g.ny>=1&&g.ny<=253){
 if(wantWeather)jobs.push((async()=>{
  const latest=await latestWeather(g,env.DATA_GO_KR_KEY,requestNow);
  if(latest.weather){result.weather=latest.weather;result.weatherTime=latest.weatherTime;if(latest.fallback)result.diagnostics.weather={status:'Latest hour unavailable; using previous hour',attempts:latest.attempts}}
  else{result.errors.push('weather');result.diagnostics.weather={status:'No valid observations',attempts:latest.attempts}}
 })());
 if(wantForecast)jobs.push((async()=>{try{
 const now=new Date(),today=kst(now).date,t=kst(new Date(now.getTime()-20*60000)),base=forecastHours.filter(h=>h<=t.h).pop(),tt=base===undefined?kst(new Date(now.getTime()-20*60000-24*3600000)):t,h=base??23;
 // The afternoon issue no longer includes today's morning low or afternoon high.
 const previous=kst(new Date(now.getTime()-86400000)).date;
 const early=tt.date===today&&h>5?5:null;
 const issues=[{d:tt.date,h},...(early===null?[]:[{d:today,h:early}])];
 const fetchIssue=async issue=>{try{return {...issue,rows:await kmaForecast(g,issue.d,issue.h,env.DATA_GO_KR_KEY)}}catch(e){return {...issue,rows:[],error:safeError(e)}}};
 const initial=await Promise.all(issues.map(fetchIssue));
 const latest=initial.find(i=>i.rows.length);
 if(latest){
 const a=latest.rows,forecast={};for(const i of a){const d=String(i.fcstDate||''),t=String(i.fcstTime||'');if(!d||!t)continue;const time=isoDate(d)+'T'+t.slice(0,2)+':'+t.slice(2);(forecast[time]??={})[i.category]=i.fcstValue}
 result.forecast=forecast;result.forecastTime=issueStamp(latest.d,latest.h);
 let ext={};for(const i of initial.slice().reverse())ext={...ext,...collectExtremes(i.rows,i.d,i.h,today)};
 let backup=[];
 if(ext.min===undefined||ext.max===undefined){
 const candidates=[...(tt.date===today&&h>2?[{d:today,h:2}]:[]),{d:previous,h:23}].filter(i=>!issues.some(j=>i.d===j.d&&i.h===j.h));
 backup=await Promise.all(candidates.map(fetchIssue));
 for(const i of backup)ext={...collectExtremes(i.rows,i.d,i.h,today),...ext};
 }
 result.todayExtremes={date:isoDate(today),...ext};
 if(ext.min===undefined||ext.max===undefined){result.diagnostics.todayExtremes={missing:[...(ext.min===undefined?['TMN']:[]),...(ext.max===undefined?['TMX']:[])],attempts:[...initial,...backup].map(i=>({issue:issueStamp(i.d,i.h),status:i.error||(i.rows.length?'ok':'No data')}))}}
 if(latest!==initial[0]){result.errors.push('forecast');result.diagnostics.forecast=initial[0].error||'Latest issue empty'}
 }else{result.errors.push('forecast');result.diagnostics.forecast=initial[0].error||'No forecast';}
 }catch(e){result.errors.push('forecast');result.diagnostics.forecast=safeError(e)}})());
 }
 if(wantSun)jobs.push((async()=>{try{result.sun=await fetchSun(u.origin,lat,lon,observationHour.date,env.DATA_GO_KR_KEY,cache,ctx)}catch(e){result.diagnostics.sun=safeError(e)}})());
 if(wantAirForecast)jobs.push((async()=>{try{const now=Date.now(),today=isoDate(kst(new Date(now)).date),yesterday=isoDate(kst(new Date(now-86400000)).date);
 const responses=await Promise.allSettled([today,yesterday].map(searchDate=>upstream(AIR_FORECAST,{searchDate,returnType:'json',numOfRows:100},env.DATA_GO_KR_KEY)));
 const rows=responses.flatMap(r=>r.status==='fulfilled'?r.value:[]),days=airForecastRows(rows,region,today);
 result.airForecast={region,days};if(!Object.keys(days).length){result.errors.push('airForecast');result.diagnostics.airForecast=responses.map(r=>r.status==='rejected'?safeError(r.reason):r.value.length?'No matching region/date':'No data').join(' / ')}
 }catch{result.errors.push('airForecast')}})());
 if(area){const t=kst(new Date(Date.now()-30*60000)),h=t.h>=18?18:t.h>=6?6:18,tt=t.h<6?kst(new Date(Date.now()-24*3600000)):t;for(const [id,op] of [['oak','getOakPollenRiskIdx'],['pine','getPinePollenRiskIdx'],['weeds','getWeedsPollenRiskIdx']]){if(id==='weeds'?(t.month<8||t.month>10):(t.month<3||t.month>6))continue;jobs.push((async()=>{try{const a=await upstream(POLLEN+op,{areaNo:area,time:tt.date+pad(h),dataType:'JSON',numOfRows:10},env.DATA_GO_KR_KEY);result.pollen[id]=a[0]||null;if(!a.length)result.errors.push(id)}catch{result.errors.push(id)}})())}}
 await Promise.all(jobs);const response=reply(result);
 // A previous-hour fallback gets a short retry window. Never cache across the next observation hour.
 const fallback=wantWeather&&g&&result.weatherTime&&result.weatherTime!==issueStamp(observationHour.date,observationHour.h);
 const ttl=result.errors.length?60:fallback||wantSun&&!result.sun?120:600;
 const remaining=Math.max(0,Math.floor(((Math.floor(requestNow/3600000)+1)*3600000-Date.now())/1000));
 const remainingSun=Math.max(0,Math.floor(((Math.floor((requestNow+9*3600000)/86400000)+1)*86400000-9*3600000-Date.now())/1000));
 response.headers.set('Cache-Control','public, max-age='+Math.min(ttl,wantWeather&&g?remaining:ttl,wantSun?remainingSun:ttl));ctx.waitUntil(cache.put(cacheKey,response.clone()));return response
}};
