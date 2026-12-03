// Runs the real _app.js under Node and asserts the behaviour the browser depends on.
//
//   node tools/app-test.mjs        (build.mjs runs this too, so a bad build fails loudly)
//
// Until now every check lived in scrape.mjs and build.mjs: the scraper was well covered and the
// 1800 lines the visitor actually touches were not. Three bugs shipped from there in one day -
// the SIM picker reading an unlabelled offer as a tray, "Where you save most" comparing two
// different configurations, and category counts left stale after the search box was cleared.
// None of them would have survived an assertion. _app.js only touches the DOM through seven
// listeners, so the whole file loads here behind a stub rather than being sliced up.
import fs from 'node:fs';
import { goatScript } from './analytics.mjs';

const rd = f => fs.readFileSync(f, 'utf8');
const phones = JSON.parse(rd('data/phones.json'));
const prices = JSON.parse(rd('data/prices.json'));
// shaped exactly as build.mjs shapes it, so the app sees what it sees in the browser
const STR = { hy: {}, ru: {}, en: {} };
for (const r of JSON.parse(rd('data/strings.json'))) { STR.hy[r.key] = r.hy; STR.ru[r.key] = r.ru; STR.en[r.key] = r.en; }
const VERD = {};
for (const { id, ...r } of JSON.parse(rd('data/verdicts.json'))) VERD[id] = r;
const TERMS = JSON.parse(rd('data/terms.json'));

const noop = () => {};
const el = () => ({ innerHTML: '', textContent: '', value: '', className: '', classList: { add: noop, remove: noop, contains: () => false },
  style: {}, dataset: {}, hidden: false, setAttribute: noop, removeAttribute: noop, getAttribute: () => null,
  focus: noop, blur: noop, appendChild: noop, insertAdjacentHTML: noop, scrollIntoView: noop, click: noop,
  addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], closest: () => null,
  getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }) });

const stub = {
  document: { addEventListener: noop, querySelector: () => el(), querySelectorAll: () => [],
              getElementById: () => el(), documentElement: el(), body: el(), title: '', hidden: false,
              createElement: () => el(), head: el() },
  window: { addEventListener: noop, scrollTo: noop, scrollY: 0, innerHeight: 800, matchMedia: () => ({ matches: false, addEventListener: noop }) },
  localStorage: { getItem: () => null, setItem: noop },
  matchMedia: () => ({ matches: false, addEventListener: noop }),
  performance: { now: () => 0 },
  setInterval: noop, setTimeout: noop, clearTimeout: noop, requestAnimationFrame: noop,
  location: { hash: '#/', href: '' }, history: { scrollRestoration: 'auto', replaceState: noop, pushState: noop },
  IMGDATA: {}, COLORIMG: {}, PAGEONLY: {}, COMPARE_WITH: {}, COMING: { when: {}, items: [] },
  HISTORY: JSON.parse(rd('data/history.json')),
};

// hand the module its data the same way build.mjs does, then ask for the pieces under test
const names = ['DATA', 'STR', 'PRICES', 'VERD', 'TERMS', ...Object.keys(stub)];
const vals = [phones, STR, prices, VERD, TERMS, ...Object.values(stub)];
const exports_ = `; return { hayMatch, searchMatches, typoDistance, suggestFor, bestTier, visibleOffers, matches, offersFor, bestOf,
  offerConfig, configPool, chooseConfig, selectionOffers, catalogOffers, catalogPrice, filterValues, initialConfig, selectedProduct, compareConfig, compareOptions, specAllowed, addLabel, counterPath,
  activeFilterCount, seenTag, pageCount, offerRow, hay, fullName, sold,
  GROUPS, FILT, filterBodies, results, specVal, tr, histSeries, deals, filterBar, askable, keepsQuery, waterOf, mpOf, hoursOf, cpuOf, bandCuts, shopRows, cdText, unsureRow, colorPhoto, cycList, gb, cardFacts,
  get st(){return st}, set st(v){st = v}, get SEL(){return SEL}, set SEL(v){SEL = v}, PMIN, PMAX };`;
// The file ends by painting the page. There is no page here, and a stub DOM deep enough to
// satisfy the renderer would be a second implementation to keep in step with the first - so the
// bootstrap call is dropped and the functions are exercised directly. Everything above it,
// including the listener wiring, still runs.
const whole = rd('_app.js');
const MARK = '\nrender();';
const cut = whole.lastIndexOf(MARK);
const src = cut > 0 ? whole.slice(0, cut) : whole;
const app = new Function(...names, src + exports_)(...vals);

let bad = 0, n = 0;
const is = (got, want, what) => {
  n++;
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) { bad++; console.log(`FAIL  ${what}\n  got  ${g}\n  want ${w}`); }
};

/* --- search: every word counts, in any order ------------------------------------------ */
prices.offers['zero-price-check'] = [
  { price: 0, storage: 128 }, { price: '0', storage: 256 },
  { price: -1, storage: 512 }, { price: 'unknown', storage: 1024 },
  { price: 99000, storage: 64 }
];
is(app.offersFor({ id: 'zero-price-check' }).map(o => o.storage), [64],
  'zero and invalid prices cannot become purchasable configuration options');
delete prices.offers['zero-price-check'];
prices.offers['unsorted-import-check'] = [
  {price: 99000, shop: 'pixel'}, {price: 45000, shop: 'viva'}, {price: 70000, shop: 'ucom'}
];
is(app.offersFor({id:'unsorted-import-check'}).map(o=>o.price), [45000,70000,99000],
  'reviewed offers appended out of order still produce an ascending price rail');
is(app.bestOf({id:'unsorted-import-check'}),45000,'an appended cheaper offer becomes the minimum');
is(prices.offers['unsorted-import-check'].map(o=>o.price),[99000,45000,70000],
  'sorting offers for display does not mutate the source records');
delete prices.offers['unsorted-import-check'];
const availabilityProduct = {id: 'availability-check', category: 'phone', variants: [{ram: 8, storage: 128}]};
prices.offers[availabilityProduct.id] = [
  {price: 47000, inStock: false, ram: 8, storage: 128, shop: 'yerevanmobile'},
  {price: 65000, inStock: true, ram: 8, storage: 128, shop: 'pixel'},
  {price: 70000, ram: 8, storage: 128, shop: 'viva'}
];
is(app.offersFor(availabilityProduct).map(o => o.shop), ['pixel', 'viva'], 'explicit sold-out records cannot reappear through hand or carried data');
is(app.bestOf(availabilityProduct), 65000, 'a cheaper sold-out price cannot become the catalogue minimum');
is(app.selectionOffers(availabilityProduct, {ram: 8, storage: 128}).length, 2, 'selected configuration excludes sold-out rows');
delete prices.offers[availabilityProduct.id];
const caseProduct = {id: 'watch-case-check',category:'watch',variantUnit:'mm',variants:[{storage:42},{storage:46}]};
prices.offers[caseProduct.id] = [
  {price:200000,storage:42}, {price:210000,storage:46}, {price:190000,storage:null}
];
is(app.selectionOffers(caseProduct,{storage:42}).map(o=>o.storage),[42],'a 42 mm Watch selection excludes 46 mm and unknown case sizes');
is(app.selectionOffers(caseProduct,{storage:46}).map(o=>o.storage),[46],'a 46 mm Watch selection excludes 42 mm and unknown case sizes');
delete prices.offers[caseProduct.id];
const fold8 = phones.find(p => p.id === 'samsung-galaxy-z-fold-8');
is(app.hayMatch(fold8, 'samsung fold'), true, 'two words, not contiguous, still match');
const delonghiP = phones.find(p => p.brand === "De'Longhi" && app.hayMatch(p, ''));
if (delonghiP) {
  is(app.hayMatch(delonghiP, 'delonghi'), true, 'brand without its apostrophe still matches (delonghi)');
  is(app.hayMatch(delonghiP, 'de longhi'), true, 'brand split in two words still matches');
  is(app.hayMatch(delonghiP, 'делонги'), true, 'Russian spelling of De\'Longhi matches');
}
const caps = phones.find(p => p.appliance?.type === 'capsule_coffee' && app.hayMatch(p, ''));
if (caps) is(app.hayMatch(caps, 'nespresso'), true, 'capsule machines answer to nespresso');
is(app.hayMatch(fold8, 'fold samsung'), true, 'word order does not matter');
is(app.hayMatch(fold8, ''), true, 'an empty query matches everything');
is(app.hayMatch(fold8, 'samsung flip'), false, 'a word that is absent fails the whole query');
is(app.hayMatch(fold8, 'samusng fold'), true, 'transposed brand letters suggest the correct model');
is(app.hayMatch(fold8, 'samsng fold'), true, 'one missing brand letter still finds the product');
is(app.hayMatch(fold8, 'samusng fold 9'), false, 'typo correction never changes a model number');
is(app.hayMatch(phones.find(p => p.id === 'apple-iphone-16-pro'), 'iphnoe 18 pro'), false,
  'a chipset number cannot substitute for the requested model number');
is(app.searchMatches('samsung fold').fuzzy, false, 'exact queries do not mix in fuzzy matches');
is(app.suggestFor('zzzzzzzzzz').length, 0, 'unrelated text does not invent suggestions');
is(app.typoDistance('iphnoe', 'iphone', 1), 1, 'adjacent transposition counts as one typo');
is(app.hayMatch(fold8, 'ＳＡＭＳＵＮＧ fold'), true, 'Unicode equivalent letters normalize correctly');

// The model code is one identity: the c in Qualcomm cannot turn X8d into X8c.
is(app.hayMatch(phones.find(p => p.id === 'honor-x8d'), 'honor x8c'), false, 'alphanumeric model suffix cannot come from chipset text');
is(app.suggestFor('honor x8b')[0]?.id, 'honor-x8b', 'exact X8b model ranks first');
is(app.suggestFor('honor x8z').length, 0, 'unavailable exact model cannot be replaced by another suffix');
is(app.hayMatch(phones.find(p => p.id === 'apple-iphone-18-pro'), 'iphone18 pro'), true, 'joined model name and number stay searchable');
is(app.hayMatch(phones.find(p => p.id === 'honor-x8b'), 'hnoor x8b'), true, 'brand typo correction preserves exact model code');

/* --- savings: the two prices must be the same thing ------------------------------------ */
const tierOf = offs => {
  const fake = { id: 'x', variants: [{ storage: 256, ram: 8 }, { storage: 512, ram: 8 }] };
  prices.offers.x = offs;
  const r = app.bestTier(fake);
  delete prices.offers.x;
  return r;
};
is(tierOf([{ id: 'x', price: 500, storage: 256, esim: true }, { id: 'x', price: 900, storage: 256, esim: false }]),
   null, 'an eSIM price and a tray price are not a saving');
is(tierOf([{ id: 'x', price: 500, storage: null }, { id: 'x', price: 900, storage: null }]),
   null, 'unstated capacity on a product sold in two sizes is not a saving');
is(tierOf([{ id: 'x', price: 500, storage: 256, esim: true }, { id: 'x', price: 700, storage: 256, esim: true }])?.gap,
   200, 'two eSIM prices at one capacity are');

/* --- the SIM picker: three states, not two --------------------------------------------- */
const p17 = phones.find(p => p.id === 'apple-iphone-17-pro-max');
app.SEL = { id: p17.id, color: null, storage: null, ram: null, esim: false };
const trays = app.visibleOffers(p17);
is(trays.every(o => o.esim === false), true, 'the tray button shows only offers that state a tray');
app.SEL = { ...app.SEL, esim: true };
is(app.visibleOffers(p17).every(o => o.esim === true), true, 'the eSIM button shows only stated eSIM');
const unstated = app.offersFor(p17).filter(o => o.esim === undefined).length;
// data-dependent: once every shop names its build (28 Nov) there is nothing left to hide
is(unstated === 0 || trays.length < app.offersFor(p17).length, true,
   'an offer whose build nobody stated backs neither button');

/* --- compare inferred SIM prices -------------------------------------------------------- */
// Per shop, and only per shop: the tray build generally costs at least the eSIM build of
// the same phone at the same capacity. Across shops it says nothing - iBolit's 512 GB tray at
// 445,000 is under Pixel's 512 GB eSIM at 465,000 because iBolit is cheaper, not because either
// price is wrong, and comparing the two cheapest numbers in the country reported that as a bug.
for (const p of phones) {
  const offs = app.offersFor(p);
  for (const c of new Set(offs.map(o => o.storage))) {
    // Colour too. iBolit sells the iPhone 18 Pro 256 GB tray in Glacier, Silver and Black at
    // 799,000 and the eSIM only in Burgundy at 879,000: there is no colour it sells both ways,
    // so the 80,000 between them is a colour difference, a SIM difference, or both, and nothing
    // on either page separates them. Comparing them anyway invents a reading of that gap.
    for (const s of new Set(offs.map(o => o.shop))) for (const col of new Set(offs.map(o => o.color))) {
      const at = offs.filter(o => o.storage === c && o.shop === s && o.color === col);
      const e = at.filter(o => o.esim === true).map(o => o.price);
      const t = at.filter(o => o.esim === false).map(o => o.price);
      if (!e.length || !t.length) continue;
      // owner 2026-11-28: shops that name the build (scrape.mjs SIM_NAMED_SHOPS) are trusted even
      // when their tray is the cheaper one - iBolit's 17 Pro Max 512 Silver "Sim" 609,000 vs eSIM 610,000
      if (['ibolit', 'yerevanmobile', 'appzone', 'mobilecentre', 'planet3d', 'pixel', 'allsell'].includes(s)) continue;
      n++;
      if (Math.min(...t) < Math.min(...e)) { bad++; console.log(`FAIL  ${p.id} ${c} at ${s}: tray ${Math.min(...t)} is below eSIM ${Math.min(...e)}`); }
    }
  }
}

/* --- filters and paging ---------------------------------------------------------------- */
app.st = { ...app.st, brands: [], scrs: [], pmin: app.PMIN, pmax: app.PMAX, ram: 0, stor: 0, batt: 0, hz: 0, g5: false, nfc: false };
is(app.activeFilterCount(), 0, 'nothing selected counts as no filters');
app.st = { ...app.st, brands: ['Apple'], g5: true };
is(app.activeFilterCount(), 2, 'the button counts what is actually narrowing the list');
is([app.pageCount(0), app.pageCount(36), app.pageCount(37)], [1, 1, 2], 'paging rounds up and never returns 0');

/* --- freshness is not borrowed --------------------------------------------------------- */
const today = (prices.generated || '').slice(0, 10);
is(/\d\d\.\d\d/.test(app.seenTag({ seen: today })), true, 'a price read today shows its date too (owner, 2026-10-02)');
is(/by hand|ձեռքով|вручную/.test(app.seenTag({})), true, 'a hand-recorded price says so');
is(/\d\d\.\d\d/.test(app.seenTag({ seen: '2026-01-09' })), true, 'an older price shows its own day');

/* --- filters are questions about THIS category ----------------------------------------- */
// A pair of AirPods has no RAM and no screen. The bar used to offer both because the numbers
// varied across whatever happened to be in view, which is not the same as the question making
// sense. These read the real bar, so a new category cannot quietly reintroduce it.
const barKeys = cat => {
  app.st = { ...app.st, cat, fopen: true, q: '' };
  const h = app.filterBar();
  return [...h.matchAll(/data-drop="([^"]+)"/g)].map(m => m[1])
    .concat([...h.matchAll(/class="toggle" data-f="([^"]+)"/g)].map(m => m[1]))
    .filter(k => k !== 'sort');
};
const hasNone = (keys, banned) => banned.filter(k => keys.includes(k));
is(hasNone(barKeys('headphones'), ['ram', 'stor', 'batt', 'hz', 'scr']), [], 'headphones are not asked about RAM or screens');
is(hasNone(barKeys('watch'), ['ram', 'batt', 'hz', 'cam']), [], 'a watch is not asked about refresh rate or RAM');
is(hasNone(barKeys('laptop'), ['cam', 'g5', 'nfc']), [], 'a laptop is not asked about 5G or cameras');
is(barKeys('phone').includes('cam'), true, 'phones are asked about the camera');
is(barKeys('laptop').includes('cpu') && barKeys('laptop').includes('gpu'), true, 'laptops are asked about CPU and GPU');
is(barKeys('headphones').includes('anc'), true, 'headphones are asked about noise cancelling');
// e-catalog's phone column (2026-10-24): charging watts, wireless charging, card slot, water
is(['chg', 'wless', 'sd', 'water'].filter(k => !barKeys('phone').includes(k)), [], 'phones are asked about charging, card slot and water resistance');
is(barKeys('laptop').includes('hz'), true, 'laptops are asked about refresh rate');
is(barKeys('vacuum').includes('apower'), true, 'vacuums are asked about power');
// sections with no spec questions before (2026-10-24): glasses by frame and lens, and a type for
// the two sections whose name undersells them
is(['gstyle', 'glens'].filter(k => !barKeys('smartglasses').includes(k)), [], 'smart glasses are asked frame and lenses');
is(barKeys('console').includes('kind') && barKeys('drone').includes('kind'), true, 'consoles and drones are asked their type');
is(phones.filter(p => p.category === 'drone' && /\bmic\b/i.test(p.name)).map(p => app.FILT.kind.of(p)).filter(k => k !== 'mic'), [], 'every DJI Mic is a microphone, Mic Mini 2 included');
// e-catalog's headphone column: what kind, wired or not, which plug, gaming
is(['hform', 'hconn', 'hplug', 'gaming'].filter(k => !barKeys('headphones').includes(k)), [], 'headphones are asked type, connection, connector, gaming');
is(barKeys('speaker').includes('spk'), true, 'speakers are asked what kind');
is(barKeys('laptop').includes('res'), true, 'laptops are asked the screen resolution');
is(phones.filter(p => p.category === 'earbuds').map(p => p.id), [], 'earbuds and headphones are one section');
is(phones.filter(p => p.category === 'headphones' && !p.audio?.form).map(p => p.id), [], 'every headphone has a type (node tools/audio.mjs)');
const wired = phones.filter(p => p.audio?.conn === 'wired').map(p => p.id);
is(['apple-earpods-usb-c', 'samsung-eo-ic100-usb-type-c'].filter(id => !wired.includes(id)), [], 'EarPods and the Samsung Type-C earphones are wired');
is(/data-shop="istyle" data-pid="apple-iphone-17-pro" data-price="455000"/.test(app.offerRow({ shop: 'istyle', url: 'https://istyle.am/x', price: 455000 }, 455000, 0, null, '', { id: 'apple-iphone-17-pro' })), true, 'shop links carry shop, product and price for the click tracker');
// With no category chosen the page is showing phones beside fridges: only the questions that
// apply to a purchase rather than to hardware survive.
// With no category the bar used to offer nothing but brand, price and shop, which read as a
// catalogue that had lost its filters. It offers the spec questions now; what protects the
// AirPods from a RAM filter is still the rule below - the items in view have to DIFFER on it.
is(barKeys('').length > 3, true, 'the whole catalogue can still be asked spec questions');
is(hasNone(barKeys('headphones'), ['ram', 'stor', 'cpu', 'gpu']), [], 'headphones are not asked about RAM or CPUs');
is(barKeys('').includes('shop'), true, 'the shop filter applies everywhere');
// every option the bar offers has to lead somewhere: one taken from a product no shop sells
// today (hidden from the grid) emptied the page - Meta, Starlink, Karcher (2026-10-24)
{
  const dead = [], clean = { ...app.st, q: '', fopen: true, pmin: app.PMIN, pmax: app.PMAX };
  for (const k in app.FILT) if (app.FILT[k].kind === 'set') clean[app.FILT[k].arr] = []; else clean[k] = 0;
  for (const cat of ['', ...new Set(phones.map(p => p.category || 'phone'))]) {
    app.st = { ...clean, cat };
    app.filterBodies.clear();
    const bar = app.filterBar();
    for (const k of ['brand', 'cpu']) for (const [, v] of (bar + [...app.filterBodies.values()].join('')).matchAll(new RegExp(`data-f="${k}" value="([^"]+)"`, 'g'))) {
      app.st = { ...clean, cat, [k === 'brand' ? 'brands' : 'cpus']: [v.replace(/&#39;/g, "'").replace(/&amp;/g, '&')] };
      if (!app.results().length) dead.push(`${cat || 'all'}:${k}:${v}`);
    }
  }
  is(dead, [], 'no brand or CPU option leads to an empty page');
}
app.st = { ...app.st, cat: '', fopen: false };

// Construct asks the same questions the bar does, so a watch is not asked about milliamp-hours
is([app.askable('batt','watch'), app.askable('hz','watch'), app.askable('touch','laptop'), app.askable('touch','phone')],
   [false, false, true, false], 'Construct and the filter bar agree on what a category can be asked');

/* --- screen bands are cut from the category, not from phones --------------------------- */
const pb = app.bandCuts('phone'), lb = app.bandCuts('laptop');
is(pb[1] < 9 && lb[0] > 9, true, 'a laptop band is not a phone band');
const monitorBands = size => app.FILT.scr.all({display:{size}}, {cat:'monitor'});
is([23.9,24,26.99,27,31.9,32,34,49].map(monitorBands),
  [['22~24'],['24~27'],['24~27'],['27~30'],['30~32'],['32~34'],['34~40'],['45~']],
  'screen ranges place each exact boundary in the next band');
const xiaomiMini = phones.find(p => p.id === 'xiaomi-gaming-monitor-g-pro-27i');
const monitorState = {...app.st, cat:'monitor',scrs:['27~30'],q:'',brands:[],shops:[],ram:0,stor:0,pmin:0,pmax:Infinity};
is(app.matches(xiaomiMini, monitorState), true, 'monitor range filters include the lower boundary');
is(app.matches({...xiaomiMini,display:{...xiaomiMini.display,size:30}}, monitorState), false,
  'monitor range filters exclude the upper boundary');
is(app.FILT.panel.of(xiaomiMini), 'Mini-LED', 'Mini LED classification takes precedence over the underlying IPS panel');
const mixedDisplay = {id:'mixed-display-fixture',category:'laptop',display:{type:'Mini-LED'},variants:[]};
prices.offers[mixedDisplay.id] = [
  {shop:'notebookcentre',price:499000,configSpecs:{display:{type:'IPS'}}},
  {shop:'redstore',price:759000,configSpecs:{display:{type:'Mini-LED'}}}
];
const miniFilter = {...monitorState,cat:'laptop',scrs:[],panels:['Mini-LED']};
is(app.catalogPrice(mixedDisplay, miniFilter),759000,'Mini LED catalogue price uses only matching display offers');
is(app.matches(mixedDisplay,{...miniFilter,shops:['notebookcentre']}),false,'panel and shop filters match the same offer');
delete prices.offers[mixedDisplay.id];



/* --- the readings behind the new filters ----------------------------------------------- */
const w = ip => app.waterOf({ body: { ip } });
is([w('IP68'), w('IPX4'), w('IP52'), w('5 ATM'), w('IP6X, 50 m water resistant'), w('')],
   ['dip', 'splash', null, 'dip', 'dip', null], 'water resistance reads the water digit, not the dust one');
is(app.mpOf({ camera: { main: '48MP Fusion, 24mm, f/1.78, OIS' } }), 48, 'the main camera number');
is(app.mpOf({ camera: {} }), null, 'no camera block, no number invented');
is(app.hoursOf({ battery: { life: '8.5 hours (30 with the case)' } }), 8.5, 'battery life is the buds\' own figure');
is(app.cpuOf({ chipset: { name: 'Intel Core i5-13500H' } }), 'Intel Core i5', 'CPU cut at the tier');
is(app.cpuOf({ chipset: { name: 'Apple M5 Pro' } }), 'Apple M5 Pro', 'M5 Pro is not an M5');

/* --- a card shows one price per shop, cheapest first ------------------------------------ */
const withOffers = phones.find(p => new Set((prices.offers[p.id] || []).map(o => o.shop)).size > 2);
const rws = app.shopRows(withOffers, 3);
is(new Set(rws.map(r => r[0])).size, rws.length, 'one row per shop');
is(rws.map(r => r[1]).every((v, i, a) => !i || v >= a[i - 1]), true, 'cheapest shop first');

/* --- a figure the data flags as unconfirmed says so ------------------------------------ */
const uns = { unsure: ['battery.capacity', 'connectivity'] };
is(app.unsureRow(uns, 'f.capacity'), true, 'an unconfirmed field is marked');
is(app.unsureRow(uns, 'f.wifi'), true, 'a whole unconfirmed block covers its rows');
is(app.unsureRow(uns, 'f.weight'), false, 'a confirmed field is not marked');
is(app.unsureRow({}, 'f.capacity'), false, 'nothing flagged, nothing marked');

/* --- no spec cell prints a formatted hole ---------------------------------------------- */
// The comparison read the getters raw and showed "undefined × undefined × undefined mm" and
// "NaN mAh" for every laptop and earbud missing a field. Every getter, every product.
const holes = [];
for (const p of phones) for (const [, defs] of app.GROUPS) for (const [k, get] of defs) {
  const v = app.specVal(get, p);
  if (v != null && /undefined|NaN|null/.test(String(v))) holes.push(p.id + ' ' + k);
}
is(holes.slice(0, 3), [], 'no spec value renders undefined / NaN / null');
is(app.specVal(p => p.body.height + ' mm', { body: {} }), null, 'a missing dimension is no row, not "undefined mm"');
is(app.specVal(() => { throw 0; }, {}), null, 'a getter that throws is no row');

// Manufacturer feature-phone memory is published in MB, not fractional GB.
{
  const lang = app.st.lang;
  const feature = {category:'phone',variants:[{ram:4/1024,storage:16/1024}]};
  const memory = app.GROUPS.find(([key])=>key==='sec.memory')[1];
  for(const [locale,unit] of [['en','MB'],['ru','МБ'],['hy','ՄԲ']]) {
    app.st.lang=locale;
    is(app.gb(16/1024), '16 '+unit, 'sub-GB storage keeps manufacturer MB units '+locale);
    is(app.specVal(memory.find(([key])=>key==='f.ram')[1],feature),'4 '+unit,'RAM specs use MB '+locale);
    is(app.cardFacts(feature,feature.variants[0])[0], '4 '+unit+' / 16 '+unit, 'card memory keeps both small units '+locale);
  }
  app.st.lang='en';
  is(app.gb(128),'128 GB','ordinary storage formatting remains');
  is(app.gb(1024),'1 TB','terabyte formatting remains');
  is(app.gb(44,'mm'),'44 mm','watch case sizes remain');
  app.st.lang=lang;
}

/* --- the price chart follows the size that was picked ---------------------------------- */
// The old chart drew the cheapest of ANY size against the dearest of any, so a 1 TB listing
// moved it and picking 512 GB did not. Each day now keeps a price per size.
const i17 = phones.find(p => p.id === 'apple-iphone-17');
const s256 = app.histSeries(i17, 256), s512 = app.histSeries(i17, 512);
is(s256.length > 5, true, 'the smallest size keeps the history recorded before per-size prices');
is(s512.every(v => v.v >= 300000), true, 'a bigger size never borrows the smaller size\'s price');
is(s512.length < s256.length, true, 'a bigger size starts from the day per-size prices began');
const historyBuild = { id: 'test-history-build', category: 'laptop', variants: [{ ram: 8, storage: 512 }, { ram: 16, storage: 512 }] };
stub.HISTORY.points[historyBuild.id] = [{ d: '2026-10-05', lo: 100000, shops: 1, t: { 512: 100000 } }];
is(app.histSeries(historyBuild, 512, null, 16).length, 0, 'selected RAM never borrows ambiguous storage-only history');

// A fixed-capacity watch's model minimum includes shops whose feed omitted flash.
const fixedHistory = {id:'test-fixed-history',category:'watch',variants:[{storage:64}]};
stub.HISTORY.points[fixedHistory.id] = [
  {d:'2026-10-20',lo:359000,shops:4,t:{base:359000,64:377000}},
  {d:'2026-10-21',lo:359000,shops:4,t:{49:359000,64:377000}},
  {d:'2026-10-22',lo:350000,shops:4,t:{32:350000,64:377000}},
];
is(app.histSeries(fixedHistory,64).map(pt=>pt.v),[359000,359000,377000],
  'fixed flash includes unlabelled shops and legacy case sizes, never a different historical flash capacity');
const screenHistory={id:'test-screen-history',category:'tablet',variants:[{storage:256,size:11},{storage:256,size:13}]};
stub.HISTORY.points[screenHistory.id]=[{d:'2026-10-20',lo:200000,shops:2,t:{'256@11':200000,'256@13':300000}}];
is(app.histSeries(screenHistory,256,13).map(pt=>pt.v),[300000],'fixed storage still isolates the selected screen');
const tierHistory={id:'test-tier-history',category:'phone',variants:[{storage:256},{storage:512}]};
stub.HISTORY.points[tierHistory.id]=[{d:'2026-10-20',lo:200000,shops:2,t:{base:200000,512:300000}}];
is(app.histSeries(tierHistory,512).map(pt=>pt.v),[300000],'unknown capacity prices never enter a multi-capacity tier');
delete stub.HISTORY.points[fixedHistory.id];
delete stub.HISTORY.points[screenHistory.id];
delete stub.HISTORY.points[tierHistory.id];

stub.COLORIMG['apple-iphone-13'] = {main:'main.webp',blue:'blue.webp',green:'green.webp',midnight:'midnight.webp',pink:'pink.webp',starlight:'starlight.webp','midnight-512':'other-build.webp',unknown:'unknown.webp'};
is(app.cycList('apple-iphone-13').map(([color])=>color).join(','), 'blue,green,midnight,pink,starlight', 'catalog dots use only the canonical declared palette, not main/configuration/unknown image keys');
stub.COLORIMG['test-edition-photo'] = { black: 'standard.webp', 'black-2048': 'galaxy.webp', white: 'digital.webp' };
is(app.colorPhoto({id:'test-edition-photo'}, 'Black', 2048), 'galaxy.webp', '2TB selects the verified special-edition photo');
is(app.colorPhoto({id:'test-edition-photo'}, 'Black', 1024), 'standard.webp', '1TB keeps its standard Black photo');
is(app.colorPhoto({id:'test-edition-photo'}, 'White', 1024), 'digital.webp', 'White uses its own digital-edition photo');
stub.COLORIMG['test-single-main'] = {main:'single.webp'};
is(app.colorPhoto({id:'test-single-main',colors:['Black']}, 'Black'), 'single.webp', 'one declared finish can use its main-only photograph without a false warning');
is(app.colorPhoto({id:'test-single-main',colors:['Black']}, 'White'), null, 'single-finish fallback never answers a different selected colour');
is(app.colorPhoto({id:'test-single-main',colors:['Black','White']}, 'Black'), null, 'multi-colour missing photos still require the general-photo warning');
stub.COLORIMG['test-single-main'].white = 'white.webp';
is(app.colorPhoto({id:'test-single-main',colors:['Black']}, 'Black'), null, 'a conflicting named photo prevents assuming the main image matches the single finish');
delete stub.COLORIMG['test-single-main'];
const xboxPhotoProduct = phones.find(p => p.id === 'xbox-series-x');
const galaxyChoice = app.chooseConfig(xboxPhotoProduct, {...app.initialConfig(xboxPhotoProduct),color:'White'},'storage',2048);
// live-data check: only meaningful while a shop prices the 2TB Black (REDstore dropped its price 2026-12-04)
if ((prices.offers['xbox-series-x'] || []).some(o => o.storage === 2048 && o.color === 'Black' && o.inStock !== false))
  is(galaxyChoice.color, 'Black', 'choosing 2TB moves an unavailable White finish to a verified Black offer');

/* --- retailer colours belong to their exact storage and RAM configuration --- */
{
  const p = { id: 'test-shop-colour-matrix', category: 'phone', colors: ['Silver', 'Black', 'Glacier'], variants: [{ram:12,storage:256},{ram:12,storage:512}] };
  prices.offers[p.id] = [
    {shop:'ucom',color:'Silver',ram:12,storage:256,price:642900},
    {shop:'ucom',color:'Black',ram:12,storage:512,price:743900},
    {shop:'other',color:null,ram:12,storage:512,price:740000}
  ];
  is(app.selectionOffers(p,{color:'Silver',ram:12,storage:512}).map(o=>o.shop), ['other'], 'Silver 512 must not borrow Ucom Black 512 price');
  is(app.selectionOffers(p,{color:'Black',ram:12,storage:512}).map(o=>o.price), [740000,743900], 'matching colour and unspecified shop colours remain available cheapest first');
}

/* --- the front page deals are real savings --------------------------------------------- */
const dl = app.deals();
is(dl.length > 3, true, 'the front page has deals to show');
is(dl.filter(d => !d.drop && !(d.loShop !== d.hiShop && d.hi > d.lo)).map(d => d.p.id), [], 'a saving is between two different shops');
is(Object.values(dl.reduce((m, d) => (m[d.p.brand] = (m[d.p.brand] || 0) + 1, m), {})).some(n => n > 3), false, 'no brand fills the row');

/* --- names stay names in translation ----------------------------------------------- */
// The colour vocabulary turned Apple's "Lightning" into "lightning-fast" and Xiaomi's "Light
// Fusion" sensor into "pale Fusion" on the Russian and Armenian pages.
for (const L of ['ru', 'hy']) {
  is(/Lightning/.test(app.tr('none, wired Lightning', L)), true, `the Lightning connector keeps its name (${L})`);
  is(/Light Fusion/.test(app.tr('50 MP, 23mm wide, Light Fusion 900 sensor', L)), true, `a sensor named Light Fusion keeps its name (${L})`);
}

/* --- the countdown counts down, and stops ---------------------------------------------- */
is(app.cdText('2000-01-01'), '', 'a date that has passed shows no clock');
is(/\d/.test(app.cdText(new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10))), true, 'a future date shows a figure');

/* --- the search box does not follow you home ------------------------------------------- */
is(app.keepsQuery('/search'), true, 'the results page keeps the query');
is(app.keepsQuery('/p/apple-iphone-17'), true, 'so does a product, so back returns to results');
is(app.keepsQuery('/'), false, 'the front page does not');
is(app.keepsQuery(''), false, 'nor does a bare url');
is(app.keepsQuery('/c/phone'), false, 'nor does a category');

/* --- coupled configurations and filtered prices --------------------------------------- */
{
  const p = {id:'__colour_cell_pair',category:'tablet',colors:['Blue','Purple','Silver','Yellow'],variants:[{ram:4,storage:64},{ram:4,storage:256}]};
  prices.offers[p.id]=[{shop:'a',price:200000,ram:4,storage:64,color:'Blue',cell:false},
    {shop:'b',price:329000,ram:4,storage:256,color:'Purple',cell:false},
    {shop:'c',price:220000,ram:4,storage:64,color:'Purple',cell:true},
    {shop:'d',price:230000,ram:4,storage:64,color:'Silver',cell:true}];
  const start={id:p.id,ram:4,storage:64,color:'Blue',cell:false};
  const purple=app.chooseConfig(p,start,'color','Purple');
  is(purple.cell,false,'colour choice keeps Wi-Fi when a Wi-Fi configuration exists');
  is(purple.storage,256,'colour choice adjusts storage when needed to retain connectivity');
  is(app.selectionOffers(p,purple)[0]?.price,329000,'colour selection quotes its available configuration');
  app.st.cmpConfigs[p.id]={...start,color:'Purple'};
  const restored=app.compareConfig(p);
  is(restored.storage,256,'saved comparison repairs old incompatible colour/storage choice');
  is(app.selectionOffers(p,restored)[0]?.price,329000,'restored comparison has a verified price');
  delete app.st.cmpConfigs[p.id];
  prices.offers[p.id]=[{shop:'a',price:200000,ram:4,storage:256,color:'Yellow',cell:false},
    {shop:'b',price:220000,ram:4,storage:64,color:'Silver',cell:true}];
  const small=app.chooseConfig(p,{id:p.id,ram:4,storage:256,color:'Yellow',cell:false},'storage',64);
  is(small.cell,true,'storage choice changes connectivity when only Cellular exists');
  is(small.color,'Silver','storage choice uses the available colour');
  is(app.selectionOffers(p,small)[0]?.price,220000,'storage transition retains a purchasable offer');
  delete prices.offers[p.id];
}
{
  // nano-texture glass is its own dearer build; picking it quotes only its offers
  const p = {id:'__nano_texture',category:'laptop',colors:['Silver'],variants:[{ram:16,storage:512}]};
  prices.offers[p.id]=[{shop:'a',price:1000000,ram:16,storage:512,color:'Silver',nt:false},
    {shop:'b',price:1150000,ram:16,storage:512,color:'Silver',nt:true}];
  const nano=app.chooseConfig(p,{id:p.id,ram:16,storage:512,color:'Silver',nt:false},'nt',true);
  is(nano.nt,true,'nano-texture choice is kept');
  is(app.selectionOffers(p,nano)[0]?.price,1150000,'nano-texture quotes the nano-texture offer');
  is(app.selectionOffers(p,{...nano,nt:false})[0]?.price,1000000,'standard glass quotes the standard offer');
  delete prices.offers[p.id];
}
{
  const p = { id: '__paired_test', category: 'phone', brand: 'Example', name: 'Pair', colors: ['Black'],
    variants: [{ ram: 8, storage: 128 }, { ram: 16, storage: 256 }], priceAmd: 100000 };
  prices.offers[p.id] = [{ shop: 'a', ram: 8, storage: 128, price: 100000 },
    { shop: 'b', ram: 16, storage: 256, price: 170000 }];
  const current = { id: p.id, ram: 8, storage: 128 };
  const next = app.chooseConfig(p, current, 'ram', 16);
  is(next.storage, 256, '16 GB RAM selects the real paired 256 GB storage');
  is(app.chooseConfig(p, next, 'ram', 8).storage, 128, '8 GB RAM returns to its real paired 128 GB storage');
  is(app.chooseConfig(p, next, 'storage', 128).ram, 8, 'storage changes adapt RAM too');
  is(app.selectionOffers(p, next)[0].price, 170000, 'selected price belongs to selected RAM/storage pair');
  is(app.selectionOffers(p, { ...next, storage: 128 }).length, 0, 'an invented 16/128 combination has no offers');
  is(app.catalogPrice(p, { ram: 16, stor: 0, shops: [] }), 170000, '16 GB filter never quotes the cheaper 8 GB offer');
  is(app.catalogOffers(p, { ram: 16, stor: 0, shops: ['a'] }).length, 0, 'shop and RAM filters must match the same offer');
  is(app.filterValues({ ...p, variants: [...p.variants, { ram: 36, storage: 5120 }] }, 'ram'), [8, 16], 'RAM filters exclude unoffered spec builds');
  is(app.filterValues({ ...p, variants: [...p.variants, { ram: 36, storage: 5120 }] }, 'storage'), [128, 256], 'storage filters exclude unoffered spec builds');
  const options = app.compareOptions(p, current);
  is(options.includes('value="128"'), true, 'comparison shows paired storage');
  is(options.includes('value="256"'), false, 'comparison hides storage unavailable with selected RAM');
  is(app.offerConfig({ ...p, variants: [{ ram: 8, storage: 256 }, { ram: 16, storage: 256 }] }, { storage: 256 }).ram,
    null, 'ambiguous unstated RAM is not inferred');
  delete prices.offers[p.id];
  for (const key of ['f.main_cam', 'f.front_cam', 'f.sim', 'f.network', 'f.nfc', 'f.wireless'])
    is(app.specAllowed(key, { category: 'laptop' }), false, `laptop comparison omits ${key}`);
  is(app.specAllowed('f.front_cam', { category: 'phone' }), true, 'phone comparisons retain front camera');
  is(app.specAllowed('f.capacity', {category:'appliance'}), true, 'battery-powered appliance retains its stated capacity');
  for (const key of ['f.wireless','f.ram','f.storage','f.front_cam']) is(app.specAllowed(key, {category:'appliance'}), false, 'vacuum omits inapplicable '+key);
  for (const key of ['f.main_cam', 'f.video', 'f.storage']) is(app.specAllowed(key, {category:'smartglasses'}), true, 'smart glasses support '+key);
  for (const key of ['f.front_cam', 'f.ram', 'f.screen_size', 'f.sim']) is(app.specAllowed(key, {category:'smartglasses'}), false, 'smart glasses omit '+key);
  for (const key of ['f.capacity', 'f.charging', 'f.wireless'])
    is(app.specAllowed(key, {category:'powerbank'}), true, 'power bank shows '+key);
  for (const key of ['f.main_cam', 'f.video', 'f.screen_size', 'f.touch', 'f.chipset'])
    is(app.specAllowed(key, {category:'camera'}), true, 'camera shows '+key);
  is(app.specAllowed('f.front_cam', {category:'camera'}), false, 'camera omits phone selfie spec');
  for (const lang of ['hy', 'ru', 'en']) {
    const before = app.st.lang; app.st.lang = lang;
    is(app.addLabel(p), STR[lang]['compare.add_phone'], `comparison uses product wording (${lang})`);
    app.st.lang = before;
  }
}
{
  const p = { id: '__cpu_test', brand: 'Example', name: 'Laptop', category: 'laptop', chipset: { name: 'Family', gpu: 'Unverified' }, graphics: { name: 'Old GPU' }, display: { resolution: '1920x1080' }, variants: [{ ram: 8, storage: 256 }, { ram: 16, storage: 512 }] };
  prices.offers[p.id] = [{ cpu: 'Intel Core 5-120U', ram: 8, storage: 256, price: 200000, configSpecs: { chipset: { name: 'Intel Core 5-120U' } } },
    { cpu: 'Intel Core 7-150U', ram: 16, storage: 512, price: 300000, configSpecs: { chipset: { name: 'Intel Core 7-150U' }, display: { resolution: '2560x1600' } } }];
  const current = app.initialConfig(p), next = app.chooseConfig(p, current, 'cpu', 'Intel Core 7-150U');
  is(next.ram, 16, 'CPU changes select the real RAM build');
  is(next.storage, 512, 'CPU changes select the real storage build');
  is(app.selectionOffers(p, next)[0].price, 300000, 'CPU comparison price belongs to its own configuration');
  is(app.compareOptions(p, current).includes('value="16"'), false, 'RAM from a different CPU is not offered');
  is(app.selectedProduct(p, next).display.resolution, '2560x1600', 'selected laptop uses the shop configuration display');
  is(app.selectedProduct(p, next).chipset.gpu, undefined, 'CPU changes do not borrow unverified GPU facts');
  is(app.selectedProduct(p, next).graphics, undefined, 'CPU changes omit unverified discrete graphics');
  const screen = { ...p, display: { size: 13.6, resolution: '2560x1664' }, body: { weight: 1230 }, battery: { capacity: 53.8 } };
  is(app.selectedProduct(screen, { size: 13 }).display.size, 13.6, 'a 13-inch market name retains the actual 13.6-inch diagonal');
  const large = app.selectedProduct(screen, { size: 15, configSpecs: { display: { size: 15.3, resolution: '2880x1864' }, body: { weight: 1510 }, battery: { capacity: 66.5 } } });
  is(large.display.size, 15.3, 'verified larger screen diagonal is used');
  is(large.body.weight, 1510, 'larger model uses its own verified weight');
  is(large.battery.capacity, 66.5, 'larger model uses its own verified battery');
  is(app.selectedProduct(screen, { size: 15 }).display.resolution, undefined, 'another screen never borrows the smaller model resolution');
  delete prices.offers[p.id];
}
stub.location.pathname = '/';
stub.location.hash = '#/search?email=private@example.test';
is(app.counterPath(), '/#/search', 'analytics omits search parameters');
stub.location.hash = '#/catalog';
is(app.counterPath(), '/#/catalog', 'analytics distinguishes the catalogue from the homepage');
stub.location.hash = '#/p/private@example.test';
is(app.counterPath(), '/', 'analytics rejects arbitrary product hashes');
stub.location.hash = '#/p/apple-iphone-17?secret=private';
is(app.counterPath(), '/#/p/apple-iphone-17', 'analytics retains only a known public product path');
for (const signal of [{}, { doNotTrack: '1' }, { globalPrivacyControl: true }]) {
  const scripts = [], timers = [], win = {addEventListener: (event, fn) => { if (event === 'load') win.loaded = fn; }}, doc = { referrer: 'https://example.test/private?email=secret',
    createElement: () => ({ dataset: {} }), head: { appendChild: script => scripts.push(script) } };
  new Function('navigator', 'window', 'document', 'location', 'URL', 'setTimeout', goatScript('test'))(signal, win, doc, { pathname: '/' }, URL, fn => timers.push(fn));
  is(scripts.length, 0, 'counter does not compete with the initial page load');
  win.loaded?.();
  for (const run of timers) run();
  is(scripts.length, Object.keys(signal).length ? 0 : 1, 'counter loader honors browser privacy signal ' + JSON.stringify(signal));
  if (scripts.length) {
    is(win.goatcounter.referrer(), 'https://example.test', 'counter omits private referrer path and query');
    is(win.goatcounter.title, 'Better.am', 'counter never sends a search-derived title');
    is(win.goatcounter.no_onload, true, 'counter avoids an automatic duplicate homepage view');
    win.betterGoatCount('/#/p/apple-iphone-17');
    win.betterGoatCount('/#/compare');
    const views = [];
    win.goatcounter.count = view => views.push(view);
    scripts[0].onload();
    is(views.map(view => view.path).join(','), '/#/p/apple-iphone-17,/#/compare', 'counter preserves product and route views before its library loads');
    win.betterGoatCount('/#/c/laptop');
    is(views.length, 3, 'counter sends each later navigation exactly once');
    is(views.every(view => view.title === 'Better.am'), true, 'queued and live counter views never expose search-derived titles');
  }
}
console.log(bad ? `${bad} of ${n} app checks FAILED` : `app self-test: ${n} checks pass`);
process.exit(bad ? 1 : 0);
