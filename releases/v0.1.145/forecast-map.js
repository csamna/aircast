// The official forecast images keep their source colours, map, legend and timestamp.
const TTL=10*60*1000,HOUR=3600000;
const REGION=['korea','asia'],POLLUTANT=['pm10','pm25'];
const framePath=/^\/dustImage\/(\d{4})\/(\d{2})\/(\d{2})\/(05|11|17|23)\/(09|27)km\/AQF\.(\d{8})\.NIER_(09|27)_\d{2}\.(PM10|PM2P5)\.\d{1,2}days\.ani\.gif_(\d{1,2})\.gif$/;
export function forecastMapURL(proxy){
 const u=new URL(proxy);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('Invalid server');
 u.pathname=u.pathname.replace(/\/$/,'')+'/api';u.search='forecastMap=1';return u;
}
export function frameInfo(url){
 try{
  const u=new URL(url),m=u.pathname.match(framePath);
  if(u.protocol!=='https:'||!['airkorea.or.kr','www.airkorea.or.kr'].includes(u.hostname)||u.port||u.username||u.password||u.search||u.hash||!m)return null;
  const [,y,mo,d,h,area,ymd,model,pollutant,index]=m;
  if(y+mo+d!==ymd||area!==model||Number(index)>71)return null;
  const issuedAt=Date.parse(y+'-'+mo+'-'+d+'T'+h+':00:00+09:00');
  if(!Number.isFinite(issuedAt)||new Date(issuedAt+9*HOUR).toISOString().slice(0,10)!==y+'-'+mo+'-'+d)return null;
  return {region:area==='09'?'korea':'asia',pollutant:pollutant==='PM10'?'pm10':'pm25',issuedAt,index:Number(index),time:issuedAt+(1+Number(index))*HOUR};
 }catch{return null}
}
export function validateForecastMap(data){
 if(data?.source!=='AirKorea'||!Number.isFinite(data.issuedAt)||!Number.isFinite(data.fetchedAt))return null;
 const series={korea:{},asia:{}};
 for(const region of REGION)for(const pollutant of POLLUTANT){
  const frames=data.series?.[region]?.[pollutant];if(!Array.isArray(frames)||frames.length>72)continue;
  const result=[],seen=new Set();
  for(const url of frames){const info=frameInfo(url);if(!info||info.region!==region||info.pollutant!==pollutant||info.issuedAt!==data.issuedAt||seen.has(info.index))continue;seen.add(info.index);result.push({...info,url})}
  result.sort((a,b)=>a.index-b.index);if(result.length)series[region][pollutant]=result;
 }
 if(!REGION.some(r=>POLLUTANT.some(p=>series[r][p]?.length)))return null;
 return {issuedAt:data.issuedAt,fetchedAt:data.fetchedAt,series};
}
export function closestForecastFrame(frames,time){
 if(!frames.length)return 0;
 return frames.reduce((best,f,i)=>Math.abs(f.time-time)<Math.abs(frames[best].time-time)?i:best,0);
}
export function forecastStamp(t){return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t)}
export function setupForecastMap({getProxy,read,write}){
 const $=id=>document.getElementById(id),slider=$('forecast-map-slider'),play=$('forecast-map-play'),prev=$('forecast-map-prev'),next=$('forecast-map-next'),status=$('forecast-map-status'),time=$('forecast-map-time'),issue=$('forecast-map-issue'),stage=$('forecast-map-stage');
 let region=read('forecastMapRegion','korea')==='asia'?'asia':'korea',pollutant=read('forecastMapPollutant','pm25')==='pm10'?'pm10':'pm25',active=false,cache=null,loading=null,proxyKey='',requestId=0,frameId=0,frames=[],index=0,shownTime=null,timer=null,playing=false,pending=false,frameTimer=null;
 const buttons=[...document.querySelectorAll('[data-forecast-region],[data-forecast-pollutant]')];
 const has=(r,p)=>!!cache?.data.series[r]?.[p]?.length;
 function controls(){
  for(const b of buttons){const r=b.dataset.forecastRegion,p=b.dataset.forecastPollutant;b.setAttribute('aria-pressed',String(r?r===region:p===pollutant));b.disabled=!!cache&&!(r?POLLUTANT.some(k=>has(r,k)):has(region,p))}
  slider.disabled=frames.length<2;slider.max=String(Math.max(0,frames.length-1));slider.value=String(index);
  slider.setAttribute('aria-valuetext',frames[index]?forecastStamp(frames[index].time)+' KST':'자료 없음');
  play.disabled=frames.length<2;play.textContent=playing?'❚❚':'▶';play.setAttribute('aria-label',playing?'재생 정지':'재생');prev.disabled=!frames.length||index===0;next.disabled=!frames.length||index===frames.length-1;
 }
 function stop(){playing=false;clearTimeout(timer);timer=null;controls()}
 function clearFrame(){frameId++;clearTimeout(frameTimer);frameTimer=null;pending=false;stage.replaceChildren();shownTime=null;time.textContent='—';stage.setAttribute('aria-busy','false')}
 function schedule(){clearTimeout(timer);if(playing&&active&&!pending)timer=setTimeout(()=>showFrame((index+1)%frames.length),600)}
 function showFrame(position){
  if(!active||!frames.length)return;
  index=Math.max(0,Math.min(frames.length-1,Number(position)||0));controls();clearTimeout(timer);clearTimeout(frameTimer);
  const f=frames[index],id=++frameId,img=new Image();pending=true;stage.setAttribute('aria-busy','true');status.textContent='영상 불러오는 중…';
  img.alt=(region==='korea'?'한반도':'동아시아')+' '+(pollutant==='pm10'?'PM10':'PM2.5')+' '+forecastStamp(f.time)+' KST 예측모델';
  img.referrerPolicy='strict-origin-when-cross-origin';img.decoding='async';
  let completed=false;const complete=ok=>{if(completed||id!==frameId||!active)return;completed=true;clearTimeout(frameTimer);pending=false;stage.setAttribute('aria-busy','false');
   if(ok){stage.replaceChildren(img);shownTime=f.time;time.textContent=forecastStamp(f.time)+' KST';status.textContent='';schedule()}
   else{stop();status.textContent='선택한 영상 '+forecastStamp(f.time)+'을 불러오지 못했습니다. 다시 시도하거나 다른 시간대를 선택하세요.';if(!shownTime)time.textContent='—'}
  };
  img.onload=()=>complete(true);img.onerror=()=>complete(false);frameTimer=setTimeout(()=>complete(false),15000);img.src=f.url;
 }
 function selectSeries(target=Date.now()){
  stop();clearFrame();frames=cache?.data.series[region]?.[pollutant]||[];
  if(!frames.length){index=0;status.textContent='선택한 예측 영상이 제공되지 않습니다.';controls();return}
  issue.textContent='발표 '+forecastStamp(cache.data.issuedAt)+' KST';showFrame(closestForecastFrame(frames,target));
 }
 function choose(r,p){
  const target=frames[index]?.time??Date.now();
  region=r;pollutant=p;if(cache&&!has(region,pollutant))pollutant=POLLUTANT.find(k=>has(region,k))||pollutant;
  write('forecastMapRegion',region);write('forecastMapPollutant',pollutant);selectSeries(target);
 }
 async function refresh(force=false){
  if(!active)return;
  const proxy=getProxy();
  if(proxy!==proxyKey){proxyKey=proxy;cache=null;loading=null;requestId++;frames=[];stop();clearFrame();issue.textContent='';controls()}
  if(loading)return loading;
  if(!proxy){status.textContent='중계 서버 주소를 설정해 주세요.';return}
  if(!force&&cache&&Date.now()-cache.loadedAt<TTL){if(!shownTime&&!pending)selectSeries();return}
  const id=++requestId;status.textContent='예측 영상 목록 불러오는 중…';
  let work;work=(async()=>{try{
   const r=await fetch(forecastMapURL(proxy),{signal:AbortSignal.timeout(25000)});
   if(r.status===400||r.status===404)throw Error('Cloudflare 중계 서버 업데이트가 필요합니다.');
   if(!r.ok)throw Error('에어코리아 예측 영상을 불러오지 못했습니다.');
   const data=validateForecastMap(await r.json());if(!data)throw Error('공식 예측 영상이 제공되지 않습니다.');
   if(id!==requestId)return;
   const same=cache?.data.issuedAt===data.issuedAt, target=same?(frames[index]?.time??Date.now()):Date.now();
   cache={data,loadedAt:Date.now()};
   if(!active)return;
   if(!has(region,pollutant)){region=REGION.find(k=>POLLUTANT.some(p=>has(k,p)))||region;pollutant=POLLUTANT.find(k=>has(region,k))||pollutant;}
   if(same&&shownTime===frames[index]?.time&&frames.length===data.series[region]?.[pollutant]?.length&&frames.every(f=>data.series[region]?.[pollutant]?.some(n=>n.url===f.url))){status.textContent='';controls();return}
   selectSeries(target);
  }catch(e){if(id!==requestId||!active)return;status.textContent=(cache?'이전 발표 자료 · ':'')+(e?.message||'영상 조회 실패');controls()}
  finally{if(id===requestId)loading=null}})();loading=work;return work;
 }
 buttons.forEach(b=>{b.onclick=()=>{if(b.dataset.forecastRegion)choose(b.dataset.forecastRegion,pollutant);else choose(region,b.dataset.forecastPollutant)}});
 slider.oninput=()=>{const position=Number(slider.value);stop();showFrame(position)};prev.onclick=()=>{stop();showFrame(index-1)};next.onclick=()=>{stop();showFrame(index+1)};
 play.onclick=()=>{if(playing)stop();else if(frames.length>1){playing=true;controls();if(!pending){if(!shownTime)showFrame(index);else schedule()}}};
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')stop()});
 controls();
 return {setActive(on){if(active===on)return;active=on;if(on){void refresh()}else{stop();clearFrame()}},refresh};
}
