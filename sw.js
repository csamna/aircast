// Stable release manager. Publish new app versions via version.json + releases/vX.Y/.
// Do not bump or replace this worker for ordinary app releases.
const ROOT = new URL('./', self.location.href);
const PREFIX = 'aircast:managed:';
const META = PREFIX + 'meta';
const META_KEY = new URL('__active_release__', ROOT).href;
const VERSION_URL = new URL('version.json', ROOT).href;
const NAME = /^\d+(?:\.\d+){1,3}$/;
const FILE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
let updating = false;
const cacheName = v => PREFIX + 'release:' + v;
const rootURL = file => new URL(file, ROOT).href;
const releaseURL = (v, file) => new URL('releases/v' + v + '/' + file, ROOT).href;
function validate(release) {
  if (!release || typeof release.version !== 'string' || !NAME.test(release.version) ||
      !Array.isArray(release.files) || release.files.length > 100 ||
      !release.files.every(f => typeof f === 'string' && FILE.test(f) && f !== 'sw.js' && f !== 'version.json') ||
      new Set(release.files).size !== release.files.length ||
      !['index.html','pwa.js','app.js','style.css','manifest.webmanifest'].every(f => release.files.includes(f))) throw Error('잘못된 배포 정보입니다.');
  return release;
}
function newer(a,b) {
  const x=a.split('.').map(Number), y=b.split('.').map(Number);
  for(let i=0;i<Math.max(x.length,y.length);i++){const d=(x[i]||0)-(y[i]||0); if(d) return d>0;}
  return false;
}
async function getState() {
  const c=await caches.open(META), r=await c.match(META_KEY);
  return r ? await r.json() : null;
}
async function putState(state) {
  const c=await caches.open(META);
  await c.put(META_KEY,new Response(JSON.stringify(state),{headers:{'Content-Type':'application/json'}}));
}
async function latest() {
  const a=new AbortController(), t=setTimeout(()=>a.abort(),12000);
  let r; try{r=await fetch(VERSION_URL,{cache:'no-store',signal:a.signal});}finally{clearTimeout(t);}
  if(!r.ok) throw Error('최신 버전 정보를 가져올 수 없습니다.');
  return validate(await r.json());
}
async function stage(release) {
  // Called only for a different, unpublished-to-this-device release.
  const name=cacheName(release.version);
  await caches.delete(name);
  const c=await caches.open(name);
  const a=new AbortController(), t=setTimeout(()=>a.abort(),120000);
  try {
    for(const file of release.files){
      const r=await fetch(releaseURL(release.version,file),{cache:'no-store',signal:a.signal});
      if(!r.ok || r.redirected) throw Error('다운로드 실패: '+file);
      if(file==='index.html'){
        const body=await r.clone().text();
        if(!body.includes('data-pwa-version="'+release.version+'"')) throw Error('앱 버전 검증 실패');
      }
      await c.put(rootURL(file),r);
    }
    for(const file of release.files) if(!await c.match(rootURL(file))) throw Error('다운로드 검증 실패: '+file);
  } catch(e){await caches.delete(name);throw e;}finally{clearTimeout(t);}
}
async function initialRelease(){
  if(await getState()) return;
  const release=await latest();
  await stage(release);
  await putState({current:release,previous:null});
}
// A worker-code migration must take control even if legacy AirCast tabs remain open.
// initialRelease preserves any active release pointer; activating a worker is NOT an app update.
self.addEventListener('install',event=>event.waitUntil((async()=>{
  await initialRelease();
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
async function activeResponse(request,file,state){
  const c=await caches.open(cacheName(state.current.version));
  const cached=await c.match(rootURL(file));
  if(cached) return cached;
  // Repair an evicted individual asset from its immutable release, never a newer root file.
  try{
    const r=await fetch(releaseURL(state.current.version,file),{cache:'no-store'});
    if(r.ok && !r.redirected){await c.put(rootURL(file),r.clone()); return r;}
  }catch(_){}
  return new Response('저장된 앱 파일을 불러올 수 없습니다. 인터넷 연결 후 다시 실행해 주세요.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
}
self.addEventListener('fetch',event=>{
  const request=event.request,u=new URL(request.url);
  if(request.method!=='GET'||u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname)) return;
  const path=u.pathname.slice(ROOT.pathname.length);
  // Network version checks are independent of the installed release.
  if(path==='version.json'||path==='sw.js'||path.startsWith('releases/')) return;
  if(path!=='' && !FILE.test(path)) return;
  event.respondWith((async()=>{
    const state=await getState();
    const file=path===''?'index.html':path;
    if(!state||!state.current.files.includes(file)) return fetch(request);
    return activeResponse(request,file,state);
  })());
});
async function singleClient(source){
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const own=clients.filter(c=>c.url.startsWith(ROOT.href));
  if(!source || !own.some(c=>c.id===source.id) || own.some(c=>c.id!==source.id))
    throw Error('이 앱이 열려 있는 다른 브라우저 탭이나 앱 창을 닫고 다시 시도해 주세요.');
}
async function status(){
  const state=await getState();
  if(!state) throw Error('버전 관리 초기화 중입니다.');
  try{
    const next=await latest();
    return {current:state.current.version,latest:next.version,available:newer(next.version,state.current.version)};
  }catch(e){return {current:state.current.version,latest:null,available:false,offline:true};}
}
async function update(source,expected){
  if(updating) throw Error('이미 업데이트를 진행하고 있습니다.');
  updating=true;
  try{
    await singleClient(source);
    const state=await getState(), next=await latest();
    if(!state) throw Error('버전 관리 초기화 중입니다.');
    if(!newer(next.version,state.current.version)) return {changed:false,current:state.current.version};
    if(next.version!==expected) throw Error('최신 버전이 바뀌었습니다. 다시 확인해 주세요.');
    await stage(next);
    // Check again after download, before committing the active pointer.
    await singleClient(source);
    await putState({current:next,previous:state.current});
    // Keep previous release; never delete the live cache during staging.
    const keep=new Set([cacheName(next.version),cacheName(state.current.version)]);
    try{for(const key of await caches.keys())if(key.startsWith(PREFIX+'release:')&&!keep.has(key))await caches.delete(key);}catch(_){}
    return {changed:true,current:next.version};
  }finally{updating=false;}
}
self.addEventListener('message',event=>{
  const port=event.ports && event.ports[0];
  if(!port||!event.data) return;
  const command=event.data.type;
  if(command!=='PWA_STATUS'&&command!=='PWA_UPDATE')return;
  event.waitUntil((async()=>{
    try{const result=command==='PWA_STATUS'?await status():await update(event.source,event.data.expected);
      port.postMessage({ok:true,...result});
    }catch(e){port.postMessage({ok:false,error:e.message||'업데이트 처리 실패'});}
  })());
});
