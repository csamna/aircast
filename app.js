const DEFAULT_PROXY='https://aircast-api.csam-na.workers.dev';
const VERSION='0.1.107', $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const defaults=[{id:'seoul',name:'서울 서대문구',lat:37.5791,lon:126.9368,station:'서대문구',area:'1100000000'},{id:'busan',name:'부산',lat:35.1796,lon:129.0756,station:'',area:'2600000000'},{id:'jeju',name:'제주',lat:33.4996,lon:126.5312,station:'',area:'5000000000'}];
const catalog={weather:'현재 날씨',air:'미세먼지',hourly:'시간별 날씨',pollen:'꽃가루',week:'주간 날씨',sun:'일출·일몰'};
function read(key,fallback){try{return JSON.parse(localStorage.getItem('aircast:'+key))??fallback}catch{return fallback}}
function write(key,val){try{localStorage.setItem('aircast:'+key,JSON.stringify(val))}catch{}}
let prefs={theme:'auto',proxy:DEFAULT_PROXY,hidePollen:false,weatherSource:'auto',airSource:'auto',weekSource:'model',order:Object.keys(catalog),enabled:Object.keys(catalog),...read('prefs',{})};
if(!prefs.proxy&&prefs.proxySetup!==1)prefs.proxy=DEFAULT_PROXY;
prefs.proxySetup=1;write('prefs',prefs);
let places=read('places',defaults), current=read('current','seoul'), data={}, errors=[], ticket=0, busy=false;
const selected=()=>places.find(x=>x.id===current)||places[0]||defaults[0];
const mq=matchMedia('(prefers-color-scheme: dark)');
function theme(){document.documentElement.dataset.theme=prefs.theme==='auto'?(mq.matches?'dark':'light'):prefs.theme}
mq.addEventListener('change',theme);theme();
function n(x){return x===null||x===undefined||String(x).trim()===''||String(x)==='-'?null:Number.isFinite(Number(x))?Number(x):null}
const fmt=(x,d=0)=>n(x)===null?'–':Number(n(x).toFixed(d))===0?(0).toFixed(d):n(x).toFixed(d);const hour=s=>s?.split('T')[1]?.slice(0,5)||'–';
const hourDate=t=>/^\d{4}-\d{2}-\d{2}T/.test(t||'')?t.slice(5,10).replace('-','/'):'–';
const hourPalette=t=>{const day=Date.parse(t.slice(0,10)+'T00:00:00Z');return Number.isFinite(day)?((Math.floor(day/86400000)%3)+3)%3:0};
const hourHead=(t,prev)=>'<div class="hour date-color-'+hourPalette(t)+(!prev||t.slice(0,10)!==prev.slice(0,10)?' day-start':'')+'"><span class="hour-date">'+esc(hourDate(t))+'</span><span class="hour-time">'+esc(hour(t))+'</span>';
const stamp=s=>s?esc(String(s).replace('T',' ').slice(0,16)):'–';
function wx(c){c=n(c);if(c===null)return ['·','정보 없음'];if(c===0)return ['☀️','맑음'];if(c<=2)return ['🌤️','구름 조금'];if(c===3)return ['☁️','흐림'];if(c<=48)return ['🌫️','안개'];if(c<=57)return ['🌦️','이슬비'];if(c<=67)return ['🌧️','비'];if(c<=77)return ['❄️','눈'];if(c<=82)return ['🌧️','소나기'];if(c<=86)return ['🌨️','눈 소나기'];return ['⛈️','뇌우']}
function level(value,small){let v=n(value);if(v===null||v<0)return [-1,'미제공',''];let b=small?[15,35,75]:[30,80,150];let i=b.findIndex(k=>v<=k);if(i<0)i=3;return [i,['좋음','보통','나쁨','매우 나쁨'][i],['good','fair','bad','very'][i]]}
const card=(title,body,tag='',cls='')=>'<section class="card '+cls+'"><h2>'+title+(tag?'<span class="tag">'+tag+'</span>':'')+'</h2>'+body+'</section>';
const source=s=>'<div class="source">'+s+'</div>';const empty=s=>'<div class="empty">'+esc(s)+'</div>';
const fact=(label,v)=>'<div class="fact"><span>'+label+'</span><strong>'+v+'</strong></div>';
const dateKST=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function pollenInSeason(type){const month=Number(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',month:'numeric'}).format(new Date()));return type==='weeds'?month>=8&&month<=10:month>=3&&month<=6}
function render(){
 $('appVersion').textContent='AirCast · Ver '+VERSION;
 const p=selected();$('placeName').textContent=p.name;
 const w=data.weather?.current||{}, daily=data.weather?.daily||{}, hr=data.weather?.hourly||{};
 const obs=data.official?.weather, officialForecast=data.official?.forecast||{};
 const nowK=new Date(Date.now()+9*3600000).toISOString().slice(0,13)+':00';
 const aheadAll=Object.entries(officialForecast).filter(([t,f])=>t>=nowK&&n(f.TMP)!==null).sort(([a],[b])=>a.localeCompare(b));
 const kcode=f=>n(f?.PTY)>0?([2,3,6,7].includes(n(f.PTY))?71:61):n(f?.SKY)===1?0:n(f?.SKY)===3?2:n(f?.SKY)===4?3:null;
 const byDay={};
 for(const [t,f] of Object.entries(officialForecast).sort(([a],[b])=>a.localeCompare(b))){
   if(t.slice(0,10)<nowK.slice(0,10))continue;
   const day=(byDay[t.slice(0,10)]??={min:null,max:null,temp:[],code:null});
   if(n(f.TMN)!==null&&n(f.TMN)>-80)day.min=n(f.TMN);
   if(n(f.TMX)!==null&&n(f.TMX)>-80)day.max=n(f.TMX);
   if(n(f.TMP)!==null)day.temp.push(n(f.TMP));
   if(t.slice(11,13)==='12')day.code=kcode(f);
   if(day.code===null)day.code=kcode(f);
 }
 const kDays=Object.entries(byDay).filter(([d,f])=>f.temp.length||f.min!==null||f.max!==null).map(([d,f])=>[d,f.min,f.max,f.code]);
 const kNow=prefs.weatherSource!=='model'&&n(obs?.T1H)!==null;
 const modelNow=prefs.weatherSource!=='official'&&!kNow&&n(w.temperature_2m)!==null;
 const currentTemp=kNow?n(obs.T1H):w.temperature_2m;
 const [icon,desc]=wx(kNow?(n(obs.PTY)>0?kcode(obs):kcode(aheadAll[0]?.[1])):w.weather_code);
 const air=data.official?.air, model=data.air?.current;
 const actual=prefs.airSource!=='model'&&air&&(n(air.pm25Value)!==null||n(air.pm10Value)!==null);
 const useAirModel=prefs.airSource!=='official'&&!actual&&model;
 const officialMissing=source(!prefs.proxy?'공식 자료 · 중계 서버 설정 필요':'공식 자료 · 현재 데이터를 받지 못했습니다.');
 const kToday=kDays.find(([d])=>d===nowK.slice(0,10));
 let content={};
 content.weather=card('현재 날씨',(kNow||modelNow)?'<div class="heroTop"><div><div class="temp">'+fmt(currentTemp)+'°</div><div class="desc">'+esc(desc)+(kNow?'':' · 체감 '+fmt(w.apparent_temperature)+'°')+'</div></div><div class="weatherIcon">'+icon+'</div></div><div class="facts">'+fact('최저 / 최고',fmt(kNow?kToday?.[1]:daily.temperature_2m_min?.[0])+'° / '+fmt(kNow?kToday?.[2]:daily.temperature_2m_max?.[0])+'°')+fact('습도',fmt(kNow?obs.REH:w.relative_humidity_2m)+'%')+fact('풍속',fmt(kNow?obs.WSD:w.wind_speed_10m,1)+' m/s')+'</div>'+source(kNow?'기상청 · 초단기실황 '+stamp(data.official?.weatherTime)+' · 하늘상태/최저최고는 단기예보'+(data.official?.forecastTime?' '+stamp(data.official.forecastTime):''):'Open-Meteo · 모델 '+stamp(w.time)+(prefs.weatherSource==='auto'?' · 기상청 미연동/미제공':'')):empty('날씨 정보를 불러오지 못했어요.')+(prefs.weatherSource==='official'?officialMissing:''),kNow?'기상청':modelNow?'Open-Meteo':'미제공','hero');
 function part(label,val,isSmall){let [i,word,cl]=level(val,isSmall);return '<div class="airpart"><div class="metric">'+label+'</div><div class="number '+cl+'">'+fmt(val)+' <span class="unit">㎍/㎥</span></div><div class="level '+cl+'">'+word+'</div><div class="bar '+cl+'">'+[0,1,2,3].map(j=>'<i class="'+(j===i?'active':'')+'"></i>').join('')+'</div></div>'}
 const av=actual?air:useAirModel?model:null;
 content.air=card('대기질',av?'<div class="airgrid">'+part('미세먼지 PM10',actual?av.pm10Value:av.pm10,false)+part('초미세먼지 PM2.5',actual?av.pm25Value:av.pm2_5,true)+'</div>'+source(actual?'에어코리아 · '+esc(p.station)+' 관측 '+stamp(air.dataTime):'Open-Meteo · CAMS 약 45km 모델 추정 '+stamp(model.time)+' (실측 아님)'+(prefs.airSource==='auto'?' · 에어코리아 미연동/미제공':'')) : empty('대기질 데이터 없음')+(prefs.airSource==='official'?(!p.station?source('에어코리아 · 측정소를 설정하세요.'):officialMissing):''),actual?'에어코리아 실측':useAirModel?'모델 추정':'미제공');
 let start=hr.time?.findIndex(x=>x>=String(w.time||'').slice(0,13)+':00')??0;if(start<0)start=0;
 const ahead=aheadAll.slice(0,24);
 const useKHours=prefs.weatherSource!=='model'&&ahead.length>0;
 if(useKHours)content.hourly=card('시간별 날씨','<div class="hourly">'+ahead.map(([t,f],i)=>hourHead(t,ahead[i-1]?.[0])+'<div class="wx">'+wx(kcode(f))[0]+'</div><strong>'+fmt(f.TMP)+'°</strong><small>☂ '+fmt(f.POP)+'%</small></div>').join('')+'</div>'+source('기상청 · 단기예보 '+stamp(data.official?.forecastTime)),'기상청','wide');
 else content.hourly=card('시간별 날씨',prefs.weatherSource!=='official'&&hr.time?.length?'<div class="hourly">'+hr.time.slice(start,start+24).map((t,j)=>{let i=start+j;return hourHead(t,j?hr.time[i-1]:null)+'<div class="wx">'+wx(hr.weather_code?.[i])[0]+'</div><strong>'+fmt(hr.temperature_2m?.[i])+'°</strong><small>☂ '+fmt(hr.precipitation_probability?.[i])+'%</small></div>'}).join('')+'</div>'+source('Open-Meteo · 시간별 모델 예보'+(prefs.weatherSource==='auto'?' · 기상청 미연동/미제공':'')):empty('시간별 예보 없음')+(prefs.weatherSource==='official'?officialMissing:''),prefs.weatherSource==='official'?'기상청':'Open-Meteo','wide');
 const pitems=[['oak','🌳','참나무'],['pine','🌲','소나무'],['weeds','🌿','잡초류']];
 content.pollen=card('꽃가루 위험지수','<div class="pollengrid">'+pitems.map(([id,emoji,label])=>{const row=data.official?.pollen?.[id];let x=n(row?.today);let valid=pollenInSeason(id)&&x!==null&&x>=0&&x<=3;return '<div class="pollen"><span class="plant">'+emoji+'</span><strong>'+label+'</strong><small class="'+(valid?['good','fair','bad','very'][x]:'')+'">'+(pollenInSeason(id)?valid?['낮음','보통','높음','매우 높음'][x]:'정보 없음':'비시즌')+'</small>'+(valid?'<small>내일 '+(['낮음','보통','높음','매우 높음'][n(row.tomorrow)]||'–')+'</small>':'')+'</div>'}).join('')+'</div>'+source('기상청 · 위험지수 예보'+(!prefs.proxy?' · 중계 서버 연동 필요':!p.area?' · 지역코드 설정 필요':'')),'예측');
 const useKDays=prefs.weekSource!=='model'&&kDays.length>0;
 if(useKDays)content.week=card('일별 예보','<div class="week">'+kDays.map(([d,min,max,code],i)=>'<div class="day"><div>'+esc(d===nowK.slice(0,10)?'오늘':d.slice(5).replace('-','/'))+'</div><div class="wx">'+wx(code)[0]+'</div><strong>'+fmt(max)+'°</strong><small>'+fmt(min)+'°</small></div>').join('')+'</div>'+source('기상청 · 단기예보 (최고/최저 미제공 시 –) '+stamp(data.official?.forecastTime)),'기상청');
 else content.week=card('주간 예보',prefs.weekSource!=='official'&&daily.time?.length?'<div class="week">'+daily.time.slice(0,7).map((t,i)=>'<div class="day"><div>'+esc(i===0?'오늘':t.slice(5).replace('-','/'))+'</div><div class="wx">'+wx(daily.weather_code?.[i])[0]+'</div><strong>'+fmt(daily.temperature_2m_max?.[i])+'°</strong><small>'+fmt(daily.temperature_2m_min?.[i])+'°</small></div>').join('')+'</div>'+source('Open-Meteo · 일별 모델 예보'):empty('일별 예보 없음')+(prefs.weekSource==='official'?officialMissing:''),prefs.weekSource==='official'?'기상청':'7일');
 content.sun=card('일출 · 일몰',daily.sunrise?.length?'<div class="facts" style="grid-template-columns:1fr 1fr;margin:0;border:0;padding:0">'+fact('🌅 일출',esc(hour(daily.sunrise[0])))+fact('🌇 일몰',esc(hour(daily.sunset[0])))+'</div>'+source('Open-Meteo · 위치별 계산값'):empty('일출·일몰 정보 없음'));
 $('dashboard').innerHTML=prefs.order.filter(id=>prefs.enabled.includes(id)&&content[id]&&!(id==='pollen'&&prefs.hidePollen&&!pitems.some(([id])=>pollenInSeason(id)))).map(id=>content[id]).join('')||card('표시할 정보 없음',empty('설정에서 원하는 항목을 켜 주세요.'));
 const last=data.savedAt?new Date(data.savedAt).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'}):'';
 $('status').textContent=busy?'갱신 중…':errors.length?(data.savedAt?'일부 실패 · 저장 자료 '+last:'연결 실패 · 다시 시도해 주세요'):last?'갱신 '+last:'데이터 없음';
 if(data.cached&&!busy)$('status').textContent='저장 자료 · '+(last||'갱신 시간 없음')+' · 최신 아님';
 $('refresh').disabled=busy;
}
async function json(url){const r=await fetch(url,{signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('HTTP '+r.status);let x=await r.json();if(x.error)throw Error(x.reason||x.error);return x}
async function refresh(){const p=selected(), id=++ticket, key='cache:'+p.id;busy=true;errors=[];data={...(read(key,{})||{}),cached:true};render();
 const base=new URLSearchParams({latitude:p.lat,longitude:p.lon,timezone:'auto'});
 const weather='https://api.open-meteo.com/v1/forecast?'+base+'&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&hourly=temperature_2m,weather_code,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset&wind_speed_unit=ms&forecast_days=7';
 const air='https://air-quality-api.open-meteo.com/v1/air-quality?'+base+'&current=pm10,pm2_5&domains=cams_global';
 const tasks=[];
 const enabled=id=>prefs.enabled.includes(id), wantKWeather=(enabled('weather')||enabled('hourly'))&&prefs.weatherSource!=='model', wantKForecast=wantKWeather||enabled('week')&&prefs.weekSource!=='model', wantKAir=enabled('air')&&prefs.airSource!=='model', wantKPollen=enabled('pollen')&&(!prefs.hidePollen||['oak','pine','weeds'].some(pollenInSeason));
 if(((enabled('weather')||enabled('hourly'))&&prefs.weatherSource!=='official')||(enabled('week')&&prefs.weekSource!=='official')||enabled('sun'))tasks.push(['weather',weather]);else delete data.weather;
 if(enabled('air')&&prefs.airSource!=='official')tasks.push(['air',air]);else delete data.air;
 if(prefs.proxy&&(wantKWeather||wantKForecast||wantKAir||wantKPollen)){const u=new URL(prefs.proxy);u.pathname=u.pathname.replace(/\/$/,'')+'/api';u.search=new URLSearchParams({lat:p.lat,lon:p.lon,station:wantKAir?p.station||'':'',area:wantKPollen?p.area||'':'',weather:wantKWeather?'1':'0',forecast:wantKForecast?'1':'0'});tasks.push(['official',u.href])}
 else delete data.official;
 await Promise.all(tasks.map(async ([k,u])=>{try{let v=await json(u);if(id!==ticket)return;data[k]=v;if(k==='official'&&v.errors?.length)errors.push('공공데이터');}catch(e){if(id===ticket)errors.push(k)}}));
 if(id!==ticket)return;
 if(errors.length===0){data.savedAt=Date.now();data.cached=false}else {data.cached=true;if(!data.savedAt&&tasks.some(([k])=>!errors.includes(k)&&data[k]))data.savedAt=Date.now()}
 write(key,data);busy=false;render();
}
function persist(){write('prefs',prefs);write('places',places);write('current',current)}
function choose(id){current=id;persist();$('locationDialog').close();refresh()}
function addPlace(p){places.push(p);choose(p.id)}
function showLocations(){const el=$('places');el.replaceChildren();for(const p of places){let row=document.createElement('div');row.className='placeRow';let b=document.createElement('button');b.textContent=(p.id===current?'✓ ':'')+p.name;b.onclick=()=>choose(p.id);row.append(b);if(places.length>1){let d=document.createElement('button');d.textContent='삭제';d.onclick=()=>{places=places.filter(x=>x.id!==p.id);if(current===p.id){current=places[0].id;refresh()}persist();showLocations()};row.append(d)}el.append(row)}}
$('locationBtn').onclick=()=>{showLocations();$('locationDialog').showModal()};
$('gpsBtn').onclick=()=>{if(!navigator.geolocation){$('status').textContent='GPS를 사용할 수 없습니다';return}$('status').textContent='위치 확인 중…';navigator.geolocation.getCurrentPosition(pos=>{const p={id:'gps',name:'현재 위치',lat:+pos.coords.latitude.toFixed(3),lon:+pos.coords.longitude.toFixed(3),station:'',area:''};try{localStorage.removeItem('aircast:cache:gps')}catch{}if(places.some(x=>x.id==='gps'))places=places.map(x=>x.id==='gps'?p:x);else places.push(p);choose('gps')},()=>{$('status').textContent='위치 권한 없음 · 지역을 선택하세요'},{timeout:10000,maximumAge:300000})};
$('manualForm').onsubmit=e=>{e.preventDefault();addPlace({id:crypto.randomUUID(),name:$('manualName').value.trim(),lat:+$('lat').value,lon:+$('lon').value,station:'',area:''})};
$('searchForm').onsubmit=async e=>{e.preventDefault();let el=$('searchResults');el.textContent='검색 중…';try{const j=await json('https://geocoding-api.open-meteo.com/v1/search?'+new URLSearchParams({name:$('query').value,count:8,language:'ko',format:'json'}));el.replaceChildren();for(const r of j.results||[]){let row=document.createElement('div');row.className='placeRow';let b=document.createElement('button');b.textContent=[r.name,r.admin1,r.country].filter(Boolean).join(' · ');b.onclick=()=>addPlace({id:crypto.randomUUID(),name:r.name,lat:r.latitude,lon:r.longitude,station:'',area:''});row.append(b);el.append(row)}if(!el.children.length)el.textContent='검색 결과 없음. 좌표로 추가할 수 있어요.'}catch{el.textContent='검색 실패. 좌표로 추가할 수 있어요.'}};
let draft;
function settingsRows(){const root=$('moduleSettings');root.replaceChildren();draft.order.forEach((id,i)=>{let row=document.createElement('div');row.className='setting';let lab=document.createElement('label');lab.textContent=catalog[id];lab.htmlFor='toggle-'+id;lab.style.flex='1';let cb=document.createElement('input');cb.type='checkbox';cb.id='toggle-'+id;cb.checked=draft.enabled.includes(id);cb.onchange=()=>{draft.enabled=cb.checked?[...draft.enabled,id]:draft.enabled.filter(k=>k!==id)};for(const [label,offset] of [['↑',-1],['↓',1]]){let b=document.createElement('button');b.className='move';b.textContent=label;b.setAttribute('aria-label',catalog[id]+(offset<0?' 위로':' 아래로'));b.disabled=i+offset<0||i+offset>=draft.order.length;b.onclick=()=>{[draft.order[i],draft.order[i+offset]]=[draft.order[i+offset],draft.order[i]];settingsRows()};row.append(b)}row.prepend(lab);row.append(cb);root.append(row)})}
$('settingsBtn').onclick=()=>{draft=structuredClone(prefs);settingsRows();$('weatherSource').value=prefs.weatherSource;$('airSource').value=prefs.airSource;$('weekSource').value=prefs.weekSource;$('theme').value=prefs.theme;$('proxy').value=prefs.proxy;$('hidePollen').checked=prefs.hidePollen;$('station').value=selected().station||'';$('area').value=selected().area||'';$('settings').showModal()};
$('saveSettings').onclick=()=>{let proxy=$('proxy').value.trim();if(proxy){try{const u=new URL(proxy);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error();proxy=u.href.replace(/\/$/,'')}catch{alert('HTTPS 중계 서버 주소만 입력하세요.');return}}const area=$('area').value.trim();if(area&&!/^\d{10}$/.test(area)){alert('지역코드는 숫자 10자리입니다.');return}let p=selected();if(p.station!==$('station').value.trim()||p.area!==area||prefs.proxy!==proxy){try{localStorage.removeItem('aircast:cache:'+p.id)}catch{}}p.station=$('station').value.trim();p.area=area;prefs={...draft,weatherSource:$('weatherSource').value,airSource:$('airSource').value,weekSource:$('weekSource').value,theme:$('theme').value,hidePollen:$('hidePollen').checked,proxy};persist();theme();$('settings').close();refresh()};
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('refresh').onclick=refresh;refresh();setInterval(()=>{if(document.visibilityState==='visible'&&!busy)refresh()},15*60*1000);
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
