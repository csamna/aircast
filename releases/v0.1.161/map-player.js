// Shared, bounded image preloader and player. Only the active series is kept in memory.
export function setMapMessage(element,message,state='normal'){
 element.textContent=message;element.title=message;
 element.setAttribute?.('data-status',message?state:'normal');
}
export function setupMapPlayer({prefix,format,interval=600,concurrency=4,renderData}){
 const $=suffix=>document.getElementById(prefix+'-'+suffix);
 const stage=$('stage'),time=$('time'),progress=$('progress'),slider=$('slider'),once=$('play'),loop=$('loop'),prev=$('prev'),next=$('next');
 let frames=[],entries=new Map(),index=0,shownTime=null,mode=null,timer=null,generation=0,inFlight=0,shownImage=null,fadeTimer=null;
 const key=f=>f.url||"data:"+f.time;
 const current=()=>frames[index],entry=f=>f&&entries.get(key(f));
 const readyIndices=()=>frames.flatMap((f,i)=>entry(f)?.state==='ready'?[i]:[]);
 const counts=()=>{let ready=0,failed=0;for(const e of entries.values()){if(e.state==='ready')ready++;if(e.state==='failed')failed++}return {ready,failed}};
 function controls(){
  const {ready,failed}=counts(),total=frames.length,settled=ready+failed===total,canPlay=settled&&ready>=2;
  slider.disabled=total<2;slider.max=String(Math.max(0,total-1));slider.value=String(index);slider.setAttribute('aria-valuetext',current()?format(current().time):'자료 없음');
  for(const [button,key,label,icon] of [[once,'once','1회 재생','▶'],[loop,'loop','반복 재생','↻']]){
   const playing=mode===key;button.disabled=!canPlay;button.textContent=playing?'❚❚ 정지':icon+(key==='once'?' 1회':' 반복');button.setAttribute('aria-label',playing?label+' 정지':label);button.setAttribute('aria-pressed',String(playing));
  }
  prev.disabled=!total||index===0;next.disabled=!total||index===total-1;
  let message='',state='normal';
  if(total&&!settled){message='영상 준비 '+(ready+failed)+'/'+total+(failed?' · 실패 '+failed+'장':'');state='loading'}
  else if(total&&failed){message='영상 '+ready+'/'+total+'장 준비 · '+failed+'장 로딩 실패 (새로고침하여 재시도)';state='error'}
  if(entry(current())?.state==='failed')message+=(message?' · ':'')+'선택한 영상 표시 불가';
  setMapMessage(progress,message,state);
  stage.setAttribute('aria-busy',String(!!current()&&['queued','loading'].includes(entry(current())?.state)));
 }
 function stop(){mode=null;clearTimeout(timer);timer=null;controls()}
 function clearVisual(){
  clearTimeout(fadeTimer);fadeTimer=null;
  if(shownImage)shownImage.className='';
  shownImage=null;stage.replaceChildren();
 }
 function display(){
  const f=current(),e=entry(f);
  if(e?.state==='ready'){
   const img=e.img;
   if(!f.url){renderData?.(f)}else if(img!==shownImage){
    clearTimeout(fadeTimer);fadeTimer=null;
    const old=shownImage;shownImage=img;
    if(old&&mode){
     // Keep the previous frame opaque while the new, already loaded frame fades in.
     old.className='';img.className='map-frame-incoming';
     stage.replaceChildren(old,img);
     fadeTimer=setTimeout(()=>{if(shownImage!==img)return;img.className='';if(typeof old.remove==='function')old.remove();else stage.replaceChildren(img);fadeTimer=null},180);
    }else{img.className='';stage.replaceChildren(img)}
   }
   shownTime=f.time;time.textContent=format(f.time);
  }
  controls();
 }
 function cancelPending(){
  generation++;inFlight=0;
  for(const e of entries.values())if(e.state==='loading'){clearTimeout(e.timer);e.img.onload=null;e.img.onerror=null;e.img.removeAttribute?.('src');e.state='queued';e.img=null}
 }
 function pump(){
  while(inFlight<concurrency){
   const f=entry(current())?.state==='queued'?current():frames.find(x=>entry(x)?.state==='queued');
   if(!f)break;
   const e=entry(f),g=generation,img=new Image();e.state='loading';e.img=img;inFlight++;
   img.alt=f.alt||format(f.time);img.referrerPolicy='strict-origin-when-cross-origin';img.decoding='async';
   let done=false;
   const finish=ok=>{
    if(done||g!==generation)return;done=true;clearTimeout(e.timer);img.onload=null;img.onerror=null;inFlight--;
    e.state=ok?'ready':'failed';if(!ok){img.removeAttribute?.('src');e.img=null}
    if(current()?.url===f.url)display();else controls();
    pump();
   };
   img.onload=()=>{if(typeof img.decode==='function')img.decode().then(()=>finish(true),()=>finish(true));else finish(true)};img.onerror=()=>finish(false);e.timer=setTimeout(()=>finish(false),15000);img.src=f.url;
  }
  controls();
 }
 function seek(position){if(!frames.length)return;index=Math.max(0,Math.min(frames.length-1,Math.trunc(Number(position)||0)));display();pump()}
 function schedule(){
  clearTimeout(timer);if(!mode)return;
  const ready=readyIndices(),i=ready.indexOf(index);
  if(mode==='once'&&i===ready.length-1){stop();return}
  timer=setTimeout(()=>{if(!mode)return;const list=readyIndices();seek(list[(list.indexOf(index)+1)%list.length]);schedule()},interval);
 }
 function start(key){
  if(mode===key){stop();return}
  const {ready,failed}=counts();if(ready<2||ready+failed!==frames.length)return;
  stop();mode=key;seek(readyIndices()[0]);schedule();
 }
 function clear(){
  stop();cancelPending();frames=[];entries.clear();index=0;shownTime=null;clearVisual();time.textContent='—';controls();
 }
 function setFrames(list,position=0){
  stop();cancelPending();const old=entries;frames=list;entries=new Map();
  for(const f of frames){const e=old.get(key(f));entries.set(key(f),!f.url?{state:'ready',img:null}:e?.state==='ready'?e:{state:'queued',img:null})}
  shownTime=null;clearVisual();time.textContent='—';index=0;seek(position);controls();
 }
 slider.oninput=()=>{const value=Number(slider.value);stop();seek(value)};
 prev.onclick=()=>{stop();seek(index-1)};next.onclick=()=>{stop();seek(index+1)};
 once.onclick=()=>start('once');loop.onclick=()=>start('loop');
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')stop()});controls();
 return {clear,setFrames,stop,get frames(){return frames},get selectedTime(){return current()?.time??null},get shownTime(){return shownTime},get hasFailures(){return counts().failed>0},matches(list){return list.length===frames.length&&list.every((f,i)=>key(f)===key(frames[i]))}};
}
