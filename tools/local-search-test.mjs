import fs from 'node:fs';import assert from 'node:assert/strict';import {goatScript} from './analytics.mjs';
const base=fs.readFileSync('_app.js','utf8'),candidate=base;
const harness=fs.readFileSync('tools/app-test.mjs','utf8').split('let bad = 0')[0].replace(/^import .*;\n/gm,'');
const load=source=>new Function('fs','goatScript',harness+'\nreturn {app,phones};')({...fs,readFileSync:(file,...args)=>file==='_app.js'?source:fs.readFileSync(file,...args)},goatScript);
const {app,phones}=load(candidate);
const ids=(a,q)=>[...a.searchMatches(q).hits.keys()].sort();let n=0,bad=0;
const check=(label,f)=>{n++;try{f()}catch(e){bad++;console.error('FAIL '+label+': '+e.message.slice(0,300));}};
const aliasCases=[['սամսունգ','samsung'],['самсунг','samsung'],['այֆոն','iphone'],['айфон','iphone'],['էյսեր','acer'],['эйсер','acer'],['ռեդմի','redmi'],['редми','redmi'],['հուավեյ','huawei'],['хуавей','huawei'],['хуавэй','huawei'],['էփլ','apple'],['эппл','apple'],['сам','samsung'],['սամ','samsung'],['այֆ','iphone'],['ռեդ','redmi'],['самсунг s26','samsung s26'],['սամսունգ s26','samsung s26'],['айфон18','iphone18'],['АЙФОН 18','iphone 18'],['ռեդմի note 14','redmi note 14']];
for(const [local,latin] of aliasCases)check(local,()=>{assert.ok(ids(app,latin).length>0,'Latinpositivecontrolmustfindactualproduct');assert.deepEqual(ids(app,local),ids(app,latin));});
for(const [local,cat] of [['նոութբուք','laptop'],['նոթբուք','laptop'],['ноутбук','laptop'],['ноут','laptop'],['նոութ','laptop'],['պլանշետ','tablet'],['планшет','tablet'],['պլան','tablet']])check(local,()=>{const want=phones.filter(p=>p.category===cat&&app.offersFor(p).length).map(p=>p.id).sort();assert.ok(want.length);assert.deepEqual(ids(app,local),want);});
for(const q of ['самсунг s9999','սամսունգ s9999','айфон ноутбук','айфон 9999','մըկլք','са','սա'])check('negative '+q,()=>assert.equal(ids(app,q).length,0));
// owner 5 Dec: products are found by their other names - "+" said as plus, series short names
for(const [q,id] of [['galaxy s26 plus','samsung-galaxy-s26-plus'],['samsung s26+','samsung-galaxy-s26-plus'],['галакси s26 плюс','samsung-galaxy-s26-plus'],['iphone 16 plus','apple-iphone-16-plus'],['gta 6','ps5-grand-theft-auto-vi'],['gta vi','ps5-grand-theft-auto-vi'],['grand theft auto 6','ps5-grand-theft-auto-vi'],['fifa 26','ps5-ea-sports-fc-26'],['cod vanguard','xbox-call-of-duty-vanguard'],['spiderman 2','ps5-marvels-spider-man-2']])check('other name '+q,()=>{if(!phones.find(p=>p.id===id&&app.offersFor(p).length))return;assert.ok(ids(app,q).includes(id),q+' -> '+ids(app,q).slice(0,5));});
// owner 6 Dec: brand stuck to the model and memory written as shops do
for(const [q,id] of [['SamsungA57/8/256G','samsung-galaxy-a57'],['samsung a57 8/256','samsung-galaxy-a57'],['a57 256gb','samsung-galaxy-a57'],['SamsungGalaxyS26','samsung-galaxy-s26'],['iphone17 pro 1tb','apple-iphone-17-pro']])check('specs '+q,()=>{if(!phones.find(p=>p.id===id&&app.offersFor(p).length))return;assert.ok(ids(app,q).includes(id),q+' -> '+ids(app,q).slice(0,5));});
check('spec filters',()=>{const p=phones.find(p=>p.id==='samsung-galaxy-a57'&&app.offersFor(p).length);if(p)assert.ok(!ids(app,'samsung a57 8/1024').includes(p.id));});
check('mixedcategory',()=>{const got=ids(app,'acer ноутбук');assert.ok(got.length);assert.ok(got.every(id=>phones.find(p=>p.id===id).category==='laptop'));});
console.log(JSON.stringify({cases:n,failed:bad,mode:'production'}));if(bad)process.exit(1);console.log('LOCAL_SEARCH_PASS');
