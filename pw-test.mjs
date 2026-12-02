// Cross-browser / cross-size check of the home top area (owner 2 Dec: test every size and browser before publishing)
import { chromium, webkit, firefox } from 'playwright';
const URL = 'http://127.0.0.1:8777/?pw=1#/', OUT = '/tmp/pwt/';
const W = [[1920,1080],[1440,900],[1280,800],[1024,768],[820,1180],[390,844],[360,740]];
const fails = [];
for (const [name, bt] of [['chromium', chromium], ['webkit', webkit], ['firefox', firefox]]) {
  let b; try { b = await bt.launch(); } catch (e) { fails.push(`${name}: could not launch - ${String(e).split('\n')[0].slice(0,100)}`); continue; }
  for (const [w,h] of W) for (const scheme of ['dark','light']) {
    const ctx = await b.newContext({ viewport:{width:w,height:h}, colorScheme:scheme, reducedMotion:'reduce', deviceScaleFactor: w<800?3:2, isMobile: name!=='firefox' && w<800, hasTouch: w<800 });
    const page = await ctx.newPage(); const errs=[]; page.on('pageerror', e=>errs.push(String(e).slice(0,120)));
    try {
      await page.goto(URL, { waitUntil:'load', timeout:60000 }); await page.waitForTimeout(2500);
      await page.evaluate(()=>{[...document.querySelectorAll('button')].find(b=>/^Չթույլատրել$/.test(b.textContent.trim()))?.click()});
      await page.waitForTimeout(400);
      const tag = `${name}-${w}-${scheme}`;
      const check = async (label) => page.evaluate((label)=>{const r=[];const de=document.documentElement;
        if (de.scrollWidth>de.clientWidth+1) r.push(`${label}: page scrolls sideways (${de.scrollWidth}>${de.clientWidth})`);
        const vis=e=>e&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
        for (const e of document.querySelectorAll('.bx-deal h2,.bx-deal p,.ny-gifts h2,.ny-gifts .row>*,.bx-category h2,.bx-category p,.topnav a,.topnav button,.pcard h3,.pprice'))
          if (vis(e) && e.scrollWidth>e.clientWidth+2 && getComputedStyle(e).textOverflow!=='ellipsis' && getComputedStyle(e).overflow!=='visible') r.push(`${label}: text cut in ${e.className||e.tagName} "${e.textContent.trim().slice(0,30)}"`);
        const ad=document.querySelector('.bx-adtop'), desk=innerWidth>800;
        if (desk && !vis(ad)) r.push(`${label}: desktop ad missing`);
        if (!desk && vis(ad)) r.push(`${label}: desktop ad shown on phone`);
        if (ad && vis(ad)) { const i=ad.querySelector('img'), a=ad.getBoundingClientRect(), ir=i.getBoundingClientRect();
          if (!i.complete || !i.naturalWidth) r.push(`${label}: ad image not loaded`);
          const ratio=a.width/a.height; if (ratio<3.9) r.push(`${label}: ad slot ratio ${ratio.toFixed(2)} (banner is 4.3) - letterboxed`); }
        for (const c of [...document.querySelectorAll('.pcard')].slice(0,24)) { const bs=[...c.querySelectorAll('.pshot .badge, .pshot .fav')].filter(vis).map(e=>[e.className,e.getBoundingClientRect()]);
          for (let i=0;i<bs.length;i++) for (let j=i+1;j<bs.length;j++) { const [n1,a]=bs[i],[n2,b2]=bs[j]; if (a.left<b2.right-1&&b2.left<a.right-1&&a.top<b2.bottom-1&&b2.top<a.bottom-1) { r.push(`${label}: card tags overlap (${n1} / ${n2}) on ${c.dataset.id}`); break; } } }
        for (const t of document.querySelectorAll('.bx-deal')) { const rr=t.getBoundingClientRect(); if (rr.right>innerWidth+1) r.push(`${label}: tile overflows viewport`); }
        return r; }, label);
      fails.push(...(await check(tag)));
      await page.screenshot({ path: OUT+tag+'.png', clip:{x:0,y:0,width:w,height:Math.min(h, w<800?760:620)} });
      // force each slide type into the top tile and check it
      for (const kind of ['ad','gift']) {
        if (kind==='ad' && w>800) continue;
        const ok = await page.evaluate((kind)=>{const el=document.querySelector('.bx-deal');if(!el)return false;clearInterval(window.BX_TIMER);const d=document.createElement('div');d.innerHTML=kind==='ad'?bxAdA(AD_SLIDES[0]):nyGifts('bx-deal bx-gift ny-gifts');el.replaceWith(d.firstElementChild);return true},kind);
        if (!ok) { fails.push(`${tag}: no top tile for ${kind}`); continue; }
        await page.waitForTimeout(700);
        fails.push(...(await check(`${tag} ${kind}-slide`)));
        const t = await page.$('.bx-deal'); const bb = await t.boundingBox();
        await page.screenshot({ path: `${OUT}${tag}-${kind}.png`, clip:{x:0,y:Math.max(0,bb.y-10),width:w,height:Math.min(bb.height+20,700)} });
      }
      if (errs.length) fails.push(`${tag}: JS errors ${errs.join(' | ')}`);
    } catch (e) { fails.push(`${name}-${w}-${scheme}: ${String(e).slice(0,140)}`); }
    await ctx.close();
  }
  await b.close();
}
console.log(fails.length ? fails.join('\n') : 'ALL CLEAN');
