import { chromium, webkit } from 'playwright';
for (const [n,bt] of [['chromium',chromium],['webkit',webkit]]) { const b=await bt.launch();
 for (const w of [280,320,360]) for (const path of ['c/phone/','en/c/phone/samsung/','b/esim-or-nano-sim/','p/apple-iphone-17/','gin/apple-iphone-17-pro-256gb/','ru/c/tv/','']) {
  const p=await b.newPage({viewport:{width:w,height:700}});await p.goto('http://127.0.0.1:8777/'+path);await p.waitForTimeout(path?400:2500);
  const o=await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  if(o>1)console.log('FAIL',n,w,path||'home',o+'px');await p.close();}
 await b.close();}
console.log('done');
