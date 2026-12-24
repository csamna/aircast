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
 return {kind,record:r,reason,status,stale:status!=='최신 자료',age:a};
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
