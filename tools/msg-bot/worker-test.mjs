// node tools/msg-bot/worker-test.mjs  (after node build.mjs, which writes data/bot/)
// Matching, links and replies against the real per-brand index; the AI's reading is given per case.
// Cases come from real inbox questions (Nov-Dec 2026), names and ids removed.
import fs from 'node:fs';
import assert from 'node:assert';
import { answer, agrees, scriptLang, T } from './worker.js';

const brands = JSON.parse(fs.readFileSync('data/bot/brands.json', 'utf8')).brands;
const cheap = JSON.parse(fs.readFileSync('data/bot/cheap.json', 'utf8'));
const list = slug => JSON.parse(fs.readFileSync(`data/bot/${slug}.json`, 'utf8'));
// the AI pick is stubbed to the only exact-name line, or null: the guard must still hold
const pick = (model, lines) => { const hit = lines.split('\n').filter(l => l.toLowerCase().endsWith(' ' + model.toLowerCase())); return { pick: hit.length === 1 ? +hit[0].split('.')[0] : null }; };
const run = (text, read, last = null) => answer({}, text, { read: async () => ({ items: [], topics: [], refine: null, other: false, ...read }), brands, list, pick, cheap }, last);
const I = (brand, model, extra = {}) => ({ brand, model, storage_gb: null, ram_gb: null, color: null, esim: null, ...extra });

assert(agrees('Galaxy S26 Ultra', 'Galaxy S26 Ultra'));
assert(!agrees('Galaxy S26', 'Galaxy S26 Ultra'));
assert(!agrees('iPhone 17 Pro', 'iPhone 17 Pro Max'));
assert(!agrees('Galaxy S26+', 'Galaxy S26'));
assert(!agrees('iPhone', 'iPhone Duo'));
assert(agrees('S26 Ultra', 'Galaxy S26 Ultra'));
assert(agrees('A57', 'Galaxy A57 5G'));

assert.equal(scriptLang('Ինչ արժե iPhone 17pro', 'en'), 'hy');
assert.equal(scriptLang('сколько стоит айфон', 'hy'), 'ru');
assert.equal(scriptLang('barew dzez inch arje iPhone 17 pron?', 'en'), 'hy-latn');
assert.equal(scriptLang('how much is the iPhone 17 Pro', 'en'), 'en');
assert.equal(scriptLang('iphone 16 128 vardaguyn', 'en'), 'hy-latn');
assert.equal(scriptLang('Galaxy Z Fold 7 ka?', 'en'), 'hy-latn');
assert.equal(scriptLang('iPhone 15 Pro original e? nor e?', 'en'), 'hy-latn');
assert.equal(scriptLang('pixel 10 pro xl', 'en'), 'hy-latn');
assert.equal(scriptLang('hello do you have a store in yerevan?', 'hy-latn'), 'en');
// "pro" counted: the plain M5 is not the M5 Pro
assert(agrees('MacBook Pro 14 M5', 'MacBook Pro M5', 'laptop'));
assert(!agrees('MacBook Pro 14 M5', 'MacBook Pro M5 Pro', 'laptop'));
assert(agrees('MacBook Pro M5 Pro', 'MacBook Pro M5 Pro', 'laptop'));

// "Կնշեք iPhone 18 pro eSIM ը ինչ արժի սևը" -> black, eSIM chosen on the page
let r = await run('Կնշեք iPhone 18 pro eSIM ը ինչ արժի սևը', { lang: 'hy', items: [I('Apple', 'iPhone 18 Pro', { color: 'black', esim: true })] });
assert.equal(r.reply, `${T.hy.link}\nhttps://better.am/p/apple-iphone-18-pro/?color=black&esim=1`, JSON.stringify(r));

// Latin Armenian in, Latin Armenian out; white is not a colour of this model, so no colour is forced
r = await run('barew dzez inch arje iPhone 17 pron? spitak guyn 256 gb', { lang: 'hy-latn', items: [I('Apple', 'iPhone 17 Pro', { storage_gb: 256, color: 'white' })] });
assert.equal(r.reply, `${T.hy.link}\nhttps://better.am/p/apple-iphone-17-pro/?color=silver&storage=256`, JSON.stringify(r));

// Russian, memory written as 8/256
r = await run('сколько стоит самсунг а57 8/256', { lang: 'ru', items: [I('Samsung', 'A57', { storage_gb: 256, ram_gb: 8 })] });
assert.match(r.reply || '', /^Здравствуйте, все варианты можно посмотреть на нашем сайте:\nhttps:\/\/better\.am\/ru\/p\/samsung-galaxy-a57\/\?ram=8&storage=256$/, JSON.stringify(r));

// a storage the model isn't sold in: link the model, no variant
r = await run('Galaxy S26 Ultra 64', { lang: 'en', items: [I('Samsung', 'Galaxy S26 Ultra', { storage_gb: 64 })] });
assert.equal(r.reply, `${T.hy.link}\nhttps://better.am/p/samsung-galaxy-s26-ultra/`);

// several models in one question get one line each
r = await run('Barev dzez m3/m4/m5 air arjeq knsheq 16/512', { lang: 'hy-latn', items: ['M3', 'M4', 'M5'].map(m => I('Apple', `MacBook Air ${m}`, { storage_gb: 512, ram_gb: 16 })) });
assert.equal(r.reply.split('\n').length, 4, JSON.stringify(r)); assert(r.reply.startsWith(T.hy.links));
assert(r.reply.includes('apple-macbook-air-13-m4/?ram=16&storage=512'), r.reply);
assert(!agrees('MacBook Air M3', 'MacBook Air 13 M4', 'laptop'));
assert(!agrees('iPhone 13', 'iPhone 13 Pro', 'phone'));

// "not a shop": address and phone, in the owner's words
r = await run('Բարև ձեզ։Հասցե և հեռախոսահամար կտրամադրեք?', { lang: 'hy', topics: ['shop'] });
assert.equal(r.reply, `Բարև Ձեզ։\n${T.hy.shop}`);
r = await run('Barev dzez, hasce kgreq?', { lang: 'hy-latn', topics: ['shop'] });
assert.equal(r.reply, `${T.hy.hi}։\n${T.hy.shop}`);
// loan + a model: the link and the loan answer together
r = await run('iPhone 17 Pro-ն ապառիկով 9 ամսով որքան կլինի', { lang: 'hy', items: [I('Apple', 'iPhone 17 Pro')], topics: ['loan'] });
assert.equal(r.reply, `${T.hy.link}\nhttps://better.am/p/apple-iphone-17-pro/\n${T.hy.loan}`, JSON.stringify(r));
// warranty, stock, official
r = await run('Իսկ հեռախոս գնելու դեպքում երաշխիք չի տրվում?', { lang: 'hy', topics: ['warranty'] });
assert.equal(r.reply, `Բարև Ձեզ։\n${T.hy.warranty}`);

// follow-ups refer to the last model sent
const last = { id: 'apple-iphone-17-pro', slug: 'apple', want: I('Apple', 'iPhone 17 Pro') };
r = await run('spitak guyn 256 gb', { lang: 'hy-latn', refine: { storage_gb: 256, color: null } }, last);
assert.equal(r.reply, `${T.hy.link}\nhttps://better.am/p/apple-iphone-17-pro/?storage=256`, JSON.stringify(r));
r = await run('Գնելու տարբերակները նշեք խնդրեմ', { lang: 'hy', topics: ['buy'] }, last);
assert.equal(r.reply, `${T.hy.link}\nhttps://better.am/p/apple-iphone-17-pro/\n${T.hy.buy}`, JSON.stringify(r));

// the AI dropped "Max" from "pro maxn": silent, never the Pro link
r = await run('Barev dzez, kaseq inch arje iphone 18 pro maxn?', { lang: 'hy-latn', items: [I('Apple', 'iPhone 18 Pro')] });
assert(!r.reply, JSON.stringify(r));
r = await run('Barev dzez, kaseq inch arje iphone 18 pro maxn?', { lang: 'hy-latn', items: [I('Apple', 'iPhone 18 Pro Max')] });
assert.equal(r.reply, `${T.hy.link}\nhttps://better.am/p/apple-iphone-18-pro-max/`, JSON.stringify(r));
r = await run('barew dzez inch arje iPhone 17 pron?', { items: [I('Apple', 'iPhone 17 Pro')] });
assert(r.reply, JSON.stringify(r));

// silent cases: the owner answers these
for (const [text, read] of [
  ['Barev dzez', { lang: 'hy-latn' }],                                        // greeting only
  ['Հրավիրում ենք փրփրուն գինիների համտեսի', { other: true }],               // an ad / offer
  ['inch arje iphone', { items: [I('Apple', 'iPhone')] }],                     // too vague
  ['spitak guyn', { refine: { color: 'white' } }],                             // follow-up with no earlier model
]) { r = await run(text, read); assert(!r.reply, text + ' ' + JSON.stringify(r)); }

// a model we don't list: "we don't have it" (owner 12-06), in the customer's language
r = await run('inch arje nokia 3310', { items: [I('Nokia', '3310')] });          // brand not on the site
assert.equal(r.reply, T.hy.none, JSON.stringify(r));
r = await run('Здравствуйте, есть Galaxy S99 Ultra?', { items: [I('Samsung', 'Galaxy S99 Ultra')] });
assert.equal(r.reply, T.ru.none, JSON.stringify(r));
r = await run('s26 ultra ev s99', { items: [I('Samsung', 'Galaxy S26 Ultra'), I('Samsung', 'Galaxy S99')] });
assert.equal(r.reply, `${T.hy.link}\nhttps://better.am/p/samsung-galaxy-s26-ultra/\nSamsung Galaxy S99: ${T.hy.noneOf}`, JSON.stringify(r));

r = await run('Կներեք, դուք Սամսունգի պաշտոնական ներկայացուցիչ եք?', { topics: ['official'] });
assert.equal(r.reply, `${T.hy.hi}։\n${T.hy.shop}`, JSON.stringify(r));

assert(agrees('Apple Watch SE 3 40mm', 'Apple Watch SE 3', 'watch'));
assert(agrees('Samsung Galaxy Watch 8 Classic', 'Samsung Galaxy Watch 8 Classic', 'watch'));
assert(agrees('V12 Detect Slim', 'V12 Detect Slim Cordless Vacuum Cleaner', 'vacuum'));
assert(!agrees('Galaxy Watch 8', 'Galaxy Watch 8 Classic', 'watch'));
r = await run('samsung qx sarnaran ka?', { items: [I('Samsung', 'qx')] });   // vague, no model number: silent
assert(!r.reply, JSON.stringify(r));

assert.equal(scriptLang('skolko stoit iphone 17', 'hy-latn'), 'ru');
assert(!agrees('PS5 Slim Digital', 'PS5 Slim', 'console'));
assert(agrees('PS5 Slim Digital', 'PS5 Slim Digital Edition', 'console'));
assert(agrees('PS5 Slim Disk Version', 'PS5 Slim', 'console'));
// owner 12-06: used -> "we don't sell, but everything on the site is new" (+ the new model's link)
r = await run('Barev, ogtagorcvac iphone 17 pro ka?', { items: [I('Apple', 'iPhone 17 Pro')], topics: ['shop'] });
assert.equal(r.reply, `${T.hy.link}\nhttps://better.am/p/apple-iphone-17-pro/\n${T.hy.newonly}`, JSON.stringify(r));
r = await run('Վաճառում եք նոր թե օգտագործված?', { topics: ['shop'] });
assert.equal(r.reply, `${T.hy.hi}։\n${T.hy.newonly}`, JSON.stringify(r));
// owner 12-06: a colour the model doesn't have -> black = darkest (Deep Blue), white = lightest
r = await run('17 pro max sev', { items: [I('Apple', 'iPhone 17 Pro Max', { color: 'black' })] });
assert.match(r.reply, /apple-iphone-17-pro-max\/\?color=deep-blue$/, JSON.stringify(r));
// not eSIM -> nano-SIM, which opens on the cheapest SIM offer
r = await run('17 pro max 256 esim chi', { items: [I('Apple', 'iPhone 17 Pro Max', { storage_gb: 256, esim: false })] });
assert.match(r.reply, /storage=256&esim=0$/, JSON.stringify(r));
// owner 12-06: "cheapest iPhone / smartphone" -> the cheapest one
const lo = (slug, f) => list(slug).filter(f).reduce((a, b) => (b[8] < a[8] ? b : a));
r = await run('amenaejan iphone@ vorna?', { cheapest: { brand: null, series: 'iPhone', category: null } });
assert.equal(r.reply, `${T.hy.cheap}\nhttps://better.am/p/${lo('apple', x => /iphone/i.test(x[1]))[0]}/`, JSON.stringify(r));
r = await run('Ամենամատչելի սմարթֆոնը որն է', { cheapest: { brand: null, series: null, category: 'phone' } });
assert.equal(r.reply, `${T.hy.cheap}\nhttps://better.am/p/${cheap.phone[0]}/`, JSON.stringify(r));
r = await run('amenaejan samsung@?', { cheapest: { brand: 'Samsung', series: null, category: null } });   // brand alone: too vague
assert(!r.reply, JSON.stringify(r));

// no reply ever names a shop or quotes a price
for (const l of Object.values(T)) for (const s of Object.values(l)) if (typeof s === 'string') assert(!/֏|AMD|драм|\d{3}[ ,.]?\d{3}/.test(s), s);
console.log('MSG_BOT_PASS');
