import assert from 'node:assert/strict';
import fs from 'node:fs';
import {setMapMessage} from '../map-player.js';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'),css=fs.readFileSync(new URL('../style.css',import.meta.url),'utf8');
for(const [prefix,stamp] of [['forecast-map','issue'],['radar-map','latest']]){
 const timeline=html.match(new RegExp('<div class="forecast-map-timeline"><strong id="'+prefix+'-time">[^<]*</strong><div class="map-timeline-state">([\\s\\S]*?)</div></div>'))?.[1];
 assert.ok(timeline);const ids=[prefix+'-status',prefix+'-progress',prefix+'-'+stamp];assert.ok(ids.every(id=>timeline.includes('id="'+id+'"')));
 assert.ok(timeline.indexOf(ids[0])<timeline.indexOf(ids[1])&&timeline.indexOf(ids[1])<timeline.indexOf(ids[2]));
 for(const suffix of ['status','progress'])assert.equal((html.match(new RegExp('id="'+prefix+'-'+suffix+'"','g'))||[]).length,1);
}
assert.match(css,/\.forecast-map-timeline\{[^}]*height:22px;min-height:22px/);
assert.match(css,/\.map-timeline-state\{[^}]*height:22px/);
assert.match(css,/\.map-timeline-state small\{[^}]*text-overflow:ellipsis;white-space:nowrap/);
assert.match(css,/\.map-line-status:not\(:empty\)~small,\.map-line-progress:not\(:empty\)~\.map-line-stamp\{display:none\}/);
assert.doesNotMatch(html,/<p id="(?:forecast|radar)-map-(?:progress|status)"/);
const e={};setMapMessage(e,'영상 목록 불러오는 중');assert.equal(e.textContent,e.title);setMapMessage(e,'');assert.equal(e.title,'');
console.log('PASS: two maps use the existing fixed-height timeline slot; loading, progress and issue are exclusive; no conditional status rows');
