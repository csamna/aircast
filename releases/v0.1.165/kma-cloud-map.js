// Official KMA short-range SKY distribution, not predicted satellite imagery.
import {kmaRainProxyURL} from './kma-rain-map.js';
const MIN=60000,HOUR=60*MIN;
export const KMA_SKY_API_PAGE='https://apihub.kma.go.kr/apiList.do?seqApi=10';
export function kmaCloudURL(proxy,issue,time){
 const u=kmaRainProxyURL(proxy);u.search='kmaCloud=1';
 if(issue!==undefined){u.searchParams.set('issue',String(issue));u.searchParams.set('time',String(time))}
 return u;
}
export function validateKmaCloud(data,proxy,now=Date.now()){
 if(data?.source!=='KMA'||data.variable!=='SKY'||!Number.isSafeInteger(data.issuedAt)||data.issuedAt%(10*MIN)!==0||data.issuedAt>now||data.issuedAt<now-2*HOUR||!Number.isSafeInteger(data.fetchedAt)||data.fetchedAt>now+MIN||data.fetchedAt<now-5*MIN||!Array.isArray(data.times)||data.times.length>6)return null;
 const times=[...new Set(data.times)].filter(t=>Number.isSafeInteger(t)&&t%HOUR===0&&t>=now&&t>data.issuedAt&&t<=data.issuedAt+6*HOUR).sort((a,b)=>a-b);
 return times.length?{issue:data.issuedAt,fetchedAt:data.fetchedAt,frames:times.map(time=>({time,url:kmaCloudURL(proxy,data.issuedAt,time).href,alt:'기상청 하늘상태 예측 분포도'}))}:null;
}
export async function fetchKmaCloud(proxy,signal,now=Date.now()){
 const r=await fetch(kmaCloudURL(proxy),{signal});
 if(r.status===403)throw Error('기상청 API허브 · 초단기예보 분포도 활용신청 필요');
 if(r.status===503||r.status===400||r.status===404)throw Error('중계 서버 업데이트 및 API허브 연결 필요');
 if(!r.ok)throw Error('하늘상태 예측 영상 조회 실패');
 const data=validateKmaCloud(await r.json(),proxy,now);
 if(!data)throw Error('유효한 하늘상태 예측 영상 없음');
 return data;
}
