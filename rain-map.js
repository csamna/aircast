// Hourly model precipitation sampled on a regular grid, not radar or observations.
// No interpolation: each coloured cell represents a queried sample.
export const RAIN_STEP=.5, RAIN_HOURS=25;
const HOUR=3600000;
export const RAIN_COORDS=Array.from({length:13},(_,i)=>33+i*RAIN_STEP).flatMap(lat=>Array.from({length:17},(_,j)=>[lat,124+j*RAIN_STEP]));
export const RAIN_BANDS=[
 {min:0,max:0,color:'transparent',label:'0'},
 {min:0,max:1,color:'#71bff1',label:'0–1'},
 {min:1,max:3,color:'#3197d1',label:'1–3'},
 {min:3,max:10,color:'#348d56',label:'3–10'},
 {min:10,max:20,color:'#dbaa3c',label:'10–20'},
 {min:20,max:Infinity,color:'#b9464c',label:'20+'}
];
export function rainBand(v){
 if(typeof v!=='number'||!Number.isFinite(v)||v<0)return null;
 return v===0?RAIN_BANDS[0]:RAIN_BANDS.find(b=>v>b.min&&v<=b.max);
}
export function rainBatches(size=60){return Array.from({length:Math.ceil(RAIN_COORDS.length/size)},(_,i)=>RAIN_COORDS.slice(i*size,(i+1)*size))}
export function rainURL(coords){
 const url=new URL('https://api.open-meteo.com/v1/forecast');
 url.search=new URLSearchParams({latitude:coords.map(p=>p[0]).join(','),longitude:coords.map(p=>p[1]).join(','),hourly:'precipitation',timezone:'GMT',precipitation_unit:'mm',forecast_hours:String(RAIN_HOURS),cell_selection:'nearest'});return url;
}
export function validateRainBatches(batches,now=Date.now()){
 const times=new Map(),first=Math.floor(now/HOUR)*HOUR+HOUR;
 for(const {coords,data} of batches){
  if(!Array.isArray(data)||data.length!==coords.length)continue;
  for(const [i,row] of data.entries()){
   const [lat,lon]=coords[i],h=row?.hourly;
   if(!Number.isFinite(row?.latitude)||!Number.isFinite(row?.longitude)||Math.abs(row.latitude-lat)>.5||Math.abs(row.longitude-lon)>.5||row.utc_offset_seconds!==0||row.hourly_units?.precipitation!=='mm'||!Array.isArray(h?.time)||h.time.length>RAIN_HOURS||!Array.isArray(h.precipitation)||h.precipitation.length!==h.time.length)continue;
   const seen=new Set();
   for(const [j,t] of h.time.entries()){
    if(typeof t!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:00$/.test(t))continue;
    const time=Date.parse(t+'Z'),amount=h.precipitation[j];
    if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,16)!==t||time<first||time>first+(RAIN_HOURS-1)*HOUR||seen.has(time)||!rainBand(amount))continue;
    seen.add(time);if(!times.has(time))times.set(time,new Map());times.get(time).set(lat+','+lon,{lat,lon,amount});
   }
  }
 }
 // Reject heavily incomplete frames. Individual unavailable cells remain visibly distinct.
 return [...times].sort((a,b)=>a[0]-b[0]).filter(([,p])=>p.size>=RAIN_COORDS.length*.80).map(([time,p])=>({time,rain:RAIN_COORDS.map(([lat,lon])=>p.get(lat+','+lon)||{lat,lon,amount:null})}));
}
export async function fetchRainFrames(signal,fetcher=fetch,now=Date.now()){
 const batches=rainBatches(),results=[];
 // Bounded requests (two at a time); a failed batch is not treated as zero rain.
 for(let i=0;i<batches.length;i+=2){
  const rows=await Promise.allSettled(batches.slice(i,i+2).map(async coords=>{
   const r=await fetcher(rainURL(coords),{signal});if(!r.ok)throw Error('Rain forecast unavailable');return {coords,data:await r.json()};
  }));
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');
  for(const r of rows)if(r.status==='fulfilled')results.push(r.value);
 }
 const frames=validateRainBatches(results,now);
 if(!frames.length)throw Error('유효한 강수 예측 자료가 없습니다.');
 return frames;
}
