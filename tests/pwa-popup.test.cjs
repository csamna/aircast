const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),source=fs.readFileSync(path.join(root,'pwa.js'),'utf8'),css=fs.readFileSync(path.join(root,'style.css'),'utf8');
const styles=css.match(/\.pwa-update-lock,\.pwa-update-confirm\{([^}]+)\}/)?.[1]||'';
assert.match(styles,/width:fit-content/);assert.match(styles,/height:fit-content/);assert.match(styles,/max-width:min\(340px,88vw\)/);
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.events={};this.attrs={};this.textContent='';this.open=false;}
 setAttribute(n,v){this.attrs[n]=v;}
 append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node);}}
 appendChild(node){this.append(node);return node;}
 addEventListener(n,fn){this.events[n]=fn;}
 showModal(){this.open=true;}
 close(value=''){this.returnValue=value;this.open=false;this.events.close?.();}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
}
const fields=Object.fromEntries(['pwa-current-version','pwa-latest-version','pwa-update-status','pwa-check-update','pwa-apply-update'].map(id=>[id,new Element('field')]));
const body=new Element('body'),document={body,documentElement:{dataset:{pwaVersion:'0.1.124'}},getElementById:id=>fields[id],createElement:tag=>new Element(tag)};
let updates=0, reloads=0, before=0, after=0, updatePort;
class MessageChannel{
 constructor(){this.port1={close(){}};this.port2={send:value=>this.port1.onmessage({data:value})};}
}
const navigator={serviceWorker:{controller:{postMessage(data,ports){if(data.type==='PWA_STATUS')ports[0].send({ok:true,current:'0.1.124',latest:'0.1.125',available:true});else{updates++;assert.equal(data.expected,'0.1.125');updatePort=ports[0];}}},addEventListener(){},async register(){return {}}}};
const window={isSecureContext:true,events:{},addEventListener(n,fn){this.events[n]=fn;},location:{reload(){reloads++;}},PWAUpdateHooks:{canUpdate:()=>true,beforeUpdate:()=>{before++},afterUpdate:()=>{after++}}};
const context={window,document,navigator,MessageChannel,setTimeout:()=>1,clearTimeout:()=>{},Error};
vm.runInNewContext(source,context);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
 await window.events.load();await tick();
 const apply=fields['pwa-apply-update'];assert.equal(apply.disabled,false);
 let pending=apply.events.click();
 let popup=body.children.find(x=>x.className==='pwa-update-confirm');assert.ok(popup?.open);
 assert.equal(popup.children[0].textContent,'Ver 0.1.125로 업데이트할까요?');assert.equal(apply.disabled,true);
 popup.close('cancel');await pending;assert.equal(updates,0);assert.equal(apply.disabled,false);assert.equal(body.children.length,0);
 pending=apply.events.click();popup=body.children[0];popup.close('apply');await tick();
 const lock=body.children.find(x=>x.className==='pwa-update-lock');assert.ok(lock?.open);assert.match(lock.children[0].textContent,/업데이트 중/);assert.equal(updates,1);assert.equal(before,1);
 updatePort.send({ok:false,error:'network'});await pending;assert.equal(body.children.length,0);assert.equal(after,1);assert.equal(apply.disabled,false);assert.equal(reloads,0);
 pending=apply.events.click();body.children[0].close('apply');await tick();updatePort.send({ok:true,changed:true});await pending;assert.equal(reloads,1);assert.match(body.children[0].children[0].textContent,/업데이트 완료/);
 console.log('PASS: content-sized popup, confirmation cancel, update confirmation, progress message, failure recovery, successful reload');
})().catch(e=>{console.error(e);process.exitCode=1});
