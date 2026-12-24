const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),source=fs.readFileSync(path.join(root,'app.js'),'utf8'),css=fs.readFileSync(path.join(root,'style.css'),'utf8');
const a=source.indexOf(' const detailMarkup=(date,combined)=>{'),b=source.indexOf(' const dailyForecastCard=',a);
assert.ok(a>=0&&b>a);
const code=source.slice(a,b)+'\ndetailMarkup';
const d={a:73.5,b:67.3,periods:[{label:'아침',a:66.1,b:59.9},{label:'점심',a:71,b:63.4},{label:'저녁',a:105.4,b:99.3}]};
function render({officialOnly=false,modelOnly=false,detailScale=true,available=true,combined=false}={}){
 const forecastDays=new Map([['2026-12-24',{o:available?{PM10:{grade:'보통'},PM25:{grade:'나쁨'}}:null,d:available?d:null}]]);
 const fn=vm.runInNewContext(code,{forecastDays,officialOnly,modelOnly,detailScale,dailyPeriods:d=>['아침','점심','저녁'].map((label,i)=>({label,a:d?.periods?.[i]?.a,b:d?.periods?.[i]?.b})),pollutant:v=>v??null,esc:String,hasOfficialGrade:o=>!!o,detailOfficialPair:o=>o.PM10.grade+'/'+o.PM25.grade,detailModelPair:(a,b)=>a+'/'+b,empty:s=>s});
 return fn('2026-12-24',combined);
}
const html=render(),combined=render({combined:true});assert.equal(html,combined);
assert.match(html,/official-detail[^]*공식 일평균[^]*4단계[^]*보통\/나쁨/);
assert.match(html,/model-detail[^]*모델 일평균[^]*8단계[^]*73.5\/67.3[^]*day-detail-period-heading[^]*시간대별 모델/);
assert.equal((html.match(/class="day-detail-period-row"/g)||[]).length,3);
for(const [label,time,a,b] of [['아침','06–11시',66.1,59.9],['점심','12–17시',71,63.4],['저녁','18–23시',105.4,99.3]])assert.ok(html.includes('<h5><span>'+label+'</span><small>'+time+'</small></h5>'+a+'/'+b));
assert.ok(!render({officialOnly:true}).includes('시간대별 모델'));assert.ok(!render({officialOnly:true}).includes('모델 일평균'));
assert.ok(!render({modelOnly:true}).includes('공식 일평균'));assert.ok(render({modelOnly:true,detailScale:false}).includes('4단계'));
const missing=render({available:false});assert.ok(missing.includes('시간대별 모델'));assert.equal((missing.match(/미제공/g)||[]).length,5);assert.deepEqual([...html.matchAll(/data-daily-row="([^"]+)"/g)].map(m=>m[1]),[...missing.matchAll(/data-daily-row="([^"]+)"/g)].map(m=>m[1]));
assert.match(css,/\.official-detail\{--detail-source-tone:/);assert.match(css,/\.model-detail\{--detail-source-tone:/);assert.match(css,/\.day-detail-period-row\+\.day-detail-period-row\{border-top:/);
console.log('PASS: official/model hierarchy; nested period rows; values unchanged; source preference; missing data; both daily cards');
