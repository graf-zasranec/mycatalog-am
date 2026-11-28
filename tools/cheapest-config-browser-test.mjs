import assert from'node:assert/strict';import{spawn}from'node:child_process';import fs from'node:fs';import{chromium,firefox,webkit}from'playwright';import{launchOptions}from'./test-browser.mjs';
const base=process.env.CHEAPEST_BASE||'http://127.0.0.1:8767',server=process.env.CHEAPEST_BASE?null:spawn(process.execPath,['serve.mjs','8767'],{stdio:'ignore'});if(server)await new Promise(r=>setTimeout(r,700));
const {offers}=JSON.parse(fs.readFileSync('data/prices.json'));
const inStock=id=>(offers[id]||[]).filter(o=>o.inStock!==false&&!o.preorder&&+o.price>0);
const lowest=rows=>Math.min(...rows.map(o=>+o.price));
const id='apple-iphone-18-pro',rows=inStock(id),minimum=lowest(rows);let checks=0;
try{for(const name of(process.env.CHEAPEST_ENGINES||'chromium,webkit').split(',')){const b=await({chromium,firefox,webkit})[name].launch(await launchOptions(name));try{for(const lang of ['en','hy','ru']){const c=await b.newContext({viewport:{width:name==='chromium'?1440:390,height:900},serviceWorkers:'block',reducedMotion:'reduce'});await c.addInitScript(()=>Object.defineProperty(navigator,'doNotTrack',{get:()=> '1'}));const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
const read=()=>p.locator('.pprice2 .pp-row>b').innerText().then(s=>Number(s.replace(/\D/g,'')));
const cheapest=async()=>{await p.waitForSelector('#hpShot');await p.waitForFunction(min=>Number(document.querySelector('.pprice2 .pp-row>b')?.textContent.replace(/\D/g,''))===min,minimum);assert.equal(await read(),minimum);const sims=[...new Set(rows.filter(o=>+o.price===minimum&&typeof o.esim==='boolean').map(o=>o.esim))];if(sims.length===1)assert.equal(await p.locator('[data-esim="'+Number(sims[0])+'"]').getAttribute('aria-pressed'),'true');assert.ok(await p.locator('[data-storage][aria-pressed="true"]').count(),'a default capacity is selected');checks+=3};
try{await p.goto(base+(lang==='hy'?'/':`/${lang}/`),{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>document.documentElement.dataset.appReady==='true');const feature=p.locator('[data-bx-deal]').first();
const featured=await feature.evaluate(el=>({id:el.dataset.bxDeal,price:Number(el.querySelector('.bx-price').textContent.replace(/\D/g,''))}));
assert.equal(featured.price,lowest(inStock(featured.id)),'feature shows the cheapest price for the displayed product');
await feature.click();
await p.waitForURL(url=>url.hash==='#/p/'+featured.id);
await p.waitForFunction(price=>Number(document.querySelector('.pprice2 .pp-row>b')?.textContent.replace(/\D/g,''))===price,featured.price);
checks+=2;
await p.evaluate(()=>location.hash='#/');
await p.locator('.pcard[data-id="'+id+'"] h2 a').click();await cheapest();
await p.locator('[data-storage="2048"]').click();assert.equal(await p.locator('[data-storage="2048"]').getAttribute('aria-pressed'),'true');assert.ok(await read()>=minimum);checks+=2;
await p.locator('.product-page [data-cmp-btn="'+id+'"]').first().click();await p.evaluate(()=>location.hash='#/compare');await p.locator('.ctable').waitFor();await p.locator('.ccol [data-cmp-open="'+id+'"]').click();await p.waitForSelector('.product-page');assert.equal(await p.locator('[data-storage="2048"]').getAttribute('aria-pressed'),'true','explicit comparison selection retained');checks++;
{const back=p.locator('.product-page .navrow>a').first();if(await back.isVisible())await back.click();else await p.evaluate(()=>location.hash='#/');}await p.locator('#gridbox').waitFor();await p.locator('.pcard[data-id="'+id+'"] h2 a').click();await cheapest();assert.deepEqual(errors,[]);checks++;console.log(name+'/'+lang+':cheapest feature,manual options,comparison,reopen OK');
}finally{await c.close()}}}finally{await b.close()}}
console.log('CHEAPEST_BROWSER_PASS:'+checks+'checks')}finally{server?.kill()}
