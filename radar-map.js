import {setupMapPlayer,setMapMessage} from './map-player.js';
// KMA Radar Center public observation frames. The original legend and image are preserved.
const TTL=120000,MIN=60000;
const BASE='https://radar.kma.go.kr/cgi-bin/center/';
const COMMON='&grid=2&legend=1&map=HR&color=C4&size=643&itv=&gov=KMA&lonlat=0';
const ZOOM='&zoom_level=0&zoom_x=0000000&zoom_y=0000000&xp=512&yp=512&zoom=1';
export function radarStamp(t){return new Date(t+9*3600000).toISOString().slice(0,16).replace(/\D/g,'')}
export function radarImageURL(kind,t){
 if(!['hsr','snow'].includes(kind)||!Number.isSafeInteger(t)||t%(5*MIN)!==0)throw Error('Invalid radar frame');
 const path=kind==='snow'?'nph-rdr_sfc_pty_img2?&aws=1&cmp=SFC&griddisp=0&rnexdisp=2&obs=RNSN':'nph-rdr_cmp2_img?&aws=1&cmp=HSR&qcd=HSO&obs=ECHO';
 return BASE+path+COMMON+'&tm='+radarStamp(t)+ZOOM;
}
export function radarMapURL(proxy,kind){
 const u=new URL(proxy);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||!['hsr','snow'].includes(kind))throw Error('Invalid server');
 u.pathname=u.pathname.replace(/\/$/,'')+'/api';u.search=new URLSearchParams({radarMap:'1',kind});return u;
}
export function validateRadarMap(data,kind,now=Date.now()){
 if(data?.source!=='KMA'||data.kind!==kind||!Number.isSafeInteger(data.fetchedAt)||data.fetchedAt>now+5*MIN||data.fetchedAt<now-60*MIN||!Array.isArray(data.frames)||data.frames.length>13)return null;
 const frames=[...new Set(data.frames.filter(t=>Number.isSafeInteger(t)&&t%(5*MIN)===0&&t<=data.fetchedAt&&t>=data.fetchedAt-180*MIN))].sort((a,b)=>a-b);
 if(!frames.length||frames.at(-1)<data.fetchedAt-60*MIN)return null;
 return {...data,frames:frames.filter(t=>t>=frames.at(-1)-120*MIN)};
}
const format=t=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t)+' KST';
export function setupRadarMap({getProxy,read,write}){
 const $=id=>document.getElementById('radar-map-'+id),status=$('status'),latest=$('latest'),buttons=[...document.querySelectorAll('[data-radar-kind]')];
 const player=setupMapPlayer({prefix:'radar-map',format});
 let kind=read('radarMapKind','hsr')==='snow'?'snow':'hsr',active=false,proxyKey='',cache={},loading=null,requestId=0;
 function controls(){buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.radarKind===kind)))}
 function series(data){return data.frames.map(t=>({time:t,url:radarImageURL(kind,t),alt:(kind==='hsr'?'강수강도':'눈·비 구분')+' '+format(t)+' 관측 영상'}))}
 function useData(data,target=null){
  setMapMessage(latest,'최근 관측 '+format(data.frames.at(-1)));setMapMessage(status,'');
  const i=target===null?data.frames.length-1:data.frames.reduce((b,t,n)=>Math.abs(t-target)<Math.abs(data.frames[b]-target)?n:b,0);
  player.setFrames(series(data),i);
 }
 async function refresh(force=false){
  if(!active)return;const proxy=getProxy();
  if(proxy!==proxyKey){proxyKey=proxy;cache={};requestId++;loading=null;player.clear();setMapMessage(latest,'');controls()}
  if(!proxy){setMapMessage(status,'중계 서버 주소를 설정해 주세요.','error');return}
  if(loading)return loading;
  const old=cache[kind],target=player.selectedTime;
  if(!force&&old&&Date.now()-old.loadedAt<TTL){if(!player.frames.length)useData(old.data,target);return}
  const id=++requestId,k=kind;setMapMessage(status,'레이더 관측 목록 불러오는 중…','loading');
  const work=(async()=>{try{
   const r=await fetch(radarMapURL(proxy,k),{signal:AbortSignal.timeout(32000)});
   if(r.status===400||r.status===404)throw Error('Cloudflare 중계 서버 업데이트가 필요합니다.');
   if(!r.ok)throw Error('기상청 레이더 관측 목록을 불러오지 못했습니다.');
   const data=validateRadarMap(await r.json(),k);if(!data)throw Error('최근 관측 영상이 제공되지 않습니다.');
   if(id!==requestId)return;cache[k]={data,loadedAt:Date.now()};if(!active)return;
   if(player.matches(series(data))&&(!force||!player.hasFailures)){setMapMessage(status,'');return}
   useData(data,old&&target!==old.data.frames.at(-1)?target:null);
  }catch(e){if(id===requestId&&active){setMapMessage(status,(old?'이전 조회 자료 · ':'')+(e?.message||'영상 조회 실패'),'error');controls()}}
  finally{if(id===requestId)loading=null}})();loading=work;return work;
 }
 buttons.forEach(b=>b.onclick=()=>{const k=b.dataset.radarKind;if(k===kind||!['hsr','snow'].includes(k))return;kind=k;write('radarMapKind',kind);requestId++;loading=null;player.clear();setMapMessage(latest,'');controls();void refresh()});
 controls();
 return {setActive(on){if(active===on)return;active=on;if(on){void refresh()}else{player.clear()}} ,refresh};
}
