import {setupMapPlayer,setMapMessage} from './map-player.js';
const TTL=5*60000,BASE='https://www.weather.go.kr',KINDS=['rgb-cs','ir105'],AREAS=['ko020lc','ea020lc'];
export function satelliteFrame(row,area,kind){
 if(!AREAS.includes(area)||!KINDS.includes(kind)||typeof row?.tm!=='string'||!/^\d{12}$/.test(row.tm)||typeof row.url!=='string')return null;
 const t=row.tm,time=Date.parse(t.slice(0,4)+'-'+t.slice(4,6)+'-'+t.slice(6,8)+'T'+t.slice(8,10)+':'+t.slice(10,12)+':00+09:00');
 if(!Number.isFinite(time)||new Date(time+9*3600000).toISOString().slice(0,16).replace(/\D/g,'')!==t)return null;
 const region=area.slice(0,2).toUpperCase(),utc=new Date(time).toISOString().slice(0,16).replace(/\D/g,'');
 const resolution=kind==='rgb-cs'?'005':'020',stem='/w/repositary/image/sat/gk2a/'+region+'/gk2a_ami_le1b_'+kind+'_'+area.slice(0,2)+resolution+'lc_'+utc;
 const allowed=kind==='rgb-cs'?[stem+'.thn.jpg',stem+'.jpg']:[stem+'.png',stem+'.thn.png'];
 if(!allowed.includes(row.url))return null;
 return {time,url:BASE+row.url};
}
export function validateSatelliteMap(data,area,kind,now=Date.now()){
 if(data?.source!=='KMA-GK2A'||data.area!==area||data.kind!==kind||!Number.isFinite(data.fetchedAt)||data.fetchedAt>now+5*60000||data.fetchedAt<now-60*60000||!Array.isArray(data.frames)||data.frames.length>13)return null;
 const frames=[...new Map(data.frames.map(f=>satelliteFrame({tm:f?.tm,url:f?.path},area,kind)).filter(f=>f&&f.time<=now+60000&&f.time>=now-5*3600000).map(f=>[f.time,f])).values()].sort((a,b)=>a.time-b.time);
 if(!frames.length||frames.at(-1).time<now-60*60000)return null;return frames;
}
export function satelliteMapURL(proxy,area,kind){
 const u=new URL(proxy);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||!AREAS.includes(area)||!KINDS.includes(kind))throw Error('Invalid server');
 u.pathname=u.pathname.replace(/\/$/,'')+'/api';u.search=new URLSearchParams({satelliteMap:'1',area,kind});return u;
}
const format=t=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t)+' KST';
export function setupSatelliteMap({getProxy,read,write}){
 const $=id=>document.getElementById('satellite-map-'+id),status=$('status'),latest=$('latest'),buttons=[...document.querySelectorAll('[data-satellite-area],[data-satellite-kind]')];
 const player=setupMapPlayer({prefix:'satellite-map',format});
 let area=read('satelliteMapArea','ko020lc'),kind=read('satelliteMapKind','rgb-cs');if(!AREAS.includes(area))area=AREAS[0];if(!KINDS.includes(kind))kind=KINDS[0];
 let active=false,cache=new Map(),proxyKey='',serial=0,loading=null;
 function controls(){buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.satelliteArea?b.dataset.satelliteArea===area:b.dataset.satelliteKind===kind)))}
 function show(frames,target=null){
  setMapMessage(status,'');setMapMessage(latest,'최근 관측 '+format(frames.at(-1).time));
  const i=target===null?frames.length-1:frames.reduce((b,f,n)=>Math.abs(f.time-target)<Math.abs(frames[b].time-target)?n:b,0);
  player.setFrames(frames.map(f=>({...f,alt:(area==='ko020lc'?'한반도':'동아시아')+' '+(kind==='rgb-cs'?'구름 강조':'적외')+' '+format(f.time)})),i);
 }
 async function refresh(force=false){
  if(!active)return;const proxy=getProxy();
  if(proxy!==proxyKey){proxyKey=proxy;cache.clear();serial++;loading=null;player.clear();setMapMessage(latest,'')}
  if(!proxy){setMapMessage(status,'중계 서버 주소를 설정해 주세요.','error');return}
  if(loading)return loading;
  const key=area+'/'+kind,old=cache.get(key),target=player.selectedTime;
  if(!force&&old&&Date.now()-old.at<TTL){if(!player.frames.length)show(old.frames);return}
  const id=++serial,a=area,k=kind;setMapMessage(status,'위성 영상 목록 불러오는 중…','loading');
  const work=(async()=>{try{
   const r=await fetch(satelliteMapURL(proxy,a,k),{signal:AbortSignal.timeout(20000)});
   if(r.status===400||r.status===404)throw Error('Worker 업데이트 필요');
   if(!r.ok)throw Error('기상청 위성 영상을 불러오지 못했습니다.');
   const frames=validateSatelliteMap(await r.json(),a,k);if(!frames)throw Error('최근 위성 관측 영상이 없습니다.');
   if(id!==serial)return;cache.set(key,{frames,at:Date.now()});if(!active)return;
   if(player.matches(frames)&&(!force||!player.hasFailures)){setMapMessage(status,'');return}
   show(frames,old&&target!==old.frames.at(-1).time?target:null);
  }catch(e){if(id===serial&&active)setMapMessage(status,(old?'이전 조회 자료 · ':'')+(e?.message||'영상 조회 실패'),'error')}
  finally{if(id===serial)loading=null}})();loading=work;return work;
 }
 buttons.forEach(b=>b.onclick=()=>{const a=b.dataset.satelliteArea||area,k=b.dataset.satelliteKind||kind;if(!AREAS.includes(a)||!KINDS.includes(k)||(a===area&&k===kind))return;area=a;kind=k;write('satelliteMapArea',a);write('satelliteMapKind',k);serial++;loading=null;player.clear();setMapMessage(latest,'');controls();void refresh()});
 controls();return {setActive(on){if(active===on)return;active=on;if(on)void refresh();else player.clear()},refresh};
}
