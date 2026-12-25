// KMA Weather Nuri public original animated GIF. Verified original image dimensions.
// The image itself carries the valid time of every frame; no inferred forecast times.
const MIN=60000, STEP=10*MIN, MAX_BYTES=12*1024*1024;
export const KMA_RAIN_PAGE='https://www.weather.go.kr/w/weather/radar/rain.do';
const IMAGE_BASE='https://www.weather.go.kr/w/repositary/image/rdr/img/qpr_';
export function kmaRainImageURL(t){
 if(!Number.isSafeInteger(t)||t%STEP!==0)throw Error('Invalid KMA rain issue');
 return IMAGE_BASE+new Date(t+9*60*MIN).toISOString().slice(0,16).replace(/\D/g,'')+'.gif';
}
export function kmaRainProxyURL(proxy){
 const u=new URL(proxy);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('Invalid server');
 u.pathname=u.pathname.replace(/\/$/,'')+'/api';u.search='kmaRain=1';return u;
}
export function validRainIssue(t,now=Date.now()){
 return Number.isSafeInteger(t)&&t%STEP===0&&t<=now&&now-t<=60*MIN;
}
export function rainCandidateTimes(now=Date.now()){
 const t=Math.floor(now/STEP)*STEP;return Array.from({length:6},(_,i)=>t-i*STEP);
}
export function isKmaRainGIF(bytes){
 return bytes.length>=14&&bytes.length<=MAX_BYTES&&bytes[0]===71&&bytes[1]===73&&bytes[2]===70&&bytes[3]===56&&(bytes[4]===55||bytes[4]===57)&&bytes[5]===97&&(bytes[6]|bytes[7]<<8)===500&&(bytes[8]|bytes[9]<<8)===520;
}
function abortCheck(signal){if(signal?.aborted)throw new DOMException('Aborted','AbortError')}
async function decodeFrames(bytes,signal){
 if(typeof ImageDecoder!=='function'||!await ImageDecoder.isTypeSupported('image/gif'))return null;
 const decoder=new ImageDecoder({type:'image/gif',data:bytes});
 try{
  await decoder.tracks.ready;abortCheck(signal);
  const track=decoder.tracks.selectedTrack,count=track?.frameCount;
  if(!Number.isInteger(count)||count<2||count>80)return null;
  const canvas=document.createElement('canvas');canvas.width=500;canvas.height=520;const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  const frames=[];
  for(let i=0;i<count;i++){
   abortCheck(signal);const {image}=await decoder.decode({frameIndex:i,completeFramesOnly:true});
   try{if(image.displayWidth!==500||image.displayHeight!==520)throw Error('Unexpected frame size');ctx.clearRect(0,0,500,520);ctx.drawImage(image,0,0)}
   finally{image.close()}
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   if(!blob)throw Error('Frame conversion failed');frames.push(blob);
  }
  return frames;
 }finally{decoder.close()}
}
// Original browser animation fallback: no pretend scrubbing or time labels.
function probeImage(url,signal){
 return new Promise((resolve,reject)=>{
  const img=new Image();let done=false;
  const finish=(ok,error)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);img.onload=null;img.onerror=null;if(!ok)img.removeAttribute('src');error?reject(error):resolve(ok)};
  const cancel=()=>finish(false,new DOMException('Aborted','AbortError'));
  const timer=setTimeout(()=>finish(false),3500);
  img.onload=()=>finish(img.naturalWidth===500&&img.naturalHeight===520);img.onerror=()=>finish(false);
  img.referrerPolicy='strict-origin-when-cross-origin';signal?.addEventListener('abort',cancel,{once:true});
  if(signal?.aborted){cancel();return}img.src=url;
 });
}
export async function fetchKmaRain(proxy,signal,now=Date.now()){
 // Same-origin CORS-enabled Worker allows frame extraction. No secret is needed.
 if(proxy){
  try{
   const r=await fetch(kmaRainProxyURL(proxy),{signal});
   const issue=Number(r.headers.get('X-Aircast-Issued-At'));
   if(r.ok&&validRainIssue(issue,now)&&/^image\/gif/i.test(r.headers.get('Content-Type')||'')){
    const bytes=new Uint8Array(await r.arrayBuffer());abortCheck(signal);
    if(isKmaRainGIF(bytes)){
     let frames=null;try{frames=await decodeFrames(bytes,signal)}catch(e){abortCheck(signal)}
     if(frames?.length)return {issue,frames};
     return {issue,blob:new Blob([bytes],{type:'image/gif'})};
    }
   }
  }catch(e){abortCheck(signal)}
 }
 // Direct public GIF still works before the Worker update, or without ImageDecoder.
 for(const issue of rainCandidateTimes(now)){
  abortCheck(signal);const url=kmaRainImageURL(issue);if(await probeImage(url,signal))return {issue,url};
 }
 throw Error('기상청 예측 영상 조회 실패');
}
