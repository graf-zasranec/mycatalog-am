import fs from'node:fs';import assert from'node:assert/strict';import {categorySeed,mergeCatalogue,installCatalogueLoader}from'./product-startup.mjs';import {restoreCatalogue}from'./compact-data.mjs';
const products=[{id:'phone-a',brand:'A',name:'Phone A',category:'phone',_detailChunk:0,variants:[{storage:256}],connectivity:{bluetooth:'5.4'}},{id:'phone-b',brand:'B',name:'Phone B',category:'phone',_detailChunk:1,variants:[{storage:512}]},{id:'laptop-a',brand:'C',name:'Laptop A',category:'laptop',_detailChunk:2,variants:[{storage:1024}],chipset:{name:'Real CPU'}}];
const maps={IMGDATA:Object.fromEntries(products.map(p=>[p.id,'images/cut/'+p.id+'__main.webp'])),THUMBDATA:{},COLORIMG:{},COLORTHUMB:{},PBOX:{}};
const prices={generated:'2026-10-27',shops:{shop:{name:'Shop'}},offers:Object.fromEntries(products.map((p,i)=>[p.id,[{price:100+i,storage:p.variants[0].storage,shop:'shop'}]]))};
const full=categorySeed(products,maps,prices,[],null),seed=categorySeed(products,maps,prices,[],'phone');const d=restoreCatalogue(seed.catalogue);
assert.deepEqual(d.DATA.map(p=>[p.id,p.brand,p.name,p.category,p._detailChunk]),products.map(p=>[p.id,p.brand,p.name,p.category,p._detailChunk]));assert.deepEqual(d.DATA[0],products[0]);assert.equal(d.DATA[2].chipset,undefined);assert.deepEqual(Object.keys(seed.prices.offers),['phone-a','phone-b']);assert.deepEqual(Object.keys(d.IMGDATA),['phone-a','phone-b']);assert.throws(()=>categorySeed(products,maps,prices,[],'unknown'));
const target={...d,PRICES:structuredClone(seed.prices),DROPS:[]},identity=target.DATA[0];Object.assign(identity,{body:{height:160},specNA:{'camera.front':'Manufacturer does not publish'}});target.PRICES.offers['phone-a']=[{...prices.offers['phone-a'][0],url:'https://shop/exact-product'}];
mergeCatalogue(target,full,[0],restoreCatalogue);assert.strictEqual(target.DATA[0],identity,'retain model identity for BY_ID and event closures');assert.equal(identity.body.height,160);assert.ok(identity.specNA);assert.equal(target.PRICES.offers['phone-a'][0].url,'https://shop/exact-product','do not strip hydrated source URLs');assert.deepEqual(target.DATA[2],products[2]);assert.deepEqual(target.PRICES.offers['laptop-a'],prices.offers['laptop-a']);assert.deepEqual(target.IMGDATA,maps.IMGDATA);
const wrong=categorySeed(products.slice(0,2),maps,prices,[],null),before=JSON.stringify(target);assert.throws(()=>mergeCatalogue(target,wrong,[],restoreCatalogue),/identity/);assert.equal(JSON.stringify(target),before,'reject wrong-version identity before mutating anything');
const scripts=[],host={betterDetailChunks:[0],document:{createElement:()=>({remove(){this.removed=true}}),head:{appendChild:s=>scripts.push(s)}}};const state=installCatalogueLoader(target,'full.js',restoreCatalogue,mergeCatalogue,host);const first=state.load();assert.strictEqual(state.load(),first,'share simultaneous global intents');scripts[0].onerror();await assert.rejects(first);assert.equal(state.ready,false);assert.equal(state.request,null,'failed requests are retryable');const retry=state.load();host.betterApplyCatalogue(full);scripts[1].onload();await retry;assert.equal(state.ready,true);await state.load();assert.equal(scripts.length,2,'already ready does not fetch again');
console.log('PRODUCT_STARTUP_PASS: complete identities/category, exact hydration, preserved full details, mismatched versions and retry/deduplication');

// Product heads must remove the whole home-image preload, including quoted media comparisons.
const buildSource=fs.readFileSync('build.mjs','utf8');
const removeHomePreload=buildSource.split('\n').find(line=>line.includes('.replace(/<link')&&line.includes('as="image"'));
assert.ok(removeHomePreload);
const stripHomePreload=new Function('html','return html'+removeHomePreload.trim());
for(const media of ['(width > 800px)','(width < 801px)','(max-width:800px)']) {
 const css='<link rel="stylesheet" href="/ui.css">';
 assert.equal(stripHomePreload(`<link rel="preload" as="image" media="${media}" imagesrcset="photo.webp 400w" fetchpriority="high">`+css),css,'preload attribute text must never leak into the product body');
}
