import {setupMapPlayer,setMapMessage} from './map-player.js';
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
 const $=id=>document.getElementById(id),status=$('forecast-map-status'),issue=$('forecast-map-issue');
 const player=setupMapPlayer({prefix:'forecast-map',format:t=>forecastStamp(t)+' KST'});
 let region=read('forecastMapRegion','korea')==='asia'?'asia':'korea',pollutant=read('forecastMapPollutant','pm25')==='pm10'?'pm10':'pm25',active=false,cache=null,loading=null,proxyKey='',requestId=0;
 const buttons=[...document.querySelectorAll('[data-forecast-region],[data-forecast-pollutant]')];
 const has=(r,p)=>!!cache?.data.series[r]?.[p]?.length;
 function controls(){
  for(const b of buttons){const r=b.dataset.forecastRegion,p=b.dataset.forecastPollutant;b.setAttribute('aria-pressed',String(r?r===region:p===pollutant));b.disabled=!!cache&&!(r?POLLUTANT.some(k=>has(r,k)):has(region,p))}
 }
 function series(){return (cache?.data.series[region]?.[pollutant]||[]).map(f=>({...f,alt:(region==='korea'?'한반도':'동아시아')+' '+(pollutant==='pm10'?'PM10':'PM2.5')+' '+forecastStamp(f.time)+' KST 예측모델'}))}
 function selectSeries(target=Date.now()){
  const frames=series();controls();
  if(!frames.length){player.clear();setMapMessage(status,'선택한 예측 영상이 제공되지 않습니다.','error');return}
  setMapMessage(issue,'발표 '+forecastStamp(cache.data.issuedAt)+' KST');setMapMessage(status,'');player.setFrames(frames,closestForecastFrame(frames,target));
 }
 function choose(r,p){
  const target=player.selectedTime??Date.now();
  region=r;pollutant=p;if(cache&&!has(region,pollutant))pollutant=POLLUTANT.find(k=>has(region,k))||pollutant;
  write('forecastMapRegion',region);write('forecastMapPollutant',pollutant);selectSeries(target);
 }
 async function refresh(force=false){
  if(!active)return;
  const proxy=getProxy();
  if(proxy!==proxyKey){proxyKey=proxy;cache=null;loading=null;requestId++;player.clear();setMapMessage(issue,'');controls()}
  if(loading)return loading;
  if(!proxy){setMapMessage(status,'중계 서버 주소를 설정해 주세요.','error');return}
  if(!force&&cache&&Date.now()-cache.loadedAt<TTL){if(!player.frames.length)selectSeries();return}
  const id=++requestId;setMapMessage(status,'예측 영상 목록 불러오는 중…','loading');
  let work;work=(async()=>{try{
   const r=await fetch(forecastMapURL(proxy),{signal:AbortSignal.timeout(25000)});
   if(r.status===400||r.status===404)throw Error('Cloudflare 중계 서버 업데이트가 필요합니다.');
   if(!r.ok)throw Error('에어코리아 예측 영상을 불러오지 못했습니다.');
   const data=validateForecastMap(await r.json());if(!data)throw Error('공식 예측 영상이 제공되지 않습니다.');
   if(id!==requestId)return;
   const same=cache?.data.issuedAt===data.issuedAt,target=same?(player.selectedTime??Date.now()):Date.now();
   cache={data,loadedAt:Date.now()};if(!active)return;
   if(!has(region,pollutant)){region=REGION.find(k=>POLLUTANT.some(p=>has(k,p)))||region;pollutant=POLLUTANT.find(k=>has(region,k))||pollutant}
   if(same&&player.matches(series())&&(!force||!player.hasFailures)){setMapMessage(status,'');controls();return}
   selectSeries(target);
  }catch(e){if(id!==requestId||!active)return;setMapMessage(status,(cache?'이전 발표 자료 · ':'')+(e?.message||'영상 조회 실패'),'error');controls()}
  finally{if(id===requestId)loading=null}})();loading=work;return work;
 }
 buttons.forEach(b=>{b.onclick=()=>{if(b.dataset.forecastRegion)choose(b.dataset.forecastRegion,pollutant);else choose(region,b.dataset.forecastPollutant)}});
 controls();
 return {setActive(on){if(active===on)return;active=on;if(on){void refresh()}else{player.clear()}},refresh};
}
