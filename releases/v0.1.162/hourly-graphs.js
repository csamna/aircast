// Hourly chart helpers. Input times are the same local-hour strings as existing forecast cards.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>v===null||v===undefined||String(v).trim()===''||!Number.isFinite(Number(v))?null:Number(v);
const pm=v=>{const a=num(v);return a!==null&&a>=0?a:null};
const temp=v=>{const a=num(v);return a!==null&&a>-80&&a<70?a:null};
const pop=v=>{const a=num(v);return a!==null&&a>=0&&a<=100?a:null};
const hourMS=3600000;
const timeKey=t=>typeof t==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:00/.test(t)?Date.parse(t.slice(0,16)+':00Z'):NaN;
const slotTime=t=>new Date(t).toISOString().slice(0,16);
const shortDate=t=>t.slice(5,10).replace('-','/');
const hourLabel=t=>t.slice(11,13)+'시';
const round=v=>Number(v.toFixed(1));
const unitValue=(v,unit)=>v===null?'미제공':round(v)+unit;
export const hourlyModes={hourly:[['card','카드'],['overview','전체'],['detail','상세']],airHourly:[['card','카드'],['overview','그래프']],week:[['card','카드'],['overview','그래프']]};
export function restoreHourlyModes(saved){
 return Object.fromEntries(Object.entries(hourlyModes).map(([id,modes])=>[id,modes.some(([key])=>key===saved?.[id])?saved[id]:'card']));
}
export function hourlyTimeline(rows,kind){
 const byTime=new Map();
 for(const r of rows||[]){const key=timeKey(r?.t);if(!Number.isFinite(key)||byTime.has(key))continue;byTime.set(key,r)}
 if(!byTime.size)return [];
 const start=Math.min(...byTime.keys());
 const pastCount=[...byTime.values()].filter(r=>r.past).length;
 return Array.from({length:24+pastCount},(_,i)=>{
  const t=slotTime(start+i*hourMS),r=byTime.get(start+i*hourMS);
  if(kind==='weather')return {t,past:!!r?.past,provider:r?.provider,temp:temp(r?.temp),pop:r?.past?null:pop(r?.pop),icon:r?.icon||'·',state:r?.state||'미제공'};
  return {t,past:!!r?.past,provider:r?.provider,a:pm(r?.a),b:pm(r?.b)};
 });
}
// Daily cards and the graph share the same provider and forecast dates.
export function dailyTimeline(rows){
 const byDate=new Map();
 for(const r of rows||[]){const t=typeof r?.d==='string'?timeKey(r.d+'T00:00'):NaN;if(Number.isFinite(t)&&!byDate.has(t))byDate.set(t,r)}
 if(!byDate.size)return [];
 const start=Math.min(...byDate.keys()),end=Math.max(...byDate.keys()),day=24*hourMS;
 return Array.from({length:Math.min(21,Math.round((end-start)/day)+1)},(_,i)=>{
  const t=slotTime(start+i*day),r=byDate.get(start+i*day);
  return {t,past:!!r?.past,provider:r?.provider,min:temp(r?.min),max:temp(r?.max),pop:r?.past?null:pop(r?.pop),icon:r?.icon||'·',state:r?.state||'미제공'};
 });
}
export function maxProbability(values){
 const valid=(values||[]).map(pop).filter(v=>v!==null);
 return valid.length?Math.max(...valid):null;
}
const weekday=t=>new Intl.DateTimeFormat('ko-KR',{weekday:'short',timeZone:'UTC'}).format(new Date(t.slice(0,10)+'T00:00:00Z'));
const dailyLabel=t=>shortDate(t)+' ('+weekday(t)+')';
// No smoothing or interpolation: a missing hour breaks the line.
export function lineSegments(rows,key,x,y){
 const segments=[];let points=[];
 for(let i=0;i<rows.length;i++){const v=rows[i][key];if(v===null){if(points.length)segments.push(points);points=[]}else points.push([round(x(i)),round(y(v))])}
 if(points.length)segments.push(points);
 return segments;
}
export function weatherRuns(rows){
 const runs=[];for(let i=0;i<rows.length;i++){const r=rows[i],last=runs.at(-1);if(last&&last.state===r.state&&last.icon===r.icon&&!!rows[i-1].past===!!r.past)last.end=i+1;else runs.push({start:i,end:i+1,state:r.state,icon:r.icon})}return runs;
}
const niceStep=v=>{const base=10**Math.floor(Math.log10(Math.max(v,0.01)));return ([1,2,2.5,5,10].find(n=>n*base>=v)||10)*base};
function tempRange(rows){
 const vals=rows.map(r=>r.temp).filter(v=>v!==null);
 if(!vals.length)return {min:0,max:10,step:2.5};
 const lo=Math.min(...vals),hi=Math.max(...vals),step=niceStep(Math.max(hi-lo,4)/4),min=Math.floor(lo/step)*step,max=Math.max(min+step*4,Math.ceil(hi/step)*step);
 return {min,max,step};
}
export function pollutantRange(rows,key,bounds){
 const vals=rows.map(r=>r[key]).filter(v=>v!==null);
 const peak=Math.max(0,...vals),next=bounds.find(v=>v>peak);
 // Include at least the first two grades and one threshold above the highest forecast if possible.
 const top=Math.max(bounds[1]||bounds[0]||10,next??peak*1.15,peak*1.05);
 const step=niceStep(top/4);return {min:0,max:Math.ceil(top/step)*step,step};
}
const attr=(name,value)=>' '+name+'="'+esc(value)+'"';
const line=(x1,y1,x2,y2,cls,extra='')=>'<line class="'+cls+'" x1="'+round(x1)+'" y1="'+round(y1)+'" x2="'+round(x2)+'" y2="'+round(y2)+'"'+extra+'/>';
const txt=(x,y,value,cls,anchor='middle',extra='')=>'<text class="'+cls+'" x="'+round(x)+'" y="'+round(y)+'" text-anchor="'+anchor+'"'+extra+'>'+esc(value)+'</text>';
const rect=(x,y,w,h,cls,extra='')=>'<rect class="'+cls+'" x="'+round(x)+'" y="'+round(y)+'" width="'+round(Math.max(0,w))+'" height="'+round(Math.max(0,h))+'"'+extra+'/>';
// A dedicated axis gutter separates historic data from the current forecast.
function axisGeometry(rows,left,right,top,bottom,height,step){
 const pw=step*rows.length,split=rows.findIndex(r=>!r.past),gap=split>0?left:0;
 const gapStart=left+split*step,gapEnd=gapStart+gap,end=left+pw+gap;
 const edge=i=>left+i*step+(gap&&i>=split?gap:0);
 const spans=gap?[[left,gapStart],[gapEnd,end]]:[[left,end]];
 return {w:end+right,left,right,top,bottom,height,pw,step,split,gap,gapStart,gapEnd,end,spans,edge,x:i=>edge(i)+step/2};
}
const spanLine=(g,y,cls)=>g.spans.map(([a,b])=>line(a,y,b,y,cls)).join('');
const spanRect=(g,y,h,cls,extra='')=>g.spans.map(([a,b])=>rect(a,y,b-a,h,cls,extra)).join('');
export function graphPointX(index,left,plotWidth,count,split=-1,gap=0){
 return left+(index+.5)*plotWidth/count+(split>0&&index>=split?gap:0);
}
function geometry(width,detail,weather,rows){
 const w=Math.max(220,Math.floor(width||320)),base=detail?Math.max(w,24*42+84):w;
 const left=36,right=weather?36:13,top=weather?48:14,bottom=weather?174:124,height=bottom+42,step=(base-left-right)/24;
 return axisGeometry(rows,left,right,top,bottom,height,step);
}
function chartStart(g,name,selected,rows,daily=false){
 const r=rows[selected]||rows[0];return '<svg class="forecast-plot" data-hour-plot data-plot-left="'+g.left+'" data-plot-width="'+g.pw+'" data-plot-split="'+g.split+'" data-plot-gap="'+g.gap+'" data-plot-size="'+g.w+'" viewBox="0 0 '+g.w+' '+g.height+'" width="'+g.w+'" height="'+g.height+'" tabindex="0" role="slider" aria-label="'+esc(name)+' · '+(daily?'날짜':'시간')+' 선택" aria-orientation="horizontal" aria-valuemin="0" aria-valuemax="'+(rows.length-1)+'" aria-valuenow="'+selected+'" aria-valuetext="'+esc(daily?dailyLabel(r.t):shortDate(r.t)+' '+hourLabel(r.t))+'">';
}
function plotTicks(g,range,withPop=false){
 let out='';const count=Math.round((range.max-range.min)/range.step);
 for(let i=0;i<=count;i++){const v=range.min+i*range.step,y=g.bottom-(v-range.min)/(range.max-range.min)*(g.bottom-g.top);out+=spanLine(g,y,'graph-grid')+txt(g.left-5,y+3.5,round(v),'graph-tick','end')+(g.gap?txt(g.gapEnd-5,y+3.5,round(v),'graph-tick graph-current-tick','end'):'')}
 if(withPop)for(let p=0;p<=100;p+=25){const y=g.bottom-p/100*(g.bottom-g.top);out+=txt(g.end+5,y+3.5,p,'graph-tick pop-tick','start')}
 return out;
}
function timeTicks(g,rows,detail){
 let out='';const interval=detail?1:3;
 for(let i=0;i<rows.length;i++){const r=rows[i],newDay=i===0||r.t.slice(0,10)!==rows[i-1].t.slice(0,10);
  if(newDay){if(i)out+=line(g.edge(i),g.top,g.edge(i),g.bottom,'graph-date-line');out+=g.end-g.edge(i)<34?txt(g.end,g.bottom+33,shortDate(r.t),'graph-date','end'):txt(g.edge(i)+2,g.bottom+33,shortDate(r.t),'graph-date','start')}
  if(i%interval===0){out+=line(g.x(i),g.bottom,g.x(i),g.bottom+4,'graph-axis')+txt(g.x(i),g.bottom+16,detail?hourLabel(r.t):r.t.slice(11,13),'graph-tick')}
 }
 return out+spanLine(g,g.bottom,'graph-axis');
}
function lineMarkup(rows,key,g,y,cls){
 const split=rows.findIndex(r=>!r.past),hasPast=rows.some(r=>r.past);
 const draw=(subset,offset,suffix)=>lineSegments(subset,key,i=>g.x(i+offset),y).map(seg=>seg.length===1?'<circle class="'+cls+' graph-dot'+suffix+'" cx="'+seg[0][0]+'" cy="'+seg[0][1]+'" r="2.6"/>':'<polyline class="'+cls+suffix+'" points="'+seg.map(([x,y])=>x+','+y).join(' ')+'"/>').join('');
 if(!hasPast)return draw(rows,0,'');
 if(split<0)return draw(rows,0,' graph-past');
 return draw(rows.slice(0,split),0,' graph-past')+draw(rows.slice(split),split,'');
}
function nowMarker(g,unit){return g.gap?line(g.gapEnd,g.top,g.gapEnd,g.bottom,'graph-now')+txt(g.gapEnd-5,g.top-6,unit,'graph-unit graph-current-unit','end'):''}
const marker=(g,selected)=>line(g.x(selected),g.top,g.x(selected),g.bottom,'graph-marker',' data-hour-marker');
function weatherTone(state){return /눈/.test(state)?'snow':/뇌우|비|소나기|이슬비/.test(state)?'rain':/맑음/.test(state)?'sun':/구름 조금/.test(state)?'partly':/흐림|안개/.test(state)?'cloud':'unknown'}
function weatherStrip(g,rows,detail,daily=false){
 const runs=detail?rows.map((r,i)=>({start:i,end:i+1,state:r.state,icon:r.icon})):weatherRuns(rows);
 return runs.map((r,i)=>{
  const start=g.edge(r.start),width=(r.end-r.start)*g.step,center=start+width/2,tone=weatherTone(r.state);
  // The interval band and boundary preserve every short-lived change. Alternate compact
  // weather icons vertically so adjacent one-hour changes do not overlap.
  const compact=!detail&&width<19,y=compact?12+(i%2)*15:20,fs=detail?19:compact?12:16;
  return '<g><title>'+esc((daily?dailyLabel(rows[r.start].t):rows[r.start].t.replace('T',' '))+' '+r.state)+'</title>'+rect(start+.3,32,Math.max(.5,width-.6),8,'weather-run weather-'+tone)+txt(center,y,r.icon,'weather-symbol','middle',attr('font-size',fs))+'</g>';
 }).join('');
}
export function weatherPlot(rows,width,detail=false,selected=0){
 const g=geometry(width,detail,true,rows),range=tempRange(rows),y=v=>g.bottom-(v-range.min)/(range.max-range.min)*(g.bottom-g.top);
 let out=chartStart(g,'시간별 날씨',selected,rows)+weatherStrip(g,rows,detail);
 out+=spanRect(g,g.top,g.bottom-g.top,'graph-plot-bg')+plotTicks(g,range,true)+txt(g.left-6,g.top-6,'°C','graph-unit temp-tick','end')+txt(g.end+5,g.top-6,'%','graph-unit pop-tick','start');
 out+=rows.map((r,i)=>r.pop===null?'':rect(g.x(i)-g.step*.36,g.bottom-r.pop/100*(g.bottom-g.top),g.step*.72,r.pop/100*(g.bottom-g.top),'graph-rain')).join('');
 out+=lineMarkup(rows,'temp',g,y,'graph-temperature')+timeTicks(g,rows,detail)+nowMarker(g,'°C')+marker(g,selected)+'</svg>';
 return out;
}
export function dailyWeatherPlot(rows,width,selected=0){
 const w=Math.max(220,Math.floor(width||320),rows.length*64+72),left=36,right=36,top=48,bottom=174,height=216,pw=w-left-right,step=pw/rows.length;
 const g=axisGeometry(rows,left,right,top,bottom,height,step);
 const range=tempRange(rows.flatMap(r=>[{temp:r.min},{temp:r.max}])),y=v=>g.bottom-(v-range.min)/(range.max-range.min)*(g.bottom-g.top);
 let out=chartStart(g,'일별 날씨',selected,rows,true)+weatherStrip(g,rows,true,true);
 out+=spanRect(g,g.top,g.bottom-g.top,'graph-plot-bg')+plotTicks(g,range,true)+txt(g.left-6,g.top-6,'°C','graph-unit temp-tick','end')+txt(g.end+5,g.top-6,'%','graph-unit pop-tick','start');
 // Daily precipitation is a secondary indicator, not a full-width column.
 const rainWidth=Math.min(16,g.step*.32);
 out+=rows.map((r,i)=>r.pop===null?'':rect(g.x(i)-rainWidth/2,g.bottom-r.pop/100*(g.bottom-g.top),rainWidth,r.pop/100*(g.bottom-g.top),'graph-rain')).join('');
 for(const [key,cls] of [['max','graph-temperature'],['min','graph-temperature-low']]){
  out+=lineMarkup(rows,key,g,y,cls);
  out+=rows.map((r,i)=>r[key]===null?'':'<circle class="'+cls+' graph-dot" cx="'+round(g.x(i))+'" cy="'+round(y(r[key]))+'" r="2.6"/>').join('');
 }
 for(let i=0;i<rows.length;i++)out+=line(g.x(i),g.bottom,g.x(i),g.bottom+4,'graph-axis')+txt(g.x(i),g.bottom+16,shortDate(rows[i].t),'graph-tick')+txt(g.x(i),g.bottom+30,weekday(rows[i].t),'graph-date');
 return out+spanLine(g,g.bottom,'graph-axis')+nowMarker(g,'°C')+marker(g,selected)+'</svg>';
}
export function airPlot(rows,key,width,scale,selected=0){
 const g=geometry(width,false,false,rows),bounds=key==='a'?scale.pm10:scale.pm25,range=pollutantRange(rows,key,bounds),y=v=>g.bottom-v/range.max*(g.bottom-g.top);
 let out=chartStart(g,key==='a'?'PM10':'PM2.5',selected,rows);
 for(let i=0;i<scale.colors.length;i++){
  const lo=i===0?0:bounds[i-1],hi=Math.min(range.max,bounds[i]??range.max);if(hi<=lo)continue;
  out+=spanRect(g,y(hi),y(lo)-y(hi),'graph-band',attr('style','fill:var(--'+scale.colors[i]+')'));
  if(i>0)out+=spanLine(g,y(lo),'graph-threshold');
 }
 out+=plotTicks(g,range)+txt(g.left-5,g.top-5,'㎍/㎥','graph-unit','end')+lineMarkup(rows,key,g,y,'graph-pm')+timeTicks(g,rows,false)+nowMarker(g,'㎍/㎥')+marker(g,selected)+'</svg>';
 return out;
}
function grade(v,bounds,scale){if(v===null)return {label:'미제공',color:''};const i=bounds.findIndex(b=>v<=b),j=i===-1?bounds.length:i;return {label:scale.labels[j],color:scale.colors[j]}}
export function graphReadout(rows,index,kind,scale){
 const r=rows[index];if(!r)return '';
 if(kind==='daily')return '<strong>'+esc(dailyLabel(r.t))+'</strong><span>'+esc(r.icon+' '+r.state)+'</span><span>최고 <b>'+esc(unitValue(r.max,'°'))+'</b></span><span>최저 <b>'+esc(unitValue(r.min,'°'))+'</b></span>'+(r.past?'':'<span>최대 강수 확률 <b>'+esc(unitValue(r.pop,'%'))+'</b></span>')+(r.provider?'<small>'+esc(r.provider)+'</small>':'');
 const time='<strong>'+esc(shortDate(r.t)+' '+hourLabel(r.t))+'</strong>';
 if(kind==='weather')return time+'<span>'+esc(r.icon+' '+r.state)+'</span><span>기온 <b>'+esc(unitValue(r.temp,'°'))+'</b></span>'+(r.past?'':'<span>강수 <b>'+esc(unitValue(r.pop,'%'))+'</b></span>')+(r.provider?'<small>'+esc(r.provider)+'</small>':'');
 return time+(r.provider?'<small>'+esc(r.provider)+'</small>':'')+[['PM10','a',scale.pm10],['PM2.5','b',scale.pm25]].map(([label,key,bounds])=>{
  const g=grade(r[key],bounds,scale);return '<span>'+label+' <b class="'+g.color+'">'+esc(unitValue(r[key],' ㎍/㎥'))+'</b> <small class="'+g.color+'">'+esc(g.label)+'</small></span>';
 }).join('');
}
export function graphMarkup(rows,kind,width,mode,scale,selected=0){
 if(!rows.length)return '<div class="empty">'+(kind==='daily'?'일별':'시간별')+' 예보 없음</div>';
 const detail=mode==='detail',readout='<div class="graph-readout" data-graph-readout aria-live="polite">'+graphReadout(rows,selected,kind,scale)+'</div>';
 if(kind==='daily')return '<div class="graph-legend"><span><i class="legend-temp"></i>최고기온</span><span><i class="legend-temp-low"></i>최저기온</span><span><i class="legend-pop"></i>최대 강수 확률</span></div><div class="forecast-graph-scroll">'+dailyWeatherPlot(rows,width,selected)+'</div>'+readout;
 if(kind==='weather')return '<div class="graph-legend"><span><i class="legend-temp"></i>기온</span><span><i class="legend-pop"></i>강수 확률</span></div><div class="forecast-graph-scroll">'+weatherPlot(rows,width,detail,selected)+'</div>'+readout;
 const legend='<div class="graph-legend graph-grade-legend" aria-label="미세먼지 등급">'+scale.labels.map((label,i)=>'<span><i style="background:var(--'+scale.colors[i]+')"></i>'+esc(label)+'</span>').join('')+'</div>';
 return legend+'<div class="forecast-graph-scroll"><div class="graph-pm-plots"><div class="graph-pm-title">PM10</div>'+airPlot(rows,'a',width,scale,selected)+'<div class="graph-pm-title">PM2.5</div>'+airPlot(rows,'b',width,scale,selected)+'</div></div>'+readout;
}
export function graphIndexAt(clientX,rect,viewWidth,left,plotWidth,count=24,split=-1,gap=0){
 if(!rect||!(rect.width>0)||!(plotWidth>0)||!(count>0))return null;
 let x=(clientX-rect.left)*viewWidth/rect.width;
 if(split>0&&gap>0){const start=left+split*plotWidth/count;if(x>=start&&x<start+gap)return null;if(x>=start+gap)x-=gap;}
 if(x<left||x>left+plotWidth)return null;
 return Math.min(count-1,Math.max(0,Math.floor((x-left)/plotWidth*count)));
}


// Keep the current boundary at the left edge even on wide/foldable viewports.
// Measure real content after clearing prior trailing padding; do not use an old pixel offset.
export function forecastAnchorPlan(target,end,width){
 const offset=Math.max(0,target||0),tail=offset>0?Math.max(0,Math.ceil(offset+width-end)):0;
 return {offset,tail};
}
function placeForecastAnchor(scroll,measure){
 if(!scroll||scroll.clientWidth<=0)return null;
 scroll.style.paddingRight='0px';
 const {target,end}=measure(),{offset,tail}=forecastAnchorPlan(target,end,scroll.clientWidth);
 scroll.style.paddingRight=tail+'px';
 scroll.scrollLeft=offset;
 return {offset,tail};
}
const contentX=(scroll,el)=>scroll.scrollLeft+el.getBoundingClientRect().left-scroll.getBoundingClientRect().left-(scroll.clientLeft||0);
export function alignHistoryCards(root,widths,force=false){
 for(const anchor of root.querySelectorAll('.history-start')){
  const scroll=anchor.parentElement,w=scroll?.clientWidth;
  if(!w||(!force&&widths.get(scroll)===w))continue;
  const last=scroll.lastElementChild;if(!last)continue;
  placeForecastAnchor(scroll,()=>({target:contentX(scroll,anchor),end:contentX(scroll,last)+last.getBoundingClientRect().width}));
  widths.set(scroll,w);
 }
}
export function alignGraphStart(scroll,plot,count,first){
 if(!plot||!count)return null;
 return placeForecastAnchor(scroll,()=>{
  const rect=plot.getBoundingClientRect(),svgWidth=Number(plot.dataset.plotSize),factor=svgWidth>0?rect.width/svgWidth:1,left=contentX(scroll,plot);
  // The current y-axis gutter starts before the first future point.
  const target=first>0?left+(Number(plot.dataset.plotLeft)+first*Number(plot.dataset.plotWidth)/count)*factor:0;
  return {target,end:left+rect.width};
 });
}
