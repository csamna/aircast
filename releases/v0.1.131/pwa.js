// Common update UI; app-specific hooks are optional.
(function(){
  'use strict';
  const el=id=>document.getElementById(id);
  const current=el('pwa-current-version'), latest=el('pwa-latest-version'), notice=el('pwa-update-status'),
        check=el('pwa-check-update'), apply=el('pwa-apply-update');
  if(!current||!latest||!notice||!check||!apply)return;
  let busy=false, available=false, target=null;
  const version=document.documentElement.dataset.pwaVersion;
  current.textContent='Ver '+version;
  function say(t){notice.textContent=t;}
  function buttons(){check.disabled=busy;apply.disabled=busy||!available;}
  function call(type,extra={},timeout=20000){
    return new Promise((resolve,reject)=>{
      const worker=navigator.serviceWorker.controller;
      if(!worker){reject(Error('앱과 AirCast 브라우저 탭을 모두 닫은 후 다시 실행해 주세요.'));return;}
      const channel=new MessageChannel();
      const timer=setTimeout(()=>{channel.port1.close();reject(Error(type==='PWA_STATUS'?'버전 관리 전환 중이거나 응답이 지연되고 있습니다. 앱과 AirCast 탭을 모두 닫고 다시 실행해 주세요.':'응답 시간이 초과됐습니다. 현재 버전을 다시 확인해 주세요.'));},timeout);
      channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();e.data.ok?resolve(e.data):reject(Error(e.data.error));};
      worker.postMessage({type,...extra},[channel.port2]);
    });
  }
  async function refresh(){
    if(busy)return;
    busy=true;available=false;target=null;latest.textContent='확인 중…';say('최신 버전을 확인하고 있습니다.');buttons();
    try{
      const r=await call('PWA_STATUS',{},20000);
      latest.textContent=r.latest?'Ver '+r.latest:'확인 불가';
      if(r.current!==version){
        say('실행 버전이 변경되었습니다. 앱을 다시 실행해 주세요.');return;
      }
      current.textContent='Ver '+version;
      available=!!r.available;target=r.latest;
      say(r.offline?'인터넷 연결 후 다시 확인해 주세요. 현재 버전은 계속 이용할 수 있습니다.':available?'새 버전이 있어요. 업데이트 전까지 현재 버전을 계속 사용합니다.':'최신 버전을 사용 중입니다.');
    }catch(e){latest.textContent='확인 불가';say(e.message);}
    finally{busy=false;buttons();}
  }
  // Use an app-sized dialog rather than the browser's full-width confirmation prompt.
  function confirmUpdate(next){
    return new Promise((resolve,reject)=>{
      const dialog=document.createElement('dialog');
      dialog.className='pwa-update-confirm';
      dialog.setAttribute('aria-label','앱 업데이트 확인');
      const title=document.createElement('p');title.textContent='Ver '+next+'로 업데이트할까요?';
      const detail=document.createElement('p');detail.className='muted';detail.textContent='지역과 설정은 유지됩니다. 앱이 다시 실행됩니다.';
      const form=document.createElement('form');form.method='dialog';form.className='confirm-actions';
      const cancel=document.createElement('button');cancel.className='subtle';cancel.value='cancel';cancel.textContent='취소';cancel.autofocus=true;
      const ok=document.createElement('button');ok.className='primary';ok.value='apply';ok.textContent='업데이트';
      form.append(cancel,ok);dialog.append(title,detail,form);
      dialog.addEventListener('close',()=>{const accepted=dialog.returnValue==='apply';dialog.remove();resolve(accepted);},{once:true});
      document.body.appendChild(dialog);
      try{dialog.showModal();}catch(e){dialog.remove();reject(e);}
    });
  }
  async function doUpdate(){
    if(busy||!available||!target)return;
    const hooks=window.PWAUpdateHooks||{};
    try{if(hooks.canUpdate){const result=hooks.canUpdate();if(result!==true){say(typeof result==='string'?result:'현재 상태에서는 업데이트할 수 없습니다.');return;}}}
    catch(e){say('앱 상태를 확인할 수 없어 업데이트를 중단했습니다.');return;}
    const next=target;
    busy=true;buttons();
    try{if(!await confirmUpdate(next)){busy=false;buttons();return;}}
    catch(e){busy=false;buttons();say('업데이트 확인 창을 열지 못했습니다. 다시 시도해 주세요.');return;}
    say('새 버전을 다운로드 중입니다. 앱을 닫지 마세요.');
    const lock=document.createElement('dialog');
    lock.className='pwa-update-lock';
    lock.setAttribute('aria-label','앱 업데이트 진행');
    const message=document.createElement('div');message.setAttribute('role','status');message.setAttribute('aria-live','polite');
    lock.addEventListener('cancel',e=>e.preventDefault());
    message.textContent='업데이트 중입니다. 잠시 기다려 주세요…';lock.appendChild(message);
    document.body.appendChild(lock);
    let reloading=false;
    try{
      lock.showModal();
      if(hooks.beforeUpdate)await hooks.beforeUpdate();
      const r=await call('PWA_UPDATE',{expected:next},180000);
      if(r.changed){reloading=true;message.textContent='업데이트 완료. 앱을 다시 실행합니다.';window.location.reload();return;}
      say('이미 최신 버전을 사용 중입니다.');
    }catch(e){say(e.message+' 업데이트 상태를 다시 확인해 주세요.');}
    finally{if(!reloading){try{hooks.afterUpdate?.();}finally{if(lock.open)lock.close();lock.remove();busy=false;buttons();}}}
  }
  check.addEventListener('click',refresh);apply.addEventListener('click',doUpdate);buttons();
  if(!('serviceWorker' in navigator)||!window.isSecureContext){say('이 환경에서는 앱 버전 관리를 사용할 수 없습니다.');check.disabled=true;return;}
  let initialCheck=false;
  function start(){if(!initialCheck&&navigator.serviceWorker.controller){initialCheck=true;refresh();}}
  navigator.serviceWorker.addEventListener('controllerchange',()=>{initialCheck=false;if(!busy)start();});
  window.addEventListener('load',async()=>{
    try{
      const registration=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
      if(registration.waiting){say('최초 전환이 준비되었습니다. 앱과 AirCast 탭을 모두 닫고 다시 실행해 주세요.');}
      else start();
      if(!navigator.serviceWorker.controller)say('버전 관리 준비 중입니다. 필요하면 앱과 관련 탭을 모두 닫고 다시 실행해 주세요.');
    }catch(e){say('버전 관리 초기화 실패: '+e.message);}
  });
})();
