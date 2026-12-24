const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
const align=vm.runInNewContext(src.slice(src.indexOf('function alignDailyForecastRows('),src.indexOf('let dailyAlignFrame='))+'\nalignDailyForecastRows');
function node(key,height,badges=[],visible=true){
 return {dataset:{dailyRow:key},height,style:{},visible,badges,getClientRects(){return this.visible?[{}]:[]},getBoundingClientRect(){return {height:Math.max(parseFloat(this.style.minHeight)||0,this.height+Math.max(0,...this.badges.map(b=>b.getBoundingClientRect().height)))}},querySelectorAll(){return this.badges}};
}
function list(rows){return {querySelectorAll(s){return s==='[data-daily-row]'?rows:rows.flatMap(r=>r.badges)}}}
const a=node('grade',10,[node('',15)]),b=node('grade',10,[node('',30)]),x=node('official-average',44),y=node('official-average',60),p=node('period-0',32,[node('',15)]),q=node('period-0',32,[node('',30)]),hidden=node('grade',500,[],false),other=node('grade',11,[node('',12)]);
const root={querySelectorAll(){return [list([a,b,x,y,p,q,hidden]),list([other])]}};
align(root);
for(const r of [a,b]){assert.equal(r.style.minHeight,'40px');assert.equal(r.badges[0].style.minHeight,'30px')}
assert.equal(x.style.minHeight,'60px');assert.equal(y.style.minHeight,'60px');
assert.equal(p.style.minHeight,'62px');assert.equal(q.style.minHeight,'62px');
assert.equal(hidden.style.minHeight,'');assert.equal(other.style.minHeight,'23px');
b.badges[0].height=15;align(root);assert.equal(a.style.minHeight,'25px');assert.equal(b.style.minHeight,'25px');
assert.match(src,/showDailySourceLabel\?/);assert.match(src,/showDailyWeatherProvider\?/);
assert.match(src,/el.hidden=!expanded\}\);\s*scheduleDailyAlignment\(\)/);
console.log('PASS: wrapped labels, missing slots, resizing, hidden rows, independent cards, toggle');
