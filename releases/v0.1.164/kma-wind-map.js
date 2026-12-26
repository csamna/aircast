// Official chart images: observation-based AWS analysis and ultra-short forecast.
import {kmaRainProxyURL} from './kma-rain-map.js';
const MIN=60000,HOUR=60*MIN;
export const KMA_WIND_OBS_PAGE='https://apihub.kma.go.kr/apiList.do?seqApi=2&seqApiSub=239';
export const KMA_WIND_FC_PAGE='https://apihub.kma.go.kr/apiList.do?seqApi=10';
export function kmaWindURL(proxy,mode,frame){
 if(!['obs','fc'].includes(mode))throw Error('Invalid wind mode');
 const u=kmaRainProxyURL(proxy);u.search=mode==='obs'?'kmaWindObs=1':'kmaWindFc=1';
 if(frame){u.searchParams.set('time',String(frame.time));if(mode==='fc'){u.searchParams.set('issue',String(frame.issue));u.searchParams.set('variable',frame.variable)}}
 return u;
}
export function validateKmaWindMap(data,proxy,mode,now=Date.now()){
 if(!['obs','fc'].includes(mode)||!Number.isSafeInteger(data?.fetchedAt)||data.fetchedAt>now+MIN||data.fetchedAt<now-5*MIN||!Array.isArray(data.times)||data.times.length>(mode==='obs'?13:6))return null;
 let valid;
 if(mode==='obs'){
  if(data.source!=='KMA-AWS'||data.variable!=='wv_10m')return null;
  valid=t=>Number.isSafeInteger(t)&&t%(10*MIN)===0&&t<=now&&t>=now-6*HOUR&&(t%(30*MIN)===0||t>=now-HOUR);
 }else{
  if(data.source!=='KMA'||!['wv','WSD'].includes(data.variable)||!Number.isSafeInteger(data.issuedAt)||data.issuedAt%(10*MIN)!==0||data.issuedAt>now||data.issuedAt<now-2*HOUR)return null;
  valid=t=>Number.isSafeInteger(t)&&t%HOUR===0&&t>=now&&t>data.issuedAt&&t<=data.issuedAt+6*HOUR;
 }
 const times=[...new Set(data.times)].filter(valid).sort((a,b)=>a-b);
 if(!times.length)return null;
 const alt=mode==='obs'?'기상청 AWS 바람 관측 분석':data.variable==='WSD'?'기상청 초단기 풍속 예측':'기상청 초단기 바람 예측';
 return {fetchedAt:data.fetchedAt,issue:data.issuedAt,variable:data.variable,frames:times.map(time=>({time,url:kmaWindURL(proxy,mode,{time,issue:data.issuedAt,variable:data.variable}).href,alt}))};
}
export async function fetchKmaWindMap(proxy,mode,signal,now=Date.now()){
 const r=await fetch(kmaWindURL(proxy,mode),{signal});
 if(r.status===403)throw Error('기상청 API허브 · '+(mode==='obs'?'AWS 바람 벡터 분포도':'초단기예보 분포도')+' 활용신청 필요');
 if(r.status===503||r.status===400||r.status===404)throw Error('중계 서버 업데이트 및 API허브 연결 필요');
 if(!r.ok)throw Error('바람 영상 조회 실패');
 const data=validateKmaWindMap(await r.json(),proxy,mode,now);if(!data)throw Error('유효한 바람 영상 없음');return data;
}
