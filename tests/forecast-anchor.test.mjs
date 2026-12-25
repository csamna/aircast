import assert from 'node:assert/strict';
import fs from 'node:fs';
import {forecastAnchorPlan,alignHistoryCards,alignGraphStart} from '../hourly-graphs.js';
// Dynamic viewport/scroll model: scrollLeft clamps to natural content plus trailing padding.
function box(width,natural){
 let x=0;const style={paddingRight:'0px'};
 const scroll={clientWidth:width,clientLeft:0,natural,style,getBoundingClientRect:()=>({left:20,width:scroll.clientWidth}),get scrollWidth(){return Math.max(scroll.clientWidth,scroll.natural+Number.parseFloat(style.paddingRight||'0'))},get scrollLeft(){return Math.min(x,Math.max(0,scroll.scrollWidth-scroll.clientWidth))},set scrollLeft(v){x=Math.max(0,Math.min(v,scroll.scrollWidth-scroll.clientWidth))}};
 const el=(left,width)=>({parentElement:scroll,getBoundingClientRect:()=>({left:20+left-scroll.scrollLeft,width})});
 return {scroll,el};
}
assert.deepEqual(forecastAnchorPlan(300,800,360),{offset:300,tail:0});
assert.deepEqual(forecastAnchorPlan(300,800,750),{offset:300,tail:250});
assert.deepEqual(forecastAnchorPlan(0,200,700),{offset:0,tail:0});
const {scroll,el}=box(360,800),anchor=el(300,100),last=el(700,100);scroll.lastElementChild=last;
const root={querySelectorAll:()=>[anchor]},widths=new WeakMap();
alignHistoryCards(root,widths);assert.equal(scroll.scrollLeft,300);assert.equal(scroll.style.paddingRight,'0px');
scroll.scrollLeft=100;alignHistoryCards(root,widths);assert.equal(scroll.scrollLeft,100,'manual scroll preserved at same width');
scroll.clientWidth=750;alignHistoryCards(root,widths);assert.equal(scroll.scrollLeft,300);assert.equal(scroll.style.paddingRight,'250px');assert.equal(anchor.getBoundingClientRect().left,20);
scroll.clientWidth=360;alignHistoryCards(root,widths);assert.equal(scroll.scrollLeft,300);assert.equal(scroll.style.paddingRight,'0px');
scroll.scrollLeft=0;alignHistoryCards(root,widths,true);assert.equal(scroll.scrollLeft,300);
const g=box(360,800),plot=g.el(0,800);plot.dataset={plotLeft:'36',plotWidth:'720',plotSize:'800'};
let plan=alignGraphStart(g.scroll,plot,36,12);assert.equal(plan.offset,276);assert.equal(plan.tail,0);
g.scroll.clientWidth=750;plan=alignGraphStart(g.scroll,plot,36,12);assert.equal(plan.offset,276);assert.equal(plan.tail,226);assert.equal(g.scroll.scrollLeft,276);
alignGraphStart(g.scroll,plot,36,0);assert.equal(g.scroll.scrollLeft,0);assert.equal(g.scroll.style.paddingRight,'0px');
const app=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8'),css=fs.readFileSync(new URL('../style.css',import.meta.url),'utf8');
assert.match(app,/new ResizeObserver/);assert.match(app,/priorKey\?\.\[0\]===String\(width\)/);assert.match(app,/onDashboard:refreshForecastLayout/);
assert.match(css,/\.map-frame-incoming\{animation:map-frame-fade 150ms/);assert.match(css,/prefers-reduced-motion:reduce/);
console.log('PASS: collapsed/folded viewport anchor and minimal trailing padding, manual scrolling, graph current y-axis gutter, responsive redraw and crossfade styles');
