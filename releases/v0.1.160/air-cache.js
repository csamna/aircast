// Separate last-good snapshots for current official measurements and model estimates.
export const MAX_PREFERRED_AGE=3*3600000;
const FRESH_AGE=2*3600000, FUTURE_TOLERANCE=60*60000;
const validPM=v=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(Number(v))&&Number(v)>=0;
const valid=(kind,v)=>!!v&&(kind==='official'?[v.pm10Value,v.pm25Value]:[v.pm10,v.pm2_5]).some(validPM);
const count=(kind,v)=>(kind==='official'?[v.pm10Value,v.pm25Value]:[v.pm10,v.pm2_5]).filter(validPM).length;
export function airSourceKeys(place,proxy){
 return {official:place.station&&proxy?JSON.stringify([proxy,place.station]):null,model:JSON.stringify([place.lat,place.lon])};
}
function timestamp(raw,offset){
 if(typeof raw!=='string'||!Number.isFinite(offset))return null;
 const m=raw.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
 if(!m)return null;
 const hour=Number(m[2]),minute=Number(m[3]),second=Number(m[4]||0);
 if(hour>24||minute>59||second>59||(hour===24&&(minute||second)))return null;
 const t=Date.parse(m[1]+'T'+m[2]+':'+m[3]+':'+(m[4]||'00')+'Z');
 return Number.isFinite(t)?t-offset*1000:null;
}
function record(kind,key,value,offset,now,status){
 if(!key||!valid(kind,value))return null;
 const time=kind==='official'?value.dataTime:value.time;
 const observedAt=timestamp(time,kind==='official'?32400:offset);
 if(observedAt!==null&&observedAt>now+FUTURE_TOLERANCE)return null;
 return {key,value,observedAt,fetchedAt:status==='ok'?now:null,status};
}
export function restoreCurrentAir(data,keys,now=Date.now()){
 const saved=data.currentAir;
 if(saved&&typeof saved==='object'){
  return Object.fromEntries(['official','model'].map(k=>[k,saved[k]?.key===keys[k]&&valid(k,saved[k]?.value)?saved[k]:null]));
 }
 // Migrate only the previous release's last-good values. Do not infer freshness from dashboard time.
 return {official:record('official',keys.official,data.official?.air,32400,now,'cached'),
 model:record('model',keys.model,data.air?.current,data.air?.utc_offset_seconds,now,'cached')};
}
export function updateCurrentAir(state,kind,key,value,offset,now=Date.now()){
 const prior=state[kind]?.key===key?state[kind]:null;
 const next=record(kind,key,value,offset,now,'ok');
 if(!next){state[kind]=prior?{...prior,status:'failed'}:null;return false;}
 // Never replace a newer observation with an older or undated one. Keep a complete
 // pair at an identical timestamp rather than losing one pollutant to a partial response.
 if(prior&&prior.observedAt!==null&&(next.observedAt===null||next.observedAt<prior.observedAt||
   (next.observedAt===prior.observedAt&&count(kind,next.value)<count(kind,prior.value)))){
  state[kind]={...prior,status:'failed'};return false;
 }
 state[kind]=next;return true;
}
const age=(r,now)=>r&&Number.isFinite(r.observedAt)?Math.max(0,now-r.observedAt):Infinity;
export function chooseCurrentAir(state,preference,now=Date.now(),busy=false){
 const official=state?.official,model=state?.model;
 const oAge=age(official,now),mAge=age(model,now);
 let kind=null,reason=null;
 if(preference==='official'){if(official)kind='official';}
 else if(preference==='model'){if(model)kind='model';}
 else if(official&&oAge<=MAX_PREFERRED_AGE)kind='official';
 else if(model&&mAge<=MAX_PREFERRED_AGE){kind='model';reason=official?'최근 에어코리아 관측이 3시간 초과 또는 시각 미제공':'에어코리아 관측 미제공';}
 else if(official)kind='official'; // no timely model: show old measurement explicitly, never silently label current
 else if(model){kind='model';reason='에어코리아 관측 미제공';}
 if(!kind)return null;
 const r=state[kind],a=age(r,now);
 const status=!Number.isFinite(a)?'자료 시각 미확인':a>MAX_PREFERRED_AGE?'오래된 자료 · 현재값 아님':busy?'저장 자료 · 갱신 중':r.status==='failed'?'저장 자료 · 수신 실패':r.status!=='ok'?'저장 자료 · 최신 여부 미확인':a>FRESH_AGE?'자료 지연':'최신 자료';
 return {kind,record:r,reason,status,stale:status!=='최신 자료',stored:busy||r.status!=='ok',age:a};
}

// The saved preference is the default; comparison only uses reasonably recent data.
export function currentAirView(state,preference,temporary=null,now=Date.now(),busy=false){
 const options=['official','model'].filter(kind=>valid(kind,state?.[kind]?.value)&&age(state[kind],now)<=MAX_PREFERRED_AGE);
 const defaultChoice=chooseCurrentAir(state,preference,now,busy);
 const canToggle=options.length===2;
 if(canToggle&&options.includes(temporary))return {choice:chooseCurrentAir(state,temporary,now,busy),canToggle};
 if(options.length&&!options.includes(defaultChoice?.kind)){
  const choice=chooseCurrentAir(state,options[0],now,busy);
  return {choice:{...choice,reason:'기본 자료원 최신 자료 미제공'},canToggle};
 }
 // With no recent sources, retain the labeled last-good snapshot, if available.
 const choice=defaultChoice||chooseCurrentAir(state,'auto',now,busy);
 return {choice,canToggle};
}

// Use the existing Worker route without unrelated official data requests.
export function airOnlyURL(url){
 const u=new URL(url);for(const k of ['area','airRegion'])u.searchParams.set(k,'');
 for(const k of ['weather','forecast','airForecast','sun'])u.searchParams.set(k,'0');
 return u.href;
}
export function officialAirURL(place,proxy){
 const u=new URL(proxy);
 u.pathname=u.pathname.replace(/\/$/,'')+'/api';
 u.search=new URLSearchParams({lat:place.lat,lon:place.lon,station:place.station||'',area:'',weather:'0',forecast:'0',airForecast:'0',airRegion:'',sun:'0'});
 return u.href;
}
function airFailureLabel(raw,value){
 const msg=typeof raw==='string'?raw:raw?.message;
 if(msg==='No matching measurements')return '측정소 관측 미제공';
 if(typeof msg==='string'&&/^(HTTP [0-9]{3}|API [0-9]{1,4})$/.test(msg))return '요청 오류 ('+msg+')';
 if(raw?.name==='TimeoutError'||raw?.name==='AbortError'||msg==='Request timeout')return '응답 시간 초과';
 if(msg==='Request failed'||raw?.name==='TypeError')return '공공데이터 연결/응답 실패';
 if(msg==='Invalid API response'||msg==='Non-JSON response')return '공공데이터 응답 형식 오류';
 if(msg)return '자료 조회 실패';
 return valid('official',value)?'이전 또는 불완전한 관측값 수신':'유효한 미세먼지 측정값 미제공';
}
// At most one independent retry; never replace the last good measurement with a rejected one.
export async function recoverOfficialAir({state,key,initial,initialError,retry,isCurrent=()=>true}){
 if(!isCurrent())return {ok:false,reason:null};
 if(updateCurrentAir(state,'official',key,initial?.air,32400))return {ok:true,reason:null};
 let issue=initialError||initial?.diagnostics?.air,reason=airFailureLabel(issue,initial?.air);
 const msg=typeof issue==='string'?issue:issue?.message;
 if(!retry||/^(HTTP (400|401|403|404|429)|API (20|21|22|30|31|32))$/.test(msg||''))return {ok:false,reason};
 try{
  const next=await retry();
  if(!isCurrent())return {ok:false,reason:null};
  if(updateCurrentAir(state,'official',key,next?.air,32400))return {ok:true,reason:null};
  reason=airFailureLabel(next?.diagnostics?.air,next?.air);
 }catch(e){if(!isCurrent())return {ok:false,reason:null};reason=airFailureLabel(e,null)}
 return {ok:false,reason};
}
export function airReceiptStamp(time){
 if(!Number.isFinite(time))return null;
 const f=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const p=Object.fromEntries(f.formatToParts(time).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day+' '+p.hour+':'+p.minute;
}
