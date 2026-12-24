// Deploy to Cloudflare Workers; put decoded public-data API key in secret DATA_GO_KR_KEY.
// Never publish the key. Paths and upstream arguments are fixed, not arbitrary proxy URLs.
const ORIGIN='https://csamna.github.io';
const UP='https://apis.data.go.kr';
const AIR='/B552584/ArpltnInforInqireSvc/getMsrstnAcctoRltmMesureDnsty';
const KMA='/1360000/VilageFcstInfoService_2.0/';
const POLLEN='/1360000/HealthWthrIdxServiceV3/';
function kst(d=new Date()){const t=new Date(d.getTime()+9*3600000);return {date:t.toISOString().slice(0,10).replace(/-/g,''),h:t.getUTCHours(),m:t.getUTCMinutes(),month:t.getUTCMonth()+1}}
function grid(lat,lon){const r=Math.PI/180, re=6371.00877/5, sl1=30*r,sl2=60*r,olat=38*r,olon=126*r;let sn=Math.log(Math.cos(sl1)/Math.cos(sl2))/Math.log(Math.tan(Math.PI*.25+sl2*.5)/Math.tan(Math.PI*.25+sl1*.5));let sf=Math.tan(Math.PI*.25+sl1*.5)**sn*Math.cos(sl1)/sn,ro=re*sf/Math.tan(Math.PI*.25+olat*.5)**sn,ra=re*sf/Math.tan(Math.PI*.25+lat*r*.5)**sn,th=lon*r-olon;if(th>Math.PI)th-=2*Math.PI;if(th< -Math.PI)th+=2*Math.PI;th*=sn;return {nx:Math.floor(ra*Math.sin(th)+43+.5),ny:Math.floor(ro-ra*Math.cos(th)+136+.5)}}
function headers(){return {'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Vary':'Origin'}}
function reply(x,status=200){return new Response(JSON.stringify(x),{status,headers:headers()})}
async function upstream(path,params,key){const u=new URL(UP+path);u.search=new URLSearchParams({serviceKey:key,pageNo:1,numOfRows:1000,...params});const r=await fetch(u,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('HTTP '+r.status);const raw=await r.text();let j;try{j=JSON.parse(raw)}catch{let code=raw.match(/<(?:returnReasonCode|resultCode)>\s*(\d{1,4})\s*<\//)?.[1];throw Error(code?'API '+code:'Non-JSON response')}const a=j.response;const code=String(a?.header?.resultCode??'');if(!a||!['00','0'].includes(code))throw Error(/^\d{1,4}$/.test(code)?'API '+code:'Invalid API response');let items=a.body?.items;return Array.isArray(items)?items:Array.isArray(items?.item)?items.item:items?.item?[items.item]:[]}
const pad=n=>String(n).padStart(2,'0');
export default {async fetch(req,env,ctx){const u=new URL(req.url);if(req.method==='OPTIONS')return new Response(null,{headers:headers()});if(req.method!=='GET'||u.pathname!=='/api')return reply({error:'Not found'},404);
 if(!env.DATA_GO_KR_KEY)return reply({error:'DATA_GO_KR_KEY not configured'},503);
 const station=(u.searchParams.get('station')||'').trim(),area=u.searchParams.get('area')||'',lat=Number(u.searchParams.get('lat')),lon=Number(u.searchParams.get('lon'));
 if(!u.searchParams.has('lat')||!u.searchParams.has('lon')||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180||station.length>40||(area&&!/^\d{10}$/.test(area)))return reply({error:'Invalid parameters'},400);
 const wantWeather=u.searchParams.get('weather')!=='0',wantForecast=u.searchParams.get('forecast')!=='0';
 const korea=lat>=32&&lat<=39.5&&lon>=124&&lon<=132, g=korea?grid(lat,lon):null;
 const cacheURL=new URL(u.origin+'/cache');cacheURL.search=new URLSearchParams({station,area,nx:g?.nx??'',ny:g?.ny??'',weather:wantWeather?'1':'0',forecast:wantForecast?'1':'0'});
 const cacheKey=new Request(cacheURL.href), cache=caches.default, cached=await cache.match(cacheKey);if(cached)return cached;
 // Optional Cloudflare Rate Limiting binding API_LIMIT (configure before public rollout).
 if(env.API_LIMIT){const lim=await env.API_LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'});if(!lim.success)return reply({error:'Rate limit'},429)}
 let result={errors:[],pollen:{},diagnostics:{}}, jobs=[];
 if(station)jobs.push((async()=>{try{const a=await upstream(AIR,{stationName:station,dataTerm:'DAILY',returnType:'json',numOfRows:24,ver:'1.3'},env.DATA_GO_KR_KEY);result.air=a[0]||null;if(!result.air){result.errors.push('air');result.diagnostics.air='No matching measurements'}}catch(e){result.errors.push('air');result.diagnostics.air=/^(HTTP \d{3}|API \d{1,4}|Non-JSON response|Invalid API response)$/.test(e?.message)?e.message:'Request failed'}})());
 if(korea&&g.nx>=1&&g.nx<=149&&g.ny>=1&&g.ny<=253){
 if(wantWeather)jobs.push((async()=>{try{const t=kst(new Date(Date.now()-45*60000)),a=await upstream(KMA+'getUltraSrtNcst',{...g,base_date:t.date,base_time:pad(t.h)+'00',dataType:'JSON',numOfRows:100},env.DATA_GO_KR_KEY);result.weather=Object.fromEntries(a.map(i=>[i.category,i.obsrValue]));result.weatherTime=t.date.slice(0,4)+'-'+t.date.slice(4,6)+'-'+t.date.slice(6)+' '+pad(t.h)+':00';if(!a.length)result.errors.push('weather')}catch{result.errors.push('weather')}})());
 if(wantForecast)jobs.push((async()=>{try{const t=kst(new Date(Date.now()-20*60000)),base=[2,5,8,11,14,17,20,23].filter(h=>h<=t.h).pop(),tt=base===undefined?kst(new Date(Date.now()-24*3600000)):t;const a=await upstream(KMA+'getVilageFcst',{...g,base_date:tt.date,base_time:pad(base??23)+'00',dataType:'JSON',numOfRows:1000},env.DATA_GO_KR_KEY);const forecast={};for(const i of a){const d=i.fcstDate,t=i.fcstTime;if(!d||!t)continue;const time=d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6)+'T'+t.slice(0,2)+':'+t.slice(2);(forecast[time]??={})[i.category]=i.fcstValue}result.forecast=forecast;result.forecastTime=tt.date.slice(0,4)+'-'+tt.date.slice(4,6)+'-'+tt.date.slice(6)+' '+pad(base??23)+':00';if(!a.length)result.errors.push('forecast')}catch{result.errors.push('forecast')}})());
 }
 if(area){const t=kst(new Date(Date.now()-30*60000)),h=t.h>=18?18:t.h>=6?6:18,tt=t.h<6?kst(new Date(Date.now()-24*3600000)):t;for(const [id,op] of [['oak','getOakPollenRiskIdx'],['pine','getPinePollenRiskIdx'],['weeds','getWeedsPollenRiskIdx']]){if(id==='weeds'?(t.month<8||t.month>10):(t.month<3||t.month>6))continue;jobs.push((async()=>{try{const a=await upstream(POLLEN+op,{areaNo:area,time:tt.date+pad(h),dataType:'JSON',numOfRows:10},env.DATA_GO_KR_KEY);result.pollen[id]=a[0]||null;if(!a.length)result.errors.push(id)}catch{result.errors.push(id)}})())}}
 await Promise.all(jobs);const response=reply(result);response.headers.set('Cache-Control','public, max-age='+ (result.errors.length?60:600));ctx.waitUntil(cache.put(cacheKey,response.clone()));return response
}};
