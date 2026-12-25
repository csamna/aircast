import assert from 'node:assert/strict';
import {setupMapPlayer} from '../map-player.js';
const els=new Map(),el=id=>{if(!els.has(id))els.set(id,{attrs:{},children:[],textContent:'',setAttribute(k,v){this.attrs[k]=v},replaceChildren(...a){this.children=a}});return els.get(id)};
const images=[],events={},old={document:globalThis.document,Image:globalThis.Image};
globalThis.document={getElementById:el,addEventListener:(k,v)=>events[k]=v,visibilityState:'visible'};
globalThis.Image=class{set src(v){this.url=v;images.push(this)}removeAttribute(){this.cancelled=true}};
const $=id=>el('test-'+id),wait=ms=>new Promise(r=>setTimeout(r,ms)),frames=Array.from({length:6},(_,i)=>({time:i,url:'https://test.invalid/'+i}));
const finishAll=()=>{for(const img of images)if(img.onload)img.onload()};
try{
 const p=setupMapPlayer({prefix:'test',format:t=>'time '+t,interval:20,concurrency:2});
 p.setFrames(frames,5);assert.equal(images.length,2);assert.equal(images[0].url,frames[5].url);
 assert.equal($('play').disabled,true);assert.equal($('loop').disabled,true);assert.equal($('progress').attrs['data-status'],'loading');
 images[0].onload();assert.equal($('time').textContent,'time 5');assert.equal($('progress').textContent,'영상 준비 1/6');assert.equal(images.length,3);
 finishAll();assert.equal(images.length,6);assert.equal($('play').disabled,false);assert.equal($('progress').textContent,'');assert.equal($('progress').attrs['data-status'],'normal');
 $('play').onclick();assert.equal($('time').textContent,'time 0');assert.equal($('stage').children.length,2);assert.equal($('stage').children[0].url,frames[5].url);assert.equal($('stage').children[1].className,'map-frame-incoming');await wait(150);assert.equal($('time').textContent,'time 5');assert.equal($('play').attrs['aria-pressed'],'false');assert.equal(images.length,6);await wait(190);assert.equal($('stage').children.length,1);
 $('loop').onclick();await wait(150);assert.equal($('loop').attrs['aria-pressed'],'true');assert.notEqual($('time').textContent,'time 5');assert.equal(images.length,6);
 $('loop').onclick();assert.equal($('loop').attrs['aria-pressed'],'false');const selected=$('time').textContent;await wait(50);assert.equal($('time').textContent,selected);
 $('slider').value='2';$('slider').oninput();assert.equal($('time').textContent,'time 2');
 const shifted=[...frames.slice(1),{time:6,url:'https://test.invalid/6'}];p.setFrames(shifted,5);assert.equal(images.length,7);images[6].onerror();assert.equal($('progress').textContent.includes('1장 로딩 실패'),true);assert.equal($('progress').attrs['data-status'],'error');assert.equal($('play').disabled,false);
 $('play').onclick();await wait(140);assert.equal($('time').textContent,'time 5');assert.equal($('play').attrs['aria-pressed'],'false');
 p.setFrames(shifted,5);assert.equal(images.length,8);images[7].onload();assert.equal($('time').textContent,'time 6');assert.equal($('progress').textContent,'');
 $('loop').onclick();globalThis.document.visibilityState='hidden';events.visibilitychange();assert.equal($('loop').attrs['aria-pressed'],'false');
 p.setFrames([{time:7,url:'https://test.invalid/7'},{time:8,url:'https://test.invalid/8'}]);const stale=images.at(-1).onload;p.clear();stale();assert.equal($('stage').children.length,0);assert.equal($('play').disabled,true);assert.ok(images.at(-1).cancelled);
 console.log('PASS: bounded background loading, latest first, progress, once stop, loop wrap, no repeat downloads, seek, missing-frame skip, retry/reuse, hidden and cancellation');
}finally{for(const [k,v] of Object.entries(old)){if(v===undefined)delete globalThis[k];else globalThis[k]=v}}
