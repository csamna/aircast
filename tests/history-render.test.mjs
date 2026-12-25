import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as hist from '../history.js';
import * as graph from '../hourly-graphs.js';
import * as air from '../air-cache.js';
import * as dailyAir from '../daily-air-cache.js';
import * as sun from '../sun-data.js';
import {setMapMessage} from '../map-player.js';
const text=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
const code=text.slice(0,text.indexOf('async function json(')).replace(/^import .*;\n/gm,'');
const els=new Map(),el=id=>{if(!els.has(id))els.set(id,{textContent:'',innerHTML:'',dataset:{},querySelectorAll:()=>[]});return els.get(id)};
const clock=Date.parse('2026-12-25T00:30:00+09:00'),RealDate=Date;
const ctx={URL,URLSearchParams,setMapMessage,...hist,...graph,...air,...dailyAir,...sun,localStorage:{getItem:()=>null,setItem:()=>{}},matchMedia:()=>({matches:false,addEventListener(){}}),document:{documentElement:{dataset:{},style:{setProperty(){}}},getElementById:el},window:{addEventListener(){}},requestAnimationFrame:()=>1,Date:class extends RealDate{constructor(...a){super(...(a.length?a:[clock]))}static now(){return clock}},Intl,console};
vm.createContext(ctx);
vm.runInContext(code+'\ndata={};render();',ctx);
assert.match(el('dashboard').innerHTML,/시간별 날씨/);
assert.match(el('dashboard').innerHTML,/일별 날씨/);
assert.doesNotMatch(el('dashboard').innerHTML,/undefined|NaN/);
const times=Array.from({length:24*5},(_,i)=>new Date(Date.parse('2026-12-22T00:00:00Z')+i*3600000).toISOString().slice(0,16));
const days=['2026-12-22','2026-12-23','2026-12-24','2026-12-25','2026-12-26'];
ctx.sample={weather:{utc_offset_seconds:32400,hourly:{time:times,temperature_2m:times.map(()=>4),weather_code:times.map(()=>3),precipitation_probability:times.map(()=>20)},daily:{time:days,temperature_2m_min:days.map(()=>-2),temperature_2m_max:days.map(()=>6),weather_code:days.map(()=>3)},current:{time:'2026-12-25T00:00',temperature_2m:3}},air:{utc_offset_seconds:32400,hourly:{time:times,pm10:times.map(()=>10),pm2_5:times.map(()=>5)}},history:{station:'서대문구',asos:'108',air:[{dataTime:'2026-12-24 23:00',pm10Value:40,pm25Value:20}],hourly:[{tm:'2026-12-24 23:00',ta:7,dc10Tca:9}],daily:[{tm:'2026-12-24',minTa:1,maxTa:9}]}};
vm.runInContext('data=sample;render();',ctx);
const markup=el('dashboard').innerHTML;
assert.match(markup,/history-start/);assert.match(markup,/past-pop-placeholder/);assert.match(markup,/Open-Meteo \(과거 모델\)/);assert.match(markup,/에어코리아 \(관측\)/);
assert.doesNotMatch(markup,/undefined|NaN/);
console.log('PASS: app render with empty cache, mixed history, forecast, source display and boundaries');

const pastCards=[...markup.matchAll(/class="(?:hour|aq-day compact-day) date-color-\d history-past[^"]*"/g)];
assert.equal(pastCards.length,45,'12 historic hourly cards × 3 and 3 historic daily cards × 3');
assert.doesNotMatch(markup,/history-past history-start/);
const css=fs.readFileSync(new URL('../style.css',import.meta.url),'utf8');
assert.match(css,/\.hour\.history-past,\.aq-day\.history-past\{--date-border:#a8adb0\}/);
console.log('PASS: all six forecast cards use gray top border for history only');

assert.match(css,/\.graph-past\{stroke-dasharray:1 5;stroke-linecap:round\}/);
assert.match(css,/\.graph-now\{stroke:var\(--muted\);stroke-width:1;stroke-dasharray:3 3\}/);
console.log('PASS: historical dotted style, unchanged boundary');

assert.equal(vm.runInContext("hourPalette('2026-12-25T00:00','2026-12-25')",ctx),0);
assert.equal(vm.runInContext("hourPalette('2026-12-26T00:00','2026-12-25')",ctx),1);
assert.equal(vm.runInContext("hourPalette('2026-12-27T00:00','2026-12-25')",ctx),2);
assert.equal(vm.runInContext("hourPalette('2027-01-01T00:00','2026-12-31')",ctx),1);
assert.equal([...markup.matchAll(/class="(?:hour|aq-day compact-day) date-color-0 history-start[^"]*"/g)].length,6);
assert.doesNotMatch(css,/\.history-start\{[^}]*border/);
console.log('PASS: local today begins blue in all six cards; no left-border styling; scroll anchors remain');

const palette2026=Array.from({length:15},(_,i)=>new Date(Date.parse('2026-12-25T00:00:00Z')+i*86400000).toISOString().slice(0,16));
assert.deepEqual(palette2026.map(t=>vm.runInContext('hourPalette('+JSON.stringify(t)+',"2026-12-25")',ctx)),[0,1,2,3,4,5,6,0,1,2,3,4,5,6,0]);
for(const cls of ['hour','aq-day']){
  const light=new Set(),dark=new Set();
  for(let i=0;i<7;i++){
    const start='.'+cls+'.date-color-'+i+'{--date-border:';
    const base=css.split('\n').find(l=>l.startsWith(start));
    const themed=css.split('\n').find(l=>l.startsWith(':root[data-theme=dark] '+start));
    assert.ok(base&&themed,'both themes define color '+i+' for '+cls);
    light.add(base.split('--date-border:')[1].split(';')[0]);
    dark.add(themed.split('--date-border:')[1].split(';')[0]);
  }
  assert.equal(light.size,7);assert.equal(dark.size,7);
}
console.log('PASS: seven distinct day colors, both themes and all card types, 7-day cycle across year boundary');


const cacheCard=vm.runInContext(`data.currentAir=restoreCurrentAir({},airSourceKeys(selected(),prefs.proxy));updateCurrentAir(data.currentAir,'official',airSourceKeys(selected(),prefs.proxy).official,{dataTime:'2026-12-24 23:00',pm10Value:'55',pm25Value:'31'},32400,Date.parse('2026-12-24T23:12:00+09:00'));updateCurrentAir(data.currentAir,'official',airSourceKeys(selected(),prefs.proxy).official,null,32400);officialAirIssue='공공데이터 연결/응답 실패';currentAirCard(selected())`,ctx);
assert.match(cacheCard,/저장 자료 · 수신 실패/);assert.match(cacheCard,/관측 12\/24 23:00/);assert.match(cacheCard,/수신 12\/24 23:12/);assert.match(cacheCard,/공공데이터 연결\/응답 실패/);
const legacyCard=vm.runInContext(`data.currentAir=restoreCurrentAir({official:{air:{dataTime:'2026-12-24 23:00',pm10Value:'55',pm25Value:'31'}}},airSourceKeys(selected(),prefs.proxy));currentAirCard(selected())`,ctx);
assert.match(legacyCard,/수신 시각 미확인/);assert.doesNotMatch(legacyCard,/수신 12\/24 23:12/);

assert.match(cacheCard,/data-current-air-retry/);
assert.match(cacheCard,/에어코리아만 갱신/);
const latestCard=vm.runInContext(`officialAirIssue=null;data.currentAir=restoreCurrentAir({},airSourceKeys(selected(),prefs.proxy));updateCurrentAir(data.currentAir,'official',airSourceKeys(selected(),prefs.proxy).official,{dataTime:'2026-12-25 00:00',pm10Value:'55',pm25Value:'31'},32400,Date.now());currentAirCard(selected())`,ctx);
assert.doesNotMatch(latestCard,/data-current-air-retry/);
const manualCode=text.slice(text.indexOf('async function manualRefreshOfficialAir(){'),text.indexOf('async function refresh(){'));
vm.runInContext(manualCode,ctx);
ctx.redrawCurrentAirCard=()=>{};ctx.updateDashboardStatus=()=>{};
ctx.requests=[];ctx.json=async(url)=>{ctx.requests.push(url);return {air:{dataTime:'2026-12-25 00:00',pm10Value:'48',pm25Value:'24'}}};
vm.runInContext(`officialAirIssue='공공데이터 연결/응답 실패';errors=['officialAir','weather'];data.savedAt=12345;data.cached=true;data.weather={keep:true};data.currentAir.model={key:airSourceKeys(selected(),prefs.proxy).model,value:{pm10:10,pm2_5:15},observedAt:Date.now(),fetchedAt:Date.now(),status:'ok'};`,ctx);
await vm.runInContext('manualRefreshOfficialAir()',ctx);
assert.equal(ctx.requests.length,1);
const request=new URL(ctx.requests[0]);assert.equal(request.searchParams.get('station'),'서대문구');for(const k of ['weather','forecast','sun','airForecast'])assert.equal(request.searchParams.get(k),'0');
assert.equal(vm.runInContext('data.currentAir.official.value.pm10Value',ctx),'48');
assert.equal(vm.runInContext('data.currentAir.model.value.pm10',ctx),10);
assert.equal(vm.runInContext('data.savedAt',ctx),12345);
assert.equal(vm.runInContext('data.weather.keep',ctx),true);
assert.equal(vm.runInContext('JSON.stringify(errors)',ctx),'["weather"]');
assert.equal(vm.runInContext('officialAirIssue',ctx),null);
assert.equal(vm.runInContext('manualAirBusy',ctx),false);

ctx.dailyFixture={region:'서울',days:{'2026-12-25':{PM10:{grade:'보통',issued:'2026-12-24 17:00'},PM25:{grade:'나쁨',issued:'2026-12-24 17:00'}},'2026-12-26':{PM10:{grade:'좋음',issued:'2026-12-24 17:00'},PM25:{grade:'좋음',issued:'2026-12-24 17:00'}}}};
vm.runInContext(`data.official={airForecast:dailyFixture};data.dailyOfficialForecast=readDailyOfficial(data,dailyOfficialKey(prefs.proxy,regionFor(selected())),regionFor(selected()),Date.now(),true);data.dailyOfficialForecast.reason='응답 시간 초과';render();`,ctx);
const dailyMarkup=el('dashboard').innerHTML;
assert.equal((dailyMarkup.match(/data-daily-official-retry/g)||[]).length,2);
assert.match(dailyMarkup,/공식 저장 자료 · 12\/24 17:00 발표/);
assert.match(dailyMarkup,/공식 · 저장/);
ctx.render=()=>{};ctx.requests=[];ctx.json=async url=>{ctx.requests.push(url);return {airForecast:ctx.dailyFixture}};
vm.runInContext("data.savedAt=12345;data.weather={keep:true};errors=['dailyOfficial','weather'];",ctx);
await vm.runInContext('manualRefreshDailyOfficial()',ctx);
assert.equal(ctx.requests.length,1);assert.equal(new URL(ctx.requests[0]).searchParams.get('airForecast'),'1');
assert.equal(vm.runInContext('data.savedAt',ctx),12345);
assert.equal(vm.runInContext('data.weather.keep',ctx),true);
assert.equal(vm.runInContext('JSON.stringify(errors)',ctx),'["weather"]');
assert.equal(vm.runInContext('data.dailyOfficialForecast.reason',ctx),null);
assert.equal(vm.runInContext('manualDailyBusy',ctx),false);
console.log('PASS: both daily cards show saved issue and retry; retry preserves unrelated dashboard data and timestamp');
