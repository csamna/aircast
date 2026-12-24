// Run: node tests/pwa-version.test.js
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8');
const base='https://example.test/aircast/';
const lists=["index.html","app.js","style.css","pwa.js","manifest.webmanifest","icon-v111-192.png","icon-v111-512.png"];
const maps=new Map(), network=new Map();
const key=k=>typeof k==='string'?k:k.url;
const caches={
 async open(n){if(!maps.has(n))maps.set(n,new Map());const m=maps.get(n);return {
  async match(k){const r=m.get(key(k));return r&&r.clone();},
  async put(k,r){m.set(key(k),r.clone());}
 };},
 async delete(n){return maps.delete(n);},async keys(){return [...maps.keys()];}
};
let windows=[{id:'a',url:base}];
function publish(v,missing){
 const files=v==='0.1.135'?[...lists,'air-cache.js','hourly-graphs.js','sun-data.js','history.js']:v==='0.1.132'?[...lists,'air-cache.js','hourly-graphs.js','sun-data.js']:v==='0.1.130'?[...lists,'air-cache.js','hourly-graphs.js']:v==='0.1.122'?[...lists,'air-cache.js']:lists;
 network.set(base+'version.json',JSON.stringify({version:v,files}));
 for(const f of files){const u=base+'releases/v'+v+'/'+f;if(f===missing)network.delete(u);else network.set(u,f==='index.html'?'<html data-pwa-version="'+v+'">':v+' '+f);}
 network.set(base+'index.html','network latest '+v);
}
function boot(){
 const handlers={};let skipped=0;
 const self={location:{href:base+'sw.js'},clients:{claim:async()=>{},matchAll:async()=>windows},skipWaiting:async()=>{skipped++},addEventListener:(n,fn)=>handlers[n]=fn};
 const fetch=async i=>{const u=key(i);return network.has(u)?new Response(network.get(u),{status:200}):new Response('missing',{status:404});};
 vm.runInNewContext(code,{self,caches,URL,Response,fetch,AbortController,setTimeout,clearTimeout,console});
 return {
  get skipped(){return skipped;},
  async event(n){let p;handlers[n]({waitUntil:x=>p=x});await p;},
  async message(type,expected){let p,out;handlers.message({data:{type,expected},source:windows[0],ports:[{postMessage:x=>out=x}],waitUntil:x=>p=x});await p;return out;},
  async page(url=base){let p;handlers.fetch({request:{url,method:'GET',mode:'navigate'},respondWith:x=>p=x});return p ? (await p).text() : undefined;}
 };
}
(async()=>{
 maps.set('aircast-0.1.119',new Map());maps.set('another-app',new Map());publish('0.1.120','app.js');let w=boot();await assert.rejects(w.event('install'));assert.equal(w.skipped,0,'Do not activate an incomplete first release');
 publish('0.1.120');w=boot();await w.event('install');assert.equal(w.skipped,1,'Legacy controller may be replaced after complete staging');await w.event('activate');
 assert.match(await w.page(),/0\.1\.120/);
 publish('0.1.121');assert.equal((await w.message('PWA_STATUS')).available,true);
 assert.match(await w.page(),/0\.1\.120/);
 // New worker execution and install must not promote the new release.
 w=boot();await w.event('install');assert.equal(w.skipped,1,'Worker upgrades claim without promoting active app release');assert.equal((await w.message('PWA_STATUS')).current,'0.1.120');assert.match(await w.page(),/0\.1\.120/);
 publish('0.1.121','app.js');let reply=await w.message('PWA_UPDATE','0.1.121');assert.equal(reply.ok,false);assert.match(await w.page(),/0\.1\.120/);
 publish('0.1.121');network.set(base+'releases/v0.1.121/index.html','<html data-pwa-version="0.1.120">');reply=await w.message('PWA_UPDATE','0.1.121');assert.equal(reply.ok,false);assert.match(await w.page(),/0\.1\.120/);
 publish('0.1.121');assert.equal(await w.page(base+'app.js?v=0.1.120'),'0.1.120 app.js');assert.equal(await w.page(base+'style.css?v=0.1.120'),'0.1.120 style.css');assert.equal(await w.page(base+'manifest.webmanifest?icon=3'),'0.1.120 manifest.webmanifest');assert.equal(await w.page('https://api.open-meteo.com/v1/forecast'),undefined);assert.equal(await w.page(base+'version.json'),undefined);windows.push({id:'b',url:base+'?tab=2'});reply=await w.message('PWA_UPDATE','0.1.121');assert.equal(reply.ok,false);assert.match(await w.page(),/0\.1\.120/);
 windows.pop();reply=await w.message('PWA_UPDATE','0.1.120');assert.equal(reply.ok,false);
 reply=await w.message('PWA_UPDATE','0.1.121');assert.equal(reply.ok,true);assert.equal(reply.changed,true);assert.match(await w.page(),/0\.1\.121/);
 w=boot();assert.equal((await w.message('PWA_STATUS')).current,'0.1.121');
 network.delete(base+'version.json');let s=await w.message('PWA_STATUS');assert.equal(s.offline,true);assert.match(await w.page(),/0\.1\.121/);
 assert.ok(maps.has('aircast:managed:release:0.1.120'),'Previous release must remain cached');
 assert.ok(maps.has('aircast-0.1.119'));assert.ok(maps.has('another-app'));assert.equal(await w.page(base+'app.js?v=0.1.121'),'0.1.121 app.js');
 publish('0.1.122','air-cache.js');reply=await w.message('PWA_UPDATE','0.1.122');assert.equal(reply.ok,false);assert.match(await w.page(),/0\.1\.121/);
 publish('0.1.122');reply=await w.message('PWA_UPDATE','0.1.122');assert.equal(reply.ok,true);assert.equal(await w.page(base+'air-cache.js'),'0.1.122 air-cache.js');
 publish('0.1.130','hourly-graphs.js');reply=await w.message('PWA_UPDATE','0.1.130');assert.equal(reply.ok,false);assert.match(await w.page(),/0\.1\.122/);
 publish('0.1.130');reply=await w.message('PWA_UPDATE','0.1.130');assert.equal(reply.ok,true);network.delete(base+'releases/v0.1.130/hourly-graphs.js');assert.equal(await w.page(base+'hourly-graphs.js'),'0.1.130 hourly-graphs.js');
 publish('0.1.132','sun-data.js');reply=await w.message('PWA_UPDATE','0.1.132');assert.equal(reply.ok,false);assert.match(await w.page(),/0\.1\.130/);
 publish('0.1.132');reply=await w.message('PWA_UPDATE','0.1.132');assert.equal(reply.ok,true);network.delete(base+'releases/v0.1.132/sun-data.js');assert.equal(await w.page(base+'sun-data.js'),'0.1.132 sun-data.js');
 publish('0.1.135','history.js');reply=await w.message('PWA_UPDATE','0.1.135');assert.equal(reply.ok,false);assert.match(await w.page(),/0\.1\.132/);
 publish('0.1.135');reply=await w.message('PWA_UPDATE','0.1.135');assert.equal(reply.ok,true);assert.equal(await w.page(base+'history.js'),'0.1.135 history.js');
 console.log('PASS: new release module verified, migration activation after complete staging, failed first install, asset version pin, external API bypass, version mismatch, query URL handling, cache namespace isolation, initial install, automatic check, version pin after restart, failed download, multi-window safeguard, changed latest, explicit update, offline access, previous release retention');
})().catch(e=>{console.error(e);process.exitCode=1;});
