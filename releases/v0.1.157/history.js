// History uses local wall-clock keys, without treating archived models as observations.
const H=3600000,D=24*H;
export const historyHours=v=>[0,6,12,24,48].includes(Number(v))?Number(v):12;
export const historyDays=v=>[0,1,3,7,14].includes(Number(v))?Number(v):3;
const ms=t=>Date.parse(t.length===10?t+'T00:00:00Z':t.slice(0,16)+':00Z');
const iso=t=>new Date(t).toISOString().slice(0,16);
export function historyKeys(anchor,count,daily=false){
 if(!Number.isFinite(ms(anchor)))return [];
 return Array.from({length:count},(_,i)=>iso(ms(anchor)-(count-i)*(daily?D:H)).slice(0,daily?10:16));
}
export function historicalRows(anchor,count,official,model,allowModel=true,daily=false){
 return historyKeys(anchor,count,daily).map(t=>({...(official.get(t)||(allowModel?model.get(t):null)||{}),[daily?'d':'t']:t,past:true}));
}
const val=v=>v==null||String(v).trim()===''||!Number.isFinite(Number(v))?null:Number(v);
const pm=v=>val(v)!==null&&val(v)>=0?val(v):null;
export function historyAir(rows){
 const map=new Map();
 for(const r of rows||[]){
  const raw=String(r.dataTime||''),m=raw.match(/^(\d{4}-\d\d-\d\d)[ T](\d\d):00$/);
  if(!m||+m[2]>24)continue;
  const moment=ms(m[1])+(+m[2])*H;if(!Number.isFinite(moment))continue;const t=iso(moment),a=pm(r.pm10Value),b=pm(r.pm25Value);
  if(a===null&&b===null)continue;
  if(!map.has(t))map.set(t,{t,a,b,provider:'에어코리아',day:m[1],hour:+m[2]});
 }
 return map;
}
export function observationCode(r){
 const snow=val(r.dsnw),rain=val(r.rn),cloud=val(r.dc10Tca);
 if(snow!==null&&snow>0)return 71;
 if(rain!==null&&rain>0)return 61;
 if(cloud===null||cloud<0||cloud>10)return null;
 return cloud<=2?0:cloud<=5?2:3;
}
export function historyWeather(rows){
 const map=new Map();
 for(const r of rows||[]){
  const t=String(r.tm||'').replace(' ','T').slice(0,16),temp=val(r.ta);
  if(!/^\d{4}-\d\d-\d\dT\d\d:00$/.test(t)||temp===null||temp<=-80||temp>=70||['1','9'].includes(String(r.taQcflg)))continue;
  map.set(t,{temp,code:observationCode(r),provider:'기상청'});
 }
 return map;
}
export function historyWeatherDays(rows,hours){
 const map=new Map();
 for(const r of rows||[]){
  const d=String(r.tm||'').slice(0,10),min=val(r.minTa),max=val(r.maxTa);
  if(!/^\d{4}-\d\d-\d\d$/.test(d)||min===null||max===null||min<=-80||max>=70||min>max)continue;
  const codes=[...hours.entries()].filter(([t])=>t.startsWith(d)).map(([,r])=>r.code).filter(c=>c!==null);
  map.set(d,{min,max,code:codes.length?Math.max(...codes):null,provider:'기상청'});
 }
 return map;
}
export function historyAirDays(map){
 const groups=new Map();
 for(const r of map.values()){if(!groups.has(r.day))groups.set(r.day,[]);groups.get(r.day).push(r)}
 const avg=(rows,k,count)=>rows.length===count&&rows.every(r=>r[k]!==null)?rows.reduce((s,r)=>s+r[k],0)/count:null;
 const result=new Map();
 for(const [d,rows] of groups){
  const a=avg(rows,'a',24),b=avg(rows,'b',24);
  if(a===null&&b===null)continue;
  result.set(d,{d,a,b,provider:'에어코리아',periods:[['아침',6,12],['점심',12,18],['저녁',18,24]].map(([label,from,to])=>{const h=rows.filter(r=>r.hour>=from&&r.hour<to);return {label,a:avg(h,'a',6),b:avg(h,'b',6)}})});
 }
 return result;
}
export const asosStation=p=>p.asos!==undefined?p.asos:({seoul:'108',busan:'159',jeju:'184'}[p.id]||'');
