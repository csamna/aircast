import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kasiSupported,selectSun} from '../sun-data.js';
const place={lat:37.5791,lon:126.9368},now=Date.parse('2026-12-24T22:00:00+09:00');
const official={date:'2026-12-24',lat:'37.5791',lon:'126.9368',sunrise:'07:44',sunset:'17:19',location:'서울'};
const model={utc_offset_seconds:32400,daily:{time:['2026-12-23','2026-12-24','2026-12-25'],sunrise:['2026-12-23T07:40','2026-12-24T07:46','2026-12-25T07:47'],sunset:['2026-12-23T17:20','2026-12-24T17:21','2026-12-25T17:22']}};
assert.equal(selectSun(place,official,model,now).provider,'한국천문연구원');
assert.equal(selectSun(place,official,null,now).sunrise,'07:44');
for(const bad of [null,{...official,date:'2026-12-23'},{...official,lat:'37.0000'},{...official,sunset:'25:00'}]){
 const result=selectSun(place,bad,model,now);assert.equal(result.provider,'Open-Meteo');assert.equal(result.sunrise,'07:46');
}
assert.equal(selectSun(place,official,model,now+4*3600000).sunrise,'07:47');
assert.equal(selectSun(place,null,{...model,daily:{...model.daily,sunrise:['2026-12-23T07:40','2026-12-23T07:46']}},now),null);
assert.equal(kasiSupported({lat:26.21,lon:127.68}),false);
assert.equal(selectSun({lat:26.21,lon:127.68},official,model,now).provider,'Open-Meteo');
assert.equal(selectSun(place,null,null,now),null);
const src=readFileSync(new URL('../app.js',import.meta.url),'utf8');assert.match(src,/wantSun=enabled\('sun'\)&&kasiSupported/);assert.match(src,/sun:wantSun\?'1':'0'/);
assert.ok(JSON.parse(readFileSync(new URL('../version.json',import.meta.url),'utf8')).files.includes('sun-data.js'));
console.log('PASS: official priority, exact local date/coordinates, invalid/absent fallback, overseas, midnight, missing data, release module');
