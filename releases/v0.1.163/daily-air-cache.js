// Keep official daily forecasts separate from the combined Worker response.
const DAY=86400000,MAX_AGE=3*DAY,PM=['PM10','PM25'];
const dateAt=ms=>new Date(ms+9*3600000).toISOString().slice(0,10);
export const dailyOfficialKey=(proxy,region)=>proxy&&region?JSON.stringify([proxy.replace(/\/$/,''),region]):null;
function issueTime(s){
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/.test(s))return NaN;
 const ms=Date.parse(s.replace(' ','T')+':00+09:00');
 return Number.isFinite(ms)&&dateAt(ms)===s.slice(0,10)?ms:NaN;
}
function validDays(days,now){
 const out={},today=dateAt(now),end=dateAt(now+4*DAY);
 for(const [date,day] of Object.entries(days||{})){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<today||date>end||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)continue;
  for(const code of PM){
   const r=day?.[code],grade=String(r?.grade||'').replace(/\s/g,''),issued=issueTime(r?.issued);
   if(!['좋음','보통','나쁨','매우나쁨'].includes(grade)||!Number.isFinite(issued)||issued>now+30*60000||now-issued>MAX_AGE||r.issued.slice(0,10)>date)continue;
   (out[date]??={})[code]={grade,issued:r.issued.replace('T',' '),receivedAt:Number.isFinite(r.receivedAt)?r.receivedAt:null,stored:!!r.stored};
  }
 }
 return out;
}
export function readDailyOfficial(data,key,region,now=Date.now(),restore=false){
 const saved=data?.dailyOfficialForecast,legacy=data?.official?.airForecast;
 const matching=!!key&&saved?.key===key&&saved?.region===region;
 const days=validDays(matching?saved.days:!saved&&key&&legacy?.region===region?legacy.days:{},now);
 if(restore||!matching)for(const day of Object.values(days))for(const r of Object.values(day))r.stored=true;
 return {key,region,days,reason:matching?saved.reason||null:null};
}
function merge(snapshot,response,now){
 const incoming=validDays(response?.airForecast?.region===snapshot.region?response.airForecast.days:{},now);
 for(const [date,day] of Object.entries(incoming)){
  for(const code of PM){
   const r=day[code];if(!r)continue;
   const old=snapshot.days[date]?.[code];
   if(old&&old.issued>r.issued)continue;
   (snapshot.days[date]??={})[code]={...r,receivedAt:now,stored:false};
  }
 }
 return incoming;
}
const failureLabel=e=>{
 const msg=typeof e==='string'?e:e?.message;
 if(e?.name==='TimeoutError'||e?.name==='AbortError'||/timeout/i.test(msg||''))return '응답 시간 초과';
 if(/^(HTTP \d{3}|API \d+)$/.test(msg||''))return '요청 오류 ('+msg+')';
 return '공식 일별 예보 일부 또는 전체 미수신';
};
export async function recoverDailyOfficial({snapshot,initial,initialError,retry,isCurrent=()=>true,now=()=>Date.now()}){
 if(!isCurrent())return {ok:false,reason:null};
 for(const day of Object.values(snapshot.days))for(const r of Object.values(day))r.stored=true;
 const expected=new Set([dateAt(now()),dateAt(now()+DAY),...Object.keys(snapshot.days)]);
 const received={};
 const accept=response=>{
  const fresh=merge(snapshot,response,now());
  for(const [date,day] of Object.entries(fresh))for(const code of PM)if(day[code]&&snapshot.days[date][code].issued===day[code].issued)(received[date]??={})[code]=true;
  return [...expected].every(date=>PM.every(code=>received[date]?.[code]))&&!response?.errors?.includes('airForecast');
 };
 let ok=accept(initial),issue=initialError||initial?.diagnostics?.airForecast;
 if(!ok&&retry&&!/^(HTTP (400|401|403|404|429)|API (20|21|22|30|31|32))$/.test(typeof issue==='string'?issue:issue?.message||'')){
  try{const next=await retry();if(!isCurrent())return {ok:false,reason:null};ok=accept(next);issue=next?.diagnostics?.airForecast}catch(e){if(!isCurrent())return {ok:false,reason:null};issue=e}
 }
 snapshot.reason=ok?null:failureLabel(issue);
 return {ok,reason:snapshot.reason};
}
export function forecastOnlyURL(place,proxy,region){
 const u=new URL(proxy);u.pathname=u.pathname.replace(/\/$/,'')+'/api';
 u.search=new URLSearchParams({lat:place.lat,lon:place.lon,station:'',area:'',weather:'0',forecast:'0',airForecast:'1',airRegion:region,sun:'0'});return u.href;
}
export const dailyStoredIssues=days=>[...new Set(Object.values(days||{}).flatMap(day=>Object.values(day).filter(r=>r.stored).map(r=>r.issued)))].sort();
