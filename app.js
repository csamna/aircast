import {setMapMessage} from './map-player.js';
import {setupAirMap} from './air-map.js';
import {historyHours,historyDays,historicalRows,historyAir,historyWeather,historyWeatherDays,historyAirDays,asosStation} from './history.js';
import {kasiSupported,selectSun} from './sun-data.js';
import {hourlyModes,restoreHourlyModes,hourlyTimeline,dailyTimeline,maxProbability,graphMarkup,graphReadout,graphIndexAt,graphPointX,alignHistoryCards,alignGraphStart} from './hourly-graphs.js';
import {airSourceKeys,restoreCurrentAir,updateCurrentAir,currentAirView,airOnlyURL,recoverOfficialAir,airReceiptStamp,officialAirURL} from './air-cache.js';
import {dailyOfficialKey,readDailyOfficial,recoverDailyOfficial,forecastOnlyURL,dailyStoredIssues} from './daily-air-cache.js';
const DEFAULT_PROXY='https://aircast-api.csam-na.workers.dev';
const VERSION='0.1.165', $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const defaults=[{id:'seoul',name:'서울 서대문구',lat:37.5791,lon:126.9368,station:'서대문구',area:'1100000000'},{id:'busan',name:'부산',lat:35.1796,lon:129.0756,station:'',area:'2600000000'},{id:'jeju',name:'제주',lat:33.4996,lon:126.5312,station:'',area:'5000000000'}];
const catalog={weather:'현재 날씨',air:'미세먼지',hourly:'시간별 날씨',airHourly:'시간별 미세먼지',combinedHourly:'시간별 종합 예보',airDaily:'일별 미세먼지',combinedDaily:'일별 종합 예보',pollen:'꽃가루',week:'일별 날씨',sun:'일출·일몰'};
function read(key,fallback){try{return JSON.parse(localStorage.getItem('aircast:'+key))??fallback}catch{return fallback}}
function write(key,val){try{localStorage.setItem('aircast:'+key,JSON.stringify(val))}catch{}}
const storedDailyExpansion=read('dailyExpansion',{});
const dailyExpansion={airDaily:storedDailyExpansion?.airDaily===true,combinedDaily:storedDailyExpansion?.combinedDaily===true};
const hourlyView=restoreHourlyModes(read('hourlyView',{}));
let prefs={theme:'auto',marginTop:0,marginBottom:0,proxy:DEFAULT_PROXY,hidePollen:false,weatherSource:'auto',airSource:'auto',weekSource:'model',pastHours:12,pastDays:3,airScale:'kr4',airForecastSource:'auto',order:Object.keys(catalog),enabled:Object.keys(catalog),...read('prefs',{})};
if(!prefs.proxy&&prefs.proxySetup!==1)prefs.proxy=DEFAULT_PROXY;
prefs.proxySetup=1;
prefs.pastHours=historyHours(prefs.pastHours);prefs.pastDays=historyDays(prefs.pastDays);
const forecastModules=['airHourly','combinedHourly','airDaily','combinedDaily'];
prefs.order=[...new Set((Array.isArray(prefs.order)?prefs.order:Object.keys(catalog)).filter(id=>Object.hasOwn(catalog,id)))];
prefs.enabled=[...new Set((Array.isArray(prefs.enabled)?prefs.enabled:Object.keys(catalog)).filter(id=>Object.hasOwn(catalog,id)))];
if(!prefs.forecastModulesV1){const missing=forecastModules.filter(id=>!prefs.order.includes(id));const anchor=prefs.order.includes('hourly')?prefs.order.indexOf('hourly')+1:prefs.order.length;prefs.order.splice(anchor,0,...missing);prefs.enabled.push(...missing.filter(id=>!prefs.enabled.includes(id)));prefs.forecastModulesV1=1}
for(const id of Object.keys(catalog))if(!prefs.order.includes(id))prefs.order.push(id);
if(!['kr4','detail8'].includes(prefs.airScale))prefs.airScale='kr4';write('prefs',prefs);
let places=read('places',defaults), current=read('current','seoul'), data={}, errors=[], ticket=0, busy=false, gpsPending=false, updateLocked=false;
const selected=()=>places.find(x=>x.id===current)||places[0]||defaults[0];
const AIR_REGIONS=['서울','인천','경기북부','경기남부','영서','영동','대전','세종','충북','충남','광주','전북','전남','대구','경북','부산','울산','경남','제주'];
const regionFor=p=>AIR_REGIONS.includes(p.forecastRegion)?p.forecastRegion:({'11':'서울','26':'부산','27':'대구','28':'인천','29':'광주','30':'대전','31':'울산','36':'세종','43':'충북','44':'충남','45':'전북','46':'전남','47':'경북','48':'경남','50':'제주','52':'전북'}[String(p.area||'').slice(0,2)]||'');
if(!['auto','official','model'].includes(prefs.airForecastSource))prefs.airForecastSource='auto';
const mq=matchMedia('(prefers-color-scheme: dark)');
const screenMargin=v=>[0,16,24,32,48,64].includes(Number(v))?Number(v):0;
function applyScreenMargins(){
 const top=screenMargin(prefs.marginTop),bottom=screenMargin(prefs.marginBottom),root=document.documentElement;
 root.style.setProperty('--extra-top',top+'px');root.style.setProperty('--extra-bottom',bottom+'px');
 root.dataset.screenMargin=top||bottom?'on':'off';
}
function theme(){document.documentElement.dataset.theme=prefs.theme==='auto'?(mq.matches?'dark':'light'):prefs.theme}
mq.addEventListener('change',theme);theme();applyScreenMargins();
function n(x){return x===null||x===undefined||String(x).trim()===''||String(x)==='-'?null:Number.isFinite(Number(x))?Number(x):null}
const fmt=(x,d=0)=>n(x)===null?'–':Number(n(x).toFixed(d))===0?(0).toFixed(d):n(x).toFixed(d);const hour=s=>s?.split('T')[1]?.slice(0,5)||'–';
const hourDate=t=>/^\d{4}-\d{2}-\d{2}T/.test(t||'')?t.slice(5,10).replace('-','/'):'–';
const hourPalette=(t,anchor)=>{const day=Date.parse(t.slice(0,10)+'T00:00:00Z'),start=Date.parse(anchor+'T00:00:00Z');return Number.isFinite(day)&&Number.isFinite(start)?((Math.round((day-start)/86400000)%7)+7)%7:0};
const hourHead=(t,prev,boundary=false,provider='',past=false,anchor='')=>'<div class="hour date-color-'+hourPalette(t,anchor)+(past?' history-past':'')+(boundary?' history-start':'')+(!prev||t.slice(0,10)!==prev.slice(0,10)?' day-start':'')+'"'+(provider?' title="'+esc(provider)+'"':'')+'><span class="hour-date">'+esc(hourDate(t))+'</span><span class="hour-time">'+esc(hour(t))+'</span>';
const stamp=s=>s?esc(String(s).replace('T',' ').slice(0,16)):'–';
function wx(c){c=n(c);if(c===null)return ['·','정보 없음'];if(c===0)return ['☀️','맑음'];if(c<=2)return ['🌤️','구름 조금'];if(c===3)return ['☁️','흐림'];if(c<=48)return ['🌫️','안개'];if(c<=57)return ['🌦️','이슬비'];if(c<=67)return ['🌧️','비'];if(c<=77)return ['❄️','눈'];if(c<=82)return ['🌧️','소나기'];if(c<=86)return ['🌨️','눈 소나기'];return ['⛈️','뇌우']}
const AIR_SCALES={
 kr4:{pm10:[30,80,150],pm25:[15,35,75],labels:['좋음','보통','나쁨','매우 나쁨'],colors:['good','fair','bad','very']},
 detail8:{pm10:[10,22,35,45,75,100,150],pm25:[5,9,12,15,25,50,75],labels:['매우 좋음','좋음','양호','보통','나쁨','상당히 나쁨','매우 나쁨','최악'],colors:['aq0','aq1','aq2','aq3','aq4','aq5','aq6','aq7']}
};
const airScale=(key=prefs.airScale)=>AIR_SCALES[key]||AIR_SCALES.kr4;
const pollutant=x=>n(x)!==null&&n(x)>=0?n(x):null;
function level(value,small,key=prefs.airScale){const v=pollutant(value),scale=airScale(key);if(v===null)return [-1,'미제공',''];const b=small?scale.pm25:scale.pm10;let i=b.findIndex(k=>v<=k);if(i<0)i=b.length;return [i,scale.labels[i],scale.colors[i]]}
const scaleName=(key=prefs.airScale)=>key==='detail8'?'AirCast 8단계':'국내 4단계';
function airGrade(a,b){const p=level(a,false),q=level(b,true),grade=p[0]>=q[0]?p:q;return {index:grade[0],label:grade[1],cl:grade[2],partial:(p[0]<0)!==(q[0]<0)}}
function airBadge(a,b){const g=airGrade(a,b);return '<span class="aq-badge '+g.cl+'">'+esc(g.label)+'</span>'+(g.partial?'<small class="aq-partial">일부 자료</small>':'')}
const pmText=x=>pollutant(x)===null?'–':fmt(x,Number.isInteger(pollutant(x))?0:1);
const airValues=(a,b)=>'<div class="aq-values"><span>PM10 <b>'+pmText(a)+'</b></span><span>PM2.5 <b>'+pmText(b)+'</b></span></div>';
function fullMean(rows,key,count){const values=rows.map(r=>pollutant(r[key])).filter(v=>v!==null);return rows.length===count&&values.length===count?values.reduce((s,v)=>s+v,0)/count:null}
function dateLabel(d){return d.slice(5).replace('-','/')+' ('+new Intl.DateTimeFormat('ko-KR',{weekday:'short',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'))+')'}
function airDailyRows(rows,today,limit=5){
 const groups=new Map();for(const r of rows){const d=r.t.slice(0,10);if(d<today)continue;if(!groups.has(d))groups.set(d,[]);groups.get(d).push(r)}
 return [...groups].sort(([a],[b])=>a.localeCompare(b)).slice(0,limit).map(([d,items])=>({d,a:fullMean(items,'a',24),b:fullMean(items,'b',24),periods:[['아침',6,12],['점심',12,18],['저녁',18,24]].map(([label,from,to])=>{const selected=items.filter(r=>+r.t.slice(11,13)>=from&&+r.t.slice(11,13)<to);return {label,a:fullMean(selected,'a',to-from),b:fullMean(selected,'b',to-from)}})}))
}
const card=(title,body,tag='',cls='')=>'<section class="card '+cls+'"><h2>'+title+(tag?'<span class="tag">'+tag+'</span>':'')+'</h2>'+body+'</section>';
const source=s=>'<div class="source">'+s+'</div>';
// Keep the provider visible once; technical metadata is available on demand.
const sourceInfo=(summary,rows)=>'<details class="source-details"><summary>'+esc(summary)+'</summary><dl>'+rows.filter(r=>r[1]!==null&&r[1]!==undefined&&r[1]!=='').map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl></details>';
const shortStamp=s=>s?String(s).replace('T',' ').slice(5,16).replace('-','/'):'시각 미제공';
const fullStamp=s=>s?String(s).replace('T',' ').slice(0,16):'미제공';
const empty=s=>'<div class="empty">'+esc(s)+'</div>';
const fact=(label,v)=>'<div class="fact"><span>'+label+'</span><strong>'+v+'</strong></div>';
const dateKST=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function pollenInSeason(type){const month=Number(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',month:'numeric'}).format(new Date()));return type==='weeds'?month>=8&&month<=10:month>=3&&month<=6}
// Match corresponding rows across dates, including wrapped grade text and missing data.
function alignDailyForecastRows(root){
 for(const list of root.querySelectorAll('.daily-forecast-card .compact-days')){
  const rows=[...list.querySelectorAll('[data-daily-row]')];
  const badges=[...list.querySelectorAll('[data-daily-row] .aq-badge')];
  for(const el of [...rows,...badges])el.style.minHeight='';
  const groups=new Map();
  for(const row of rows){
   if(!row.getClientRects().length)continue;
   const key=row.dataset.dailyRow;
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(row);
  }
  const equalize=sets=>{
   const heights=sets.map(nodes=>Math.ceil(Math.max(0,...nodes.map(n=>n.getBoundingClientRect().height))));
   sets.forEach((nodes,i)=>nodes.forEach(n=>{n.style.minHeight=heights[i]+'px'}));
  };
  const rowGroups=[...groups.values()];
  equalize(rowGroups.map(nodes=>nodes.flatMap(row=>[...row.querySelectorAll('.aq-badge')])));
  equalize(rowGroups);
 }
}
let dailyAlignFrame=null;
function scheduleDailyAlignment(){
 if(dailyAlignFrame!==null)return;
 dailyAlignFrame=requestAnimationFrame(()=>{dailyAlignFrame=null;alignDailyForecastRows($('dashboard'))});
}
window.addEventListener('resize',scheduleDailyAlignment,{passive:true});
document.fonts?.ready.then(scheduleDailyAlignment);
// Temporary current-card comparison only. Never write these values to preferences.
let currentAirScale=null,currentAirSource=null,officialAirIssue=null,manualAirBusy=false,manualDailyBusy=false;
function resetCurrentAirComparison(){currentAirScale=null;currentAirSource=null}
function currentAirCard(p){
 const {choice,canToggle}=currentAirView(data.currentAir,prefs.airSource,currentAirSource,Date.now(),busy);
 const key=currentAirScale||prefs.airScale,scale=airScale(key),actual=choice?.kind==='official';
 const av=choice?.record.value,provider=actual?'에어코리아':choice?'Open-Meteo':'미제공';
 const scaleButtons='<span class="air-scale-switch" role="group" aria-label="대기질 임시 등급 전환">'+[['kr4','4단계'],['detail8','8단계']].map(([value,label])=>'<button type="button" data-current-air-scale="'+value+'" aria-pressed="'+(key===value)+'">'+label+'</button>').join('')+'</span>';
 const providerButton=canToggle?'<button type="button" class="tag air-source-switch" data-current-air-source aria-label="'+provider+' 표시 중, '+(actual?'Open-Meteo':'에어코리아')+'로 전환" title="다른 자료원으로 전환">'+provider+' <span aria-hidden="true">⇄</span></button>':'<span class="tag">'+provider+'</span>';
 const header='<h2><span class="air-heading">대기질'+scaleButtons+'</span>'+providerButton+'</h2>';
 function part(label,val,isSmall){let [i,word,cl]=level(val,isSmall,key);return '<div class="airpart"><div class="metric">'+label+'</div><div class="number '+cl+'">'+pmText(val)+' <span class="unit">㎍/㎥</span></div><div class="level '+cl+'">'+word+'</div><div class="bar '+cl+'" style="--steps:'+scale.labels.length+'">'+scale.labels.map((_,j)=>'<i class="'+(j===i?'active':'')+'"></i>').join('')+'</div></div>'}
 const observed=actual?av?.dataTime:av?.time,receipt=airReceiptStamp(choice?.record.fetchedAt),stampLabel=actual?'관측':'기준';
 const showTimes=choice?.stored||choice?.status.includes('현재값 아님')||choice?.status==='자료 시각 미확인';
 const issue=officialAirIssue&&(actual||prefs.airSource!=='model')?officialAirIssue:null;
 const retryRow=(issue||manualAirBusy)&&airSourceKeys(p,prefs.proxy).official?'<div class="air-retry-row"><small class="muted" role="status" data-status="'+(manualAirBusy?'loading':'error')+'">'+(manualAirBusy?'에어코리아 갱신 중…':actual?'조회 실패':'에어코리아 조회 실패')+'</small><button type="button" class="subtle air-retry-button" data-current-air-retry '+(busy||manualAirBusy||manualDailyBusy||updateLocked?'disabled':'')+'>↻ 에어코리아만 갱신</button></div>':'';
 const airStatus=choice&&(choice.stale||choice.reason||showTimes)?'<div class="air-freshness attention"><div>'+esc(choice.status)+(choice.stored&&!choice.status.includes('저장 자료')?' · 저장 자료':'')+(choice.reason?' · '+(actual?'공식 대체':'모델 대체'):'')+'</div>'+(showTimes?'<div class="air-freshness-times"><span>'+stampLabel+' '+esc(shortStamp(observed))+'</span><span>수신 '+esc(receipt?shortStamp(receipt):'시각 미확인')+'</span></div>':'')+'</div>':'';
 const summary=(showTimes?'자료 출처':(actual?'관측 ':'모델 추정 ')+shortStamp(observed))+' · '+scaleName(key)+(!choice?.stale&&!choice?.reason?' · 최신':'');
 const statusRows=[['수신 시각 (KST)',receipt||'미확인'],['자료 상태',choice?.status],['표시 기준',scaleName(key)],['대체 사유',choice?.reason],['에어코리아 조회 상태',issue],['재조회 안내',issue?'중계 서버의 실패 응답은 최대 1분간 남아 있을 수 있습니다.':null]];
 const body=av?'<div class="airgrid">'+part('미세먼지 PM10',actual?av.pm10Value:av.pm10,false)+part('초미세먼지 PM2.5',actual?av.pm25Value:av.pm2_5,true)+'</div>'+airStatus+retryRow+sourceInfo(summary,actual?[['측정소',p.station],['관측 시각',fullStamp(observed)],...statusRows]:[['자료 유형','CAMS 약 45km 모델 추정 (실측 아님)'],['기준 시각',fullStamp(observed)],...statusRows]):empty('대기질 데이터 없음')+retryRow+(prefs.airSource==='official'?source(!p.station?'에어코리아 · 측정소를 설정하세요.':!prefs.proxy?'공식 자료 · 중계 서버 설정 필요':'공식 자료 · 현재 데이터를 받지 못했습니다.'):'')+(issue?sourceInfo('에어코리아 조회 상태',[['조회 실패 사유',issue]]):'');
 return '<section class="card current-air-card" data-current-air-card>'+header+body+'</section>';
}
function handleCurrentAirClick(target){
 const button=target.closest?.('[data-current-air-scale],[data-current-air-source],[data-current-air-retry]');
 if(!button)return false;
 if(button.hasAttribute('data-current-air-retry')){if(!button.disabled)void manualRefreshOfficialAir();return true}
 const section=button.closest('[data-current-air-card]');if(!section)return false;
 const scale=button.dataset.currentAirScale;
 if(scale==='kr4'||scale==='detail8')currentAirScale=scale;
 else if(button.hasAttribute('data-current-air-source')){
  const {choice,canToggle}=currentAirView(data.currentAir,prefs.airSource,currentAirSource,Date.now(),busy);
  if(!canToggle)return true;
  currentAirSource=choice.kind==='official'?'model':'official';
 }else return true;
 const open=section.querySelector('.source-details')?.open,focused=document.activeElement===button;
 section.outerHTML=currentAirCard(selected());
 const next=$('dashboard').querySelector('[data-current-air-card]');
 if(open){const details=next.querySelector('.source-details');if(details)details.open=true}
 if(focused)next.querySelector(scale?'[data-current-air-scale="'+scale+'"]':'[data-current-air-source]')?.focus({preventScroll:true});
 return true;
}
// The two hourly cards remember their own view. The combined card is deliberately excluded.
let hourlyGraphModels={},hourlyGraphFrame=null;
function hourlyForecastCard(id,title,body,sourceMarkup,tag,rows,kind){
 const chartRows=kind==='daily'?dailyTimeline(rows):hourlyTimeline(rows,kind);
 hourlyGraphModels[id]={rows:chartRows,kind,selected:Math.max(0,chartRows.findIndex(r=>!r.past))};
 const available=hourlyGraphModels[id].rows.length>0,mode=available?hourlyView[id]:'card';
 const buttons='<span class="hourly-view-switch" role="group" aria-label="'+esc(title)+' 보기 방식">'+hourlyModes[id].map(([value,label])=>'<button type="button" data-hourly-mode="'+value+'" aria-pressed="'+(mode===value)+'"'+(!available&&value!=='card'?' disabled':'')+'>'+label+'</button>').join('')+'</span>';
 return '<section class="card wide hourly-forecast-card" data-hourly-card="'+id+'"><h2><span class="hourly-heading">'+title+buttons+'</span><span class="tag">'+esc(tag)+'</span></h2>'+
 '<div data-hourly-cards'+(mode==='card'||!available?'':' hidden')+'>'+body+'</div>'+
 '<div class="hourly-graph-host" data-hourly-graph'+(mode==='card'||!available?' hidden':'')+'></div>'+sourceMarkup+'</section>';
}
function drawHourlyGraphs(){
 for(const section of $('dashboard').querySelectorAll('[data-hourly-card]')){
  const id=section.dataset.hourlyCard,host=section.querySelector('[data-hourly-graph]'),model=hourlyGraphModels[id];
  if(!model||host.hidden)continue;
  const width=Math.floor(host.clientWidth);if(width<=0)continue;
  const mode=hourlyView[id],scale=airScale(),key=width+'|'+mode+'|'+prefs.airScale;
  if(host.dataset.renderKey===key)continue;
  const priorScroll=host.querySelector('.forecast-graph-scroll'),priorKey=host.dataset.renderKey?.split('|'),scrollLeft=priorKey?.[0]===String(width)&&priorKey?.[1]===mode?priorScroll?.scrollLeft:undefined;
  host.innerHTML=graphMarkup(model.rows,model.kind,width,mode,scale,model.selected);
  host.dataset.renderKey=key;
  const scroll=host.querySelector('.forecast-graph-scroll');if(scroll){const plot=scroll.querySelector('[data-hour-plot]'),first=model.rows.findIndex(r=>!r.past);alignGraphStart(scroll,plot,model.rows.length,first);if(scrollLeft!==undefined)scroll.scrollLeft=scrollLeft;}
 }
}
function scheduleHourlyGraphs(){
 if(hourlyGraphFrame!==null)return;
 hourlyGraphFrame=requestAnimationFrame(()=>{hourlyGraphFrame=null;drawHourlyGraphs()});
}
const historyCardWidths=new WeakMap();let historyAnchorFrame=null;
function scheduleHistoryAnchors(){
 if(historyAnchorFrame!==null)return;
 historyAnchorFrame=requestAnimationFrame(()=>{historyAnchorFrame=null;alignHistoryCards($('dashboard'),historyCardWidths)});
}
function refreshForecastLayout(){scheduleHistoryAnchors();scheduleHourlyGraphs();scheduleDailyAlignment()}
window.addEventListener('resize',refreshForecastLayout,{passive:true});
if(typeof ResizeObserver!=='undefined'){let lastWidth=-1;const observer=new ResizeObserver(entries=>{const width=Math.round(entries[0]?.contentRect.width??0);if(width!==lastWidth){lastWidth=width;refreshForecastLayout()}});observer.observe($('dashboard'))}

function setHourlyGraphIndex(section,index){
 const model=hourlyGraphModels[section.dataset.hourlyCard];if(!model?.rows[index])return;
 model.selected=index;
 section.querySelectorAll('[data-hour-plot]').forEach(plot=>{
  const x=graphPointX(index,Number(plot.dataset.plotLeft),Number(plot.dataset.plotWidth),model.rows.length,Number(plot.dataset.plotSplit),Number(plot.dataset.plotGap)),marker=plot.querySelector('[data-hour-marker]');
  marker?.setAttribute('x1',x);marker?.setAttribute('x2',x);
  plot.setAttribute('aria-valuenow',index);
  plot.setAttribute('aria-valuetext',model.kind==='daily'?model.rows[index].t.slice(0,10):model.rows[index].t.replace('T',' '));
 });
 const readout=section.querySelector('[data-graph-readout]');if(readout)readout.innerHTML=graphReadout(model.rows,index,model.kind,airScale());
}
function handleHourlyGraphClick(e){
 const button=e.target.closest?.('[data-hourly-mode]');
 if(button){
  const section=button.closest('[data-hourly-card]'),id=section?.dataset.hourlyCard,mode=button.dataset.hourlyMode;
  if(button.disabled||!hourlyModes[id]?.some(([key])=>key===mode))return true;
  hourlyView[id]=mode;write('hourlyView',hourlyView);
  section.querySelectorAll('[data-hourly-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.hourlyMode===mode)));
  section.querySelector('[data-hourly-cards]').hidden=mode!=='card';
  if(mode==='card')alignHistoryCards(section,historyCardWidths,true);
  const host=section.querySelector('[data-hourly-graph]');host.hidden=mode==='card';
  scheduleHourlyGraphs();return true;
 }
 const plot=e.target.closest?.('[data-hour-plot]');if(!plot)return false;
 const section=plot.closest('[data-hourly-card]'),model=hourlyGraphModels[section?.dataset.hourlyCard];if(!model)return false;
 const index=graphIndexAt(e.clientX,plot.getBoundingClientRect(),Number(plot.dataset.plotSize),Number(plot.dataset.plotLeft),Number(plot.dataset.plotWidth),model.rows.length,Number(plot.dataset.plotSplit),Number(plot.dataset.plotGap));
 if(section&&index!==null)setHourlyGraphIndex(section,index);
 return true;
}
function handleHourlyGraphKey(e){
 const plot=e.target.closest?.('[data-hour-plot]');if(!plot||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
 e.preventDefault();const section=plot.closest('[data-hourly-card]'),model=hourlyGraphModels[section?.dataset.hourlyCard];if(!model)return;
 const last=model.rows.length-1,index=e.key==='Home'?0:e.key==='End'?last:Math.max(0,Math.min(last,model.selected+(e.key==='ArrowLeft'?-1:1)));
 setHourlyGraphIndex(section,index);
 const scroll=plot.closest('.forecast-graph-scroll');if(scroll&&scroll.scrollWidth>scroll.clientWidth){
  const x=graphPointX(index,Number(plot.dataset.plotLeft),Number(plot.dataset.plotWidth),model.rows.length,Number(plot.dataset.plotSplit),Number(plot.dataset.plotGap));
  if(x<scroll.scrollLeft+16||x>scroll.scrollLeft+scroll.clientWidth-16)scroll.scrollLeft=x-scroll.clientWidth/2;
 }
}
function render(dailyOnly=false){
 const previousGraphModels=dailyOnly?{...hourlyGraphModels}:null;
 $('appVersion').textContent='AirCast · Ver '+VERSION;
 const p=selected();$('placeName').textContent=p.name;
 const w=data.weather?.current||{}, daily=data.weather?.daily||{}, hr=data.weather?.hourly||{};
 const obs=data.official?.weather, officialForecast=data.official?.forecast||{};
 const localHour=new Date(Date.now()+((data.weather?.utc_offset_seconds??data.air?.utc_offset_seconds??32400)*1000)).toISOString().slice(0,13)+':00',todayLocal=localHour.slice(0,10);
 const nowK=new Date(Date.now()+9*3600000).toISOString().slice(0,13)+':00';
 const aheadAll=Object.entries(officialForecast).filter(([t,f])=>t>=nowK&&n(f.TMP)!==null).sort(([a],[b])=>a.localeCompare(b));
 const kcode=f=>n(f?.PTY)>0?([2,3,6,7].includes(n(f.PTY))?71:61):n(f?.SKY)===1?0:n(f?.SKY)===3?2:n(f?.SKY)===4?3:null;
 const hist=data.history||{},officialWeatherHist=historyWeather(hist.asos===asosStation(p)?hist.hourly:[]),officialWeatherDailyHist=historyWeatherDays(hist.asos===asosStation(p)?hist.daily:[],officialWeatherHist),officialAirHist=historyAir(hist.station===p.station?hist.air:[]),officialAirDailyHist=historyAirDays(officialAirHist);
 const modelHours=new Map((hr.time||[]).map((t,i)=>[t,{temp:hr.temperature_2m?.[i],code:hr.weather_code?.[i],pop:hr.precipitation_probability?.[i],provider:'Open-Meteo'}]).filter(([,r])=>n(r.temp)!==null));
 const modelDays=new Map((daily.time||[]).map((d,i)=>[d,{min:daily.temperature_2m_min?.[i],max:daily.temperature_2m_max?.[i],code:daily.weather_code?.[i],provider:'Open-Meteo'}]).filter(([,r])=>n(r.min)!==null||n(r.max)!==null));
 const pastWeather=historicalRows(localHour,prefs.pastHours,officialWeatherHist,modelHours,prefs.weatherSource!=='official');
 const pastWeatherDays=historicalRows(todayLocal,prefs.pastDays,officialWeatherDailyHist,modelDays,prefs.weekSource!=='official',true);
 const historyNote=rows=>{const h=rows.filter(r=>r.past),sources=[...new Set(h.filter(r=>r.provider).map(r=>r.provider==='Open-Meteo'?'Open-Meteo (과거 모델)':r.provider+' (관측)'))];if(h.some(r=>!r.provider))sources.push('일부 미제공');return sources.join(' / ')||'미제공'};
 const histSource=(rows)=>rows.some(r=>r.past)?['이전 자료',historyNote(rows)]:[null,null];
 const byDay={};
 for(const [t,f] of Object.entries(officialForecast).sort(([a],[b])=>a.localeCompare(b))){
   if(t.slice(0,10)<nowK.slice(0,10))continue;
   const day=(byDay[t.slice(0,10)]??={min:null,max:null,temp:[],code:null});
   if(n(f.TMN)!==null&&n(f.TMN)>-80)day.min=n(f.TMN);
   if(n(f.TMX)!==null&&n(f.TMX)>-80)day.max=n(f.TMX);
   if(n(f.TMP)!==null)day.temp.push(n(f.TMP));
   if(t.slice(11,13)==='12')day.code=kcode(f);
   if(day.code===null)day.code=kcode(f);
 }
 const ext=data.official?.todayExtremes;
 if(ext?.date===nowK.slice(0,10)){const day=(byDay[ext.date]??={min:null,max:null,temp:[],code:null});if(day.min===null&&n(ext.min)!==null)day.min=n(ext.min);if(day.max===null&&n(ext.max)!==null)day.max=n(ext.max)}
 const kDays=Object.entries(byDay).sort(([a],[b])=>a.localeCompare(b)).filter(([d,f])=>f.temp.length||f.min!==null||f.max!==null).map(([d,f])=>[d,f.min,f.max,f.code]);
 const kNow=prefs.weatherSource!=='model'&&n(obs?.T1H)!==null;
 const modelNow=prefs.weatherSource!=='official'&&!kNow&&n(w.temperature_2m)!==null;
 const currentTemp=kNow?n(obs.T1H):w.temperature_2m;
 const [icon,desc]=wx(kNow?(n(obs.PTY)>0?kcode(obs):kcode(aheadAll[0]?.[1])):w.weather_code);
 const officialMissing=source(!prefs.proxy?'공식 자료 · 중계 서버 설정 필요':'공식 자료 · 현재 데이터를 받지 못했습니다.');
 const kToday=kDays.find(([d])=>d===nowK.slice(0,10));
 const extremeNotes=ext?.date===nowK.slice(0,10)?[...new Set([ext.minTime,ext.maxTime].filter(t=>t&&t!==data.official?.forecastTime))]:[];

 const modelDayIndex=(daily.time||[]).indexOf(kNow?nowK.slice(0,10):String(w.time||'').slice(0,10));
 const modelMin=n(daily.temperature_2m_min?.[modelDayIndex]),modelMax=n(daily.temperature_2m_max?.[modelDayIndex]);
 const kMin=n(kToday?.[1]),kMax=n(kToday?.[2]);
 const fallbackMin=kNow&&prefs.weatherSource==='auto'&&kMin===null&&modelMin!==null,fallbackMax=kNow&&prefs.weatherSource==='auto'&&kMax===null&&modelMax!==null;
 const currentMin=kNow?(fallbackMin?modelMin:kMin):modelMin,currentMax=kNow?(fallbackMax?modelMax:kMax):modelMax;
 const fallbackLabel=fallbackMin||fallbackMax?(fallbackMin&&fallbackMax?'최저/최고':fallbackMin?'최저':'최고'):'';
 const weatherSourceInfo=kNow?sourceInfo('실황 '+shortStamp(data.official?.weatherTime)+(fallbackLabel?' · '+fallbackLabel+' 모델 보완':currentMin===null||currentMax===null?' · 최저/최고 일부 미제공':''),[
  ['초단기실황',fullStamp(data.official?.weatherTime)],['하늘상태 단기예보',fullStamp(data.official?.forecastTime)],
  ['최저/최고',extremeNotes.length?'단기예보 보완 '+extremeNotes.map(fullStamp).join(' / '):'단기예보'],
  ['모델 보완',fallbackLabel?fallbackLabel+' · Open-Meteo':null],
  ['미제공',currentMin===null||currentMax===null?'오늘 최저/최고 일부':null]
 ]):sourceInfo('모델 '+shortStamp(w.time),[['자료 유형','모델 예측'],['기준 시각',fullStamp(w.time)],['공식 자료',prefs.weatherSource==='auto'?'기상청 미연동/미제공':null]]);

 let content={};
 content.weather=card('현재 날씨',(kNow||modelNow)?'<div class="heroTop"><div><div class="temp">'+fmt(currentTemp)+'°</div><div class="desc">'+esc(desc)+(kNow?'':' · 체감 '+fmt(w.apparent_temperature)+'°')+'</div></div><div class="weatherIcon">'+icon+'</div></div><div class="facts">'+fact('최저 / 최고',fmt(currentMin)+'° / '+fmt(currentMax)+'°')+fact('습도',fmt(kNow?obs.REH:w.relative_humidity_2m)+'%')+fact('풍속',fmt(kNow?obs.WSD:w.wind_speed_10m,1)+' m/s')+'</div>'+weatherSourceInfo:empty('날씨 정보를 불러오지 못했어요.')+(prefs.weatherSource==='official'?officialMissing:''),kNow?'기상청':modelNow?'Open-Meteo':'미제공','hero');
 content.air=currentAirCard(p);
 let start=hr.time?.findIndex(x=>x>=localHour)??0;if(start<0)start=0;
 const ahead=aheadAll.slice(0,24);
 const useKHours=prefs.weatherSource!=='model'&&ahead.length>0;
 const futureWeatherRows=(useKHours?ahead.map(([t,f])=>({t,temp:f.TMP,code:kcode(f),pop:f.POP})):prefs.weatherSource!=='official'?(hr.time||[]).slice(start,start+24).map((t,j)=>({t,temp:hr.temperature_2m?.[start+j],code:hr.weather_code?.[start+j],pop:hr.precipitation_probability?.[start+j]})):[]).map(r=>{const [icon,state]=wx(r.code);return {...r,icon,state}});
 const weatherRows=[...pastWeather.map(r=>{const [icon,state]=wx(r.code);return {...r,icon,state,pop:null}}),...futureWeatherRows];
 const weatherCards=weatherRows.length?'<div class="hourly">'+weatherRows.map((r,i)=>hourHead(r.t,weatherRows[i-1]?.t,!r.past&&!!weatherRows[i-1]?.past,r.past?r.provider:'',!!r.past,todayLocal)+'<div class="wx">'+r.icon+'</div><strong>'+fmt(r.temp)+'°</strong>'+(r.past?'<small class="past-pop-placeholder"></small>':'<small>☂ '+fmt(r.pop)+'%</small>')+'</div>').join('')+'</div>':empty('시간별 예보 없음')+(prefs.weatherSource==='official'?officialMissing:'');
 const hourlyWeatherSource=weatherRows.length?useKHours?sourceInfo('단기예보 '+shortStamp(data.official?.forecastTime),[['발표 시각',fullStamp(data.official?.forecastTime)],histSource(weatherRows)]):sourceInfo('시간별 모델 예보',[['자료 유형','모델 예측'],['공식 자료',prefs.weatherSource==='auto'?'기상청 미연동/미제공':null],histSource(weatherRows)]):'';
 content.hourly=hourlyForecastCard('hourly','시간별 날씨',weatherCards,hourlyWeatherSource,useKHours||prefs.weatherSource==='official'?'기상청':'Open-Meteo',weatherRows,'weather');
 // Model forecasts are not measurements. Use the model's local time offset.

 const aq=data.air?.hourly||{};
 const airRows=(aq.time||[]).map((t,i)=>({t,a:pollutant(aq.pm10?.[i]),b:pollutant(aq.pm2_5?.[i])})).filter(r=>typeof r.t==='string'&&r.t.length>=16);
 const modelAirHours=new Map(airRows.filter(r=>r.a!==null||r.b!==null).map(r=>[r.t,{...r,provider:'Open-Meteo'}]));
 const pastAir=historicalRows(localHour,prefs.pastHours,officialAirHist,modelAirHours,prefs.airSource!=='official');
 const futureAir=airRows.filter(r=>r.t>=localHour).slice(0,24);
 const airHours=[...pastAir,...futureAir];
 const aqDays=airDailyRows(airRows,localHour.slice(0,10)),modelAirDays=new Map(aqDays.map(d=>[d.d,d]));
 const region=regionFor(p),dailySnapshot=readDailyOfficial(data,dailyOfficialKey(prefs.proxy,region),region),officialAirDays=dailySnapshot.days;
 const officialDates=prefs.airForecastSource==='model'?[]:Object.keys(officialAirDays).filter(d=>d>=localHour.slice(0,10));
 const modelDates=prefs.airForecastSource==='official'?[]:aqDays.map(d=>d.d);
 const futureDates=[...new Set([...officialDates,...modelDates])].sort().slice(0,5);
 const histModelAirDays=new Map(airDailyRows(airRows.filter(r=>r.t<todayLocal+'T00:00'), '0000-00-00',30).filter(r=>r.a!==null||r.b!==null).map(r=>[r.d,{...r,provider:'Open-Meteo'}]));
 const pastAirDays=historicalRows(todayLocal,prefs.pastDays,officialAirDailyHist,histModelAirDays,prefs.airForecastSource!=='official',true);
 const shownDates=[...pastAirDays.map(r=>r.d),...futureDates];
 const pastAirByDate=new Map(pastAirDays.map(r=>[r.d,r]));
 const pastWeatherByDate=new Map(pastWeatherDays.map(r=>[r.d,r]));
 const officialRank=['좋음','보통','나쁨','매우나쁨'],officialClass=['good','fair','bad','very'];
 const officialIndex=g=>officialRank.indexOf(String(g||'').replace(/\s/g,''));
 const officialGrade=g=>{const i=officialIndex(g);return i<0?'<span class="aq-badge">미제공</span>':'<span class="aq-badge '+officialClass[i]+'">'+(i===3?'매우 나쁨':officialRank[i])+'</span>'};
 const modelGrade=(value,small)=>{const [,label,cls]=level(value,small);return '<span class="aq-badge '+cls+'">'+esc(label)+'</span>'};
 const hasOfficialGrade=o=>!!o&&(officialIndex(o.PM10?.grade)>=0||officialIndex(o.PM25?.grade)>=0);
 const airNoteRows=[histSource(pastAir),['예보 자료 유형','CAMS 모델 예측 (실측 아님)'],['표시 기준',scaleName()+' · 두 오염물질 중 높은 등급'],['농도 단위','㎍/㎥']];
 const emptyForecast=empty('미세먼지 예보 자료 없음');

 const weatherAt=t=>{if(t<localHour)return pastWeather.find(r=>r.t===t)||null;const f=officialForecast[t];if(prefs.weatherSource!=='model'&&n(f?.TMP)!==null)return {temp:f.TMP,code:kcode(f),pop:f.POP,provider:'기상청'};return prefs.weatherSource==='official'?null:modelHours.get(t)||null};

 const officialDays=new Map(kDays.map(([d,min,max,code])=>[d,{min,max,code,provider:'기상청'}]));
 const weatherDay=d=>d<todayLocal?pastWeatherByDate.get(d):prefs.weekSource!=='model'&&officialDays.has(d)?officialDays.get(d):prefs.weekSource==='official'?null:modelDays.get(d)||null;
 const providers=items=>[...new Set(items.map(f=>f?.provider).filter(Boolean))];
 const hourProviders=providers(airHours.map(r=>weatherAt(r.t))),dayProviders=providers(shownDates.map(weatherDay));
 const providerLabel=f=>f?.provider==='기상청'?'공식':f?.provider==='Open-Meteo'?'모델':'미제공';
 const providerText=list=>list.length?list.join(' / '):'미제공';
 const hourlyAirMarkup=combined=>'<div class="hourly aq-hourly">'+airHours.map((r,i)=>{const f=combined?weatherAt(r.t):null;return hourHead(r.t,airHours[i-1]?.t,!r.past&&!!airHours[i-1]?.past,r.past?r.provider:'',!!r.past,todayLocal)+(combined?'<div class="wx">'+wx(f?.code)[0]+'</div><strong>'+fmt(f?.temp)+'°</strong>'+(r.past?'<small class="past-pop-placeholder"></small>':'<small>☂ '+fmt(f?.pop)+'%</small>')+((hourProviders.length>1||!f)?'<small class="aq-provider">'+providerLabel(f)+'</small>':''):'')+airBadge(r.a,r.b)+airValues(r.a,r.b)+'</div>'}).join('')+'</div>';
 const dailyPeriods=d=>['아침','점심','저녁'].map((label,i)=>({label,a:d?.periods?.[i]?.a,b:d?.periods?.[i]?.b}));
 const periodsMarkup=d=>'<div class="aq-periods" data-daily-row="summary-periods">'+dailyPeriods(d).map(s=>'<div><small>'+s.label+'</small>'+airBadge(s.a,s.b)+(showPartialPeriods&&!airGrade(s.a,s.b).partial?'<small class="aq-partial" aria-hidden="true">&nbsp;</small>':'')+'</div>').join('')+'</div>';
 const officialOnly=prefs.airForecastSource==='official',modelOnly=prefs.airForecastSource==='model',detailScale=prefs.airScale==='detail8';
 const officialOnly8=officialOnly&&detailScale,auto8=!officialOnly&&!modelOnly&&detailScale;
 // The official forecast provides grade categories, not concentration. Never infer an 8-level grade from them.
 const dayForecast=date=>{
  if(pastAirByDate.has(date)){const h=pastAirByDate.get(date);return {o:null,d:h,primary:'history',available:!!h.provider}}
  const o=modelOnly?null:officialAirDays[date],d=officialOnly?null:modelAirDays.get(date);
  const primary=officialOnly?'official':modelOnly||auto8?'model':hasOfficialGrade(o)?'official':'model';
  const available=primary==='official'?hasOfficialGrade(o):!!d&&(pollutant(d.a)!==null||pollutant(d.b)!==null);
  return {o,d,primary,available};
 };
 const forecastDays=new Map(shownDates.map(date=>[date,dayForecast(date)]));
 const primarySources=[...new Set([...forecastDays.values()].filter(r=>r.available&&r.primary!=='history').map(r=>r.primary))];
 const showDailySourceLabel=prefs.pastDays>0||dailyStoredIssues(officialAirDays).length>0||primarySources.length>1||[...forecastDays.values()].some(r=>!r.available);
 const showDailyWeatherProvider=dayProviders.length>1||shownDates.some(date=>!weatherDay(date));
 const showPartialPeriods=[...forecastDays.values()].some(({d})=>dailyPeriods(d).some(s=>airGrade(s.a,s.b).partial));
 const hasOfficial=!modelOnly&&shownDates.some(date=>hasOfficialGrade(officialAirDays[date]));
 const hasModel=!officialOnly&&shownDates.some(date=>modelAirDays.has(date));
 const pairGrades=(g10,g25)=>'<div class="daily-grade-grid" data-daily-row="primary-grade"><div><span class="daily-pollutant">PM10</span>'+g10+'</div><div><span class="daily-pollutant">PM2.5</span>'+g25+'</div></div>';
 const dailyCardKey=combined=>combined?'combinedDaily':'airDaily';
 const dailyButtonText=expanded=>expanded?'간단히 보기 ▴':'자세히 보기 ▾';
 const dailyAirMarkup=combined=>'<div class="aq-days compact-days" aria-label="날짜별 미세먼지 예보">'+shownDates.map(date=>{
  const f=combined?weatherDay(date):null,{o,d,primary,available}=forecastDays.get(date);
  const grade10=primary==='official'?officialGrade(o?.PM10?.grade):modelGrade(d?.a,false);
  const grade25=primary==='official'?officialGrade(o?.PM25?.grade):modelGrade(d?.b,true);
  const primaryLabel=primary==='history'?(d?.provider==='에어코리아'?'실측':d?.provider==='Open-Meteo'?'모델':'미제공'):primary==='official'?(Object.values(o||{}).some(r=>r.stored)?'공식 · 저장':'공식'):'모델';
  return '<article class="aq-day compact-day date-color-'+hourPalette(date+'T00:00',todayLocal)+(date<todayLocal?' history-past':'')+(date===todayLocal&&prefs.pastDays?' history-start':'')+'"><div class="aq-day-top" data-daily-row="date"><strong>'+esc(dateLabel(date))+'</strong></div>'+
  (combined?'<div class="aq-day-weather" data-daily-row="weather"><span class="wx">'+wx(f?.code)[0]+'</span><div><b>'+fmt(f?.min)+'° / '+fmt(f?.max)+'°</b>'+(showDailyWeatherProvider?'<small>'+providerLabel(f)+'</small>':'')+'</div></div>':'')+
  pairGrades(grade10,grade25)+
  (showDailySourceLabel?'<span class="daily-source-label" data-daily-row="primary-source">'+(available?primaryLabel:primaryLabel==='미제공'?'미제공':primaryLabel+' 미제공')+'</span>':'')+
  (!officialOnly?periodsMarkup(d):'')+
  '<div id="'+dailyCardKey(combined)+'-detail-'+esc(date)+'" class="daily-inline-detail"'+(dailyExpansion[dailyCardKey(combined)]?'':' hidden')+'>'+detailMarkup(date,combined)+'</div></article>';
 }).join('')+'</div>';
 const detailModelPair=(a,b)=>'<div class="detail-grade-grid"><div><span>PM10</span>'+modelGrade(a,false)+'<small>'+esc(pmText(a))+' ㎍/㎥</small></div><div><span>PM2.5</span>'+modelGrade(b,true)+'<small>'+esc(pmText(b))+' ㎍/㎥</small></div></div>';
 const detailOfficialPair=o=>'<div class="detail-grade-grid"><div><span>PM10</span>'+officialGrade(o?.PM10?.grade)+'</div><div><span>PM2.5</span>'+officialGrade(o?.PM25?.grade)+'</div></div>';
 const detailMarkup=(date,combined)=>{
  const {o,d,primary}=forecastDays.get(date);
  const section=(title,scale,body,cls)=>'<section class="day-detail-section '+cls+'"><h3 class="day-detail-heading" data-daily-row="'+cls+'-heading"><span>'+esc(title)+'</span><small>'+esc(scale)+'</small></h3>'+body+'</section>';
  const slot=(key,body)=>'<div class="day-detail-slot" data-daily-row="'+key+'">'+body+'</div>';
  const officialBlock=()=>section('공식 일평균','4단계',slot('official-average',hasOfficialGrade(o)?detailOfficialPair(o):empty('미제공')),'official-detail');
  const periodBlock=d=>'<div class="day-detail-periods"><h4 class="day-detail-period-heading" data-daily-row="period-heading">시간대별 모델</h4>'+dailyPeriods(d).map((s,i)=>'<div class="day-detail-period-row" data-daily-row="period-'+i+'"><h5><span>'+esc(s.label)+'</span><small>'+['06–11시','12–17시','18–23시'][i]+'</small></h5>'+((pollutant(s.a)!==null||pollutant(s.b)!==null)?detailModelPair(s.a,s.b):empty('미제공'))+'</div>').join('')+'</div>';
  const modelBlock=()=>section('모델 일평균',detailScale?'8단계':'4단계',slot('model-average',d&&(pollutant(d.a)!==null||pollutant(d.b)!==null)?detailModelPair(d.a,d.b):empty('미제공'))+periodBlock(d),'model-detail');
  if(primary==='history')return section('일평균',d?.provider||'미제공',slot('model-average',d?.provider?detailModelPair(d.a,d.b):empty('미제공')),'model-detail');
  return (!modelOnly?officialBlock():'')+(!officialOnly?modelBlock():'');
 };
 const dailyForecastCard=(combined,body)=>{
  const key=dailyCardKey(combined),expanded=dailyExpansion[key],title=combined?'일별 종합 예보':'일별 미세먼지';
  const controls=shownDates.map(date=>key+'-detail-'+date).join(' ');
  return '<section class="card wide daily-forecast-card" data-daily-card="'+key+'"><h2><span>'+title+'</span><button type="button" class="daily-expand-button" data-daily-toggle="'+key+'" aria-expanded="'+expanded+'"'+(controls?' aria-controls="'+esc(controls)+'"':' disabled')+'>'+dailyButtonText(expanded)+'</button></h2>'+body+'</section>';
 };
 const storedIssues=modelOnly?[]:dailyStoredIssues(officialAirDays);
 const dailyStatus=(storedIssues.length?'<div class="daily-cache-status attention">공식 저장 자료 · '+storedIssues.map(shortStamp).map(esc).join(' / ')+' 발표</div>':'')+
  (!modelOnly&&dailySnapshot.key&&(dailySnapshot.reason||manualDailyBusy)?'<div class="air-retry-row"><small class="muted" role="status" data-status="'+(manualDailyBusy?'loading':'error')+'">'+esc(manualDailyBusy?'공식 일별 예보 갱신 중…':dailySnapshot.reason)+'</small><button type="button" class="subtle air-retry-button" data-daily-official-retry '+(busy||manualAirBusy||manualDailyBusy||updateLocked?'disabled':'')+'>↻ 에어코리아만 갱신</button></div>':'');
 const dailyNotice=officialOnly8?'<p class="daily-notice">에어코리아 공식 일별 예보는 4단계만 제공됩니다.</p>':'';
 // Group identical issue times instead of repeating source metadata within each date card.
 const groupedDates=(dates,keyFor)=>{
  const groups=new Map();
  for(const date of dates){const key=keyFor(date);if(!key)continue;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(date.slice(5).replace('-','/'))}
  return [...groups].map(([value,dates])=>[dates.join(' · '),value]);
 };
 const officialIssueRows=()=>groupedDates(shownDates,date=>{
  const o=modelOnly?null:officialAirDays[date];if(!hasOfficialGrade(o))return null;
  const a=fullStamp(o.PM10?.issued),b=fullStamp(o.PM25?.issued);
  return a===b?a+(Object.values(o).some(r=>r.stored)?' (저장)':''):'PM10 '+a+(o.PM10?.stored?' (저장)':'')+' / PM2.5 '+b+(o.PM25?.stored?' (저장)':'');
 }).map(([dates,issued])=>[dates+' 공식 발표',issued]);
 const dailyWeatherRows=()=>{
  const groups=groupedDates(shownDates,date=>weatherDay(date)?.provider||'미제공');
  return [
   ['날씨',providerText(dayProviders)],...(groups.length>1?groups.map(([dates,provider])=>[dates+' 날씨',provider]):[]),
   ['기상청 발표',dayProviders.includes('기상청')?fullStamp(data.official?.forecastTime):null],
   ['Open-Meteo 날씨 발표',dayProviders.includes('Open-Meteo')?'API 미제공':null]
  ];
 };
 const dailySources=combined=>{
  const dailyScale=officialOnly?'국내 4단계':scaleName();
  const mainSource=officialOnly?'에어코리아':modelOnly||auto8?'Open-Meteo':primarySources.filter(s=>s!=='history').length===1?(primarySources.find(s=>s!=='history')==='official'?'에어코리아':'Open-Meteo'):primarySources.length>1?'에어코리아 / Open-Meteo':'미제공';
  return sourceInfo('일평균: '+mainSource+' · '+dailyScale+(!officialOnly?' / 시간대: 모델':''),[
   ...(combined?dailyWeatherRows():[]),
   ['일평균 기준',dailyScale],histSource(pastAirDays),
   ['공식 예보',!modelOnly?'에어코리아 · 4단계 일평균 등급 (농도·시간별 미제공)':null],
   ['공식 예보 지역',hasOfficial?region:null],...officialIssueRows(),
   ['모델 예보',!officialOnly?'Open-Meteo · CAMS 모델 예측 (실측 아님)':null],
   ['모델 발표 시각',hasModel?'API 미제공':null],['농도 단위',hasModel?'㎍/㎥':null],
   ['시간대 평균',!officialOnly?'아침 06–11시 / 점심 12–17시 / 저녁 18–23시':null],
   ['8단계 안내',auto8?'일평균은 모델 8단계 사용, 공식 4단계는 자세히 보기에서 확인':officialOnly8?'공식 일별 예보는 4단계만 가능':null]
  ]);
 };
 const dailyMissing=empty(prefs.airForecastSource==='official'&&!region?'설정에서 에어코리아 예보 지역을 선택하세요.':'일별 미세먼지 예보 미제공');
 content.airHourly=hourlyForecastCard('airHourly','시간별 미세먼지',airHours.length?hourlyAirMarkup(false):emptyForecast,airHours.length?sourceInfo('모델 예보 · '+scaleName(),airNoteRows):'','Open-Meteo',airHours,'air');
 content.airDaily=dailyForecastCard(false,dailyNotice+(shownDates.length?dailyAirMarkup(false)+dailySources(false):dailyMissing)+dailyStatus);
 const combinedHourSource=providerText(hourProviders)+' | '+(futureAir.some(r=>r.a!==null||r.b!==null)?'Open-Meteo':'미제공');
 content.combinedHourly=card('시간별 종합 예보',airHours.length?hourlyAirMarkup(true)+sourceInfo(combinedHourSource,[['날씨 출처',providerText(hourProviders)],['대기질 출처',futureAir.some(r=>r.a!==null||r.b!==null)?'Open-Meteo':'미제공'],['기상청 발표',hourProviders.includes('기상청')?fullStamp(data.official?.forecastTime):null],...airNoteRows]):emptyForecast,combinedHourSource,'wide combined-hour-card');
 content.combinedDaily=dailyForecastCard(true,dailyNotice+(shownDates.length?dailyAirMarkup(true)+dailySources(true):dailyMissing)+dailyStatus);
 const pitems=[['oak','🌳','참나무'],['pine','🌲','소나무'],['weeds','🌿','잡초류']];
 content.pollen=card('꽃가루 위험지수','<div class="pollengrid">'+pitems.map(([id,emoji,label])=>{const row=data.official?.pollen?.[id];let x=n(row?.today);let valid=pollenInSeason(id)&&x!==null&&x>=0&&x<=3;return '<div class="pollen"><span class="plant">'+emoji+'</span><strong>'+label+'</strong><small class="'+(valid?['good','fair','bad','very'][x]:'')+'">'+(pollenInSeason(id)?valid?['낮음','보통','높음','매우 높음'][x]:'정보 없음':'비시즌')+'</small>'+(valid?'<small>내일 '+(['낮음','보통','높음','매우 높음'][n(row.tomorrow)]||'–')+'</small>':'')+'</div>'}).join('')+'</div>'+sourceInfo('위험지수 예보'+(!prefs.proxy?' · 연동 필요':!p.area?' · 지역 설정 필요':''),[['자료 유형','꽃가루 위험지수 예보'],['연동 상태',!prefs.proxy?'중계 서버 설정 필요':!p.area?'지역코드 설정 필요':null]]),'기상청');
 const useKDays=prefs.weekSource!=='model'&&kDays.length>0;
 const weekMarkup=rows=>'<div class="hourly weather-days">'+rows.map(([d,min,max,code])=>'<div class="hour date-color-'+hourPalette(d+'T00:00',todayLocal)+(d<todayLocal?' history-past':'')+(d===todayLocal&&prefs.pastDays?' history-start':'')+'"><span class="hour-date">'+esc(dateLabel(d))+'</span><div class="wx">'+wx(code)[0]+'</div><strong class="daily-high">'+fmt(max)+'°</strong><small class="daily-low">'+fmt(min)+'°</small></div>').join('')+'</div>';
 const weekRows=useKDays?kDays:prefs.weekSource!=='official'&&daily.time?.length?daily.time.map((d,i)=>[d,daily.temperature_2m_min?.[i],daily.temperature_2m_max?.[i],daily.weather_code?.[i]]).filter(([d])=>d>=todayLocal).slice(0,7):[];
 const weekProvider=useKDays||prefs.weekSource==='official'?'기상청':'Open-Meteo';
 const dayPops=new Map();
 const addDayPop=(t,value)=>{const d=t?.slice(0,10);if(!d)return;if(!dayPops.has(d))dayPops.set(d,[]);dayPops.get(d).push(value)};
 if(useKDays){for(const [t,f] of Object.entries(officialForecast))addDayPop(t,f.POP)}
 else if(prefs.weekSource!=='official'){(hr.time||[]).forEach((t,i)=>addDayPop(t,hr.precipitation_probability?.[i]))}
 const weekGraphRows=[...pastWeatherDays.map(r=>{const [icon,state]=wx(r.code);return {...r,icon,state,pop:null}}),...weekRows.map(([d,min,max,code])=>{const [icon,state]=wx(code);return {d,min,max,icon,state,pop:maxProbability(dayPops.get(d))}})];
 const weekSource=useKDays?sourceInfo('단기예보 '+shortStamp(data.official?.forecastTime),[['발표 시각',fullStamp(data.official?.forecastTime)],['최고/최저','미제공 시 –'],['강수 확률','해당 날짜 제공 시간별 예보 중 최대'],histSource(pastWeatherDays)]):weekRows.length?sourceInfo('일별 모델 예보',[['기간','최대 7일'],['자료 유형','모델 예측'],['강수 확률','해당 날짜 제공 시간별 예보 중 최대'],histSource(pastWeatherDays)]):prefs.weekSource==='official'?officialMissing:'';
 content.week=hourlyForecastCard('week','일별 날씨',weekGraphRows.length?weekMarkup([...pastWeatherDays.map(r=>[r.d,r.min,r.max,r.code]),...weekRows]):empty('일별 예보 없음'),weekSource,weekProvider,weekGraphRows,'daily');
 const sun=selectSun(p,data.official?.sun,data.weather);
 content.sun=card('일출 · 일몰',sun?'<div class="facts" style="grid-template-columns:1fr 1fr;margin:0;border:0;padding:0">'+fact('🌅 일출',esc(sun.sunrise))+fact('🌇 일몰',esc(sun.sunset))+'</div>'+sourceInfo('기준 날짜 '+sun.date,[['출처',sun.provider],['자료 유형','위치별 출몰시각 계산값'],['기준 지역',sun.location||null]]):empty('일출·일몰 정보 없음'),sun?.provider||'미제공');
 if(dailyOnly){
  hourlyGraphModels=previousGraphModels;
  for(const key of ['airDaily','combinedDaily']){
   const old=$('dashboard').querySelector('[data-daily-card="'+key+'"]');if(!old)continue;
   const scroll=old.querySelector('.aq-days'),left=scroll?.scrollLeft,dates=Array.from(old.querySelectorAll('.aq-day-top')).map(el=>el.textContent).join('|'),open=old.querySelector('.source-details')?.open;
   old.outerHTML=content[key];
   const next=$('dashboard').querySelector('[data-daily-card="'+key+'"]'),nextScroll=next.querySelector('.aq-days');
   alignHistoryCards(next,historyCardWidths,true);
   if(nextScroll&&left!=null&&dates===Array.from(next.querySelectorAll('.aq-day-top')).map(el=>el.textContent).join('|'))nextScroll.scrollLeft=left;
   if(open&&next.querySelector('.source-details'))next.querySelector('.source-details').open=true;
  }
  scheduleDailyAlignment();updateDashboardStatus();return;
 }
 $('dashboard').innerHTML=prefs.order.filter(id=>prefs.enabled.includes(id)&&content[id]&&!(id==='pollen'&&prefs.hidePollen&&!pitems.some(([id])=>pollenInSeason(id)))).map(id=>content[id]).join('')||card('표시할 정보 없음',empty('설정에서 원하는 항목을 켜 주세요.'));
 alignHistoryCards($('dashboard'),historyCardWidths,true);scheduleHistoryAnchors();
 scheduleDailyAlignment();
 scheduleHourlyGraphs();
 $('dashboard').onkeydown=handleHourlyGraphKey;
 $('dashboard').onclick=e=>{
  if(handleHourlyGraphClick(e))return;
  if(handleCurrentAirClick(e.target))return;
  const retry=e.target.closest?.('[data-daily-official-retry]');if(retry){if(!retry.disabled)void manualRefreshDailyOfficial();return;}
  const b=e.target.closest?.('[data-daily-toggle]');if(!b||b.disabled)return;
  const key=b.dataset.dailyToggle;if(!['airDaily','combinedDaily'].includes(key))return;
  const section=b.closest('[data-daily-card]');if(!section)return;
  const expanded=!dailyExpansion[key];dailyExpansion[key]=expanded;write('dailyExpansion',dailyExpansion);
  b.setAttribute('aria-expanded',String(expanded));b.textContent=dailyButtonText(expanded);
  section.querySelectorAll('.daily-inline-detail').forEach(el=>{el.hidden=!expanded});
  scheduleDailyAlignment();
 };
 updateDashboardStatus();
}
function updateDashboardStatus(){
 const last=data.savedAt?new Date(data.savedAt).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'}):'';
 setMapMessage($('status'),busy?'갱신 중…':errors.length?(data.savedAt?'일부 실패 · 저장 자료 '+last:'연결 실패 · 다시 시도해 주세요'):last?'갱신 '+last:'데이터 없음',busy?'loading':errors.length?'error':'normal');
 if(data.cached&&!busy)setMapMessage($('status'),data.savedAt?'일부 자료 갱신 실패 · 카드별 자료 상태 확인':'연결 실패 · 다시 시도해 주세요','error');
 $('refresh').disabled=busy||manualAirBusy||manualDailyBusy;
}
async function json(url,timeout=12000){const r=await fetch(url,{signal:AbortSignal.timeout(timeout)});if(!r.ok)throw Error('HTTP '+r.status);let x=await r.json();if(x.error)throw Error(x.reason||x.error);return x}
function redrawCurrentAirCard(){
 const section=$('dashboard').querySelector('[data-current-air-card]');if(!section)return;
 const open=section.querySelector('.source-details')?.open;
 section.outerHTML=currentAirCard(selected());
 if(open){const details=$('dashboard').querySelector('[data-current-air-card] .source-details');if(details)details.open=true}
}
async function manualRefreshOfficialAir(){
 if(busy||manualAirBusy||manualDailyBusy||updateLocked||!officialAirIssue)return;
 const p=selected(),key=airSourceKeys(p,prefs.proxy).official,id=ticket;
 if(!key)return;
 const cacheKey='cache:'+p.id,stillCurrent=()=>id===ticket&&selected().id===p.id&&airSourceKeys(selected(),prefs.proxy).official===key;
 manualAirBusy=true;redrawCurrentAirCard();updateDashboardStatus();
 let result;
 try{
  const v=await json(officialAirURL(p,prefs.proxy),15000);
  result=await recoverOfficialAir({state:data.currentAir,key,initial:v,isCurrent:stillCurrent});
 }catch(e){result=await recoverOfficialAir({state:data.currentAir,key,initialError:e,isCurrent:stillCurrent})}
 if(!stillCurrent())return;
 manualAirBusy=false;officialAirIssue=result.reason;
 if(result.ok){errors=errors.filter(e=>e!=='officialAir');data.cached=errors.length>0}
 else if(prefs.airSource!=='model'&&!errors.includes('officialAir')){errors.push('officialAir');data.cached=true}
 // Only the current official snapshot changes; never revise the dashboard-wide saved time.
 write(cacheKey,data);redrawCurrentAirCard();updateDashboardStatus();
}
async function manualRefreshDailyOfficial(){
 if(busy||manualAirBusy||manualDailyBusy||updateLocked)return;
 const p=selected(),region=regionFor(p),key=dailyOfficialKey(prefs.proxy,region),id=ticket;
 if(!key||prefs.airForecastSource==='model'||!data.dailyOfficialForecast?.reason)return;
 const stillCurrent=()=>id===ticket&&selected().id===p.id&&dailyOfficialKey(prefs.proxy,regionFor(selected()))===key;
 const snapshot=readDailyOfficial(data,key,region);manualDailyBusy=true;render(true);
 let result;
 try{const v=await json(forecastOnlyURL(p,prefs.proxy,region),20000);result=await recoverDailyOfficial({snapshot,initial:v,isCurrent:stillCurrent,now:()=>Date.now()})}
 catch(e){result=await recoverDailyOfficial({snapshot,initialError:e,isCurrent:stillCurrent,now:()=>Date.now()})}
 if(!stillCurrent())return;
 manualDailyBusy=false;data.dailyOfficialForecast=snapshot;
 errors=errors.filter(e=>e!=='dailyOfficial');if(!result.ok)errors.push('dailyOfficial');data.cached=errors.length>0;
 write('cache:'+p.id,data);render(true);
}
async function refresh(){if(updateLocked)return;resetCurrentAirComparison();officialAirIssue=null;manualAirBusy=false;manualDailyBusy=false;const p=selected(), id=++ticket, key='cache:'+p.id;busy=true;errors=[];data={...(read(key,{})||{}),cached:true};const airKeys=airSourceKeys(p,prefs.proxy);data.currentAir=restoreCurrentAir(data,airKeys);const dailyKey=dailyOfficialKey(prefs.proxy,regionFor(p));data.dailyOfficialForecast=readDailyOfficial(data,dailyKey,regionFor(p),Date.now(),true);render();
 const pastDays=Math.max(prefs.pastDays,Math.ceil(prefs.pastHours/24));
 const base=new URLSearchParams({latitude:p.lat,longitude:p.lon,timezone:'auto',past_days:pastDays});
 const weather='https://api.open-meteo.com/v1/forecast?'+base+'&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&hourly=temperature_2m,weather_code,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset&wind_speed_unit=ms&forecast_days=7';
 const air='https://air-quality-api.open-meteo.com/v1/air-quality?'+base+'&current=pm10,pm2_5&hourly=pm10,pm2_5&forecast_days=5&domains=cams_global';
 const tasks=[];
 const enabled=id=>prefs.enabled.includes(id), wantDailyAir=enabled('airDaily')||enabled('combinedDaily'),wantAirForecast=enabled('airHourly')||enabled('combinedHourly')||wantDailyAir&&prefs.airForecastSource!=='official',airRegion=regionFor(p),wantOfficialAir=wantDailyAir&&prefs.airForecastSource!=='model'&&!!airRegion, wantHourWeather=enabled('weather')||enabled('hourly')||enabled('combinedHourly'),wantDayWeather=enabled('week')||enabled('combinedDaily'), wantKWeather=wantHourWeather&&prefs.weatherSource!=='model', wantKForecast=wantKWeather||wantDayWeather&&prefs.weekSource!=='model', wantKAir=enabled('air')&&!!airKeys.official, wantKPollen=enabled('pollen')&&(!prefs.hidePollen||['oak','pine','weeds'].some(pollenInSeason)),wantSun=enabled('sun')&&kasiSupported(p);
 const requiredKAir=wantKAir&&prefs.airSource!=='model',requiredModelAir=wantAirForecast||enabled('air')&&prefs.airSource!=='official',requiredOtherOfficial=wantKWeather||wantKForecast||wantKPollen;
 if((wantHourWeather&&prefs.weatherSource!=='official')||(wantDayWeather&&prefs.weekSource!=='official')||enabled('sun'))tasks.push(['weather',weather]);else delete data.weather;
 if(wantAirForecast||enabled('air')||wantDailyAir&&prefs.pastDays&&prefs.airForecastSource!=='official')tasks.push(['air',air]);else delete data.air;
 if(prefs.proxy&&(wantKWeather||wantKForecast||wantKAir||wantKPollen||wantOfficialAir||wantSun)){const u=new URL(prefs.proxy);u.pathname=u.pathname.replace(/\/$/,'')+'/api';u.search=new URLSearchParams({lat:p.lat,lon:p.lon,station:wantKAir?p.station||'':'',area:wantKPollen?p.area||'':'',weather:wantKWeather?'1':'0',forecast:wantKForecast?'1':'0',airForecast:wantOfficialAir?'1':'0',airRegion:wantOfficialAir?airRegion:'',sun:wantSun?'1':'0'});tasks.push(['official',u.href])}
 else delete data.official;
 if(prefs.proxy&&kasiSupported(p)&&(prefs.pastHours||prefs.pastDays)&&(p.station||asosStation(p))&&(enabled('hourly')||enabled('airHourly')||wantDailyAir||wantDayWeather||enabled('combinedHourly'))){
  const u=new URL(prefs.proxy);u.pathname=u.pathname.replace(/\/$/,'')+'/api';u.search=new URLSearchParams({lat:p.lat,lon:p.lon,history:'1',hours:prefs.pastHours,days:prefs.pastDays,station:p.station||'',asos:asosStation(p),weather:'0',forecast:'0',sun:'0'});
  tasks.push(['history',u.href]);
 }else delete data.history;
 async function applyOfficialAir(u,v,error){
  if(!wantKAir||!airKeys.official)return;
  const result=await recoverOfficialAir({state:data.currentAir,key:airKeys.official,initial:v,initialError:error,
   retry:requiredKAir&&airOnlyURL(u)!==u?()=>json(airOnlyURL(u),15000):null,isCurrent:()=>id===ticket});
  if(id!==ticket)return;
  officialAirIssue=result.reason;
  if(!result.ok&&requiredKAir&&!errors.includes('officialAir'))errors.push('officialAir');
 }
 async function applyDailyOfficial(v,error){
  if(!wantOfficialAir||!dailyKey)return;
  const snapshot=data.dailyOfficialForecast;
  const result=await recoverDailyOfficial({snapshot,initial:v,initialError:error,retry:()=>json(forecastOnlyURL(p,prefs.proxy,airRegion),20000),isCurrent:()=>id===ticket,now:()=>Date.now()});
  if(id!==ticket)return;
  if(!result.ok&&!errors.includes('dailyOfficial'))errors.push('dailyOfficial');
 }
 await Promise.all(tasks.map(async ([k,u])=>{try{let v=await json(u,k==='official'?35000:12000);if(id!==ticket)return;if(k==='history'&&!Array.isArray(v.hourly))return;data[k]=v;
  if(k==='official'){
   if(v.errors?.some(e=>e!=='air'&&e!=='airForecast'))errors.push('공공데이터');
   await Promise.all([applyOfficialAir(u,v,null),applyDailyOfficial(v,null)]);
  }
  if(k==='air'){const ok=updateCurrentAir(data.currentAir,'model',airKeys.model,v.current,v.utc_offset_seconds);if(!ok&&requiredModelAir)errors.push('air');}
 }catch(e){if(id===ticket){if(k==='official'){if(requiredOtherOfficial)errors.push(k);await Promise.all([applyOfficialAir(u,null,e),applyDailyOfficial(null,e)])}
  else{if(k==='air'?requiredModelAir:k!=='history')errors.push(k);if(k==='air')updateCurrentAir(data.currentAir,'model',airKeys.model,null,0);}}}}));
 if(id!==ticket)return;
 if(errors.length===0){data.savedAt=Date.now();data.cached=false}else {data.cached=true;if(!data.savedAt&&tasks.some(([k])=>!errors.includes(k)&&data[k]))data.savedAt=Date.now()}
 write(key,data);busy=false;render();
}
function persist(){write('prefs',prefs);write('places',places);write('current',current)}
function choose(id){current=id;persist();$('locationDialog').close();refresh()}
function addPlace(p){places.push(p);choose(p.id)}
function showLocations(){const el=$('places');el.replaceChildren();for(const p of places){let row=document.createElement('div');row.className='placeRow';let b=document.createElement('button');b.textContent=(p.id===current?'✓ ':'')+p.name;b.onclick=()=>choose(p.id);row.append(b);if(places.length>1){let d=document.createElement('button');d.textContent='삭제';d.onclick=()=>{places=places.filter(x=>x.id!==p.id);if(current===p.id){current=places[0].id;refresh()}persist();showLocations()};row.append(d)}el.append(row)}}
$('locationBtn').onclick=()=>{showLocations();$('locationDialog').showModal()};
$('gpsBtn').onclick=()=>{if(!navigator.geolocation){setMapMessage($('status'),'GPS를 사용할 수 없습니다','error');return}setMapMessage($('status'),'위치 확인 중…','loading');gpsPending=true;navigator.geolocation.getCurrentPosition(pos=>{gpsPending=false;const p={id:'gps',name:'현재 위치',lat:+pos.coords.latitude.toFixed(3),lon:+pos.coords.longitude.toFixed(3),station:'',area:''};try{localStorage.removeItem('aircast:cache:gps')}catch{}if(places.some(x=>x.id==='gps'))places=places.map(x=>x.id==='gps'?p:x);else places.push(p);choose('gps')},()=>{gpsPending=false;setMapMessage($('status'),'위치 권한 없음 · 지역을 선택하세요','error')},{timeout:10000,maximumAge:300000})};
$('manualForm').onsubmit=e=>{e.preventDefault();addPlace({id:crypto.randomUUID(),name:$('manualName').value.trim(),lat:+$('lat').value,lon:+$('lon').value,station:'',area:''})};
$('searchForm').onsubmit=async e=>{e.preventDefault();let el=$('searchResults');el.textContent='검색 중…';try{const j=await json('https://geocoding-api.open-meteo.com/v1/search?'+new URLSearchParams({name:$('query').value,count:8,language:'ko',format:'json'}));el.replaceChildren();for(const r of j.results||[]){let row=document.createElement('div');row.className='placeRow';let b=document.createElement('button');b.textContent=[r.name,r.admin1,r.country].filter(Boolean).join(' · ');b.onclick=()=>addPlace({id:crypto.randomUUID(),name:r.name,lat:r.latitude,lon:r.longitude,station:'',area:''});row.append(b);el.append(row)}if(!el.children.length)el.textContent='검색 결과 없음. 좌표로 추가할 수 있어요.'}catch{el.textContent='검색 실패. 좌표로 추가할 수 있어요.'}};
// Settings panels remain mounted so switching tabs preserves all unsaved controls.
function bindSettingsTabs(dialog){
 const tabs=[...dialog.querySelectorAll('[data-settings-tab]')],scroller=dialog.querySelector('.settings-scroll');
 let active='screen';
 function show(id,focus=false){
  const target=tabs.find(tab=>tab.dataset.settingsTab===id);if(!target)return;
  const changed=active!==id;
  active=id;
  for(const tab of tabs){
   const on=tab===target;
   tab.setAttribute('aria-selected',String(on));tab.tabIndex=on?0:-1;
   const panel=dialog.querySelector('#'+tab.getAttribute('aria-controls'));if(panel)panel.hidden=!on;
  }
  if(changed)scroller.scrollTop=0;
  if(focus)target.focus();
 }
 for(const tab of tabs){
  tab.addEventListener('click',()=>show(tab.dataset.settingsTab));
  tab.addEventListener('keydown',e=>{
   const i=tabs.indexOf(tab);let next;
   if(e.key==='ArrowRight')next=(i+1)%tabs.length;
   else if(e.key==='ArrowLeft')next=(i+tabs.length-1)%tabs.length;
   else if(e.key==='Home')next=0;
   else if(e.key==='End')next=tabs.length-1;
   else return;
   e.preventDefault();show(tabs[next].dataset.settingsTab,true);
  });
 }
 return {show,reset(){show('screen');scroller.scrollTop=0;}};
}
const settingsTabs=bindSettingsTabs($('settings'));
let draft,settingsBaseline=null;
// Update checks do not modify forecast settings; save or discard a dirty settings draft first.
const settingsFields=['pastHours','pastDays','asos','airScale','airForecastSource','airRegion','weatherSource','airSource','weekSource','theme','marginTop','marginBottom','proxy','hidePollen','station','area'];
function settingsSnapshot(){
 if(!draft)return null;
 return JSON.stringify({fields:settingsFields.map(id=>{const e=$(id);return e.type==='checkbox'?e.checked:e.value}),order:draft.order,enabled:[...draft.enabled].sort()});
}
function canUpdateAirCast(){
 if(busy||manualAirBusy||manualDailyBusy)return '기상·대기질 자료를 갱신 중입니다. 잠시 후 다시 시도해 주세요.';
 if(gpsPending)return '현재 위치를 확인 중입니다. 완료 후 다시 시도해 주세요.';
 if($('settings').open&&settingsBaseline!==settingsSnapshot())return '변경한 설정을 먼저 저장하거나 취소한 후 업데이트해 주세요.';
 if($('locationDialog').open)return '지역 선택을 완료한 후 업데이트해 주세요.';
 return true;
}
window.PWAUpdateHooks={
 canUpdate:canUpdateAirCast,
 beforeUpdate:()=>{
  const safe=canUpdateAirCast();if(safe!==true)throw Error(safe);
  updateLocked=true;
  // Verify writes explicitly; do not clear or migrate any existing user/cache keys.
  for(const [key,value] of Object.entries({prefs,places,current,dailyExpansion,hourlyView})){
   const k='aircast:'+key,serialized=JSON.stringify(value);
   localStorage.setItem(k,serialized);
   if(localStorage.getItem(k)!==serialized)throw Error('설정 저장을 확인하지 못해 업데이트를 중단했습니다.');
  }
 },
 afterUpdate:()=>{updateLocked=false}
};
function settingsRows(){const root=$('moduleSettings');root.replaceChildren();draft.order.forEach((id,i)=>{let row=document.createElement('div');row.className='setting';let lab=document.createElement('label');lab.textContent=catalog[id];lab.htmlFor='toggle-'+id;lab.style.flex='1';let cb=document.createElement('input');cb.type='checkbox';cb.id='toggle-'+id;cb.checked=draft.enabled.includes(id);cb.onchange=()=>{draft.enabled=cb.checked?[...draft.enabled,id]:draft.enabled.filter(k=>k!==id)};for(const [label,offset] of [['↑',-1],['↓',1]]){let b=document.createElement('button');b.className='move';b.textContent=label;b.setAttribute('aria-label',catalog[id]+(offset<0?' 위로':' 아래로'));b.disabled=i+offset<0||i+offset>=draft.order.length;b.onclick=()=>{[draft.order[i],draft.order[i+offset]]=[draft.order[i+offset],draft.order[i]];settingsRows()};row.append(b)}row.prepend(lab);row.append(cb);root.append(row)})}
$('settingsBtn').onclick=()=>{draft=structuredClone(prefs);settingsRows();$('pastHours').value=String(prefs.pastHours);$('pastDays').value=String(prefs.pastDays);$('asos').value=asosStation(selected());$('airScale').value=prefs.airScale;$('airForecastSource').value=prefs.airForecastSource;$('airRegion').value=selected().forecastRegion||'';$('weatherSource').value=prefs.weatherSource;$('airSource').value=prefs.airSource;$('weekSource').value=prefs.weekSource;$('theme').value=prefs.theme;$('marginTop').value=String(screenMargin(prefs.marginTop));$('marginBottom').value=String(screenMargin(prefs.marginBottom));$('proxy').value=prefs.proxy;$('hidePollen').checked=prefs.hidePollen;$('station').value=selected().station||'';$('area').value=selected().area||'';settingsBaseline=settingsSnapshot();settingsTabs.reset();$('settings').showModal()};
$('saveSettings').onclick=()=>{let proxy=$('proxy').value.trim();if(proxy){try{const u=new URL(proxy);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error();proxy=u.href.replace(/\/$/,'')}catch{settingsTabs.show('link');alert('HTTPS 중계 서버 주소만 입력하세요.');$('proxy').focus();return}}const area=$('area').value.trim();if(area&&!/^\d{10}$/.test(area)){settingsTabs.show('link');alert('지역코드는 숫자 10자리입니다.');$('area').focus();return}const asos=$('asos').value.trim();if(asos&&!/^\d{3}$/.test(asos)){settingsTabs.show('link');alert('기상 관측 지점번호는 숫자 3자리입니다.');$('asos').focus();return}let p=selected();if(p.asos!==asos||p.station!==$('station').value.trim()||p.area!==area||p.forecastRegion!==$('airRegion').value||prefs.proxy!==proxy){try{localStorage.removeItem('aircast:cache:'+p.id)}catch{}}p.asos=asos;p.station=$('station').value.trim();p.area=area;p.forecastRegion=$('airRegion').value;prefs={...draft,pastHours:historyHours($('pastHours').value),pastDays:historyDays($('pastDays').value),airForecastSource:$('airForecastSource').value,airScale:$('airScale').value,weatherSource:$('weatherSource').value,airSource:$('airSource').value,weekSource:$('weekSource').value,theme:$('theme').value,marginTop:screenMargin($('marginTop').value),marginBottom:screenMargin($('marginBottom').value),hidePollen:$('hidePollen').checked,proxy};persist();theme();applyScreenMargins();$('settings').close();refresh();mapController.update()};
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
const mapController=setupAirMap({getProxy:()=>prefs.proxy,getScale:()=>airScale(),getPlace:selected,read,write,onDashboard:refreshForecastLayout,canRefresh:()=>!updateLocked});
$('refresh').onclick=()=>{if(!updateLocked){if(mapController.isActive())mapController.refresh(true);else refresh()}};
refresh();setInterval(()=>{if(document.visibilityState==='visible'&&!updateLocked){if(mapController.isActive())mapController.refresh();else if(!busy&&!manualAirBusy&&!manualDailyBusy)refresh()}},15*60*1000);

