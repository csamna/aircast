import assert from 'node:assert/strict';
import fs from 'node:fs';
import {hourlyModes,restoreHourlyModes,hourlyTimeline,dailyTimeline,maxProbability,dailyWeatherPlot,lineSegments,weatherRuns,pollutantRange,weatherPlot,airPlot,graphMarkup,graphReadout,graphIndexAt,graphPointX} from '../hourly-graphs.js';
const start=Date.parse('2026-12-24T21:00:00Z');
const rows=Array.from({length:24},(_,i)=>({t:new Date(start+i*3600000).toISOString().slice(0,16),temp:i-5,pop:i===1?100:0,icon:i===1?'🌧️':'☀️',state:i===1?'비':'맑음',a:i===2?200:i*4,b:i*2}));
assert.deepEqual(Object.keys(hourlyModes),['hourly','airHourly','week']);assert.equal(hourlyModes.hourly.length,3);assert.equal(hourlyModes.airHourly.length,2);
assert.deepEqual(restoreHourlyModes({hourly:'detail',airHourly:'detail',week:'overview',combinedHourly:'overview'}),{hourly:'detail',airHourly:'card',week:'overview'});
const weather=hourlyTimeline(rows,'weather'),air=hourlyTimeline(rows,'air');assert.equal(weather.length,24);assert.equal(weather[3].t,'2026-12-25T00:00');assert.equal(weather[1].pop,100);
const gap=hourlyTimeline([rows[0],rows[2]],'weather');assert.equal(gap[1].temp,null);assert.equal(gap[1].pop,null);assert.equal(gap[23].temp,null);
assert.deepEqual(lineSegments(gap,'temp',i=>i,v=>v),[[[0,-5]],[[2,-3]]]);
assert.deepEqual(weatherRuns(weather).map(({start,end,state})=>({start,end,state})),[{start:0,end:1,state:'맑음'},{start:1,end:2,state:'비'},{start:2,end:24,state:'맑음'}]);
const overview=weatherPlot(weather,300,false,1),detail=weatherPlot(weather,300,true,1);
assert.equal((overview.match(/class="weather-symbol"/g)||[]).length,3);
assert.equal((detail.match(/class="weather-symbol"/g)||[]).length,24);
assert.equal((overview.match(/class="graph-rain"/g)||[]).length,24);
assert.match(detail,/viewBox="0 0 1092 /);
assert.match(overview,/class="graph-date"[^>]*>12\/25</);
assert.match(overview,/class="graph-temperature"/);assert.match(overview,/class="graph-marker"/);
assert.match(graphReadout(weather,1,'weather'),/비.*100%/);
assert.doesNotMatch(weatherPlot(gap,300,false),/NaN|undefined/);
const kr4={pm10:[30,80,150],pm25:[15,35,75],labels:['좋음','보통','나쁨','매우 나쁨'],colors:['good','fair','bad','very']};
const detail8={pm10:[10,22,35,45,75,100,150],pm25:[5,9,12,15,25,50,75],labels:['매우 좋음','좋음','양호','보통','나쁨','상당히 나쁨','매우 나쁨','최악'],colors:['aq0','aq1','aq2','aq3','aq4','aq5','aq6','aq7']};
assert.ok(pollutantRange(air,'a',kr4.pm10).max>=200);
assert.equal((airPlot(air,'a',300,kr4).match(/class="graph-band"/g)||[]).length,4);
assert.equal((airPlot(air,'a',300,detail8).match(/class="graph-band"/g)||[]).length,8);
const plots=graphMarkup(air,'air',300,'overview',detail8,2);
assert.equal((plots.match(/data-hour-plot/g)||[]).length,2);assert.match(plots,/PM10.*PM2.5/);assert.match(plots,/최악/);
assert.match(graphReadout(air,2,'air',detail8),/200 ㎍\/㎥.*최악/);
assert.equal(graphIndexAt(36,{left:0,width:300},300,36,251),0);
assert.equal(graphIndexAt(287,{left:0,width:300},300,36,251),23);
assert.equal(graphIndexAt(10,{left:0,width:300},300,36,251),null);
assert.equal(graphIndexAt(100,{left:0,width:150},300,36,251),15);
assert.deepEqual(hourlyTimeline([],'weather'),[]);
const app=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
assert.match(app,/content.hourly=hourlyForecastCard\('hourly'/);
assert.match(app,/content.airHourly=hourlyForecastCard\('airHourly'/);
assert.match(app,/content.combinedHourly=card\('시간별 종합 예보'/);
assert.match(app,/combinedHourSource=providerText\(hourProviders\)\+' \| '\+/);
assert.match(app,/write\('hourlyView',hourlyView\)/);
assert.ok(JSON.parse(fs.readFileSync(new URL('../version.json',import.meta.url),'utf8')).files.includes('hourly-graphs.js'));
console.log('PASS: 24 hourly slots, missing gaps, one-hour weather transitions, detailed icons, date rollover, precipitation bars, PM grade bands and separate axes, touch indices, independent modes, combined source labels, offline asset');

const css=fs.readFileSync(new URL('../style.css',import.meta.url),'utf8');
assert.match(css,/\.forecast-plot:focus,\.forecast-plot:focus-visible\{outline:none\}/);
assert.match(css,/\.forecast-plot\{outline:none;-webkit-tap-highlight-color:transparent\}/);
assert.match(css,/\.forecast-plot:focus-visible \.graph-marker\{stroke-width:2\.5\}/);
console.log('PASS: chart click has no outer focus outline; keyboard focus marker retained');

const days=dailyTimeline([{d:'2026-12-24',min:-3,max:6,pop:20,icon:'☁️',state:'흐림'},{d:'2026-12-25',min:-12,max:1,pop:0,icon:'☀️',state:'맑음'},{d:'2026-12-27',min:null,max:-2,pop:100,icon:'❄️',state:'눈'},{d:'2026-12-30',min:-1,max:4,pop:null,icon:'☀️',state:'맑음'}]);
assert.equal(days.length,7);
assert.equal(days[2].min,null);assert.equal(days[2].max,null);assert.equal(days[2].pop,null);
assert.equal(days[3].min,null);assert.equal(days[3].pop,100);
assert.equal(maxProbability([null,undefined,'-',-1,101,0,30,60]),60);
assert.equal(maxProbability([null,'-',undefined]),null);
assert.equal(maxProbability([0,null]),0);
const dayPlot=dailyWeatherPlot(days,300,3);
assert.match(dayPlot,/viewBox="0 0 520 216"/);
assert.match(dayPlot,/aria-valuemax="6"/);
assert.match(dayPlot,/날짜 선택/);assert.match(dayPlot,/12\/27/);
assert.equal((dayPlot.match(/class="weather-symbol"/g)||[]).length,7);
assert.equal((dayPlot.match(/class="graph-rain"/g)||[]).length,3);
assert.match(dayPlot,/class="graph-temperature"/);assert.match(dayPlot,/class="graph-temperature-low"/);
assert.doesNotMatch(dayPlot,/NaN|undefined/);
assert.match(graphReadout(days,3,'daily'),/눈.*최고.*-2°.*최저.*미제공.*100%/);
assert.match(graphMarkup(days,'daily',300,'overview',kr4),/최고기온.*최저기온.*최대 강수 확률/);
assert.equal(graphIndexAt(484,{left:0,width:520},520,36,448,7),6);
assert.equal(graphIndexAt(260,{left:0,width:520},520,36,448,7),3);
assert.equal(graphIndexAt(100,{left:0,width:520},520,36,448,0),null);
assert.equal(dailyTimeline([]).length,0);
assert.equal(restoreHourlyModes({week:'detail'}).week,'card');
assert.match(app,/content.week=hourlyForecastCard\('week'/);
assert.match(app,/if\(useKDays\)\{for\(const \[t,f\] of Object.entries\(officialForecast\)\)addDayPop\(t,f.POP\)\}/);
assert.match(app,/else if\(prefs.weekSource!=='official'\)\{\(hr.time/);
assert.match(app,/model.rows.length-1/);
assert.match(css,/\.graph-temperature-low\{/);
console.log('PASS: daily weather dates/icons, shared temperature axis, rain maximum/missing values, gap preservation, 7-day scroll and click mapping, independent remembered mode, source isolation');

for(const width of [300,600,1200,1800]){
 const plot=dailyWeatherPlot(days,width,3);
 const bars=[...plot.matchAll(/<rect class="graph-rain" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)];
 assert.equal(bars.length,3);
 for(const bar of bars)assert.equal(Number(bar[3]),16);
 assert.equal(Number(bars[2][4]),126,'100% precipitation still uses full plot height');
}
console.log('PASS: daily rain bars remain narrow at all viewport widths; percent scale unchanged');

// All graph modes reserve a true empty gutter, rather than painting over the past.
const histRows=hourlyTimeline([...Array.from({length:12},(_,i)=>({...rows[0],t:new Date(start+(i-12)*3600000).toISOString().slice(0,16),past:true})),...rows],'weather');
const histAir=hourlyTimeline([...Array.from({length:12},(_,i)=>({...rows[0],t:new Date(start+(i-12)*3600000).toISOString().slice(0,16),past:true})),...rows],'air');
const histDays=days.map((r,i)=>({...r,past:i<3,pop:i<3?null:r.pop}));
for(const [chart,count,split] of [
 [weatherPlot(histRows,300,false,12),36,12],
 [weatherPlot(histRows,300,true,12),36,12],
 [airPlot(histAir,'a',300,detail8,12),36,12],
 [airPlot(histAir,'b',300,detail8,12),36,12],
 [dailyWeatherPlot(histDays,300,3),7,3]
]){
 const getAttr=k=>Number(chart.match(new RegExp('data-plot-'+k+'="([^"]+)"'))[1]);
 const left=getAttr('left'),pw=getAttr('width'),gap=getAttr('gap'),size=getAttr('size'),a=left+split*pw/count,b=a+gap;
 assert.equal(gap,36);assert.equal(getAttr('split'),split);
 const ticks=[...chart.matchAll(/class="graph-tick graph-current-tick" x="([^"]+)" y="([^"]+)" text-anchor="end">([^<]+)/g)];
 assert.ok(ticks.length>=4);
 for(const [,x,y,v] of ticks){assert.ok(+x>a&&+x<b);assert.ok(chart.includes('class="graph-tick" x="'+(left-5)+'" y="'+y+'" text-anchor="end">'+v+'</text>'));}
 assert.match(chart,/graph-current-unit/);
 for(const [,x,w] of chart.matchAll(/<rect class="(?:graph-plot-bg|graph-band|graph-rain|weather-run [^"]+)" x="([^"]+)" y="[^"]+" width="([^"]+)"/g))assert.ok(+x+ +w<=a+.15||+x>=b-.15,'rect does not occupy gutter');
 for(const [,points] of chart.matchAll(/<polyline class="[^"]+" points="([^"]+)"/g)){
   const xx=points.split(' ').map(p=>+p.split(',')[0]);
   assert.ok(Math.max(...xx)<a||Math.min(...xx)>b,'line does not bridge gutter');
 }
 for(let i=0;i<count;i++){
  const x=graphPointX(i,left,pw,count,split,gap);
  assert.equal(graphIndexAt(x,{left:0,width:size},size,left,pw,count,split,gap),i);
 }
 assert.equal(graphIndexAt((a+b)/2,{left:0,width:size},size,left,pw,count,split,gap),null);
 assert.equal(graphIndexAt(b,{left:0,width:size},size,left,pw,count,split,gap),split);
 const currentX=graphPointX(split,left,pw,count,split,gap);
 const markerX=+chart.match(/class="graph-marker" x1="([^"]+)"/)[1];
 assert.ok(Math.abs(markerX-currentX)<.1);
}
assert.doesNotMatch(overview,/graph-current-tick|graph-current-unit/);
assert.match(overview,/data-plot-gap="0"/);
assert.match(app,/graphPointX\(index,Number\(plot.dataset.plotLeft\)/);
assert.match(app,/Number\(plot.dataset.plotLeft\)\+first\*Number\(plot.dataset.plotWidth\)/);
console.log('PASS: dedicated current-axis gutter, equal ticks, no data overlaps, scroll anchoring, touch and marker positions in every graph mode');

// Keep each pollutant title visible without splitting the shared horizontal scroll.
const histPlots=graphMarkup(histAir,'air',300,'overview',detail8,12);
assert.match(histPlots,/<div class="forecast-graph-scroll"><div class="graph-pm-plots"><div class="graph-pm-title">PM10<\/div><svg[^]*?<\/svg><div class="graph-pm-title">PM2\.5<\/div><svg[^]*?<\/svg><\/div><\/div>/);
assert.equal((histPlots.match(/class="forecast-graph-scroll"/g)||[]).length,1);
assert.match(css,/\.graph-pm-plots\{width:max-content;min-width:100%\}/);
assert.match(css,/\.graph-pm-title\{position:sticky;left:0;width:max-content;padding-left:36px;/);
console.log('PASS: pollutant titles have sticky positioning in the shared full-width plot wrapper');
