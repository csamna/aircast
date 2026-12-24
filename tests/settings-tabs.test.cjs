const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const css=fs.readFileSync(path.join(root,'style.css'),'utf8');
const start=app.indexOf('function bindSettingsTabs(dialog){'),end=app.indexOf('const settingsTabs=bindSettingsTabs',start);
assert.ok(start>=0&&end>start);
const ids=['screen','cards','data','link','update'];
const groups={screen:['theme','marginTop','marginBottom'],cards:['moduleSettings','hidePollen'],data:['airScale','weatherSource','airSource','airForecastSource','weekSource'],link:['proxy','airRegion','station','area'],update:['pwa-current-version','pwa-latest-version','pwa-check-update','pwa-apply-update','pwa-update-status']};
for(const id of ids){
 const panel=html.match(new RegExp('<section role="tabpanel"[^>]*id="settings-panel-'+id+'"[^>]*>([\\s\\S]*?)(?=<section role="tabpanel"|<div class="settings-footer")'));
 assert.ok(panel,'missing panel '+id);
 for(const field of groups[id])assert.ok(panel[1].includes('id="'+field+'"'),field+' belongs to '+id);
}
for(const field of [...Object.values(groups).flat(),'saveSettings']){
 const count=[...html.matchAll(new RegExp('id="'+field+'"','g'))].length;assert.equal(count,1,field+' must be unique');
}
assert.match(html,/<div class="settings-footer"><button[^>]*id="saveSettings"/);
assert.match(css,/#settings\[open\]\{display:grid;grid-template-rows:auto auto minmax\(0,1fr\) auto/);
const panels={}, tabs=ids.map((id,i)=>{
 const panel={hidden:i!==0,draft:'unchanged'};panels['#settings-panel-'+id]=panel;
 const attrs={'aria-controls':'settings-panel-'+id,'aria-selected':String(i===0)};
 const tab={dataset:{settingsTab:id},attrs,tabIndex:i===0?0:-1,events:{},getAttribute:n=>attrs[n],setAttribute:(n,v)=>attrs[n]=v,addEventListener(n,fn){this.events[n]=fn},focus(){this.focused=true}};
 return tab;
});
const scroller={scrollTop:100};
const dialog={querySelectorAll:()=>tabs,querySelector:s=>s==='.settings-scroll'?scroller:panels[s]};
const bind=vm.runInNewContext('('+app.slice(start,end)+')');
const controller=bind(dialog);
function selected(id){for(const tab of tabs){const active=tab.dataset.settingsTab===id;assert.equal(tab.attrs['aria-selected'],String(active));assert.equal(tab.tabIndex,active?0:-1);assert.equal(panels['#'+tab.attrs['aria-controls']].hidden,!active)}}
selected('screen');
panels['#settings-panel-screen'].draft='light';tabs[1].events.click();selected('cards');assert.equal(scroller.scrollTop,0);panels['#settings-panel-cards'].draft='changed';
tabs[4].events.click();selected('update');tabs[0].events.click();selected('screen');
assert.equal(panels['#settings-panel-screen'].draft,'light');assert.equal(panels['#settings-panel-cards'].draft,'changed');
let prevented=false;tabs[0].events.keydown({key:'ArrowLeft',preventDefault(){prevented=true}});selected('update');assert.ok(prevented&&tabs[4].focused);
tabs[4].events.keydown({key:'Home',preventDefault(){}});selected('screen');
controller.show('link');selected('link');controller.reset();selected('screen');assert.equal(scroller.scrollTop,0);
assert.match(app,/settingsBaseline=settingsSnapshot\(\);settingsTabs.reset\(\);\$\('settings'\).showModal\(\)/);
assert.match(app,/settingsTabs.show\('link'\);alert\('HTTPS/);
console.log('PASS: five tabs; unique and stable controls; one common save; fixed header/footer; keyboard navigation; draft retention; validation tab; default screen');
