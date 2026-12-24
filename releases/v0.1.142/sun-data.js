// Match the requested place and its local calendar day. Never reuse yesterday's sunrise.
const finite=v=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(Number(v));
export function kasiSupported(place){
 return finite(place?.lat)&&finite(place?.lon)&&Number(place.lat)>=32&&Number(place.lat)<=39.5&&Number(place.lon)>=124&&Number(place.lon)<=132;
}
const coordinate=v=>Number(v).toFixed(4);
const hm=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)?s:null;
export function selectSun(place,official,model,now=Date.now()){
 const offset=kasiSupported(place)?32400:finite(model?.utc_offset_seconds)?Number(model.utc_offset_seconds):null;
 if(offset===null)return null;
 const date=new Date(now+offset*1000).toISOString().slice(0,10);
 if(kasiSupported(place)&&official?.date===date&&official?.lat===coordinate(place.lat)&&official?.lon===coordinate(place.lon)&&hm(official.sunrise)&&hm(official.sunset)){
  return {date,sunrise:official.sunrise,sunset:official.sunset,provider:'한국천문연구원',location:official.location||''};
 }
 const daily=model?.daily,i=Array.isArray(daily?.time)?daily.time.indexOf(date):-1;
 const time=s=>typeof s==='string'&&s.startsWith(date+'T')?hm(s.slice(11,16)):null;
 if(i<0)return null;
 const sunrise=time(daily.sunrise?.[i]),sunset=time(daily.sunset?.[i]);if(!sunrise||!sunset)return null;
 return {date,sunrise,sunset,provider:'Open-Meteo',location:''};
}
