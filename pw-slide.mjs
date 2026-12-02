import { chromium, webkit } from 'playwright';
const probe = () => new Promise(res => {
  const L = []; const t0 = performance.now();
  const f = () => { const els = document.querySelectorAll('.bx-deal'); const de = document.documentElement;
    L.push([els.length, de.scrollWidth - de.clientWidth, ((els[0] && els[0].querySelector('h2') && els[0].querySelector('h2').innerText) || (els[0] && els[0].className) || '').slice(0, 12)]);
    if (performance.now() - t0 < 15000) requestAnimationFrame(f);
    else res({ frames: L.length, maxTiles: Math.max(...L.map(x => x[0])), maxSideways: Math.max(...L.map(x => x[1])), switches: L.filter((x, i) => i && x[2] !== L[i - 1][2]).length }); };
  requestAnimationFrame(f); });
for (const [n,bt] of [['chromium',chromium],['webkit',webkit]]) { const b=await bt.launch();
 for (const [w,h] of [[390,844],[1440,900],[280,653]]) { const p=await b.newPage({viewport:{width:w,height:h},reducedMotion:'no-preference'});
  await p.goto('http://127.0.0.1:8777/?sl=1#/');await p.waitForTimeout(1200);await p.mouse.move(2,h-2);
  const r=await p.evaluate(probe);console.log(n,w,JSON.stringify(r));await p.close();}
 await b.close();}
