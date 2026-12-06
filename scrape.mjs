import {eldoradoCheckedDay} from './tools/eldorado-offers.mjs';
import {readPlanetModifiers,planetRamOptions,planetSizeOptions,readPlanetStorage,readPlanetVariation} from './tools/planet-modifiers.mjs';
// Collects real smartphone prices from Armenian online shops into data/prices.json.
//
//   node scrape.mjs            all shops
//   node scrape.mjs ispace     one shop
//   node scrape.mjs vlv allsell   several
//
// Politeness / rules this respects:
//   * vega.am disallows ?limit= ?sort= ?order= ?search= — only ?page= is used.
//   * zigzag.am and eldorado.am 403 a plain fetch. Both allow product pages in robots.txt and
//     name no crawler they refuse, so tools/{zigzag,eldorado}-fetch.py read them with scrapling.
//   * yerevanmobile.am and zigzag.am disallow every URL with a query string, so neither is
//     paginated or searched — only clean paths.
//   * ispace.am publishes llms.txt pointing AI clients at /category/* — that is what is used.
//   * one request at a time per host, with a delay between them.
//
// If a shop changes its markup an adapter returns 0 offers and says so. It never guesses:
// a phone with no offers keeps its estimated price in phones.json and is labelled as such.

import fs from 'node:fs';
import {vlvTitleColor, applyVlvTitleColors} from './tools/vlv-colors.mjs';
import {parseCsv} from './tools/hand-csv.mjs';
import {istyleVariants} from './tools/istyle-variants.mjs';
import { spawn } from 'node:child_process';
import { AsyncLocalStorage } from 'node:async_hooks';
// Shops are fetched several at a time (SCRAPE_LANES); each one's "current shop" and "last status"
// live in its own store so concurrent shops cannot overwrite each other's.
const LANE = new AsyncLocalStorage();

const UA = 'BetterBot/0.1 (+price comparison; respects robots.txt)';   // tools/*.mjs use the same string
// Owner, 2026-11-28: these shops say eSIM / Nano-SIM in the product name or on the variant picker.
const SIM_NAMED_SHOPS = new Set(['ibolit', 'yerevanmobile', 'appzone', 'mobilecentre', 'planet3d', 'pixel', 'allsell']);
const DELAY_MS = Number(process.env.BETTER_DELAY_MS) || 400; // Mac Vesta job uses 1500: it 429s at 400 (2026-11-27)
const TIMEOUT_MS = 30000;

const sleep = ms => new Promise(r => setTimeout(r, ms));
// Every shop request ends by TIMEOUT_MS, whether or not fetch honours the abort. Twice (2026-10-18
// and -19) REDstore was left awaiting a request that held no socket and ignored its abort; with
// nothing else keeping Node alive the whole refresh exited 13 and saved nothing. The race settles
// the wait itself, and a plain setTimeout keeps Node alive (AbortSignal.timeout's timer does not).
// tools/stall-exit-test.mjs reproduces both cases.
function timed(work) {
  const ac = new AbortController(); let timer;
  const dead = new Promise((_, reject) => { timer = setTimeout(() => { const e = new Error('timeout'); ac.abort(e); reject(e); }, TIMEOUT_MS); });
  return Promise.race([work(ac.signal), dead]).finally(() => clearTimeout(timer));
}
// A shop's own misspelling of a word it uses across its whole catalogue. AllSell slugs the
// Apple Watch Series 11 ".../apple-watch-seria-11", which matched nothing, so a watch it
// sells at 155,400 was absent from the site altogether. "seria" names nothing else here, so
// reading past it costs nothing and is not a guess about which product is meant.
const norm = s => String(s).toLowerCase().split(String.fromCharCode(43)).join(" plus ")
  .replace(/[^a-z0-9]+/g, ' ').replace(/ seria /g, ' series ').replace(/\s+/g, ' ').trim();

async function vlvInfo(vid) {
  try {
    const t = await timed(async signal => {
      const r = await fetch(`https://vlv.am/api/product-info/${vid}`, { method: 'POST', redirect: 'follow', signal,
        headers: { 'user-agent': UA, 'content-type': 'application/json', accept: 'application/json' }, body: '{}' });
      return r.ok ? r.text() : null;
    });
    if (t == null) return 0;
    // Regex literals, not RegExp(string): a built-up pattern needs the backslash doubled, and
    // getting that wrong fails silently - every product falls back and the fix looks applied.
    const promo = Number((t.match(/"promo_price":(\d+)/) || [])[1]) || 0;
    const sell = Number((t.match(/"selling_price":(\d+)/) || [])[1]) || 0;
    // ...and the photograph, from the same answer. The picture the PAGE advertises is dead on a
    // third of this shop's products - og:image and the ld+json both name a thumbnail file that
    // 404s today, not merely in our copy - while the gallery this endpoint returns is live and
    // 1280px. Thirty products had no photograph on our site for want of asking a request we were
    // already making.
    const gal = [...t.matchAll(/"images_source":"([^"]+)"/g)]
      .map(m => m[1].split(String.fromCharCode(92) + '/').join('/'))
      .filter(x => /\.(webp|jpe?g|png)$/i.test(x));
    const image = gal.length ? 'https://vlv.am/public/' + gal[0].replace(/^\/+/, '') : '';
    // An air conditioner's selling_price includes installation (installing_price): the page shows
    // HISENSE AST-12 as 220 000 + 29 000 installation, the API 249 000 (2026-11-15). Other shops
    // price the unit alone, so the installation comes off.
    const install = Number((t.match(/"installing_price":(\d+)/) || [])[1]) || 0;
    const base = promo || sell;
    return { price: base && install > 0 && install < base / 2 ? base - install : base, image };
  } catch { return { price: 0, image: '' }; }
}

// The status of the last request, for the one caller that needs to tell "this page is gone"
// from "the network hiccuped". A retry can fix the second; nothing fixes the first.
let LAST_STATUS = 0;
const setStatus = v => { LAST_STATUS = v; const s = LANE.getStore(); if (s) s.status = v; };
const lastStatus = () => LANE.getStore()?.status ?? LAST_STATUS;
// AllSell answers GitHub's servers 403 and iStore returns nothing there (owner, 2026-10-16: the
// morning prices must be complete). Both approved crawling, so when a plain request comes back
// empty, the page is asked again through tools/scrapling-get.py - the reader Eldorado and Zigzag use.
const SCRAPLING_HOSTS = new Set(['allsell.am', 'www.allsell.am', 'istore.am', 'www.istore.am', 'vesta.am', 'www.vesta.am']); // vesta: 403 to plain fetch since 2026-11-25
let scraplingProc = null, scraplingQueue = Promise.resolve(), scraplingBuf = '', scraplingWaiters = [];
const scraplingGet = url => (scraplingQueue = scraplingQueue.then(() => new Promise(done => {
  if (!scraplingProc) {

    scraplingProc = spawn(process.env.BETTER_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['tools/scrapling-get.py'], { stdio: ['pipe', 'pipe', 'inherit'] });
    scraplingProc.stdout.setEncoding('utf8');
    scraplingProc.stdout.on('data', d => {
      scraplingBuf += d; let i;
      while ((i = scraplingBuf.indexOf('\n')) >= 0) { const line = scraplingBuf.slice(0, i); scraplingBuf = scraplingBuf.slice(i + 1); scraplingWaiters.shift()?.(line); }
    });
    scraplingProc.on('exit', () => { scraplingProc = null; for (const w of scraplingWaiters.splice(0)) w('{"status":0,"html":""}'); });
    scraplingProc.unref();
  }
  // The helper stays alive between requests, but its pipes hold Node open only while a request is
  // pending: left referenced, the finished refresh never exited and ran into the 330-minute limit.
  const hold = on => { for (const s of [scraplingProc?.stdin, scraplingProc?.stdout]) on ? s?.ref?.() : s?.unref?.(); };
  scraplingWaiters.push(line => { if (scraplingWaiters.length === 0) hold(false); try { const r = JSON.parse(line); setStatus(r.status); done(r.html || ''); } catch { done(''); } });
  hold(true);
  scraplingProc.stdin.write(url + '\n');
})));
// Actual successful URL reads allow later same-day stock evidence to restore an offer.
// Cached rows and unread siblings never inherit a timestamp from the run itself.
const FETCH_CHECKED = new Map();
// iStore, AllSell and Pixel refuse GitHub's servers but answer Cloudflare's (tested 4 Dec 2026), so in CI
// they are read through the owner's relay Worker (relay.better.am: these hosts only, keyed, GET only).
const RELAY_HOSTS = new Set(['istore.am', 'www.istore.am', 'allsell.am', 'www.allsell.am', 'pixel.am', 'www.pixel.am']);
const RELAY = process.env.BETTER_RELAY && process.env.BETTER_RELAY_KEY ? process.env.BETTER_RELAY : '';
async function get(url, tries = 2, ua = UA) {
  let host = ''; try { host = new URL(url).hostname; } catch { }
  let html;
  if (RELAY && RELAY_HOSTS.has(host)) html = await plainGet(url, tries, ua, true);
  else if (process.env.BETTER_FORCE_SCRAPLING && SCRAPLING_HOSTS.has(host)) html = await scraplingGet(url);
  else {
    html = await plainGet(url, tries, ua);
    if (!html && SCRAPLING_HOSTS.has(host) && lastStatus() !== 404) html = await scraplingGet(url);
  }
  if (html && lastStatus() === 200) FETCH_CHECKED.set(url, new Date().toISOString());
  return html;
}
async function plainGet(url, tries = 2, ua = UA, relay = false) {
  setStatus(0);
  let wait = 15;
  for (let i = 0; i < tries; i++) {
    try {
      return await timed(async signal => {
        // BETTER_FETCH_PROXY: a local relay that fetches through the owner's browser (ego), for shops
        // whose firewall refuses plain requests (Pixel, 2026-11-11). Unset in CI.
        const via = relay ? RELAY + '?u=' + encodeURIComponent(url) : process.env.BETTER_FETCH_PROXY ? process.env.BETTER_FETCH_PROXY + '?u=' + encodeURIComponent(url) : url;
        const r = await fetch(via, { headers: { 'user-agent': ua, accept: 'text/html,application/xhtml+xml,*/*', ...(relay ? { 'x-relay-key': process.env.BETTER_RELAY_KEY } : {}) }, signal, redirect: 'follow' });
        setStatus(r.status);
        if (r.status === 429) wait = Math.min(+r.headers.get('retry-after') || wait, 60);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      });
    } catch (e) {
      // "Too many requests" asks for a pause, not a lost page: Ucom's second pages went missing nightly.
      if (lastStatus() === 429 && i < tries - 1) { await sleep(wait * 1000); continue; }
      // A 404 is an answer. Asking again wastes a request and the wait in front of it.
      if (lastStatus() >= 400 && lastStatus() < 500) { console.warn('    ! ' + url.slice(0, 90) + ' -> ' + e.message); return ''; }
      if (i === tries - 1) { console.warn('    ! ' + url.slice(0, 90) + ' -> ' + e.message); return ''; }
      await sleep(1200);
    }
  }
  return '';
}

/* ---------- phone matching ---------- */
const phones = JSON.parse(fs.readFileSync('data/phones.json', 'utf8'));
const phoneById = Object.fromEntries(phones.map(p => [p.id, p]));
const fullName = p => p.name.toLowerCase().startsWith(p.brand.toLowerCase()) ? p.name : p.brand + ' ' + p.name;

// each phone gets one or more keys; the LONGEST key that matches a listing wins,
// so "iphone 17" never steals a listing for "iphone 17 pro max".
const KEYS = [];
for (const p of phones) {
  if (p.category === 'game') continue;   // games are read by gameMatch alone: a "PS5 Astro Bot" disc is not the Astro Bot DualSense
  const V = new Set();
  const add = k => {
    k = norm(k);
    if (!k) return;
    V.add(k);
    if (/ 5g$/.test(k)) V.add(k.replace(/ 5g$/, ''));   // shops often drop the "5G"
  };
  add(fullName(p));
  // shops write some names differently ("Apple Watch SE GPS Gen.3"). An item can list the
  // spellings it also answers to rather than us loosening the matcher for everyone.
  for (const al of p.aliases || []) add(al);
  // shops usually omit the brand in slugs ("iphone-17-pro-...", "galaxy-s25-ultra-...").
  // only trust a brand-less key when it is specific enough to stand alone.
  // Operator shops drop "Galaxy" from the slug: telecomarmenia writes samsung-a37-6-128-graygreen
  // and samsung-s26ultra-12-512gb-skyblue, never "galaxy".
  if (/^galaxy /i.test(p.name)) add(p.brand + ' ' + p.name.replace(/^galaxy /i, ''));
  const bare = norm(p.name);
  if (bare.length >= 8 && bare.includes(' ')) add(bare);   // "iphone 17 pro", "iphone air"
  else if (bare.length >= 5 && /\d/.test(bare)) add(bare);
  for (const k of V) KEYS.push({ id: p.id, key: k, full: norm(fullName(p)) });
}
KEYS.sort((a, b) => b.key.length - a.key.length);

// space-delimited containment == whole-token matching, without regex escaping traps.
// " apple iphone 17e " does NOT contain " iphone 17 ", so the 17e never lands on the 17.
// Model words that turn a phone into a DIFFERENT phone. Keys are tried longest-first, so if
// one of these still trails the best match, the listing is a variant we don't carry -> no match.
// Without this, "Apple iPhone 16 Pro Max" would be priced as an iPhone 16.
// 'xl' earns its place here: telecomarmenia's "Google Pixel 10 Pro XL" was being priced as a
// Pixel 10 Pro, which is a different, cheaper phone.
const QUALIFIERS = new Set(['pro', 'max', 'plus', 'ultra', 'mini', 'air', 'fe', 'lite', 'neo', 'edge', 'e', 'se', 'xl', 'fold', 'flip']);

// The mirror of QUALIFIERS, for words that PRECEDE the match. Xiaomi calls its flagship
// "17 Pro Max", which earns a brand-less bare key, and that key sits inside "Redmi Note 17 Pro
// Max" - a different phone at a third of the price. It was the flagship's best offer on the live
// site: 174,900 against a real 559,000. A prefix only disqualifies a key that does not carry the
// word itself, so "Redmi Note 14 Pro" still matches its own product.
const PREFIXES = new Set(['note', 'redmi', 'poco', 'nord']);

// A second-hand phone is not the product. The catalogue prices new stock only, and
// ibolit's "used-17-pro-max-256-blue" was sitting in the Xiaomi 17 Pro Max's offer list.
// 'outlet' (owner 2026-10-24): Zigzag's outlet units are used promo stock, sometimes damaged and not returnable.
const SECONDHAND = ['used', 'refurbished', 'renewed', 'preowned', 'уценка', 'восстановленный', 'outlet', 'աութլեթ'];

// Shops list accessories under the phone's own name ("Clear Case with MagSafe for iPhone 15"),
// and those were being priced AS the phone. Anything that names an accessory, or is sold
// "for" a phone, is not the phone.
// Plain substring list rather than one big regex: an alternation that silently breaks in
// editing means accessories get priced as phones, which is exactly what happened.
const ACCESSORY_WORDS = [
  // Things sold FOR a device. airpods / apple watch / headphone / earphone / headset used to
  // live here; they are catalogue categories now, so rejecting them would hide real products.
  // NOT 'glass': the iPad Pro is sold with 'standard glass' / 'nano-texture glass'.
  // Screen protectors are still caught by protector / protection / tempered / պաշտպան / защит.
  // a studio flash's model name reads like a phone's: Godox AD600 Pro II landed on the Honor 600
  // Pro and AD400 Pro II on the Honor 400 Pro (2026-09-28)
  'godox', 'speedlite',
  // shop-check 2026-11-20: a knock-off sold under the real name ("Airpods Pro 3 (Copy)", Yerevan Mobile)
  // and iBolit's screen glass titled with the phone ("iPhone 14 Plus Green Steve Glass", "Xmart 9D Glass
  // SP iPhone 16", "Apple Glass iPad 11"). 'glass' alone stays allowed for the iPad Pro's nano-texture glass.
  'copy', 'replica', 'steve glass', '9d glass', 'glass sp', 'apple glass',
  // AllSell: "Տակդիր Dyson AirStrait" (a stand), "Xiaomi 17PIN NB001" (a connector part)
  'տակդիր', 'pin nb001', '17pin',
  // AllSell straps (Գոտի), S Pen (Գրիչ), DeadSkull bags/boxes for PS5, no-name kettles named like Xiaomi's
  'գոտի', 'գրիչ', 's pen', 'shoulder bag', 'deadskull', 'sokany', 'alizz',
  // robot-vacuum spare parts name the robots they fit ("Robot vacuum filter Xiaomi S20 / S40 / S40 Pro")
  // and matched those robots once their shop titles became aliases (2026-11-14)
  'mop cloth', 'mop pad', 'mop pads', 'side brush', 'main brush', 'roller brush', 'rubber brush', 'dust bag',
  'dust bags', 'hepa filter', 'vacuum filter', 'filter set',
  'case', 'cover', 'bumper', 'sleeve', 'pouch', 'wallet', 'folio', 'protector',
  'protection', 'tempered', 'film', 'skin', 'charger', 'charging', 'cable', 'adapter',
  'adaptor', 'dock', 'holder', 'mount', 'strap', 'lens', 'magsafe', 'powerbank', 'power bank',
  'airtag', 'pencil', 'keyboard', 'magic kb', 'stylus', 'dongle', 'hub',
  // iBolit's screen protectors: "iPad Pro 11 2024 Green Lion Screen Guard" (14 900) sat on the
  // iPad Pro M4 page as its cheapest offer, "iPhone 14 ... Privacy Round Edge Glass" (2026-11-12)
  'screen guard', 'privacy', 'edge glass', 'hd glass', 'green lion',
  'պատյան', 'պաշտպան', 'լիցքավոր', 'մալուխ', 'ադապտեր',
  'чехол', 'защит', 'кабел', 'зарядн', 'адаптер', 'держател',
  'накладк', 'бампер', 'пленк', 'плёнк'
];
// a phone is never sold "for" another phone
const FOR_WORDS = [' for iphone', ' for galaxy', ' for redmi', ' for poco', ' for pixel',
  ' for honor', ' for realme', ' for oneplus', ' for xiaomi',
  ' для iphone', ' для galaxy', ' для redmi', ' для xiaomi',
  // a replacement part names the device it fits: "Filter for BONECO H300" is not the H300
  'filter for'];
// No regex here on purpose: every escaped pattern written into this file so far has lost its
// backslashes in editing, and a silently-broken normaliser means accessories pass as phones.
// A letter is any char whose upper and lower case differ - true for Latin, Cyrillic, Armenian.
function tokenized(text) {
  let out = ' ';
  for (const ch of String(text).toLowerCase()) {
    const isLetter = ch.toLowerCase() !== ch.toUpperCase();
    const isDigit = ch >= '0' && ch <= '9';
    out += (isLetter || isDigit) ? ch : ' ';
  }
  return out + ' ';
}
const APPLE_OWN_WORDS = ['airtag', 'pencil', 'keyboard', 'magic kb'];
function looksLikeAccessory(text) {
  // "Refrigerators (Top Mount)" names where the freezer sits, not a wall mount
  const h = tokenized(text).replace(/  +/g, ' ').replace(/ (top|bottom) mount /g, ' ');
  // Owner, 2026-10-16: Apple's own Magic Mouse, Magic Keyboard, Apple Pencil and AirTag ARE
  // carried. Only the device itself: a case, key ring, loop, tips, charger, an iPad keyboard
  // folio or a bundle with an iPad/Mac still counts as an accessory and falls through below.
  if (/ (magic mouse|magic keyboard|magic trackpad|apple pencil|pencil pro|pencil usb c|airtag) /.test(h)) {
    // "Apple Pencil Pro for iPad" is the Pencil; "iPad Air + Apple Pencil" is a bundle
    const own = / (apple pencil|pencil pro|pencil usb c) /.test(h) ? h.replace(/ (for|для) ipad /g, ' ') : h;
    if (!/ (case|cover|key ?ring|keyring|loop|holder|tips?|folio|charger|charging|strap|skin|sleeve|protector|grip|clip|cable|carabiner|battery|android|belkin|ipad|iphone|macbook|imac|mobee) /.test(own)
        && !ACCESSORY_WORDS.some(w => !APPLE_OWN_WORDS.includes(w) && h.includes(' ' + w + ' '))) return false;
  }
  // Products whose own name carries an accessory word (2026-11-08, found reading Viva and
  // Telecom): AirPods are sold "with (MagSafe / Wireless) Charging Case", an Apple Watch is "...
  // Case with Sand Sport Band", and the catalogue's power banks say "power bank". A case FOR AirPods,
  // a band FOR a watch, or a power bank FOR a phone is still an accessory.
  const forSomething = / (for|для) /.test(h);
  const covering = / (silicone|leather|cover|protective|skin|strap|clear|shockproof|hook|keychain|lanyard|tpu|bumper|sleeve|holder|stand|mount) /;
  if (!forSomething && / airpods /.test(h) && / (charging case|magsafe charging case|wireless charging case|case usb c|usb c case) /.test(h)
      && !covering.test(h)) {
    const rest = h.replace(/ (with )?(magsafe |wireless )?charging case( usb c)?/g, ' ').replace(/ usb c case /g, ' ');
    if (!ACCESSORY_WORDS.some(w => rest.includes(' ' + w + ' '))) return false;
  }
  if (!forSomething && / apple watch /.test(h) && / case with /.test(h) && / (band|loop|bracelet) /.test(h)) {
    const body = h.slice(0, h.indexOf(' case with ') + 1);
    if (!ACCESSORY_WORDS.some(w => body.includes(' ' + w + ' '))) return false;
  }
  if (!forSomething && / (power bank|powerbank) /.test(h) && / \d+ ?mah /.test(h.replace(/(\d) mah/g, '$1mah'))
      && !/ (iphone|galaxy|pixel|redmi note|ipad|macbook) /.test(h)) {
    const rest = h.replace(/ (power bank|powerbank) /g, ' ').replace(/ (magnetic|magsafe|wireless) /g, ' ');
    if (!ACCESSORY_WORDS.some(w => rest.includes(' ' + w + ' '))) return false;
  }
  if (ACCESSORY_WORDS.some(w => h.includes(' ' + w + ' '))) return true;
  if (FOR_WORDS.some(w => h.includes(w + ' '))) return true;
  return false;
}
// Which shop is being crawled right now, so a title nothing in the catalogue answers to can be
// filed under it. Deciding what to add next used to be guesswork; this makes it a reading.
let CURSHOP_SEQ = '';
const MISSED = new Map();
// data/links.csv, column 0 against column 9: the id a human gave a shop page. Most call sites
// below pass the url either alone or glued to the shop's title, so the url is read back out of
// whatever was handed in rather than asking all twenty-odd of them to pass it separately.
const PINS = new Map();
// ...and column 6, the SIM build, when it is written with a '!' after it. A shop can state the
// build wrongly on its own page. Pins are exact-URL evidence, never a rule that a retailer's
// SIM/eSIM labels are all reversed. Without the bang the column is what the crawl derived
// and is re-derived freely; with it, somebody checked.
const SIMPINS = new Map();
// ...and column 5, the capacity, written as "512!" when somebody read it off the shop's own page
// (owner, 2026-11-14: offers whose title names no capacity showed "variant not stated").
const STORPINS = new Map();
// ...and column 6, the colour, written as "Black!" when the shop's page shows only that one
const COLPINS = new Map();
try {
  const seenTwice = new Set();
  for (const c of parseCsv(fs.readFileSync('data/links.csv', 'utf8')).slice(1)) {
    if (!c[9]) continue;
    // A url two different products answer to names no single product, so it settles nothing. The
    // file should not contain one, and a pin taken from one would be applied to every row it
    // touches: 128 Yerevan Mobile rows share one .../tablets.html.
    if (PINS.has(c[9]) && PINS.get(c[9]) !== c[0]) { seenTwice.add(c[9]); continue; }
    if (c[0]) PINS.set(c[9], c[0]);
    if (c[6] === 'esim!' || c[6] === 'nano!') SIMPINS.set(c[9], c[6] === 'esim!');
    if (/^\d+!$/.test(c[4])) STORPINS.set(c[9], parseInt(c[4], 10));
    if (/^[^!]+!$/.test(c[5])) COLPINS.set(c[9], c[5].slice(0, -1));
  }
  for (const u of seenTwice) { PINS.delete(u); SIMPINS.delete(u); STORPINS.delete(u); COLPINS.delete(u); }
  if (seenTwice.size) console.warn(`links.csv: ${seenTwice.size} url(s) name more than one product - not pinned`);
} catch (e) { if (e.code !== 'ENOENT') console.warn('links.csv:', e.message); }
const urlIn = text => String(text).match(/https?:\/\/\S+/)?.[0].replace(/[),.;]+$/, '');
function pinnedId(text) {
  const u = urlIn(text);
  const pin = u ? PINS.get(u) : undefined;
  // A pin names a product. Once that product has been merged away or removed it names nothing,
  // and obeying it anyway strands every offer on that url under an id no page reads - the two
  // ibolit iPad 9 listings stayed filed under the ids they had before three iPad 9 entries were
  // folded into one, because data/links.csv still said so. "-" is a real answer (not something
  // we carry) and stays; an id we no longer have is ignored, so the ordinary matcher decides.
  return pin !== undefined && pin !== '-' && !phoneById[pin] ? undefined : pin;
}
// A phone sold with earbuds in the box is neither product at either product's price. Vega's
// "...poco-c85-8gb-256gb-green-plus-redmi-buds-6-active-25078pc3eg" used to match nothing only
// because the catalogue did not carry the POCO C85; now that it does, the bundle would hand that
// phone a price that includes a pair of earbuds.
//
// What marks a bundle is a joining word with a real model name on BOTH sides. "Galaxy S26+"
// tokenises to "galaxy s26 plus" with nothing after the joiner, and "Redmi Note 13 Pro+ 5G"
// leaves only "5g" - one token, which is a radio, not a product. Two tokens and a digit-bearing
// model on the right is a second thing in the box.
function looksLikeBundle(text) {
  const h = tokenized(text).replace(/  +/g, ' ');
  for (const j of [' plus ', ' and ', ' with ']) {
    const at = h.indexOf(j);
    if (at < 0) continue;
    const left = h.slice(0, at).trim(), right = h.slice(at + j.length).trim();
    const words = right.split(' ').filter(Boolean);
    if (words.length < 2 || left.split(' ').filter(Boolean).length < 2) continue;
    // "M5 chip with 10C CPU, 8C GPU" is Apple's own spec line, not a second product: iStore
    // writes it into every MacBook slug, and all of them were thrown away as bundles.
    if (/^\d+ ?c\b|^\d+ ?core\b|\b(cpu|gpu)\b/.test(right)) continue;
    // "Ninja Food Processor with Auto-IQ (BN650EU)": Auto-IQ is Ninja's programme feature
    if (/^auto ?iq\b/.test(right)) continue;
    // "Shark ... with AED" / "... and stain remover": a feature of the one product, not a second
    if (/^(aed|stain remover)\b/.test(right)) continue;
    // "AirPods 4 with ANC MXP93": noise cancelling is the product's own feature
    if (/^(anc|active noise|noise cancel)/.test(right)) continue;
    // a second product names itself: a word of its own and a number belonging to it - not the
    // capacity and colour of the first. "iPhone 14 Plus 128GB (Red)" is one phone whose name holds
    // the joiner, and reading 128GB and Red as a second product dropped every such offer.
    // "5g"/"4g" is the radio, not a model number: "Redmi Note 15 Pro Plus 5G Mocha Brown" is one phone.
    // AllSell's "Galaxy S26 Plus Ice Blue 256 12GB": a two-word colour ("ice blue") and a bare capacity
    // (256) are still the first product's, not a second one (2026-11-20 shop check).
    const own = words.filter((w, i) => !/^\d+(gb|tb|mb)$/.test(w) && !/^[45]g$/.test(w) && !COLOR_WORDS.has(w)
      && !/^(32|64|128|256|512|1024|2048)$/.test(w)
      && !COLOR_WORDS.has(w + (words[i + 1] || '')) && !COLOR_WORDS.has((words[i - 1] || '') + w));
    // A 13-digit barcode is the shop's stock number, not a second product's model number: Zigzag's
    // "Nothing CMF Buds 2 Plus Wireless Earbuds ANC /6974434225114" was thrown away as a bundle.
    if (own.some(w => /^[a-z]{3,}$/.test(w)) && own.some(w => /\d/.test(w) && !/^\d{8,14}$/.test(w))) return true;
  }
  return false;
}
function airpodsMaxId(text) {
  let raw=String(text||'');try{raw=decodeURIComponent(raw);}catch{}
  const h=tokenized(raw).replace(/  +/g,' ');
  if(!/\bairpods max\b/.test(h))return undefined;
  if(looksLikeAccessory(raw))return null;
  const gen2=/\bairpods max 2\b|\b2026\b/.test(h);
  const legacy=/\blightning\b|\ba2096\b|\b2020\b|\bpink\b|\bgreen\b|\bsky blue\b|\bsilver\b|\bspace gr[ae]y\b|\bmgy[a-z]\d\b/.test(h);
  const usb=/\btype c\b|\busb c\b|\b2024\b|\ba3184\b/.test(h);
  // The 2020 Lightning model is a product of its own (owner, 2026-10-30): iBolit and Eldorado still
  // sell it. A title mixing a Lightning-era sign with a newer port or generation stays unread.
  if((legacy&&(gen2||usb))||(gen2&&/\b2024\b/.test(h)))return null;
  if(legacy)return 'apple-airpods-max-lightning-2020';
  if(gen2)return 'apple-airpods-max-2';
  if(usb)return 'apple-airpods-max-usb-c-2024';
  return null; // Port/generation is required; bare Max spans incompatible versions.
}
// A shop's edition word that the matched product lacks means a different product: Zigzag's
// "Kindle Paperwhite Kids ... Starfish" landed on the plain Paperwhite (owner, 28 Nov).
const EDITION_WORDS = ['kids', 'signature', 'colorsoft', 'scribe', 'essentials', 'ceramic'];   // ceramic: SmartBox's Band 10 / 10 Pro Ceramic Edition sat on the plain bands (owner, 5 Dec)
// Nothing prints a model code on every product (B186 Headphone (a), B175 CMF Headphone Pro, D398
// CMF Watch Pro 2) and the shops copy it. RedStore titles the Headphone (a) "Nothing CMF Headphones
// Pro Over-Ear Headphones B186", which read as the CMF Headphone Pro at twice its price (owner,
// 4 Dec). Between two Nothing products the code a catalogue alias carries decides. Only Nothing:
// elsewhere such codes are also model names (Vivo X200, HP x360) and would steal real matches.
const NOTHING_CODES = (() => {
  const m = new Map();
  for (const p of phones) if (norm(p.brand) === 'nothing') {
    const own = new Set(norm(p.name).split(' '));
    for (const al of p.aliases || []) for (const t of norm(al).split(' '))
      if (/^[abd]\d{3}$/.test(t) && !own.has(t)) m.set(t, m.has(t) && m.get(t) !== p.id ? null : p.id);
  }
  return m;
})();
function matchPhone(text, meta) {
  let id = matchPhoneRaw(text, meta);
  if (!id) return id;
  if (norm((phoneById[id] || {}).brand || '') === 'nothing') {
    const coded = norm(text).split(' ').map(t => NOTHING_CODES.get(t)).find(Boolean);
    if (coded && coded !== id && phoneById[coded]) id = coded;
  }
  let raw = String(text || ''); try { raw = decodeURIComponent(raw); } catch {}
  raw = raw.toLowerCase(); const p = phoneById[id] || {};
  if (!['ereader', 'tablet', 'phone', 'laptop', 'watch'].includes(p.category)) return id; // JBL JR headphones are kids' models by name
  const own = `${p.id || ''} ${p.name || ''}`.toLowerCase();
  for (const w of EDITION_WORDS) if (new RegExp(`\\b${w}\\b`).test(raw) && !own.includes(w)) return null;
  return id;
}
// A console sold with a game is a product of its own (owner, 4 Dec 2026: "add xbox and playstation
// bundles, they will be separate from main products"). IP Mobile's "Sony PlayStation 5 Pro 2TB +
// GTA VI White" read as the bare PS5 Pro, at the bundle's price. The console is read from the left
// of the joiner, the game from the right; the bundle's id is "<console id>-<game>". A bundle the
// catalogue does not carry is null - never the bare console.
const GAME_ALIASES = [[/\b(grand theft auto|gta) ?(vi|6)\b/, 'gta vi'], [/\bgrand theft auto ?(v|5)\b/, 'gta v']];
function consoleBundle(text) {
  let raw = String(text || ''); try { raw = decodeURIComponent(raw); } catch {}
  if (!/\b(playstation|ps ?5|xbox|nintendo)\b/i.test(raw)) return undefined;
  const parts = raw.split(/\s*\+\s*|\s(?:plus|with|bundle)\s/i);
  if (parts.length !== 2) return undefined;
  const base = matchPhoneRaw(parts[0]);
  if (!base || phoneById[base]?.category !== 'console' || !(phoneById[base].variants || []).some(v => v.storage)) return undefined;
  let game = tokenized(parts[1]).replace(/  +/g, ' ').trim();
  for (const [re, to] of GAME_ALIASES) game = game.replace(re, to);
  const words = game.split(' ').filter(w => w && !COLOR_WORDS.has(w) && !/^\d+(gb|tb)$/.test(w) && !/^(edition|game|bundle|console)$/.test(w));
  const id = words.length ? `${base}-${words.join('-')}` : '';
  return phoneById[id] ? id : null;
}
// Video games (owner, 4 Dec 2026: games for PS5 / PS5 Pro, Switch 1 and 2 and Xbox Series S|X only).
// A game is one title on one platform: Zigzag writes "PS5 Grand Theft Auto VI (GTA 6)", Eldorado
// "Game Nintendo Mario Party Superstars", either as a slug too. The platform and the title are read
// separately, so a PS4 disc or another platform's copy never takes a PS5 game's price, and a
// different edition (Deluxe, Gold, Launch...) is not the standard box unless the product says so.
// undefined = not a game listing (consoles, controllers fall through to the usual matcher);
// null = a game this catalogue does not carry.
const GAME_PLATFORM = { 'PS5': 'ps5', 'Xbox': 'xbox', 'Nintendo Switch': 'switch' };
// a url slug splits a possessive ("assassin-s-creed", "director-s-cut"); the title drops the apostrophe instead
const gameText = t => (' ' + norm(String(t).replace(/&#0?39;|&rsquo;|[\u2018\u2019`]/g, "'").replace(/&amp;/g, '&')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/'/g, '')) + ' ').replace(/([a-z0-9]) s(?= )/g, '$1s');
const GAMES = phones.filter(p => p.category === 'game').flatMap(p => [p.name, ...(p.aliases || []).map(a => a.slice(p.brand.length))]
  .map(t => ({ id: p.id, plat: GAME_PLATFORM[p.brand], key: gameText(t), own: gameText(p.name) })))
  .sort((a, b) => b.key.length - a.key.length);
const GAME_EDITIONS = ['deluxe', 'ultimate', 'gold', 'premium', 'complete', 'collector', 'collectors', 'special', 'anniversary', 'definitive', 'launch', 'standard plus', 'vr2'];
function gameMatch(text) {
  let raw = String(text || ''); try { raw = decodeURIComponent(raw); } catch {}
  if (/^https?:/i.test(raw)) raw = (raw.split(/[?#]/)[0].split('/').filter(Boolean).pop() || '').replace(/\.html?$/, '');
  const h = gameText(raw), body = h.replace(/^ (video )?game (sony )?/, ' ');
  const isGame = h.startsWith(' game ') || /^ (sony |ps game (\w+ )?)?(ps ?5|playstation ?(ps ?)?5|xbox|nintendo) /.test(body);   // AllSell: "playstation-ps5-assassin-s-creed-valhalla"
  if (!isGame || / (console|controller|dualsense|gamepad|joy ?con|headset|wheel|camera|charging|charger|stand|case|cover|skin|card|amiibo|portal|slim|digital edition|\d+ ?(gb|tb))( |$)/.test(h)
      || /^ (ps ?5|playstation ?5) pro /.test(body) || /^ xbox series [xs] /.test(body)) return undefined;
  const plat = / (ps ?5|playstation ?5) /.test(h) ? 'ps5' : / nintendo /.test(h) ? 'switch' : / xbox /.test(h) ? 'xbox' : null;
  const hit = plat && GAMES.find(g => g.plat === plat && h.includes(g.key));
  if (!hit) return h.startsWith(' game ') ? null : undefined;
  if (GAME_EDITIONS.some(w => h.includes(' ' + w + ' ') && !hit.own.includes(' ' + w + ' '))) return null;
  if (plat === 'switch' && / switch 2 /.test(h) && !/ switch 2 /.test(hit.key)) return null;   // a Switch 2 edition ("nintendo-switch-2-fc26") is not the Switch 1 disc
  return hit.id;
}
function matchPhoneRaw(text, meta) {
  // The pin first, as the comment below says, ahead of the AirPods Max reading too: iBolit's
  // "Apple AirPods Max  Red" is the Pink 2020 model and only data/links.csv can say so.
  const pinned = pinnedId(text);
  if (pinned !== undefined) return pinned === '-' ? null : pinned;
  const maxId=airpodsMaxId(text);
  if(maxId!==undefined)return maxId&&phoneById[maxId]?maxId:null;
  // A human reading data/links.csv and correcting the id column has settled this page for good.
  // Checked before every heuristic below, because a heuristic is a guess and this is a reading:
  // no amount of cleverness about titles should be allowed to re-open a question already answered.
  // '-' in that column says "not a product this catalogue carries", which is also an answer.
  const pin = pinnedId(text);
  if (pin !== undefined) return pin === '-' ? null : pin;
  // Vega writes the chip as "MacBook Air 13 (Apple M5)" / "iMac 24 (Apple M6)": the extra "Apple"
  // broke every Apple-silicon match, so none of Vega's Macs reached the site (2026-11-20).
  text = String(text || '').replace(/\bApple\s+(M[1-9]\d?)\b/gi, '$1').replace(/\bRetina\s+\d(?:[.,]\d)?K\b/gi, '');
  const bundled = consoleBundle(text);
  if (bundled !== undefined) return bundled;
  const game = gameMatch(text);
  if (game !== undefined) return game;
  if (looksLikeAccessory(text)) return null;
  if (looksLikeBundle(text)) return null;
  // "iPad 10.2" is the 7th/8th/9th-generation iPad, never the 10th-generation "iPad 10" (10.9"),
  // but tokenized it reads "ipad 10 2" and the iPad 10 key matched it - Mobile Centre's 2020 and
  // 2021 models sat on the iPad 10 page as its cheapest offers. Only the 2021 / 9th-gen Wi-Fi model
  // is carried (apple-ipad-9); older generations and cellular builds are not.
  {
    let raw = String(text || ''); try { raw = decodeURIComponent(raw); } catch {}
    if (/\bipad[\s_-]*10[.,_-]2\b/i.test(raw)) {
      const gen9 = /\b2021\b|\b9(th)?[\s-]*gen/i.test(raw), cell = /cellular|\blte\b|\b4g\b|\b5g\b/i.test(raw);
      return gen9 && !cell && phoneById['apple-ipad-9'] ? 'apple-ipad-9' : null;
    }
  }
  const h = tokenized(text).replace(/  +/g, ' ');
  if (SECONDHAND.some(w => h.includes(' ' + w + ' '))) return null;
  // Shops compress the model in a slug ("samsung-s26ultra", "google-pixel10"). Splitting the
  // digit/letter joins gives an ordinary title back unchanged and recovers the model name from a
  // compressed one, so each reading gets its own attempt instead of loosening the matcher.
  const base = norm(text);
  // Retailer shorthand NC/ANC distinguishes the noise-cancelling AirPods 4 SKU.
  if (/\bairpods 4 (?:nc|anc)\b/.test(base)) return 'apple-airpods-4-anc';
  // A shop writes the configuration in the middle of the name - "Pro 11 512GB WiFi 2024 Space
  // Black" - so the model and the year it is sold by never sit next to each other. Dropping the
  // capacity and the radio puts them back together. Tried LAST, so an exact reading always wins.
  const lean = base.replace(/\b\d+\s?(gb|tb)\b|\bwi ?fi\b|\b5g\b|\blte\b|\bcellular\b/g, ' ')
                   .replace(/\s+/g, ' ').trim();
  // The split readings are guesses about a compressed slug, so they are held to a stricter
  // rule than the shop's own words: see matchIn.
  // Apple's part number sits in the MIDDLE of the name on half these shelves - "MacBook Air 15
  // MC6K4 M4 24GB,512GB Starlight", "iPad Air 13 M3 WiFi 128GB Starlight /MCNK4*" - and a key is
  // read as a run of consecutive words, so "macbook air 15 m4" is not in that title at all. Two
  // readings put it back: drop the " /PARTNO" tail some shops append, and drop a bare five-
  // character letters-and-digits token, which is the shape of an Apple part number and of almost
  // nothing else. Tried LAST of all, after every exact reading has had its turn, so a real model
  // name of that shape - and there are none this short - could not be thrown away while it still
  // had a chance to match.
  const detail = base.replace(/\s*\/\s*[a-z0-9*\/-]+\s*$/i, ' ')
                     .replace(/(^|\s)(?=[a-z]*\d)(?=\d*[a-z])[a-z0-9]{5}(?=\s|$)/g, ' ')
                     .replace(/\s+/g, ' ').trim();
  const tries = [[base, false], [base.replace(/(\d)([a-z])/g, '$1 $2'), true],
                 [base.replace(/([a-z])(\d)/g, '$1 $2'), true], [lean, false],
                 [detail, false], [detail.replace(/\b\d+\s?(gb|tb)\b/g, ' ').replace(/\s+/g, ' ').trim(), false]];
  for (const [v, split] of tries) {
    const id = matchIn(' ' + v + ' ', split);
    if (id === 'jbl-tune' && /\btune\s*\d/.test(base)) return null;
    // "PS5/Pro DualSense Edge Wireless Controller" is the controller, never the console (AllSell, 2026-11-20)
    if (id && /dualsense/i.test(text) && !id.includes('dualsense')) return null;
    if (id) return capacityFits(id, text) && brandFits(id, text) ? id : null;
  }
  // A real product on a real shelf that this catalogue has no entry for. A URL says less than a
  // title, so a title wins when both readings of the same item miss.
  const CURSHOP = LANE.getStore()?.shop ?? CURSHOP_SEQ;
  if (CURSHOP && !/^https?:/i.test(text)) {
    // Record what the shop was asking as well as what it called the thing. A title on its own is
    // a thing to type in by hand; a title with a price and a page is a row tools/add.mjs can turn
    // into a catalogue entry, and its rule - no price, no entry - can only be applied if the
    // price came along. Adapters that have the row pass it; the rest still record the title.
    (MISSED.get(CURSHOP) || MISSED.set(CURSHOP, new Map()).get(CURSHOP))
      .set(norm(text), meta && meta.price
        ? { title: String(text).trim(), price: Math.round(+meta.price) || null, url: meta.url || null }
        : { title: String(text).trim() });
  }
  return null;
}
// A pair of earbuds is never sold as "8GB/256GB". Vega listed a POCO C85 phone bundled with
// Redmi Buds 6 Active - "...poco-c85-8gb-256gb-green-plus-redmi-buds-6-active..." - and the buds
// in the slug won the match, so a phone-and-buds bundle became the cheapest Xiaomi Buds 6 in the
// country at 62,900 against a real 111,900. The shop's own words settle it: a product with no
// storage to choose cannot be the thing a gigabyte figure belongs to.
const STORELESS = new Set(phones.filter(p => !(p.variants || []).some(v => v.storage != null)).map(p => p.id));
function capacityFits(id, text) {
  if (!STORELESS.has(id)) return true;
  return !capacitiesOf(text).some(c => c >= 32);
}
// AllSell's "HP OmniBook Flip 7 16-AU0070WM" is a laptop, and "flip 7" in it matched the JBL
// Flip 7 speaker - a 410,000 dram laptop filed among 48,000 dram speakers. The shop names the
// maker, so: if a title names a brand this catalogue knows and it is not the matched product's
// brand, the match is wrong. A title that names no brand at all (shops write "MacBook Neo 13")
// still matches, and a title naming several keeps the one whose brand is actually there.
// 'Nothing' is left out of the test - it is an ordinary English word before it is a brand.
const BRANDS = [...new Set(phones.map(p => norm(p.brand)))].filter(b => b && b !== 'nothing');
const brandOfId = Object.fromEntries(phones.map(p => [p.id, norm(p.brand)]));
function brandFits(id, text) {
  const h = ' ' + norm(text) + ' ';
  const mine = brandOfId[id];
  if (mine && h.includes(' ' + mine + ' ')) return true;
  return !BRANDS.some(b => b !== mine && h.includes(' ' + b + ' '));
}
function matchIn(h, split = false) {
  for (const k of KEYS) {
    const needle = ' ' + k.key + ' ';
    const i = h.indexOf(needle);
    if (i < 0) continue;
    const prev = h.slice(0, i).trim().split(' ').pop();
    if (prev && PREFIXES.has(prev) && !k.full.includes(prev)) return null;
    const next = h.slice(i + needle.length).trim().split(' ')[0];
    // A numbered Tune headset cannot fall back to the unnumbered Tune Buds.
    // Let the later split reading match 720BT as 720 BT, or leave it unmatched.
    if (k.id === 'jbl-tune' && /^\d/.test(next || '')) continue;
    // 'ultra' marks a different phone (Galaxy S25 Ultra) but is also an Intel chip tier
    // ('Core Ultra 7 255U'), which was making every Core Ultra laptop unmatchable.
    const intelUltra = next === 'ultra' && (h.includes(' core ultra ') || h.includes(' ultra 5 ') || h.includes(' ultra 7 ') || h.includes(' ultra 9 '));
    if (next && QUALIFIERS.has(next) && !intelUltra) return null;
    // A split reading manufactures the letter that follows: "Xiaomi 15T Pro" becomes
    // "xiaomi 15 t pro", and the plain 15's key then matched with a stray "t" after it - a
    // 15T Pro's 319,000 on the wrong phone. In the shop's own words a trailing single letter
    // is ordinary; in a reading we invented it is the rest of a model name we just cut in half.
    if (split && next && next.length === 1) return null;
    return k.id;
  }
  return null;
}
// every "<n> GB/TB" figure in a title, in GB
// Capacities that are actually sold. Anything else read off a title or a slug is two numbers
// that ran together, not a product.
const REAL_CAPACITY = new Set([2, 3, 4, 6, 8, 12, 16, 18, 24, 32, 36, 48, 64, 96, 128, 192,
                               250, 256, 500, 512, 750, 1000, 1024, 1536, 2000, 2048, 3072,
                               2560, 4000, 4096, 6144, 8192]);
// "12/512GB" and "16GB/1TB" name the RAM and the storage with the unit written once, and the
// slash is the only thing that says the first figure is a capacity at all - normalising it to a
// space leaves "12 512gb", which is the shape of "Redmi Note 12 256GB", where the 12 is a model
// number. So the pair is read off the raw text, before the slash is gone. Pixel sells the Xiaomi
// 17 Pro Max as "12/512GB" and every row of it landed with no RAM at all, so the phone offered
// no 12 GB to choose.
// The shops write the ram/storage pair three ways - "12/512GB", "12GB+512GB" and "8GB 128GB" -
// and only the first was read, so viva's whole Galaxy S26 range came in with the RAM sitting in
// the capacity column. A bare space only counts when the FIRST figure carries its own unit,
// otherwise "Galaxy S26 12 256" would be a pair rather than a model number and a capacity.
const RAM_SLASH = /(?:^|[^\p{L}\p{N}])(\d+)\s*(?:(?:gb|ԳԲ)\s*[\/+]?\s*|[\/+]\s*)(\d+)\s*(?:tb|ՏԲ|gb|ԳԲ)(?![\p{L}\p{N}])/iu;
function capacitiesOf(text) {
  // keep unicode letters: norm() strips ԳԲ / ՏԲ before they can be read
  const h = String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  // AllSell writes the MacBook Air as "16GB I 512TB". Nothing on sale here holds more than 8 TB,
  // so a terabyte figure that large is the shop meaning gigabytes.
  const unitText = String(text).toLowerCase();
  const withUnit = [...unitText.matchAll(/(?:^|[^\p{L}\p{N}.,])(\d+(?:[.,]\d+)?)\s*(tb|տբ|gb|գբ)(?![\p{L}\p{N}])/gu)]
    .map(m => { const v = Number(m[1].replace(',', '.')), tb = /tb|տբ/.test(m[2]); return tb && v < 16 ? v * 1024 : v; })
    // A capacity nobody manufactures is the shop's url with the model number glued to the
    // capacity: REDstore writes "Paperwhite 12(16GB)" and slugs it "paperwhite-1216gb", which
    // was published as 1216 GB - "1.1875 TB" on the page. An Alienware read 1,625,016 GB.
    .filter(v => REAL_CAPACITY.has(v));
  if (withUnit.length) {
    const m = String(text).match(RAM_SLASH), ram = m ? +m[1] : 0;
    return ram && REAL_CAPACITY.has(ram) && ram < Math.max(...withUnit) ? [ram, ...withUnit] : withUnit;
  }
  // iBolit writes the capacity with no unit at all - "iPHONE 17 256 Lavander ESIM" - and those
  // offers landed with storage null, which makes them stand in for the base capacity of every
  // configuration. Only a bare number that is EXACTLY a real capacity counts, so a model number
  // ("Galaxy A56", "Redmi Note 13") cannot be read as one.
  const SIZES = new Set([64, 128, 256, 512, 1024, 2048]);
  return [...h.matchAll(/(?:^|\s)(\d+)(?=\s|$)/g)].map(m => +m[1]).filter(v => SIZES.has(v));
}
// titles like "SM-S938B/DS 12GB 256GB" list RAM first, then storage -> larger is storage
// A title that names ONE capacity is naming memory as often as storage: AllSell lists the
// MacBook Air as "... M5 16GB" and that 16 was being published as a 16 GB SSD, which does not
// exist. Nothing in this catalogue ships under 64 GB of storage, so a lone figure below that is
// the RAM and there is no storage figure to report.
const storageOf = text => { const c = capacitiesOf(text); if (!c.length) return null;
  const m = Math.max(...c); return m >= 64 ? m : null; };
// one capacity from a single label ("512 GB", "16GB") - a shop's own attribute value, which is
// not a title and needs none of the guessing storageOf does
// A shop naming BOTH a physical SIM and eSIM is selling the phone WITH a tray.
const TRAY = /\b[12]\s*-?\s*sim\b|\bdual\s*sim\b|\bnano\b|սիմ|sim\s*card|\+\s*sim|sim\s*\+/i;
// e-?sim, because 3DPlanet writes the tray-less option "E-Sim" with a hyphen. "Nano-SIM" does
// not match it: there is no e immediately before the -sim.
// "eSim+eSim" (AllSell) is two eSIMs, not a tray - TRAY's "sim +" would claim it otherwise.
const ESIM_ONLY = t => /\be-?sim\s*\+\s*e-?sim\b|\bdual\s*e-?sim\b/i.test(t)
  || (/(^|[^a-z])e-?sim([^a-z]|$)/i.test(t) && !TRAY.test(t));
// Three states, not two. A shop that says nothing about the SIM build is not asserting a tray,
// and treating it as one put prices under a button the shop never agreed to: Pixel's 559 000
// iPhone 17 Pro Max 512 GB appeared as the "Nano-SIM" price, below the 625 000 eSIM, which is
// backwards - the tray hardware always costs more. Returns true (eSIM-only), false (a tray the
// shop named), or undefined (not stated).
// A bare "sim" that is not "esim" IS the shop naming a tray - it is how iBolit distinguishes
// .../512gb-sim-deep-blue from .../512gb-silver-esim.
const SIM_WORD = /(^|[^a-z])sim([^a-z]|$)/i;
const simBuild = t => ESIM_ONLY(t) ? true : (TRAY.test(t) || SIM_WORD.test(t)) ? false : undefined;
// A shop states BOTH figures in one attribute: pixel's Galaxy A56 offers "Ram/Rom: 8/128 GB".
// capacitiesOf now returns both of them, and taking the first took the RAM - so the page's own
// capacity never matched the row's 128 and thirty pixel products could not be priced at all.
// The capacity of a label is the largest figure that could BE a capacity; where none could -
// pixel lists the MacBook Air's memory as "16 ԳԲ" and means RAM - the single figure stands.
const capOf = lbl => { const c = capacitiesOf(lbl || ''); if (!c.length) return null;
  const big = c.filter(v => v >= 64); return big.length ? Math.max(...big) : c[0]; };
// The JSON object that starts at the first { after an anchor. Brace counting has to skip
// strings, or a } inside a product name ends the object early.
function jsonAfter(html, anchor) {
  const a = html.indexOf(anchor); if (a < 0) return null;
  const start = html.indexOf('{', a); if (start < 0) return null;
  let depth = 0, str = false, esc = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (str) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') str = false; continue; }
    if (c === '"') str = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) { try { return JSON.parse(html.slice(start, i + 1)); } catch { return null; } }
  }
  return null;
}
// REDstore sells a Sky Blue Galaxy S26 and the catalogue lists Black, White and Cobalt Violet.
// Saying nothing is worse than saying what the shop says, so a run of colour words in the slug is
// reported as the shop wrote it. The vocabulary is fixed, or a slug word becomes a colour.
const COLOR_WORDS = new Set(('black white blue green pink yellow red purple violet gray grey silver gold '
  + 'titanium graphite midnight starlight cream lavender lilac mint navy orange beige bronze sand olive '
  + 'teal ivory charcoal jade obsidian porcelain indigo peach coral sky cobalt moonstone jet ultramarine '
  + 'desert natural pistachio aqua amber ruby onyx pearl slate frost snow shadow icy awesome deep light dark')
  .split(' '));
function colorWords(text) {
  const w = tokenized(text).split(' ').filter(Boolean);
  const runs = [];
  for (let i = 0; i < w.length; i++) {
    if (!COLOR_WORDS.has(w[i])) continue;
    const from = i;
    while (i + 1 < w.length && COLOR_WORDS.has(w[i + 1])) i++;
    runs.push(w.slice(from, i + 1));
  }
  // two separate colour runs in one slug is a two-tone render or a comparison, not an answer
  if (runs.length !== 1) return null;
  const r = runs[0].filter(x => !['light', 'dark', 'deep', 'awesome'].includes(x) || runs[0].length > 1);
  return r.length ? r.map(x => x[0].toUpperCase() + x.slice(1)).join(' ') : null;
}
// A shop that names its colours in Armenian against a catalogue that names them in English:
// terms.json already holds that translation, so read it backwards. Armenian inflects the ending
// (Silver is Արծաթե in the dictionary and Արծաթագույն on pixel.am), so it compares on the stem.
const TERMS_FILE = fs.existsSync('data/terms.json') ? JSON.parse(fs.readFileSync('data/terms.json', 'utf8')) : {};
function colorTranslated(label, colors) {
  const stem = t => String(t).toLowerCase().replace(/[^\p{L}]/gu, '').slice(0, 5);
  const a = stem(label);
  if (a.length < 4) return null;
  const hits = (colors || []).filter(c => (TERMS_FILE[c] || []).some(t => stem(t) === a));
  return hits.length === 1 ? hits[0] : null;
}
// pixel.am states its variants in plain HTML. A dimension with exactly ONE option is the variant
// on sale and can be reported; a dimension with several cannot, because the page carries a single
// price and attributing it to one combination would be a guess.
function pixelStock(html) {
  const state = html.match(/<span[^>]*>\s*(?:Stock Status|Հասանելիություն|Наличие)\s*:?\s*<\/span>\s*<span[^>]*>([\s\S]*?)<\/span>/i);
  if (!state) return null;
  const text = clean(state[1]);
  if (/call|զանգ|уточн|звон|out of stock|առկա չէ|нет/i.test(text)) return false;
  return /in stock|առկա է|в наличии/i.test(text) ? true : null;
}
function pixelVariants(html, colors) {
  const out = { storage: null, color: null };
  for (const m of html.matchAll(/<div class="variant-property"[\s\S]*?<input/g)) {
    const opts = [...m[0].matchAll(/class="variant-option[^"]*"[^>]*>/g)]
      .map(o => clean((o[0].match(/title="([^"]*)"/) || [])[1] || ''))
      .filter(Boolean);
    const texts = [...m[0].matchAll(/class="variant-option[^"]*"[^>]*>([^<]+)</g)].map(o => clean(o[1])).filter(Boolean);
    const vals = opts.length ? opts : texts;
    if (vals.length !== 1) continue;
    const cap = capOf(vals[0]);
    // The same rule storageOf() uses on a title: nothing here ships under 64 GB of storage, so a
    // lone 16 is the RAM. pixel.am lists "16ԳԲ" as the MacBook Air's only memory option, and it
    // was being published as a 16 GB SSD - a capacity that does not exist.
    if (cap != null) { if (cap >= 64) out.storage ??= cap; else out.ram ??= cap; }
    else out.color ??= colorOf(vals[0], colors) || colorTranslated(vals[0], colors);
  }
  return out;
}
// One pixel page is a MATRIX, not a price. The iPhone 17 Pro Max sells there in four capacities
// and two SIM builds at eight different figures, and this adapter published exactly one of them -
// so the 1 TB and the tray builds existed on the shop's own page and nowhere on ours, and the
// rows that did exist had to be typed in by hand afterwards. Same reasoning as magentoChildren
// below: a page that describes its real SKUs yields one offer per SKU.
//
// Colour is collapsed to one row per build, because pixel prices every colour of a build
// identically and three rows differing only in a word read as the listing repeated.
function pixelMatrix(html, colors, productId) {
  const m = html.match(/var\s+PRODUCT_VARIANTS\s*=\s*(\[[\s\S]*?\]);/);
  if (!m) return [];
  let vs;
  try { vs = JSON.parse(m[1]); } catch { return []; }
  const best = new Map();
  let reviewedHold = false;
  const watchSizes = phoneById[productId]?.variantUnit === 'mm'
    ? phoneById[productId].variants.map(variant => variant.storage) : [];
  for (const v of vs) {
    // The property NAMES are whatever language the page is in - the crawl reads /am/, where they
    // are Գույն, Հիշողություն and Սիմ Քարտ - so each one is recognised by what its value looks
    // like instead: a capacity is a capacity in any language, a SIM build is written in Latin on
    // both, and whatever is left over is the colour. Keying on the English names read every
    // Armenian page as a single option with no capacity at all.
    // A tablet's "Internet" option (WiFi / WiFi + Cellular) was read as the colour, and the key
    // below kept one row per capacity - so the cellular price, and every colour but one, vanished.
    let mem = '', variantRam = null, watchSize = null, simVal = '', col = '', net = '';
    for (const x of v.properties || []) {
      const val = String(x.valueTitle || '').trim();
      if (!val) continue;
      const cap = capOf(val);
      if (watchSizes.length && /^(?:Էկրանի Չափս|case size|screen size|размер экрана)$/iu.test(String(x.title || '').trim())) {
        const size = Number(val.match(/^(\d{2})(?:\s*mm)?$/i)?.[1]);
        if (watchSizes.includes(size)) watchSize = size;
      } else if (/^(?:wi-?fi|4g|5g|lte|cellular|gps)\b/i.test(val)) net ||= val;
      else if (/sim/i.test(val)) simVal ||= val;
      else if (cap != null) {
        if (cap < 64 || /^(?:ram|օպերատիվ հիշողություն|оперативная память)$/i.test(String(x.title || '').trim())) variantRam ??= cap;
        else mem ||= val;
      } else col ||= val;
    }
    const p = { memory: mem, color: col, 'sim card': simVal };
    // wholesalePrice is the CASH price - see pixelCash() - while "price" is the instalment
    // figure. Reading the wrong one inflated every pixel offer by about a tenth.
    // Hold only the exact reviewed iPhone 17 512GB cash typo (2026-10-17).
    // Cash/installment percentage differences alone are not evidence of a bad price.
    const ws = Number(v.wholesalePrice), list = Number(v.price);
    if (productId === 'apple-iphone-17' && capOf(mem) === 512 &&
        simBuild(simVal) !== false && ws === 364000 && list === 494000) {
      reviewedHold = true;
      continue;
    }
    const price = Math.round(ws > 0 ? ws : Number(v.salePrice) > 0 ? Number(v.salePrice) : list);
    if (!(price > 1000)) continue;
    const cap = capOf(p.memory);
    // the same label often carries the memory too - "8/128 GB" is both
    const mram = ramOf(p.memory || '') ?? variantRam;
    const sim = simBuild(p['sim card'] || '');
    // an unreadable label is kept as written, so data/color-aliases.json can name it (Pixel 9's "Սև")
    const color = colorOf(p.color || '', colors) || colorTranslated(p.color || '', colors) || p.color || null;
    const cell = net ? /cellular|lte|[45]g/i.test(net) : undefined;
    const k = [watchSize ?? cap ?? '', mram ?? '', sim === true ? 'e' : sim === false ? 'n' : '?', color ?? '', cell ?? ''].join('|');
    const row = {
      price,
      storage: watchSize ?? (cap != null && cap >= 64 ? cap : null),
      ram: mram ?? (cap != null && cap < 64 ? cap : null),
      esim: sim,
      color, cell,
      inStock: Number(v.quantity) > 0,
      // The shop named this build in its own variant data. That outranks anything the eSIM
      // post-pass could infer from a title, which is the same title on all eight rows.
      simFromPage: sim !== undefined || undefined,
    };
    const image = v.photos?.[0]?.['800'];
    if (image && safeUrl(image)) row.image = image;
    const had = best.get(k);
    if (!had || row.price < had.price) best.set(k, row);
  }
  const rows = [...best.values()];
  if (reviewedHold) rows.reviewedHold = true;
  return rows;
}
// istyle publishes every SKU of a product as a JSON array in the page, HTML-escaped. One
// iPhone 17 Pro is ten variants there - two SIM builds, three capacities, two colours - and the
// reader before this one took the FIRST of them with /\{[^{}]*"price_override":(\d+)[^{}]*\}/,
// which cannot match a variant object at all: every one of them contains a nested
// attribute_values array, so the class [^{}] stops at its first brace. That is why a shop with
// 241 products in its sitemap contributed four offers, all of them speakers.
//
// Colour: the value is a hex swatch, but the same object carries color_label with the name
// ("Cosmic Orange"), and istyle opens that colour at ?variant=<variant id>&color=<value id>. So
// every colour is its own row with its own link - the owner asked (2026-09-24) that picking a
// colour on our page lands on that colour at istyle, not on whichever one the shop opens first.
// One variant object can list several colours at one price; each becomes a row.
function istyleProductPage(value) {
  try { const url = new URL(value); if (/^(?:www\.)?(?:istyle|stivo)\.am$/.test(url.hostname)) url.hostname = 'stivo.am'; return url.origin + decodeURIComponent(url.pathname).trim(); }
  catch { return ''; }
}
// A Magento configurable page describes every one of its real SKUs here: per-child price,
// stock, colour and capacity. One page therefore yields several offers, each true.
function magentoChildren(html, colors, aliases = {}) {
  const cfg = jsonAfter(html, '"jsonConfig":');
  if (!cfg || !cfg.optionPrices || !cfg.index || !cfg.attributes) return [];
  const attrs = Object.values(cfg.attributes);
  const text = a => ((a.code || '') + ' ' + (a.label || ''));
  const explicitRam = attrs.find(a => /\bram\b/i.test(text(a)));
  const drive = attrs.find(a => /drive|storage|internal/i.test(text(a)))
    || attrs.find(a => a !== explicitRam && /memory/i.test(text(a))
      && (explicitRam || (a.options || []).some(o => capOf(o.label) >= 32)));
  const color = attrs.find(a => /colou?r/i.test(text(a)));
  const ram = explicitRam || attrs.find(a => a !== drive && /memory/i.test(text(a)));
  // AllSell's iPhone 17e: "SIM card type" Nano Sim/eSim 295 500, eSim+eSim 285 500 - unread, the
  // tray build's price was thrown away as a duplicate of the eSIM one.
  const simA = attrs.find(a => /\bsim\b/i.test(text(a)));
  const diagonal = attrs.find(a => /screen.?diagonal|case.?size|screen.?size/i.test(text(a)));
  const label = (a, child) => {
    if (!a) return null;
    const want = String((cfg.index[child] || {})[a.id] ?? '');
    const opt = (a.options || []).find(o => String(o.id) === want);
    return opt ? clean(opt.label) : null;
  };
  const out = [];
  for (const [child, pr] of Object.entries(cfg.optionPrices)) {
    // optionPrices/index can retain sold-out SKUs. The option's products array
    // drives the actual swatch availability; an empty array means disabled.
    // Yerevan Mobile also lists "salable": attribute -> option -> children that can be bought. Its
    // iPhone 17 eSIM children stayed in optionPrices (no is_in_stock flag) while the picker offered
    // only Nano-SIM (owner, 2026-11-27); a child missing from any salable list is sold out.
    const sal = cfg.salable && typeof cfg.salable === 'object' ? cfg.salable : null;
    if (sal && Object.entries(sal).some(([aid, opts]) => !((opts || {})[String((cfg.index[child] || {})[aid] ?? '')] || []).map(String).includes(child))) continue;
    if (pr.is_in_stock === false || attrs.some(a => {
      const option = (a.options || []).find(o => String(o.id) === String((cfg.index[child] || {})[a.id] ?? ''));
      return option && Array.isArray(option.products) && !option.products.some(p => String(p) === child);
    })) continue;
    const price = Math.round(Number((pr.finalPrice || {}).amount || 0));
    if (!price || price < 5000) continue;
    const col = label(color, child);
    // Yerevan Mobile names its capacity option "Memory": 128GB/256GB there is storage, not RAM
    let st = capOf(label(drive, child)), rm = capOf(label(ram, child));
    if (st == null && rm >= 32 && !/\bram\b/i.test((ram.code || '') + ' ' + (ram.label || ''))) { st = rm; rm = null; }
    // Legacy watch offers use storage for case millimetres. Keep the selected
    // child's case with its price instead of borrowing the page's default size.
    const caseLabel = label(diagonal, child);
    const caseMm = /^\s*(\d{2})\s*(?:mm|մմ)\s*$/i.exec(caseLabel || '');
    if (st == null && caseMm) st = +caseMm[1];
    out.push({ price, storage: st, ram: rm,
      // A colour Magento states that none of the product's own colours will map to is not a
      // colour we can trust - AllSell's Pixel 10 said "Yellow" and it was published verbatim,
      // a fifth swatch next to the four the product actually ships in. Unmapped is unstated.
      // the shop's own word rides along apart, for data/color-aliases.json to name (AllSell's
      // "Light pink"); colour itself stays null when unmapped so enrich()'s fallbacks still run
      color: (col && colorOf(aliases[col] || col, colors)) || null, colorRaw: col || undefined, inStock: pr.is_in_stock !== false,
      ...(simA ? { esim: simBuild(label(simA, child) || ''), simFromPage: true } : {}) });
  }
  // A child whose colour did not map is not a DIFFERENT colour, it is an unspecified one, and
  // beside a sibling at the same price that is named it says nothing the named row has not
  // already said. Yerevan Mobile's Smart Band 10 came back as Black, Silver, and a third row
  // with no colour at all - one shop listed three times at 23,000 with nothing to tell them
  // apart, which is what a reader calls a duplicate.
  const named = new Set(out.filter(o => o.color).map(o => `${o.price}|${o.storage ?? ''}|${o.ram ?? ''}`));
  return out.filter(o => o.color || !named.has(`${o.price}|${o.storage ?? ''}|${o.ram ?? ''}`));
}
// 3DPlanet renders its buy-box options from this endpoint, one call per variation id covering
// every dimension at once - colour, and on an iPhone, SIM build too. is_active is 0 for an
// option the shop has sold out of; the page itself says nothing about which you can actually
// buy. Colour's own price is a delta on the tier (almost always 0); SIM's is not a delta at
// all - "E-Sim" repeats the tier's own price back exactly, "1 Sim kard + Esim" (the nano tray)
// states the tray build's OWN full price - the standing rule that the tray always costs more
// than eSIM, confirmed on 3DPlanet's own numbers rather than assumed.
async function planetModifiers(varId) {
  let data;
  try { data = JSON.parse(await get('https://3dplanet.am/variations/' + varId + '/modifiers')); } catch { return {}; }
  return readPlanetModifiers(data);
}
// ...and the smaller one is RAM, but only when the title really lists both
// Two capacities that are the SAME capacity are one figure written twice - telecom titles the
// Galaxy A16 "Samsung A165 256GB | 256 GB" - and the smaller of them is not a RAM size.
const ramOf = text => {
  const s = String(text || '');
  const explicit = /\b(?:ram|ddr[345x]?)\s*[:=-]?\s*(\d{1,3})\s*(?:gb|գբ|гб)?\b|\b(\d{1,3})\s*(?:gb|գբ|гб)\s*(?:ram|ddr[345x]?)\b/i.exec(s);
  if (explicit) { const n = +(explicit[1] || explicit[2]); return n <= 192 ? n : null; }
  // MacBook shops omit units in "10/10 16/512": the first pair is chip cores,
  // the second is RAM/storage. Do not apply this to phone model/storage names.
  if (/\bmacbook\b/i.test(s)) {
    for (const m of s.matchAll(/(?:^|[^\p{L}\p{N}])(\d+)\s*\/\s*(\d+)(?![\p{L}\p{N}])/gu)) {
      const ram = +m[1], disk = +m[2];
      if (REAL_CAPACITY.has(ram) && ram <= 192 && REAL_CAPACITY.has(disk) && disk >= 64 && ram < disk) return ram;
    }
  }
  const c = capacitiesOf(s), lo = Math.min(...c);
  // Two disk options (256/512 GB) and a GPU's VRAM are not system memory.
  if (/\b(?:rtx|gtx|radeon|vram|gddr)\b/i.test(s)) return null;
  return c.length >= 2 && lo < 256 && lo < Math.max(...c) ? lo : null;
};
// colour, matched against the colours we already know this phone ships in
// Shops and manufacturers spell one colour several ways. Samsung's own name is "Awesome Grey";
// viva slugs it "gray", REDstore "gray", eldorado "awesome-gray". "Awesome Icyblue" is "iceblue"
// at viva. Each spelling that reaches the page as its own word makes one phone look like two.
const cword = w => String(w).toLowerCase().replace(/[^a-z]/g, '')
  .replace(/^grey$/, 'gray').replace(/^ice(blue)$/, 'icy$1').replace(/^icy$/, 'ice').replace(/^burgand$/, 'burgundy');
// Every word that names a colour somewhere in the catalogue (apricot, lavender, blueberry...),
// minus words that also name products (pro, air, pad). A shop title that carries one of these
// words, when the colour picked for it does not, is naming a different colour: Dyson's
// "Ceramic Apricot/Topaz" was read as our Ceramic Patina/Topaz on the shared word Topaz, and the
// Galaxy A36's "Awesome Lavender" as Awesome Lime. The loose matches below check it and leave
// such an offer unstated (it then lands in data/colour-report.json) rather than guess a sibling.
const CATALOGUE_COLOUR_WORDS = (() => {
  const named = new Set(phones.flatMap(p => `${p.brand || ''} ${p.name || ''}`.split(/[^A-Za-z]+/).map(cword)));
  const out = new Set();
  for (const p of phones) for (const c of p.colors || []) for (const w of String(c).split(/[^A-Za-z]+/)) {
    const k = cword(w); if (k.length > 2 && !named.has(k)) out.add(k); }
  return out;
})();
const foreignColour = (text, colour) => {
  const own = new Set(String(colour).split(/[^A-Za-z]+/).map(cword));
  return String(text).split(/[^A-Za-z]+/).map(cword).some(w => CATALOGUE_COLOUR_WORDS.has(w) && !own.has(w));
};
// istyle's own labels, read onto the catalogue's names: "Jetblack" is Jet Black, "Levender" is
// Lavender. Squashed spaces first, then one wrong letter in a name longer than five.
function colorLoose(label, colors) {
  if (!label) return null;
  const hit = colorOf(label, colors);
  if (hit) return hit;
  const sq = t => String(t).toLowerCase().replace(/[^a-z]/g, '');
  const a = sq(label);
  const one = (x, y) => {
    if (Math.abs(x.length - y.length) > 1) return false;
    let i = 0, j = 0, d = 0;
    while (i < x.length && j < y.length) {
      if (x[i] === y[j]) { i++; j++; continue; }
      if (++d > 1) return false;
      if (x.length > y.length) i++; else if (y.length > x.length) j++; else { i++; j++; }
    }
    return d + (x.length - i) + (y.length - j) <= 1;
  };
  const exact = (colors || []).filter(c => sq(c) === a);
  if (exact.length === 1) return exact[0];
  const near = (colors || []).filter(c => a.length > 5 && one(sq(c), a));
  return near.length === 1 ? near[0] : null;
}
// A hand row whose colour cell lists every colour its page offers ("Teal|Purple|Black", written
// by tools/nbc-import.mjs from Notebook Centre's colour picker, 28 Nov 2026) is one offer per
// colour. Only names that map onto the product's own colours (directly or via
// data/color-aliases.json) become rows; if none map, one row with no colour stays.
// Yerevan Mobile's spec block on a page with no picker (Poco F9 Pro, 28 Nov 2026):
//   <div class="type_block">Color</div> <div class="result_block">Black</div>
function ymSpecColour(html) {
  const m = /<div class="type_block">\s*Colou?r\s*<\/div>\s*<div class="result_block">\s*([^<]{2,40}?)\s*<\/div>/i.exec(String(html || ''));
  return m && !/[,/]|\band\b/i.test(m[1]) ? m[1] : null;
}
let HAND_ALIASES;
// data/color-aliases.json at the reader, for shops whose generic names would otherwise be dropped
// as duplicates before the alias pass runs (3DPlanet Pixels: same price, colour unmapped).
function aliasColour(id, raw) {
  if (HAND_ALIASES === undefined) { try { HAND_ALIASES = JSON.parse(fs.readFileSync('data/color-aliases.json', 'utf8')); } catch { HAND_ALIASES = {}; } }
  const c = (HAND_ALIASES[id] || {})[raw], own = (phoneById[id] || {}).colors || [];
  return c && own.includes(c) ? c : null;
}
function expandHandColours(r) {
  if (!r.color || !r.color.includes('|')) return [r];
  if (HAND_ALIASES === undefined) { try { HAND_ALIASES = JSON.parse(fs.readFileSync('data/color-aliases.json', 'utf8')); } catch { HAND_ALIASES = {}; } }
  const own = (phoneById[r.id] || {}).colors || [], al = HAND_ALIASES[r.id] || {};
  const got = [...new Set(r.color.split('|').map(c => c.trim()).filter(Boolean)
    .map(c => (al[c] && own.includes(al[c]) ? al[c] : colorOf(c, own)) || null).filter(Boolean))];
  return got.length ? got.map(color => ({ ...r, color })) : [{ ...r, color: '' }];
}
// Eldorado's reader writes the shop's own word ("Grey", "Green") and the crawl then drops any
// colour that is not one of the product's names, so the Honor 400 Pro "Lunar Grey" and the Poco
// X7 Pro "Green" (Nebula Green) lost their colour (29 Nov 2026: ~50 multi-colour offers). Map it
// onto the catalogue's name, then try the title, then the hand aliases; else keep the raw word.
function eldoradoColour(id, r) {
  const own = (phoneById[id] || {}).colors || [];
  if (!own.length) return r.color;
  return (r.color && (colorLoose(r.color, own) || aliasColour(id, r.color))) || colorOf(r.title || '', own) || r.color;
}
function colorOf(text, colors) {
  const h = String(text).toLowerCase();
  let hit = null;
  // A colour must be a complete word/phrase: Bluetooth is not Blue and
  // Redmi is not Red. Prefer the longest complete finish (Midnight Black).
  for (const c of colors || []) {
    const literal = String(c).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const whole = new RegExp('(^|[^\\p{L}\\p{N}])' + literal + '(?=$|[^\\p{L}\\p{N}])', 'iu');
    if (whole.test(h) && (!hit || c.length > hit.length)) hit = c;
  }
  if (hit) return hit;
  // AllSell's iPhone 18 swatch says Blue, while its selected SKU says Glacier.
  // Only the verified four-colour palette permits this retailer shorthand.
  if (h.trim() === 'blue' && ['Glacier', 'Burgundy', 'Black', 'Silver'].every(c => (colors || []).includes(c))) return 'Glacier';
  // The shop wrote the distinctive half and dropped the house adjective: every shop selling the
  // Galaxy A57 slugs it "navy", and the catalogue calls it "Awesome Navy". Match on the last
  // word when it names exactly ONE of this product's colours, so the row reports the catalogue's
  // own name rather than a word of its own - which is what put "Navy" and "Awesome Navy" side by
  // side as if they were different phones, and left "iceblue" with no colour at all.
  const words = new Set(h.split(/[^a-z]+/).filter(Boolean).map(cword));
  const cand = (colors || []).filter(c => {
    const tail = cword(String(c).split(/\s+/).pop());
    return tail.length > 2 && words.has(tail);
  });
  return cand.length === 1 && !foreignColour(h, cand[0]) ? cand[0] : null;
}
// pixel.am never names the variant in the title, but its product photo does:
// ".../17-pro-orng-1.png". Expand the shop's abbreviations, then match a word of one of
// the colours we list for that phone, so the row can say "Cosmic Orange" instead of nothing.
const IMG_HUE = { orng: 'orange', ormg: 'orange', oringe: 'orange', blu: 'blue', blk: 'black', wht: 'white',
  slv: 'silver', silv: 'silver', gld: 'gold', grn: 'green', pnk: 'pink', prpl: 'purple',
  ylw: 'yellow', gry: 'gray', grey: 'gray', ttn: 'titanium', titan: 'titanium', lav: 'lavender',
  mid: 'midnight', ultra: 'ultramarine', jet: 'jetblack' };
function colorFromImage(src, colors) {
  const words = tokenized(src).split(' ').filter(Boolean).map(w => IMG_HUE[w] || w);
  let hit = null;
  const hits = [];
  for (const c of colors || []) {
    const cw = tokenized(c).split(' ').filter(Boolean);
    if (cw.some(w => words.includes(w))) { hits.push(c); if (!hit || c.length > hit.length) hit = c; }
  }
  // two colours in one filename ("a06-blk-blue") is a two-tone render, not an answer
  return hits.length === 1 ? hit : null;
}
// Offer URLs end up in an href. iSpace's come from a third party's JSON-LD, so the scheme is
// not ours to trust: anything but http(s) is dropped rather than rendered.
function safeUrl(u) {
  try {
    const url = new URL(String(u));
    return (url.protocol === 'https:' || url.protocol === 'http:') ? url.href : null;
  } catch { return null; }
}
// A double quote, spelled out: writing one inline inside these scanners is what keeps
// breaking when the file is edited through a shell.
const D = String.fromCharCode(34);
// Both Telecom and iStore mark the real price with a class and then nest spans inside it. A
// fixed-width slice after the tag, or a regex over literal nbsp characters, spliced two numbers
// into a plausible-looking wrong price whenever the markup shifted. Anchor, strip tags, take the
// first number.  ponytail: 8-digit cap, fine until something here costs over 99,999,999 AMD.
const priceAfter = (html, anchor, span = 240) => {
  const i = html.indexOf(anchor);
  if (i < 0) return 0;
  // The anchor is a class attribute, so it lands INSIDE the opening tag and every attribute
  // after it is in reading range. iStore added style="color: #000000" to its price span and the
  // first number found became 000000, which is how a working shop silently went to zero offers.
  // Start at the end of that tag, where the text actually begins.
  const j = html.indexOf('>', i);
  const from = j < 0 ? i : j + 1;
  const m = clean(html.slice(from, from + span)).match(/\d[\d\s.,  ]*\d|\d/);
  return m ? Number(m[0].replace(/[^\d]/g, '').slice(0, 8)) : 0;
};
// Magento's own stock class, the one the page actually renders next to the price.
const stockOf = html => !/class="stock\s+unavailable"/i.test(html);
const clean = s => String(s).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, String.fromCharCode(34)).replace(/&#0?39;|&apos;/g, String.fromCharCode(39)).replace(/\s+/g, ' ').trim();
const ldJson = html => [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)]
  .flatMap(m => { try { const j = JSON.parse(m[1]); return Array.isArray(j) ? j : [j]; } catch { return []; } });

// REDstore and 3DPlanet both publish a schema.org Product on the page, which is the price the
// shop means rather than whatever number the markup happens to show. One reader serves both.
// The cash price, read out of the product's own price block so a related item's price cannot
// stand in for it. Returns 0 when the page does not state one.
// Mobile Centre's cash price: the number after "Գին՝" inside this product's own block.
// Mobile Centre marks the page's OWN product unavailable with a label straight after the photo
// gallery's indicator list; the same label further down belongs to the other builds the page
// links (an iPhone page carries one per sold-out capacity). Only the first kind says this offer
// is gone - the reader used to mark every page in stock (2026-11-14: a sold-out Galaxy Buds).
const mcUnavailable = page => /<\/ol>\s*<span class="label unavailable">/.test(String(page || ''));
function mcCash(block) {
  // the listing closes the span between label and number ("<span>Գին՝ </span> 174,900դր.")
  // while the product page runs them together. Allow either.
  const m = block.match(/Գին՝\s*(?:<\/span>)?\s*([\d,  ]+)\s*դր/);
  return m ? +m[1].replace(/[^0-9]/g, '') : 0;
}
function mcRam(html, title) {
  const m = String(html || '').match(/class="dlabel"[^>]*>\s*Օպերատիվ հիշողություն\s*<\/div>\s*<div[^>]*class="value"[^>]*>\s*(\d+)\s*GB\s*<\/div>/i);
  const value = m ? +m[1] : null;
  return value != null && REAL_CAPACITY.has(value) && value <= 192 ? value : ramOf(title);
}

function pixelCash(html) {
  const at = html.indexOf('product-info-price');
  if (at < 0) return 0;
  const blk = html.slice(at, at + 500);
  const m = blk.match(/class="cash-price[^"]*"[^>]*>[^<]*<b>\s*([\d,  ]+)/);
  return m ? +m[1].replace(/[^0-9]/g, '') : 0;
}

const ldProduct = html => ldJson(html).flatMap(j => j['@graph'] || j).find(j => j && j['@type'] === 'Product');
const ldOffer = p => { const o = p && p.offers; return Array.isArray(o) ? o[0] : o; };

/* ---------- self-test:  node scrape.mjs --selftest  (no network) ---------- */
if (process.argv[2] === '--selftest') {
  const cases = [
    ['jbl-tune-720-bt', 'JBL Tune 720BT'],
    ['jbl-tune-760-nc', 'JBL Tune 760NC'],
    [null, 'JBL Tune 570BT'],
    [null, 'Dyson Supersonic HD16 hair dryer Red Velvet/Gold - outlet'],
    ['apple-airpods-4-anc', 'AirPods 4 NC'],
    ['apple-airpods-4-anc', 'apple airpods 4 with anc mxp93'],
    // 2026-11-08: products whose own name carries an accessory word, and the accessories beside them
    ['apple-airpods-5-wireless-charging-case', 'AirPods 5 with Wireless Charging Case'],
    ['apple-airpods-pro-3', 'AirPods Pro 3 with MagSafe Charging Case'],
    ['apple-watch-series-12-gps-42mm', 'Apple Watch Series 12 GPS 42mm Light Gold Aluminium Case with Sand Sport Band - M/L'],
    ['apple-watch-ultra-4-gps-plus-cellular-plus-band', 'Apple Watch Ultra 4 GPS + Cellular 49mm Natural Titanium Case with Black Ocean Band'],
    ['xiaomi-ultra-slim-power-bank-5000', 'Xiaomi Ultra Slim Power Bank 5000mAh'],
    [null, 'Silicone Case for AirPods Pro 3'],
    [null, 'Airpods Pro 3 (Copy)'],
    [null, 'Պատյան iPhone 17 Pro Max Keep Hone X-Crystal'],
    [null, 'Տակդիր Dyson AirStrait'],
    [null, 'Xiaomi 17PIN NB001'],
    [null, 'Գոտի Samsung Watch8 Classic Hybrid Band ET-SLL50 S/M/L'],
    [null, 'Գրիչ Samsung Tab S11/ S11 Ultra S Pet EJ-PX730'],
    [null, 'PS5 Slim Shoulder Bag DeadSkull'],
    [null, 'Թեյնիկ Sokany Electric kettle 2.3L 2000W SK-SH-0702'],
    [null, 'Վահանակ PS5/Pro DualSense Edge Wireless Controller'],
    ['samsung-galaxy-s26-plus', 'Samsung Galaxy S26 Plus Ice Blue 256 12GB'],
    [null, 'iPhone 14 Plus Green Steve Glass'],
    [null, 'Xmart 9D Glass SP iPhone 16/16 Pro/16 Pro Max'],
    [null, 'Apple Glass iPad 11'],
    [null, 'AirPods Pro 3 Case'],
    [null, 'Sport Band for Apple Watch 46mm'],
    [null, 'Apple Watch 46mm Sport Loop band'],
    [null, 'Power bank for iPhone 17 5000mAh'],
    [null, 'Magnetic power bank 10000mAh for iPhone'],
    [null, 'Clear Case with MagSafe for iPhone 17 Pro'],
    ['apple-ipad-9', 'iPad 10.2 Wi-Fi 64GB (2021) (Space Grey)'],
    [null, 'iPad 10.2 Wi-Fi 128GB (2020) (Gold)'],
    [null, 'iPad 10.2 Wi-Fi+Cellular 32GB (2021) Gold'],
    ['apple-ipad-10-9-wi-fi-a14-mpqa3rk-a', 'iPad 10.9 Wi-Fi A14 (2022) MPQA3RK/A'],
    ['apple-airpods-max-2','Apple AirPods Max 2 Type-C Midnight'],
    ['apple-airpods-max-usb-c-2024','Apple AirPods Max (2024) Midnight'],
    ['apple-airpods-max-usb-c-2024','https://shop.test/airpods-max-type-c-midnight'],
    ['apple-airpods-max-lightning-2020','Apple AirPods Max Lightning Pink'],
    ['apple-airpods-max-lightning-2020','AirPods Max Wireless headphones Green Model A2096'],
    ['apple-airpods-max-lightning-2020','Apple AirPods Max  Sky Blue'],
    [null,'AirPods Max 2 Type-C Pink'],
    [null,'Apple AirPods Max'],
    [null,'Case for AirPods Max 2'],
    // Apple's own accessories are carried (owner 2026-10-16); things sold for them are not
    ['apple-magic-mouse', 'Apple Magic Mouse White /MXK53ZM/A'],
    ['apple-magic-keyboard-touch-id-numeric', 'Magic Keyboard with Touch ID and Numeric Keypad for Mac models with Apple silicon - Black Keys'],
    ['apple-magic-keyboard-touch-id', 'Magic Keyboard with Touch ID for Mac computers with Apple silicon - Russian'],
    ['apple-pencil-pro', 'Apple Pencil Pro A2538 /MX2D3'],
    ['apple-airtag', 'Apple AirTag (1 Pack), (2nd Generation) /MFE94ZE/A'],
    [null, 'AirTag FineWoven Key Ring - Black'],
    [null, 'APPLE Leather Case for Apple Pencil'],
    [null, 'Mobee Magic Charger for Apple Magic Mouse'],
    [null, 'Чехол для Apple AirTag'],
    [null, 'Apple AirTag պատյան'],
    [null, 'Apple AirTag Bumper'],
    [null, 'Baseus Stylus Pencil Pro'],
    [null, 'Magic Keyboard Dock'],
    [null, 'Apple iPad Air 11 + Apple Pencil Pro'],
    ['apple-pencil-pro', 'Apple Pencil Pro for iPad'],
    [null, 'Apple Magic Keyboard iPad Pro 11 - RU Black /MWR23'],
    // the PROLED MacBook Pro must not fall onto the mini-LED M5 Pro page, nor M6 onto M5
    ['apple-macbook-pro-proled-m5-pro', 'Apple MacBook Pro 14 PROLED M5 Pro 18/20 48GB/1TB Silver /MMF54'],
    ['apple-macbook-pro-proled-m5-max', 'Apple MacBook Pro 16 PROLED M5 Max 18/40 48GB/2TB Space Black /MJ334'],
    ['apple-macbook-pro-14-m5-pro', 'Apple MacBook Pro 16 M5 Pro 18/20 48GB/1TB Space Black /MGEC4'],
    ['apple-macbook-pro-14-m6', 'Apple MacBook Pro 14 M6 12/12 16GB/1TB Silver /MHWW4'],
    ['apple-imac-24-m6', 'Apple iMac 24 M6 10/10 16GB/256GB Blue /MH094'],
    ['apple-mac-studio-m5-ultra', 'Apple Mac Studio M5 Ultra 96GB 1TB'],
    ['apple-mac-mini-m5-pro', 'Apple Mac Mini M5 Pro'],
    ['canon-eos-r50-v-14-30', 'Canon EOS R50 V Creator'],
    ['harman-kardon-luna-2', 'Harman Kardon LUNA2MITEU/T'],
    // the multi-brand shops reached beyond phones; these slugs must land on the right item
    // A bare key must not match when another product line precedes it. Xiaomi's "17 Pro Max"
    // sits inside "Redmi Note 17 Pro Max", which sold at a third of the flagship's price.
    // a laptop whose model name contains a speaker's. The shop says HP; the speaker is a JBL.
    [null, 'HP OmniBook Flip 7 16-AU0070WM'],
    // VLV and Ucom spellings of the Xiaomi appliances added 2026-10-04 from Viva
    ['xiaomi-robot-vacuum-5', 'XIAOMI Robot Vacuum 5 (BHR0834EU) Robot Vacuum Cleaners'],
    ['xiaomi-robot-vacuum-5-pro', 'XIAOMI Robot Vacuum 5 Pro (BHR07WFEU) Robot Vacuum Cleaners'],
    ['xiaomi-robot-vacuum-s40-pro', 'XIAOMI Robot Vacuum S40 Pro (BHR089REU) Robot Vacuum Cleaners'],
    ['xiaomi-robot-vacuum-s40-pro', 'Xiaomi Robot Vacuum S40 Pro'],
    ['xiaomi-smart-air-fryer-6-5l', 'XIAOMI Smart Air Fryer 6.5L White (BHR7358EU) Air Fryers'],
    // Eldorado's spellings of the air fryers added 2026-10-06; none matched, so all eight sat at 0 offers
    ['dreame-air-fryer-af30', 'Air Fryer Dreame AF30 white'],
    ['electrolux-air-fryer-eaf12b', 'Air Fryer Electrolux EAF12B'],
    ['electrolux-air-fryer-eaf5b', 'Air Fryer Electrolux EAF5B'],
    ['electrolux-air-fryer-eaf7b', 'Air Fryer Electrolux EAF7B'],
    ['electrolux-air-fryer-eaf7sb', 'Air Fryer Electrolux EAF7SB'],
    ['electrolux-create-5-e5af1-4gb', 'Air Fryer Electrolux Е5AF1-4GB Create 5'],
    ['philips-airfryer-hd9252-90', 'Air Fryer Philips HD9252/90'],
    ['philips-airfryer-hd9252-90', 'PHILIPS HD9252/90 Air Fryers'],   // VLV
    ['tefal-easy-fry-compact-ey101815', 'Air Fryer Tefal EY101815 Easy Fry Compact'],
    ['bo-beosound-a1-2', 'Speaker Bang &amp; Olufsen Beosound A1 black 2nd Gen Portable'],
    ['bo-beosound-a1-2', 'Speaker Bang &amp; Olufsen Beosound A1 pink 2nd Gen Portable speaker'],
    ['dyson-er-hd07', 'Hair dryer Dyson Supersonic Iron/Fuchsia (HD07)'],
    ['dyson-er-hd07', 'Hairdryer Dyson Supersonic Schwarz / Nickel BBN (HD07)'],
    ['dyson-nural-er', 'Hair dryer Dyson HD16 Supersonic Nural Ceramic Pink (598969-01)'],
    ['dyson-nural-er', 'Hairdryer Dyson Supersonic Nural Ceramic Patina/Topaz (HD16)'],
    ['xiaomi-smart-air-purifier-4-compact-bhr5860eu', 'XIAOMI Smart Air Purifier 4 Compact (BHR5860EU) Air purifiers'],
    ['xiaomi-smart-air-purifier-4-lite-bhr5274gl', 'XIAOMI Smart Air Purifier 4 Lite (BHR5274GL) Air purifiers'],
    ['xiaomi-smart-double-stack-air-fryer-12l-bhr0883eu', 'XIAOMI Smart Double Stack Air Fryer 12L Black (BHR0883EU) Air Fryers'],
    ['xiaomi-smart-scale-s200', 'XIAOMI Smart Scale S200 Dark Grey (BHR9239GL) Scales'],
    ['xiaomi-vacuum-cleaner-g20-lite', 'XIAOMI Vacuum Cleaner G20 Lite White (BHR8195EU) Wireless Vacuum Cleaners'],
    ['xiaomi-vacuum-cleaner-g20-max', 'XIAOMI Vacuum Cleaner G20 Max (BHR8828EU) Wireless Vacuum Cleaners'],
    // other shops' spellings of products added 2026-10-03 (aliases in phones.json)
    ['honor-magicbook-x16-ultra-5-125h-w11h-5301argm', 'HONOR MagicBook X16 Ultra 5 125H 16GB 1TB Win (5301ARGM/BRG-X) Notebooks'],
    ['lenovo-yoga-7-2in1-16-ultra-7-256v-83jt0028rk', 'Laptop Lenovo Yoga 7 2-in-1 16ILL10 (83JT0028RK)'],
    ['jbl-partybox-330', 'JBL PartyBox Stage 330 BLK (AM) Speakers'],
    ['bose-noise-cancelling-700', 'Bose Noise Cancelling Headphones 700'],
    // REDstore's url for the Tab S8+ says "tab-s8"; only its title says plus. crawlLd reads
    // both, and this is the pair that makes the difference visible.
    ['samsung-galaxy-tab-s8', 'samsung-galaxy-tab-s8-8gb128gb-wifi-x800-graphite'],
    ['samsung-galaxy-tab-s8-plus', 'Samsung Galaxy Tab S8+ 8GB/128GB WiFi X800 Graphite samsung-galaxy-tab-s8-8gb128gb-wifi-x800-graphite'],
    // splitting "15T" to recover a compressed slug must not let the plain 15 take a 15T Pro.
    // The 15T Pro and the 15 Ultra are carried now (the Ultra since 2026-10-03), so the phone that
    // proves the rule is the plain 15 Pro, which is not.
    ['xiaomi-15t-pro', 'Xiaomi 15T Pro'],
    ['xiaomi-15-ultra', 'Xiaomi 15 Ultra'],
    [null, 'Xiaomi 15 Pro'],
    ['xiaomi-17t', 'Xiaomi 17T'],
    ['xiaomi-17t-pro', 'Xiaomi 17T Pro'],
    ['xiaomi-15', 'Xiaomi 15'],
    // AllSell's own misspelling, on every Apple Watch Series page it serves
    ['apple-watch-series-11', 'https://allsell.am/en/apple-watch-seria-11'],
    ['jbl-flip-7', 'JBL Flip 7 Squad'],
    ['jbl-flip-7', 'Portable speaker JBL Flip 7 Black'],
    // shops drop the brand all the time, and that must still match
    ['apple-macbook-neo-13', 'MacBook Neo 13" A18 Pro (6C CPU/5C GPU), 8 GB, 256 GB, Silver'],
    // the plain Pixel 10 sits between two products already in the catalogue, and neither may
    // absorb its listings - nor it theirs
    ['google-pixel-10', 'Google Pixel 10'],
    ['google-pixel-10a', 'Google Pixel 10a'],
    ['google-pixel-10-pro', 'Google Pixel 10 Pro'],
    ['jbl-go-4', 'JBL Go 4'],
    ['dell-inspiron-16', 'Dell PC Notebook Inspiron 16 / Core 5 120U / 8GB RAM / 512GB SSD / 16 inch WUXGA Touch / WIN11 (Ice Blue)'],
    // laptops VLV stocks, matched off the shop's own title
    ['lenovo-loq-15', 'LENOVO LOQ 15IRX9  i5-13450HX 16GB 1TB RTX4050 15.6" (83DV0069RK) Notebooks'],
    ['lenovo-loq-15', 'LENOVO LOQ 15IRX9 i5-13450HX 16GB 1TB RTX3050 15.6" (83DV01CJRK) Notebooks'],
    // A different generation, and it must not be filed as the IRX9. It used to be absent from
    // the catalogue and the assertion was null; it is carried now, so the same title proves the
    // same thing by landing on its OWN entry rather than on its predecessor's.
    ['lenovo-loq-15irx10', 'LENOVO LOQ 15IRX10 i7-13645HX 16GB SSD512 RTX5050 15.6" 83JE0189RK Notebooks'],
    ['hp-victus-15', 'HP Victus 15-fa2262ci Core 5 - 210H/15.6 8/512 RT3050 DR9V2EA Notebooks'],
    ['acer-aspire-15', 'ACER ASPIRE AL15-72P-57CM i5-13420H 16/512 15.6" NX.D5HEM.002 Notebooks'],
    // REDstore calls every Apple Watch an iWatch
    ['apple-watch-se-3', 'https://redstore.am/en/product/iwatch-se3-40mm-midnight-band'],
    ['apple-watch-series-11', 'https://redstore.am/en/product/iwatch-series-11-42mm-jet-black-band'],
    ['apple-watch-ultra-3', 'https://redstore.am/en/product/iwatch-ultra-3-49mm-black-ti-black-ocean-band'],
    // ...but an iWatch we do not carry must stay unmatched, not fall onto the nearest one
    [null, 'https://redstore.am/en/product/iwatch-series-12-42mm-black-band'],
    [null, 'https://redstore.am/en/product/iwatch-ultra-4-49mm-black-ti-black-band'],
    // a shop that names an iPad by its year, with the capacity in between
    ['apple-ipad-pro-11-m4', 'https://redstore.am/en/product/ipad-pro-11-512gb-wifi-2024-space-black'],
    ['apple-ipad-air-11-m4', 'https://redstore.am/en/product/ipad-air-11-128gb-wifi-2026-blue'],
    ['apple-ipad-air-11-m3', 'https://redstore.am/en/product/ipad-air-11-256gb-wifi-2025-blue'],
    // (11 and 13 inch are one product now; the screen is read separately, as a variant)
    ['apple-ipad-pro-11-m5', 'https://redstore.am/en/product/ipad-pro-13-512gb-wifi-2025-space-black'],
    // and the chip-named readings every other shop uses must keep working
    ['apple-ipad-pro-11-m4', 'https://ibolit.mobi/product/ipad-pro-11-m4-256gb-wi-fi-standard-glass-silver/'],
    ['apple-ipad-air-11-m3', 'https://www.pixel.am/am/product/ipad-air-11-m3'],
    // stripping the capacity must not turn one phone into another
    ['samsung-galaxy-a57', 'Samsung Galaxy A57 5G SM-A576B 8GB 128GB Awesome Navy'],
    // carried since the Eldorado and iBolit exports were read; it must be itself, not a Note 17
    ['xiaomi-redmi-note-17-pro-max-5g', 'https://redstore.am/en/product/xiaomi-redmi-note-17-pro-max-5g-8gb256g'],
    // a phone sold with earbuds in the box is neither product's price
    [null, 'https://vega.am/home-appliances/phones-and-gadgets/smart-phones/smart-phone-xiaomi-poco-c85-8gb-256gb-green-plus-redmi-buds-6-active-25078pc3eg.html'],
    // A bundle is rejected whichever of its two products the catalogue happens to carry.
    [null, 'Xiaomi POCO C85 8GB 256GB Green plus Redmi Buds 6 Active'],
    ['xiaomi-redmi-note-15-pro-plus-5g', 'Xiaomi Redmi Note 15 Pro Plus 5G 8GB 256GB Mocha Brown'],
    // a console sold with a game is its own product, and never the bare console (owner, 4 Dec)
    ['sony-ps5-pro-gta-vi', 'Sony PlayStation 5 Pro 2TB + GTA VI White'],
    ['sony-ps5-slim-digital-gta-vi', 'Sony PlayStation 5 Slim Digital Edition 825GB + GTA VI White'],
    [null, 'Xbox Series X 1TB + Forza Horizon 5'],
    ['ps5-ea-sports-fc-26', 'https://allsell.am/en/playstation-5-fc26'],
    ['switch-ea-sports-fc-26-switch-2-edition', 'https://allsell.am/en/nintendo-switch-2-fc26'],
    ['nintendo-switch-2', 'https://allsell.am/en/nintendo-switch-2'],
    ['ps5-assassins-creed-valhalla', 'https://allsell.am/en/playstation-ps5-assassin-s-creed-valhalla'],
    ['switch-assassins-creed-the-ezio-collection', 'https://allsell.am/en/nintendo-switch-assassin-s-creed-the-ezio-collection'],
    ['ps5-ghost-of-tsushima-directors-cut', 'https://allsell.am/en/playstation-5-ghost-of-tsushima-director-s-cut'],
    ['ps5-the-nioh-collection', 'PS GAME (SC) PS5 Nioh Collection 1CSC20005034 Games for PS5'],
    ['ps5-returnal', 'SONY PS5 Returnal (PS719815198) Games for PS5'],
    ['ps5-mortal-kombat-11-ultimate-edition', 'PS5 Mortal Kombat 11: Ultimate Edition'],
    ['ps5-the-last-of-us-part-ii-remastered', 'https://allsell.am/en/playstation-5-the-last-of-us-part-ii'],
    [null, 'Game Xbox Back 4 Blood Special Edition'],
    ['ps5-horizon-forbidden-west-complete-edition', 'PS5 Horizon Forbidden West Complete'],
    ['ps5-horizon-forbidden-west', 'PS5 Horizon: Forbidden West'],
    // a game is one title on one platform; consoles and controllers never become games (owner, 4 Dec)
    ['ps5-grand-theft-auto-vi', 'PS5 Grand Theft Auto VI (GTA 6)'],
    ['ps5-grand-theft-auto-v', 'PS5 Grand Theft Auto V (GTA 5)'],
    ['ps5-grand-theft-auto-vi', 'https://www.zigzag.am/am/ps5-grand-theft-auto-vi-gta-6.html'],
    ['ps5-ea-sports-fc-27', 'PS5 EA Sports FC 27 [FIFA 27]'],
    ['ps5-astro-bot', 'PS5 Astro Bot'],
    ['ps5-assassins-creed-shadows', 'PS5 Assassin’s Creed Shadows'],
    ['ps5-resident-evil-requiem', 'PS5 Resident Evil 9: Requiem'],
    ['xbox-diablo-iv', 'Game Xbox Diablo IV (4) Xbox One) /Xbox X'],
    ['switch-pokemon-legends-arceus', 'Game Nintendo Leggende Pokemon Arceus'],
    [null, 'Game Sony Play Station Heavy Rain PS4'],
    ['xbox-call-of-duty-vanguard', 'Game Call of Duty Vanguard XBOX'],
    [null, "PS5 Assassin's Creed Black Flag Launch Resynced Edition"],
    ['ps5-resident-evil-village-gold-edition', 'PS5 Resident Evil Village Gold Edition'],
    ['sony-ps5-pro', 'Playstation 5 Pro Console 2TB /CFI-7000B01*'],
    ['sony-ps5-dualsense-astro-bot', 'Sony PS5 DualSense Astro Bot'],
    ['nintendo-switch-2', 'Nintendo Switch 2'],
    ['nintendo-switch-oled', 'Nintendo Switch OLED Model White'],
    ['nintendo-switch-lite', 'Nintendo Switch Lite Turquoise'],
    [null, 'Nintendo Switch 2 + Pokémon Pokopia Gaming console'],
    ['sony-ps5-slim-digital', 'Sony PlayStation 5 Slim 1TB Digital Edition White'],
    // ...and the ordinary readings a "+" appears in are not bundles
    ['samsung-galaxy-s26-plus', 'Samsung Galaxy S26+ 256GB'],
    // a shop's barcode after "Plus" is not a second product (Zigzag, 4 Dec)
    ['nothing-cmf-buds-2-plus', 'Nothing CMF Buds 2 Plus Wireless Earbuds ANC /6974434225114'],
    // Nothing's model code beats the words around it: B186 is the Headphone (a), B175 the CMF Pro
    ['nothing-headphone-a', 'CMF Headphones Pro B186 Yellow'],
    ['nothing-cmf-headphone-pro', 'Nothing CMF Headphones Pro Over-Ear Headphones B175 Light Green'],
    ['xiaomi-redmi-note-17-pro-max-5g', 'https://redstore.am/en/product/xiaomi-redmi-note-17-pro-max-5g-8gb256g'],
    ['xiaomi-redmi-note-17-pro-max-5g', 'https://mobilecentre.am/product/xiaomi-redmi-note-17-pro-max/34553/'],
    ['xiaomi-17-pro-max', 'https://redstore.am/en/product/xiaomi-17-pro-max-16gb512gb-black'],
    // second-hand stock is not the product
    [null, 'https://ibolit.mobi/product/used-17-pro-max-256-blue/'],
    ['xiaomi-pad-7-pro', 'https://www.pixel.am/am/product/xiaomi-pad-7-pro'],
    ['xiaomi-pad-7', 'https://www.pixel.am/am/product/xiaomi-pad-7-8-256-gray'],
    ['hp-15-fd2747nr', 'HP PC Notebook 15-FD2747NR / Ultra 7 255U / 16GB RAM / 512GB SSD'],
    // Mobile Centre lists the Plus as "S25+". The Plus is in the catalogue now, so the assertion
    // is its real id - which still proves the qualifier guard works: a broken guard answers
    // samsung-galaxy-s25 here.
    ['samsung-galaxy-s25-plus', 'Samsung Galaxy S25+ 256GB (Silver Shadow)'],
    ['apple-iphone-14-plus', 'iPhone 14 Plus 128GB (Red)'],
    ['samsung-galaxy-s25', 'Samsung Galaxy S25 128GB (Navy)'],
    ['apple-iphone-17-pro', 'iphone-17-pro-512-gb-deep-blue-mg8k4af-a'],
    ['apple-iphone-17', 'apple-iphone-17-256gb-black-mg6j4af-a.html'],
    // Both are in the catalogue now, so the assertion is the real id - which still proves the
    // qualifier guard works: a broken guard answers apple-iphone-17 / apple-iphone-16 here.
    ['apple-iphone-17e', 'Apple iPhone 17e'],
    ['apple-iphone-16-pro-max', 'Apple iPhone 16 Pro Max'],
    ['samsung-galaxy-s25-ultra', 'samsung-galaxy-s25-ultra-512gb'],
    ['samsung-galaxy-s25', 'samsung-galaxy-s25-256gb'],
    ['apple-iphone-17', 'Սմարթ հեռախոս APPLE iPhone 17 256GB (Lavender) (A3520)'],
    // REDstore's Pixel 10 Pro Fold was being sold as a Pixel 10 Pro, at 725,000 instead of 475,900 - it is the Fold's
    ['google-pixel-10-pro-fold-gu0np', 'google-pixel-10-pro-fold-16gb256gb-moonstone'],
    ['xiaomi-17t', 'xiaomi-17t-256gb'],
    ['poco-x7-pro', 'poco-x7-pro-512gb'],
    ['apple-iphone-17-pro-max', 'apple-iphone-17-pro-max-2tb'],
    ['samsung-galaxy-a56', 'Samsung Galaxy A56 5G 256GB'],
    ['xiaomi-redmi-note-14-pro', 'redmi-note-14-pro-256gb'],
    ['realme-c75', 'realme-c75-128gb'],
    ['apple-iphone-air', 'iphone-air-256-gb'],
    [null, 'USB-C dongle for iPhone 15'],                         // accessory, not the phone
    [null, 'APPLE Clear Case with MagSafe for iPhone 15'],        // accessory, not the phone
    [null, 'https://istore.am/product/silicone-case-for-iphone-17-pro-black'],
    [null, 'Tempered Glass for iPhone 15'],
    [null, 'Чехол для iPhone 15 Pro'],
    [null, 'Պատյան iPhone 15-ի համար'],
    // Was asserted to match nothing while the catalogue had no Series 10. It carries one now,
    // so the right assertion is that it finds that watch rather than falling through to a phone.
    ['apple-watch-series-10', 'Apple Watch Series 10'],
    ['apple-iphone-15', 'Սմարթ հեռախոս APPLE IPHONE 15 128GB (BK) (MTP03HX/A)'],   // still a phone
    ['apple-iphone-15', 'iPhone 15, 128 ԳԲ, Pink'],
  ];
  let bad = 0;
  cases.push([null, 'Apple Magic KB iPad Pro 11" M4 EN Black /MWR23'],
    [null, 'https://www.zigzag.am/am/apple-magic-kb-ipad-pro-11-m4.html']);
  for (const [want, txt] of cases) {
    const got = matchPhone(txt);
    if (got !== want) { bad++; console.log(`FAIL  got=${got}  want=${want}  <- ${txt}`); }
  }
  // "eSIM" in a name does NOT mean eSIM-ONLY. A shop that also names a physical tray is selling
  // the phone WITH one, and filing it under the wrong button moves a price by 80,000.
  const simCases = [
    [true, 'iPHONE 17 256 Lavander ESIM'], [true, 'E-Sim'],
    [true, 'iphone-18-pro-256gb-burgundy-esim'], [true, 'iphone-17-pro-256gb-esim-silver'],
    [false, '1 Սիմ քարտ + Esim'], [false, '1 SIM + eSIM'], [false, 'Dual SIM + eSIM'],
    [false, 'Nano-SIM + eSIM'], [false, 'iPhone 17 Pro 256GB (Silver) 1 -SIM'],
    [false, 'iphone-18-pro-256gb-burgundy'],
  ];
  for (const [want, txt] of simCases) {
    const got = ESIM_ONLY(txt);
    if (got !== want) { bad++; console.log(`FAIL  eSIM-only=${got} want=${want}  <- ${txt}`); }
  }
  // The tray build always costs more than the eSIM build, so a pair that comes back the other
  // way round is a mislabel at the shop. The prices must come out swapped, not published as-is.
  const flipCases = [
    // [esimPrice, trayPrice, does the pair keep its eSIM label?]
    [569000, 525000, false],   // tray cheaper: unrankable, label dropped
    [625000, 625000, true],    // equal: both builds at one price (Pixel 512 GB), labels kept - owner 2026-11-27
    [525000, 569000, true],    // tray dearer: the normal case, left alone
  ];
  for (const [e0, t0v, keep] of flipCases) {
    const esim = { shop: 's', storage: 256, price: e0, url: 'e', esim: true };
    const tray = { shop: 's', storage: 256, price: t0v, url: 't', esim: false };
    dropUnrankableSim([esim, tray]);
    if (!!esim.esim !== keep || esim.price !== e0 || tray.price !== t0v) {
      bad++; console.log(`FAIL  sim ${e0}/${t0v} -> esim=${!!esim.esim} want ${keep} (prices must not move)`);
    }
  }

  // a lone price far under what the other shops agree on is a misread, not a deal
  const medCases = [[[100, 100, 100], 100], [[90, 100, 110], 100], [[40, 100, 100, 100], 100]];
  for (const [arr, want] of medCases) {
    const got = medianOf(arr);
    if (got !== want) { bad++; console.log(`FAIL  median ${got} want ${want}`); }
  }

  // Pixel's own markup: the higher number is the instalment price, the lower one is the price
  // Mobile Centre prints the instalment total in data-price and the real price after "Գին՝"
  const mcCases = [
    ['<a data-price="549900"> Գինս 519,900դր.', 0],
    ['<a data-price="549900"> Գին՝ 519,900դր.', 519900],
    ['<span style="x">Գին՝ </span> 174,900դր.', 174900],
    ['<a data-price="549900">no cash price here</a>', 0],
  ];
  for (const [html, want] of mcCases) {
    const got = mcCash(html);
    if (got !== want) { bad++; console.log(`FAIL  mcCash=${got} want=${want}`); }
  }
  for (const [html, title, want] of [
    ['<div class="dlabel">Օպերատիվ հիշողություն</div><div class="value">8 GB</div>', 'Galaxy Tab S10 Lite 256GB', 8],
    ['<div class="dlabel">Օպերատիվ հիշողություն</div><div class="value">6 GB</div>', 'Galaxy Tab S10 Lite 128GB', 6],
    ['<div class="dlabel">Հիշողություն</div><div class="value">256GB</div>', 'Galaxy Tab S10 Lite 256GB', null],
    ['', 'Redmi Note 17 Pro Max 8GB/512GB', 8],
  ]) {
    const got = mcRam(html, title);
    if (got !== want) { bad++; console.log(`FAIL mcRam=${got} want=${want}`); }
  }

  const pixCases = [
    ['<div class="product-info-price"> <span class="mr5">Ապառիկ:</span> '
     + '<span class="actual-price">129,000 Դրամ</span> '
     + '<div class="cash-price pt10">Գինը: <b>119,000 Դրամ</b></div> </div>', 119000],
    ['<div class="product-info-price"><span class="actual-price">45,900</span>'
     + '<div class="cash-price"><b>42,900</b></div></div>', 42900],
    ['<div class="product-info-price"><span class="actual-price">99,000</span></div>', 0],
    ['no price block here', 0],
  ];
  for (const [html, want] of pixCases) {
    const got = pixelCash(html);
    if (got !== want) { bad++; console.log(`FAIL  pixelCash=${got} want=${want}`); }
  }

  // AllSell's Pixel 10 page states its colour as "Yellow" - a real colour word, but not one
  // of the four the product actually ships in (Obsidian, Frost, Indigo, Lemongrass). Publishing
  // it made a fifth swatch appear that matched nothing real. An unmapped colour must come back
  // null, so enrich()'s own fallback chain - colorFromImage, then the url's colour words - gets
  // a chance to run; that chain never fires while the adapter's own guess is still truthy.
  {
    const fakeCfg = { attributes: { 93: { id: 93, code: 'color', label: 'Color', options: [{ id: 7, label: 'Yellow' }] } },
      index: { '501': { 93: 7 } }, optionPrices: { '501': { finalPrice: { amount: 329900 } } } };
    const html = '<script>"jsonConfig":' + JSON.stringify(fakeCfg) + '</script>';
    const kids = magentoChildren(html, ['Obsidian', 'Frost', 'Indigo', 'Lemongrass']);
    if (kids[0]?.color !== null) { bad++; console.log(`FAIL  magentoChildren color=${kids[0]?.color} want=null (unmapped "Yellow")`); }
  }

  // The shop's selector sells 8/128 and 16/256, not the Cartesian product.
  // Plain "Memory" is storage even when a separate RAM attribute follows it.
  {
    const cfg = { attributes: {
      93: {id: 93, code: 'color', label: 'Color', options: [{id: 1, label: 'Black', products: ['501', '502']}]},
      137: {id: 137, code: 'memory', label: 'Memory', options: [{id: 2, label: '128GB', products: ['501']}, {id: 3, label: '256GB', products: ['502']}]},
      140: {id: 140, code: 'gb_ram', label: 'RAM', options: [{id: 4, label: '8GB', products: ['501']}, {id: 5, label: '16GB', products: ['502']}]}
    }, index: {'501': {93: 1, 137: 2, 140: 4}, '502': {93: 1, 137: 3, 140: 5}},
      optionPrices: {'501': {finalPrice: {amount: 100000}}, '502': {finalPrice: {amount: 150000}}} };
    const kids = magentoChildren('<script>"jsonConfig":' + JSON.stringify(cfg) + '</script>', ['Black']);
    if (JSON.stringify(kids.map(k => [k.ram, k.storage, k.price])) !== JSON.stringify([[8,128,100000],[16,256,150000]])) {
      bad++; console.log('FAIL magentoChildren must preserve the selector RAM/storage/price pairs');
    }
    cfg.attributes[93].options[0].products = ['501'];
    cfg.attributes[137].options[1].products = [];
    cfg.attributes[140].options[1].products = [];
    const available = magentoChildren('<script>"jsonConfig":' + JSON.stringify(cfg) + '</script>', ['Black']);
    if (available.length !== 1 || available[0].storage !== 128) {
      bad++; console.log('FAIL magentoChildren must reject children disabled in the shop selector');
    }
  }

  // Yerevan Mobile "salable": the eSIM child is listed but not buyable (2026-11-27).
  {
    const cfg = {attributes:{148:{id:148,code:'sim',label:'SIM-Qard',options:[{id:131,label:'Nano-SIM and/or eSIM'},{id:1203,label:'eSIM'}]}},index:{1:{148:131},2:{148:1203}},optionPrices:{1:{finalPrice:{amount:378000}},2:{finalPrice:{amount:358000}}},salable:{148:{131:['1']}}};
    const kids=magentoChildren('<script>"jsonConfig":'+JSON.stringify(cfg)+'</script>');
    if (kids.length !== 1 || kids[0].price !== 378000 || kids[0].esim !== false) { bad++; console.log('FAIL magentoChildren must drop children missing from salable', JSON.stringify(kids)); }
  }

  // Watch case selectors are millimetres, not missing memory capacities.
  {
    const cfg = {attributes:{222:{id:222,code:'screen_diagonal',label:'Screen diagonal',options:[{id:1,label:'40 mm',products:['1']},{id:2,label:'44mm',products:['2']}]}},index:{1:{222:1},2:{222:2}},optionPrices:{1:{finalPrice:{amount:89500}},2:{finalPrice:{amount:94500}}}};
    const kids=magentoChildren('<script>"jsonConfig":'+JSON.stringify(cfg)+'</script>');
    if(JSON.stringify(kids.map(k=>[k.storage,k.price]))!==JSON.stringify([[40,89500],[44,94500]])){bad++;console.log('FAIL Magento watch case sizes must retain their own prices');}
  }

  const buildCases = [
    [true, 'iPhone 17 Pro Max 512GB Silver Esim'], [true, 'E-Sim'],
    [false, '1 Սիմ քարտ + Esim'], [false, 'iphone-17-pro-max-512gb-sim-deep-blue'],
    [false, 'Nano-SIM'], [false, 'Dual SIM'],
    [true, 'Dual eSIM'], [false, 'Nano SIM + eSIM'], [false, '1 SIM card + eSIM'],
    [undefined, 'iPhone 17 Pro Max 512GB'], [undefined, 'www.pixel.am/am/product/iphone-17-pro-max'],
  ];
  for (const [want, txt] of buildCases) {
    const got = simBuild(txt);
    if (got !== want) { bad++; console.log(`FAIL  simBuild=${got} want=${want}  <- ${txt}`); }
  }

  for (const [brand, id, shop, supplied, want] of [
    ['Google', 'google-pixel-11', 'vlv', undefined, undefined],
    ['Google', 'google-pixel-11', 'pixel', true, true],
    ['Samsung', 'samsung-galaxy-s26', 'smartbox', undefined, false],
    ['Xiaomi', 'xiaomi-17t', 'allsell', undefined, false],
    ['Apple', 'apple-iphone-16e', 'redstore', undefined, false],
    ['Apple', 'apple-iphone-17', 'redstore', undefined, undefined],
  ]) {
    const got = shopSimRule({ shop, esim: supplied }, { brand, id, category: 'phone' });
    if (got !== want) { bad++; console.log(`FAIL SIM fallback for ${id} at ${shop}: ${got}, expected ${want}`); }
  }

  for (const [want, id, txt] of [[false, 'apple-iphone-17-pro-max', 'iphone-17-pro-max-256-gb-silver-mfym4af-a'],
    [false, 'apple-iphone-18-pro', 'APPLE iPhone 18 Pro (A3714) (MJRP4ZD/A)'], [true, 'apple-iphone-17', 'iPhone 17 A3258'],
    [true, 'apple-iphone-air', 'iPhone Air 256GB'], [undefined, 'apple-iphone-17-pro', 'iPhone 17 Pro 256GB Silver'],
    [undefined, 'apple-iphone-16', 'MYE73ZD/A']]) {
    const got = appleCodeSim(txt, id);
    if (got !== want) { bad++; console.log(`FAIL appleCodeSim ${txt}: ${got}, expected ${want}`); }
  }

  { const h = '{\\"attribute_id\\":19,\\"attribute_name\\":\\"SIM card quantity\\",\\"attribute_value\\":\\"1 SIM + eSIM\\"}';
    if (redstoreSim(h) !== '1 SIM + eSIM' || simBuild('iPhone 17 (1 SIM + eSIM)') !== false || simBuild('iPhone 17 (2 eSIM)') !== true) { bad++; console.log('FAIL redstoreSim'); } }

  for (const [want, id, txt, cols] of [['Pistachio', 'kitchenaid-5ksb4026', 'Blender KitchenAid 5KSB4026EPT', ['White', 'Pistachio']],
    ['Stainless', 'electrolux-esa47210', 'Dishwasher Electrolux ESA47210SX', ['White', 'Stainless']],
    ['White', 'asus-vz27ehf-90lm07b0-b01470', 'Monitor Asus VZ27EHF-W 90LM07B0-B02470', ['Black', 'White']],
    ['Cream', 'marshall-acton-iii', 'Marshall Acton III Gream', ['Black', 'Cream']], [null, 'kitchenaid-5kfc0516', '5KFC0516EBY', ['Black Matte']]]) {
    const got = makerCodeColour(txt, id, cols);
    if (got !== want) { bad++; console.log(`FAIL makerCodeColour ${txt}: ${got}, expected ${want}`); }
  }

  // a capacity with no unit at all, and the model numbers that must not be read as one
  const capCases = [[256, 'iPHONE 17 256 Lavander ESIM'], [512, 'Galaxy S25 512 Black'],
    [null, 'Samsung Galaxy A56 5G'], [null, 'Redmi Note 13 Pro'], [null, 'Apple Watch 44']];
  for (const [want, txt] of capCases) {
    const got = capOf(txt);
    if (got !== want) { bad++; console.log(`FAIL  capOf=${got} want=${want}  <- ${txt}`); }
  }
  const st = [['LG Gram 64GB/2.5TB', 2560], ['LG Gram 64GB/2,5TB', 2560], ['iphone 17 pro 512 gb', 512], ['2tb', 2048], ['256gb', 256], ['1 ՏԲ', 1024], ['128 ԳԲ', 128],
    ['SAMSUNG Galaxy S25 Ultra 5G SM-S938B/DS 12GB 256GB', 256],   // RAM listed first, storage is the larger
    ['ONEPLUS 13 16GB 512GB (Arctic Down)', 512],
    ['Apple iPhone 17', null],
    ['MacBook Air 13 M5 16GB', null],            // 16 is the memory, there is no 16 GB SSD
    ['MacBook Air 13-inch M5 16GB/512GB', 512],
    ['Xbox Series S 512 GB', 512],
    ['Macbook Air 15" M5 16GB I 512TB MDVH4 Midnight', 512],   // shop typo: 512 TB does not exist
    ['Mac Studio M4 Max 8TB', 8192],
    // REDstore slugs "Paperwhite 12(16GB)" as "paperwhite-1216gb"; 1216 GB was published as
    // "1.1875 TB". A model number glued to a capacity is not a capacity.
    ['amazon-kindle-paperwhite-1216gb', null],
    ['dell-alienware-16-aurora-ac1625016gb-rtx-5060', null],
    ['Xiaomi 17 Pro Max 12/512GB (Black)', 512], ['Galaxy S26 Ultra 16GB/1TB', 1024]];
  const ramCases = [['SAMSUNG Galaxy S25 Ultra 5G SM-S938B/DS 12GB 256GB', 12], ['XIAOMI POCO X7 Pro 5G 8GB 256GB (Black)', 8],
    ['Apple MacBook Pro 14 M5 10/10 16/512 Silver /MDE44', 16],
    ['Apple MacBook Pro 14 M5 10/10 24/1TB Silver', 24],
    ['Apple MacBook Air M5 13 16/512 Midnight', 16],
    ['Apple MacBook Pro M5 10/10', null],
    ['iPhone 16/128 Black', null],
    ['iPhone 17 Pro, 256 ԳԲ, Silver', null],
    // "12/512GB" writes the unit once, and the slash is the only thing separating it from
    // "Redmi Note 12 256GB", where the 12 is a model number and there is no RAM figure at all.
    ['Xiaomi 17 Pro Max 12/512GB (Black)', 12], ['Redmi Note 14 8/256GB', 8],
    ['POCO X7 Pro 12 GB / 512 GB', 12], ['Galaxy S26 Ultra 16GB/1TB', 16],
    ['Redmi Note 12 256GB', null], ['iPhone 17 Pro Max 256GB', null],
    ['Samsung A165 256GB | 256 GB', null], ['Laptop 16GB RAM', 16],
    ['Laptop RAM: 32 GB DDR5', 32], ['SSD 256GB / 512GB', null],
    ['Laptop RTX 5060 8GB 512GB', null], ['Laptop 16GB RAM RTX 5060 8GB 512GB', 16]];
  for (const [txt, want] of ramCases) {
    const got = ramOf(txt);
    if (got !== want) { bad++; console.log(`FAIL ram got=${got} want=${want} <- ${txt}`); }
  }
  // pixel's variant blob, in the language the crawl actually reads it in. The property NAMES
  // are Armenian and only the values give away what each one is; keying on the English names
  // read every Armenian page as one option with no capacity, which is how a phone sold in two
  // capacities reached the site as a single price.
  const PXV = 'var PRODUCT_VARIANTS = ' + JSON.stringify([
    { quantity: 3, price: 328000, salePrice: 0, wholesalePrice: 299000,
      properties: [{ title: 'Գույն', valueTitle: 'Black' },
                   { title: 'Հիշողություն', valueTitle: '128 ԳԲ' }] },
    { quantity: 3, price: 369000, salePrice: 0, wholesalePrice: 339000,
      properties: [{ title: 'Գույն', valueTitle: 'Black' },
                   { title: 'Հիշողություն', valueTitle: '256 ԳԲ' }] },
    { quantity: 3, price: 599000, salePrice: 0, wholesalePrice: 559000,
      properties: [{ title: 'Գույն', valueTitle: 'Black' },
                   { title: 'Հիշողություն', valueTitle: '256 ԳԲ' },
                   { title: 'Սիմ Քարտ', valueTitle: 'Nano-SIM+eSIM' }] },
    { quantity: 3, price: 494000, salePrice: 0, wholesalePrice: 364000,   // pixel's own typo, 2026-10-17
      properties: [{ title: 'Գույն', valueTitle: 'Black' },
                   { title: 'Հիշողություն', valueTitle: '512 ԳԲ' }] },
  ]) + ';';
  {
    const m = pixelMatrix(PXV, null, 'apple-iphone-17').sort((a, b) => a.price - b.price);
    // two capacities, the tray build kept apart from the eSIM one at the same capacity, and a
    // exact reviewed bad cash price omitted only for this model/configuration
    const want = [[299000, 128, undefined], [339000, 256, undefined], [559000, 256, false]];
    if (m.length !== want.length) { bad++; console.log(`FAIL pixelMatrix got ${m.length} sku(s), want ${want.length}`); }
    else for (let i = 0; i < want.length; i++) {
      const g = m[i];
      if (g.price !== want[i][0] || g.storage !== want[i][1] || g.esim !== want[i][2]) {
        bad++; console.log(`FAIL pixelMatrix ${g.price}/${g.storage}/${g.esim} want ${want[i].join('/')}`);
      }
    }
  }
  {
    const sale = 'var PRODUCT_VARIANTS = ' + JSON.stringify([{quantity:3,price:494000,wholesalePrice:364000,
      properties:[{valueTitle:'Black'},{valueTitle:'512 GB'},{valueTitle:'eSIM'}]}]) + ';';
    const valid = pixelMatrix(sale, null, 'apple-iphone-16');
    if (valid.length !== 1 || valid[0].price !== 364000) { bad++; console.log('FAIL Pixel legitimate deep cash discount must remain visible'); }
    const held = pixelMatrix(sale, null, 'apple-iphone-17');
    if (held.length || !held.reviewedHold) { bad++; console.log('FAIL Pixel exact reviewed typo must not fall back to the page price'); }
    const recovered = pixelMatrix(sale.replace('364000','464000'), null, 'apple-iphone-17');
    if (recovered.length !== 1 || recovered[0].price !== 464000) { bad++; console.log('FAIL Pixel corrected cash price must recover'); }
  }
  {
    const sku = (ram, storage, wholesalePrice) => ({
      quantity: 3, wholesalePrice,
      properties: [{title:'RAM',valueTitle:`${ram}ԳԲ`},
        {title:'Հիշողություն',valueTitle:`${storage}ԳԲ`}, {title:'Գույն',valueTitle:'Silver'}]
    });
    const html = 'var PRODUCT_VARIANTS = ' + JSON.stringify([
      sku(16, 256, 469000), sku(16, 512, 519000), sku(24, 512, 559000)
    ]) + ';';
    const got = pixelMatrix(html, ['Silver'], 'apple-macbook-air-13-m4')
      .map(o => [o.ram, o.storage, o.price]);
    if (JSON.stringify(got) !== JSON.stringify([[16,256,469000],[16,512,519000],[24,512,559000]])) {
      bad++; console.log('FAIL Pixel separate RAM and storage options collapsed: ' + JSON.stringify(got));
    }
  }
  {
    const watch = (size, price, image) => ({
      quantity: 3, wholesalePrice: price, photos: [{800: image}],
      properties: [{title:'Գույն',valueTitle:'Silver'},
        {title:'Էկրանի Չափս',valueTitle:String(size)}]
    });
    const image40 = 'https://cdn.storech.com/uploads/products/800_watch-40.png';
    const image44 = 'https://cdn.storech.com/uploads/products/800_watch-44.png';
    const html = 'var PRODUCT_VARIANTS = ' + JSON.stringify([
      watch(44, 101000, image44), watch(40, 93000, image40)
    ]) + ';';
    const got = pixelMatrix(html, ['Silver'], 'samsung-galaxy-watch-8')
      .map(o => [o.storage, o.price, o.image]);
    if (JSON.stringify(got) !== JSON.stringify([[44,101000,image44],[40,93000,image40]])) {
      bad++; console.log('FAIL Pixel watch case sizes and SKU photos: ' + JSON.stringify(got));
    }
  }
  {
    const legacy = 'https://istyle.am/en/product/Galaxy%20Watch%209%20%2040mm';
    const current = 'https://stivo.am/en/product/Galaxy%20Watch%209%20%2040mm?color=118&variant=738_color_118';
    if (istyleProductPage(legacy) !== istyleProductPage(current)
        || istyleProductPage(legacy) === istyleProductPage(current.replace('40mm', '44mm'))
        || istyleProductPage(legacy) === istyleProductPage(current.replace('stivo.am', 'another.am'))) {
      bad++; console.log('FAIL Stivo rebrand hand-page identity and configuration isolation');
    }
  }
  // istyle's variant payload, HTML-escaped exactly as the page carries it. Every variant object
  // holds a nested attribute_values array, which is what the old /\{[^{}]*\}/ reader could not
  // match - it took no variant at all and the shop contributed four offers from 241 products.
  {
    const mk = (price, mem, sim, stock) => ({ id: 1, price_override: price, is_active: true,
      is_on_sale: false, sale_price: null, stock,
      attribute_values: [
        { attribute: { name: { en: 'Internal Memory' } }, value: { en: mem } },
        { attribute: { name: { en: 'SIM card quantity' } }, value: { en: sim } },
        { attribute: { name: { en: 'Color' } }, value: { en: '#454962' } }] });
    const payload = '&quot;variants&quot;:' + JSON.stringify([
      mk(469000, '256 GB', 'No Sim', 30), mk(499000, '256 GB', '1SIM', 30),
      mk(559000, '512GB', 'No Sim', 30),
      mk(469000, '256 GB', 'No Sim', 10),   // another colour, same build and price
    ]).replace(/"/g, '&quot;');
    const v = istyleVariants(payload).sort((a, b) => a.price - b.price);
    // "No Sim" is the eSIM-only build; "1SIM" has the tray and costs more; colours collapse
    const want = [[469000, 256, true], [499000, 256, false], [559000, 512, true]];
    const unknownSim = istyleVariants('"variants":' + JSON.stringify([mk(537000, "256 GB", "", 10)]));
    if (unknownSim.length !== 1 || unknownSim[0].esim !== undefined || unknownSim[0].simFromPage !== undefined) {
      bad++; console.log("FAIL istyle missing SIM must stay unknown");
    }
    if (colorLoose('Jetblack', ['Jet Black', 'Silver']) !== 'Jet Black' || colorLoose('Levender', ['Lavender', 'Black']) !== 'Lavender'
        || colorLoose('Cosmic Orange', ['Cosmic Orange']) !== 'Cosmic Orange' || colorLoose('Purple Fog', ['Midnight', 'Blue']) !== null) {
      bad++; console.log('FAIL colorLoose');
    }
    // Eldorado writes the shop's short word; eldoradoColour maps it with colorLoose (29 Nov 2026)
    if (colorLoose('Grey', ['Black', 'Lunar Gray']) !== 'Lunar Gray' || colorLoose('Green', ['Nebula Green', 'Obsidian Black', 'Poco Yellow']) !== 'Nebula Green'
        || colorLoose('Pink', ['White', 'Black']) !== null) {
      bad++; console.log('FAIL Eldorado shop colour words');
    }
    const named = istyleVariants('&quot;variants&quot;:' + JSON.stringify([{ id: 8, price_override: 469000, is_active: true, stock: 3,
      attribute_values: [{ id: 6, attribute: { name: { en: 'Color' } }, value: { en: '#E48448' }, color_label: { en: 'Cosmic Orange' } },
                         { id: 9, attribute: { name: { en: 'Color' } }, value: { en: '#454962' }, color_label: { en: 'Deep Blue' } }] }]).replace(/"/g, '&quot;'));
    if (named.length !== 2 || named[0].color !== 'Cosmic Orange' || named[0].variant !== '?color=6&variant=8_color_6' || named[1].variant !== '?color=9&variant=8_color_9') {
      bad++; console.log('FAIL istyleVariants colours ' + JSON.stringify(named.map(r => [r.color, r.variant])));
    }
    // 1 TB has only an Armenian label, "1T"
    const configured = istyleVariants('"variants":' + JSON.stringify([16, 24].map((ram, i) => ({
      id: 70 + i, price_override: 600000 + i * 100000, stock: 1,
      attribute_values: [
        { id: 19, attribute: { name: { en: 'Color', hy: 'Գույն' } }, color_label: { en: 'Space Black' } },
        { id: 13, attribute: { name: { en: 'Internal Memory', hy: 'Ներքին Հիշողություն' } }, value: { hy: '1T' } },
        { id: 90 + i, attribute: { name: { en: 'RAM', hy: 'Օպերատիվ հիշողություն' } }, value: { en: ram + ' GB' } }
      ]
    }))));
    const link = new URLSearchParams(configured[0]?.variant);
    if (configured.length !== 2 || configured[0].ram !== 16 || configured[1].ram !== 24
        || link.get('variant') !== '70' || link.get('color') !== '19'
        || link.get('Ներքին Հիշողություն') !== '13' || link.get('Օպերատիվ հիշողություն') !== '90') {
      bad++; console.log('FAIL istyle exact configuration link ' + JSON.stringify(configured));
    }
    const es = istyleVariants('"variants":' + JSON.stringify([{ id: 742, price_override: 549000, attribute_values: [{ attribute: { name: { en: 'SIM card quantity' } }, value: { en: 'esim' } }] }]));
    if (es.length !== 1 || es[0].esim !== true) { bad++; console.log('FAIL istyle "esim" is the eSIM-only build ' + JSON.stringify(es)); }
    const tb = istyleVariants('&quot;variants&quot;:' + JSON.stringify([{ id: 1, price_override: 899000, attribute_values: [{ attribute: { name: { en: 'Internal Memory' } }, value: { hy: '1T', ru: null } }] }]).replace(/"/g, '&quot;'));
    if (tb.length !== 1 || tb[0].storage !== 1024) { bad++; console.log('FAIL istyleVariants 1T ' + JSON.stringify(tb)); }
    if (v.length !== want.length) { bad++; console.log(`FAIL istyleVariants got ${v.length}, want ${want.length}`); }
    else for (let i = 0; i < want.length; i++)
      if (v[i].price !== want[i][0] || v[i].storage !== want[i][1] || v[i].esim !== want[i][2]) {
        bad++; console.log(`FAIL istyleVariants ${v[i].price}/${v[i].storage}/${v[i].esim} want ${want[i].join('/')}`);
      }
  }
  // A shop that states both figures in one attribute: pixel's Galaxy A56 is "Ram/Rom: 8/128 GB".
  // The capacity of that label is 128 - taking the first figure took the RAM, and then the
  // page's own capacity never matched the row's and the product could not be priced at all.
  // Where no figure could be a capacity, pixel means RAM - the MacBook Air's memory is "16 ԳԲ".
  const labelCases = [['8/128 GB', 128], ['12/256 GB', 256], ['512 GB', 512],
    ['16 ԳԲ', 16], ['1 TB', 1024], ['12/512GB', 512], ['', null],
    ['Samsung Galaxy S26 Ultra 12GB+512GB Black', 512],   // viva's "+" notation
    ['Samsung Galaxy A56 8GB 128GB(SM-A566) Black', 128], // ...and its bare-space one
    ['Samsung Galaxy S26 Ultra 16GB+1TB White', 1024]];
  for (const [txt, want] of labelCases) {
    const got = capOf(txt);
    if (got !== want) { bad++; console.log(`FAIL capOf got=${got} want=${want} <- ${txt}`); }
  }
  // The screen reader was silently dead for months: its \b word boundaries had been saved as
  // literal backspace bytes, so it matched nothing and every laptop offer carried size:null -
  // which made the 14"/16" buttons filter nothing and quote one price for both.
  const LAP = 'apple-macbook-pro-14-m5-max';      // a real laptop id; screenOf ignores every other category
  const scrCases = [['MacBook Pro 16 M5 Max', 16], ['MacBook Air 13.6 M5', 13],
    ['macbook pro 16 2 m5 max', 16],              // the url slug, once punctuation is stripped
    ['apple macbook pro 14 2 m5 max 36gb ram 2tb', 14],
    ['MacBook Pro 15.3 M4', 15], ['MacBook Pro 14 M5 Pro', 14],
    ['MacBook Pro M5 Max 16GB RAM', undefined],   // a capacity is not a screen
    ['MacBook Pro M5 512GB', undefined],
    ['Lenovo LOQ 15irx10 i7-13 16/1TB RTX5050', undefined],
    ['Lenovo laptop i7 13th Gen 16GB 1TB', undefined],
    ['Lenovo 15.6 laptop i7-13 16GB 1TB', 15],
    ['Macbook Air M5 16/512 MDHE4LLA Midnight', 13],   // 16 GB of memory, not a 16" Air; MDHE4 is the 13"
    ['Macbook Air M5 13 16/512 Midnight', 13],
    ['Macbook Pro 16 /M5 Pro/24GB RAM', 16]];                  // istyle: "16 /M5" is the screen, only "/digit" is memory               // ...and the screen still reads
  for (const [txt, want] of scrCases) {
    const got = screenOf(txt, LAP);
    if (got !== want) { bad++; console.log(`FAIL screenOf got=${got} want=${want} <- ${txt}`); }
  }
  if (screenOf('MacBook Pro 16 M5', 'apple-iphone-17-pro') !== undefined) {
    bad++; console.log('FAIL screenOf read a screen off a non-laptop');
  }
  // tablets and TVs sold in several screens under one product
  const TAB = 'apple-ipad-air-11-m4', TV = 'xiaomi-tv-a-pro';   // xiaomi-a-43-2026 merged into xiaomi-tv-a (2 Dec)
  for (const [txt, id, want] of [['iPad Air 13 M4 128GB WiFi 2026 Blue', TAB, 13], ['Apple iPad Pro 11/M5/ WIFI/256gb Black', TAB, 11],
      ['Apple iPad Pro 12.9 M2 128GB Cell SpaceGray', TAB, 12.9], ['iPad Air 11 128GB Wi-Fi 2024 Purple', TAB, 11],
      ['iPad Air M4 128GB', TAB, undefined], ['Fire HD 10 Kids 32GB/11Gen', TAB, undefined],
      ['Fire HD 10 Kids 32GB/13Gen', TAB, undefined], ['Smart TV XIAOMI A 50 2026 (L50MB-ARU)', TV, 50],
      ['Xiaomi TV A Pro 55 2026 QLED', TV, 55], ['Smart TV Samsung QE43Q60BA 4K UHD', TV, undefined],
      ['MacBook Air M5 13/16GB RAM', 'apple-macbook-air-13-m5', 13], ['Macbook Air M5 16/512 MDHE4LLA Midnight', 'apple-macbook-air-13-m5', 13],
      ['Apple iPad Air M4 (12GB RAM) 13"', TAB, 13], ['Apple iPad Air M4 11"', TAB, 11]]) {
    const got = screenOf(txt, id);
    if (got !== want) { bad++; console.log(`FAIL screenOf got=${got} want=${want} <- ${txt}`); }
  }
  { const h = '{\\"sku\\":\\"RA1\\",\\"price\\":1119000,\\"cash_price\\":\\"1099000.00\\"}';
    if (redstoreCash(h, 'RA1', 1119000) !== 1099000 || redstoreCash(h, 'RA2', 1119000) !== 1119000) { bad++; console.log('FAIL redstoreCash'); } }
  { const h = '{\\"sku\\":\\"R720744\\",\\"price\\":50,\\"cash_price\\":\\"50000.00\\"}';
    if (redstoreCash(h, 'R720744', 50) !== 50000 || redstoreCash(h, 'another SKU', 50) !== 50) { bad++; console.log('FAIL REDstore thousands price'); } }
  if (matchPhone('Նոթբուք APPLE MacBook Air 13 (Apple M5) 16GB 1TB (Midnight) (A3449)') !== 'apple-macbook-air-13-m5'
      || matchPhone('APPLE iMac 24 Retina 4.5K (Apple M6) 16GB 256GB (Blue)') !== 'apple-imac-24-m6') { bad++; console.log('FAIL Vega "(Apple M5)" naming'); }
  const colCases = [
    ['Xiaomi Sound Outdoor Bluetooth Speaker Red', ['Red','Black','Blue'], 'Red'],
    ['Redmi Watch', ['Red','Black','Blue'], null],
    ['BlackBerry', ['Black','Blue'], null],
    ['iPhone 17 Pro, 256 ԳԲ, Deep Blue', ['Cosmic Orange', 'Deep Blue', 'Silver'], 'Deep Blue'],
    ['APPLE iPhone 17 Pro 256GB (Cosmic Orange) (A3523)', ['Cosmic Orange', 'Deep Blue'], 'Cosmic Orange'],
    ['Apple iPhone 17 Pro', ['Cosmic Orange', 'Deep Blue'], null]];
  const urlCases = [['https://vega.am/x.html', true], ['http://shop.am/x', true],
    ['javascript:alert(1)', false], ['data:text/html,<script>', false], ['/relative/path', false], ['', false]];
  for (const [txt, ok] of urlCases) {
    const got = safeUrl(txt);
    if (!!got !== ok) { bad++; console.log(`FAIL url got=${got} want=${ok ? 'accepted' : 'rejected'} <- ${txt}`); }
  }
  colCases.push(['Burgand', ['Black', 'Burgundy', 'Silver'], 'Burgundy'],
    ['Blue', ['Black', 'Burgundy', 'Glacier', 'Silver'], 'Glacier'],
    ['Blue', ['Black', 'Silver'], null],
    // 2026-11-14: a loose last-word match must not hand a shop's other colour our sibling's name
    ['Dyson Airwrap HS08 Ceramic Apricot/Topaz', ['Ceramic Patina/Topaz', 'Blue'], null],
    ['Samsung Galaxy A57 5G 256GB navy', ['Awesome Navy', 'Awesome Lilac'], 'Awesome Navy']);
  for (const [html, want] of [['<ol class="carousel-indicators"><li></li></ol>\n\t<span class="label unavailable">Առկա չէ</span>', true],
      ['<ol class="carousel-indicators"><li></li></ol><div class="info"></div><a title="Համեմատել"></a> </div> <span class="label unavailable">Առկա չէ</span>', false]]) {
    if (mcUnavailable(html) !== want) { bad++; console.log(`FAIL mcUnavailable want=${want}`); }
  }
  for (const [u, want] of [['https://www.telecomarmenia.am/eshop/hy/smartphones/samsung-a36-8-128g-lavender/2', 128],
      ['https://x.am/redmi-13-256g-black/18', 256], ['https://x.am/phone-8gb-ram', undefined], ['https://x.am/a-128g-256g', undefined]]) {
    if (urlStorage(u, new Set([128, 256])) !== want) { bad++; console.log(`FAIL urlStorage ${u} want=${want}`); }
  }
  for (const [txt, cols, want] of colCases) {
    const got = colorOf(txt, cols);
    if (got !== want) { bad++; console.log(`FAIL colour got=${got} want=${want} <- ${txt}`); }
  }
  for (const [txt, want] of st) {
    const got = storageOf(txt);
    if (got !== want) { bad++; console.log(`FAIL storage got=${got} want=${want} <- ${txt}`); }
  }
  // A partial read. 100 offers last night; tonight 90 read (ordinary churn) keeps nothing extra,
  // 50 read (the iBolit night) keeps the other 50, and a shop too small to judge is left alone.
  const mk = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, storage: 128, color: 'Black' }));
  const seen = n => new Map(mk(n).map(o => [offerKey(o), o]));
  for (const [had, read, want] of [[100, 90, 0], [100, 50, 50], [100, 71, 0], [100, 69, 31], [10, 0, 0]]) {
    const got = keepThroughCollapse(mk(had), seen(read)).length;
    if (got !== want) { bad++; console.log(`FAIL keepThroughCollapse had=${had} read=${read} kept=${got} want=${want}`); }
  }
  // priceAfter is the money path: a wrong number here is published as a real price.
  const NB = String.fromCharCode(160), NN = String.fromCharCode(8239);
  const priceCases = [
    ['<span class="e-shop__main-price"><span>479' + NB + '900</span> AMD</span>', 'e-shop__main-price', 479900],
    ['<div class="price is-action"> 1' + NN + '274' + NB + '900 </div>', 'class="price is-action"', 1274900],
    ['<b class="e-shop__main-price">45900</b>', 'e-shop__main-price', 45900],
    ['<p>no price class here</p>', 'e-shop__main-price', 0],
    // the number must come from the anchored block, not from a capacity sitting before it
    ['256 GB <span class="e-shop__main-price">89' + NB + '900</span>', 'e-shop__main-price', 89900],
    // an attribute after the anchor is still inside the tag: the colour must not be the price
    ['<span class="price is-action" style="color: #000000"> 397' + NB + '900 </span>', 'class="price is-action"', 397900],
  ];
  const pixelStockCases = [
    ['<span>Stock Status:</span><span>Call to 044477747</span><span>In Stock</span>', false],
    ['<span class="mr5">Հասանելիություն:</span><span>Զանգահարեք 044477747</span><span class="exist-icon">Առկա է</span>', false],
    ['<span>Stock Status:</span><span>In Stock</span>', true],
    ['<div>Related product In Stock</div>', null]
  ];
  for (const [html, want] of pixelStockCases) if (pixelStock(html) !== want) { bad++; console.log('FAIL Pixel primary availability'); }
  const stockCases = [
    ['<div class="stock available" title="Availability"><span>In stock</span></div>', true],
    ['<div class="stock unavailable" title="Availability"><span>Out of stock</span></div>', false],
    // the swatch config flag is not a stock state; it appears on every configurable product
    ['{"canDisplayShowOutOfStockStatus":true,"channel":"website"}', true],
  ];
  const cellularCases = [['Redmi Pad SE 8.7 4G', true], ['Redmi Pad 4GB/128GB Wi-Fi', false]];
  for (const [title, want] of cellularCases) {
    if (cellOf(title) !== want) { bad++; console.log(`FAIL tablet cellular identity: ${title}`); }
  }
  for (const [html, want] of stockCases) {
    const got = stockOf(html);
    if (got !== want) { bad++; console.log(`FAIL stock got=${got} want=${want} <- ${html.slice(0, 60)}`); }
  }
  for (const [html, anchor, want] of priceCases) {
    const got = priceAfter(html, anchor);
    if (got !== want) { bad++; console.log(`FAIL  priceAfter got=${got} want=${want}  <- ${html}`); }
  }
  // The pin has to beat every heuristic below it, including the accessory reject and a title
  // that names a different product outright - that is the whole point of writing one by hand.
  PINS.set('https://example.am/p/1', 'apple-iphone-17-pro');
  PINS.set('https://example.am/p/2', '-');
  const pinCases = [
    ['apple-iphone-17-pro', 'https://example.am/p/1'],
    ['apple-iphone-17-pro', 'Case for Galaxy S26 https://example.am/p/1'],
    [null, 'iPhone 17 Pro https://example.am/p/2'],
    // a url nobody pinned still goes through the ordinary matcher
    ['apple-iphone-17-pro', 'iPhone 17 Pro https://example.am/p/3'],
  ];
  for (const [want, text] of pinCases) {
    const got = matchPhone(text);
    if (got !== want) { bad++; console.log(`FAIL  pin got=${got} want=${want}  <- ${text}`); }
  }
  PINS.delete('https://example.am/p/1'); PINS.delete('https://example.am/p/2');
  // and the SIM build a human checked beats the slug, which is the only way to read a shop that
  // has its own two builds the wrong way round
  // 22 Nov: iBolit has since corrected these pages - the 'esim' slugs and titles now sit at the
  // eSIM price (579 000) and the 'sim' ones at the tray price (599 000) - so the September
  // bang-pins were re-checked against the shop's own price tiers and now follow the titles.
  const simPinCases = [
    ['https://ibolit.mobi/product/apple-iphone-18-pro-256gb-sim-glacier/', false],
    ['https://ibolit.mobi/product/apple-iphone-18-pro-256gb-esim-burgundy/', true],
  ];
  for (const [url, want] of simPinCases) {
    const got = SIMPINS.has(url) ? SIMPINS.get(url) : simBuild(url);
    if (got !== want) { bad++; console.log(`FAIL  sim pin got=${got} want=${want}  <- ${url}`); }
  }
  const shopSimCases = [
    [{ shop: 'vlv' }, { category: 'phone', brand: 'Apple' }, false], [{ shop: 'vlv', esim: true }, { category: 'phone', brand: 'Apple' }, true],
    [{ shop: 'pixel' }, { category: 'phone', brand: 'Samsung' }, false], [{ shop: 'pixel' }, { category: 'phone', brand: 'Apple' }, undefined],
    [{ shop: 'vlv' }, { category: 'tablet', brand: 'Apple' }, undefined],
  ];
  for (const [o, ph, want] of shopSimCases) if (shopSimRule(o, ph) !== want) { bad++; console.log(`FAIL  shop SIM rule got=${shopSimRule(o, ph)} want=${want}  <- ${o.shop} ${ph.brand}`); }
  const cellCases = [
    ['iPad Air 11 M4 WiFi + Cellular', true], ['Apple iPad Air 13/M4/Wifi+Cellular 256', true],
    ['iPad Pro 11 M5 256GB Wi-Fi + Cellular Space Black', true], ['Apple iPad mini 7 128GB LTE', true],
    ['iPad Air 11 M4 128GB WiFi 2026 Blue', false], ['Apple iPad Air M4 11 128gb Lavander', false],
    ['iPad A16 5G 128GB Silver', true], ['iPad Pro 12.9 M2 Cell Space Gray', true],
    ['Samsung Galaxy Tab A9 64GB X115 Silver', true], ['Samsung Galaxy Tab A9 64GB X110 Silver', false],
    ['SAMSUNG Tab A11 (X130N) 128GB Gray', false], ['Samsung Galaxy Tab A11 WiFi +5G (X135G)', true],
  ];
  for (const [title, want] of [['iPad mini A20 Pro, 512 ԳԲ Wi-Fi Նանոտեքստուրային ապակի 2026', true], ['MacBook Pro 14 M5 Nano-texture display', true],
    ['https://ispace.am/product/ipad-mini-a20-pro-512-gb-wi-fi-nano-texture', true], ['MacBook Pro 14 M5 16/512 Space Black', false], ['iPhone 17 Pro Nano-SIM', false]])
    if (ntOf(title) !== want) { bad++; console.log(`FAIL  nano-texture got=${ntOf(title)} want=${want}  <- ${title}`); }
  for (const [title, want] of cellCases) if (cellOf(title) !== want) { bad++; console.log(`FAIL  cell got=${cellOf(title)} want=${want}  <- ${title}`); }
  const saleCases = [
    [vegaCardPrice, '<div class="price" data-price-value="399000" data-special-value="334900"><div class="price-old price_value">399 000 ֏</div><div class="price-new special_value">334 900 ֏</div></div>', 334900],
    [vegaCardPrice, '<div class="price" data-price-value="18900" data-special-value=""><div class="price-default price_value">18 900 ֏</div></div>', 18900],
    [ispacePagePrice, '<div data-test="product-price-old"><!--[-->1 021 900 ֏<!--]--></div><p data-test="product-price-final"><!--[-->926 900 ֏<!--]--></p>', 926900, '1021900'],
    [ispacePagePrice, '<p data-test="product-price-final"><!--[--> ֏<!--]--></p>', 63900, '63900'],
  ];
  for (const [read, html, want, regular] of saleCases) {
    const got = read(html, regular);
    if (got !== want) { bad++; console.log(`FAIL ${read.name} sale price got=${got} want=${want}`); }
  }
  // EDITION_WORDS guard (28 Nov): a Kids edition must never land on the plain Paperwhite 12, and
  // the guard must not throw - a missing declaration once failed every shop's adapter.
  const editionCases = [
    ['Amazon Kindle Paperwhite Kids 16GB 12th gen Starfish', 'amazon-kindle-paperwhite-12', false],
    ['Amazon Kindle Paperwhite 16GB 12th generation Black', 'amazon-kindle-paperwhite-12', true],
  ];
  for (const [t, notId, same] of editionCases) {
    let got; try { got = matchPhone(t); } catch (e) { got = 'THREW ' + e.message; }
    if ((got === notId) !== same || String(got).startsWith('THREW')) { bad++; console.log(`FAIL edition guard got=${got} for ${t}`); }
  }
  // jblSkuColour: the colour code at the end of JBL's SKU
  for (const [text, want] of [['JBL T310CBLK/T jbl-t310cblk-t.html', 'Black'], ['JBL Go 5 jbl-go5pur-t.html', 'Purple'],
    ['Portable speaker JBL Charge 6 PUR portable-speaker-jbl-charge-6pur', 'Purple'], ['JBL Authentics 300 jbl-auth300blkuk.html', 'Black'],
    ['JBL Tune 520C BLK WHT', null], ['JBL Tune 520C', null], ['JBL Authentics 200 (BK)', 'Black'], ['JBL Tune Flex 2 Ghost (WH)', 'White'], ['JBL Pure Bass', null]]) {
    const got = jblSkuColour(text, 'jbl-x', ['Black', 'White', 'Purple']);
    if (got !== want) { bad++; console.log(`FAIL jblSkuColour ${text} got ${got} want ${want}`); }
  }
  if (jblSkuColour('T310CBLK', 'sony-x', ['Black']) !== null) { bad++; console.log('FAIL jblSkuColour must be JBL-only'); }
  // extraRam: lone small GB on a phone title, or RAM in the url
  {
    const ph = phones.find(p => p.category === 'phone'), mb = phones.find(p => p.category === 'laptop');
    for (const [o, want] of [
      [{ id: ph.id, title: 'Samsung Galaxy A57 8GB', url: 'https://x/y' }, 8],
      [{ id: ph.id, title: 'Samsung Galaxy A37 8G 5G', url: 'https://x/y' }, null],
      [{ id: ph.id, title: 'iPhone 17 Pro 256GB', url: 'https://x/y' }, null],
      [{ id: ph.id, title: 'Galaxy S26 12GB 256GB', url: 'https://x/y' }, null],
      [{ id: mb.id, title: 'Macbook Pro 14 M4 Pro', url: 'https://appzone.am/en/Assortment/macbook-pro-14-m4-pro-24gb-512gb/' }, 24],
      [{ id: mb.id, title: 'x', url: 'https://s/ipad-128gb-512gb' }, null],
    ]) { const got = extraRam(o); if (got !== want) { bad++; console.log(`FAIL extraRam ${o.title} ${o.url} got ${got} want ${want}`); } }
  }
  for (const [text, id, cols, want] of [
    ['Kenwood KZM35.000GR Go stand mixer', 'kenwood-x', ['Blue', 'Green'], 'Green'], ['Kenwood HMP30.A0WH', 'kenwood-x', ['Black', 'White'], 'White'],
    ['KENWOOD FDP23.380GY', 'kenwood-x', ['Grey', 'Red'], 'Grey'], ['DeLonghi ECAM320.60.B Magnifica Plus', 'de-longhi-x', ['Black', 'White'], 'Black'],
    ['DeLonghi EC685.M', 'de-longhi-x', ['Black', 'Metal'], 'Metal'], ['Sony WH-1000XM6/BME', 'sony-x', ['Black', 'Platinum Silver'], 'Black'],
    ['Canon EOS R50 BK RF-S 18-45', 'canon-x', ['Black', 'White'], 'Black'], ['Kenwood KMX760ABC', 'kenwood-x', ['Black'], null],
    ['DeLonghi ECAM320.60.B', 'sony-x', ['Black'], null]]) {
    const got = makerCodeColour(text, id, cols); if (got !== want) { bad++; console.log(`FAIL makerCodeColour ${text} got ${got} want ${want}`); }
  }
  if (ymSpecColour('<li><div class="type_block">Color</div>\n   <div class="result_block">Black</div></li>') !== 'Black'
      || ymSpecColour('<div class="type_block">Color</div><div class="result_block">Black, White</div>') !== null) { bad++; console.log('FAIL ymSpecColour'); }
  // slugConfig: AllSell's slugs carry RAM and storage (28 Nov 2026)
  for (const [u, want] of [
    ['https://allsell.am/en/samsung-galaxy-a07-black-4gb-64', '4/64'],
    ['https://allsell.am/en/samsung-galaxy-a37-white-128-6gb', '6/128'],
    ['https://allsell.am/en/iphone-17-pro-blue-dark-256-12gb-esim-esim', '12/256'],
    ['https://allsell.am/en/xiaomi-redmi-note-15-pro-5g-black-512-12gb', '12/512'],
    ['https://allsell.am/en/iphone-17-pro-256', '/'],
    ['https://allsell.am/en/samsung-galaxy-s26-ultra-256-512-12gb', '/'],
  ]) { const c = slugConfig(u), got = `${c.ram ?? ''}/${c.storage ?? ''}`; if (got !== want) { bad++; console.log(`FAIL slugConfig ${u} got ${got} want ${want}`); } }
  if (bracketAliasColour('Samsung Galaxy S26 FE 256GB (Light Green)', 'samsung-galaxy-s26-fe') !== 'Pistachio') { bad++; console.log('FAIL bracketAliasColour'); }
  if (aliasColour('google-pixel-11', 'Dark Green') !== 'Pistachio' || aliasColour('google-pixel-11', 'Nope') !== null) { bad++; console.log('FAIL aliasColour'); }
  // hand-row colour lists (Notebook Centre picker): mapped names only, unmapped -> one blank row
  {
    const w = phones.find(p => (p.colors || []).includes('Midnight') && (p.colors || []).includes('Starlight'));
    const ex = expandHandColours({ id: w.id, color: 'Starlight|Midnight|Plaid' });
    if (ex.map(r => r.color).join() !== 'Starlight,Midnight') { bad++; console.log('FAIL expandHandColours ' + JSON.stringify(ex)); }
    const none = expandHandColours({ id: w.id, color: 'Plaid|Tartan' });
    if (none.length !== 1 || none[0].color !== '') { bad++; console.log('FAIL expandHandColours unmapped ' + JSON.stringify(none)); }
  }
  console.log(bad ? `${bad} failure(s)` : `all ${editionCases.length + cases.length + st.length + ramCases.length + colCases.length + urlCases.length + priceCases.length + stockCases.length + simCases.length + pixCases.length + mcCases.length + medCases.length + buildCases.length + flipCases.length + capCases.length + labelCases.length + pinCases.length + simPinCases.length + cellCases.length + saleCases.length + 1} checks pass`);
  process.exit(bad ? 1 : 0);
}

// Vega publishes the regular and the payable special price together on each product tile.
function vegaCardPrice(html) {
  const tag = html.match(/<div\b[^>]*\bdata-price-value="\d+"[^>]*>/i)?.[0] || '';
  const regular = Number(tag.match(/\bdata-price-value="(\d+)"/i)?.[1]);
  const special = Number(tag.match(/\bdata-special-value="(\d+)"/i)?.[1]);
  return special > 0 && special < regular ? special : regular;
}

// iSpace's Product schema can retain the old price during the sale.
function ispacePagePrice(html, regular) {
  const final = clean(html.match(/<p\b[^>]*\bdata-test="product-price-final"[^>]*>([\s\S]*?)<\/p>/i)?.[1] || '');
  const payable = /^([\d\s]+)\s*֏$/.exec(final);
  return Number(payable?.[1].replace(/\s/g, '')) || Number(regular);
}

// Shared by the two JSON-LD shops: filter candidate URLs by matchPhone first so only pages that
// can be one of our products are fetched, then read name/price/stock out of the Product block.
// REDstore shows its cash price (anyone paying in full gets it) while its JSON-LD carries the
// higher instalment price: iPhone 18 Pro 2TB 1 099 000 on the page, 1 119 000 in the data
// (2026-11-15). The cash price sits in the product's own record, right after its sku.
function redstoreCash(html, sku, price) {
  if (!sku) return price;
  const i = html.indexOf(`sku\\":\\"${sku}\\"`); if (i < 0) return price;
  const m = /cash_price\\":\\"(\d+)(?:\.\d+)?\\"/.exec(html.slice(i, i + 600));
  const cash = m ? +m[1] : 0;
  // Some REDstore records put the price in thousands in schema markup but
  // retain the complete AMD amount in the same SKU's cash-price field.
  if (price > 0 && price < 5000 && cash >= 5000 && cash === price * 1000) return cash;
  return cash >= 5000 && cash < price && cash > price * 0.8 ? cash : price;
}
function redstoreSim(html) {
  const m = String(html || '').replace(/\\"/g, '"').match(/"attribute_name":"SIM card quantity","attribute_value":"([^"]{1,30})"/);
  return m ? m[1] : null;
}
async function crawlLd(urls, cap = 6, names = {}) {
  const out = [], per = {};
  // How many of these urls this will actually ask for, said before it starts asking. REDstore's
  // sitemap lists 7,200 products; matchPhone refuses most of them without a request and the cap
  // trims the rest, but the run printed nothing at all for the 25 minutes that took, so a shop
  // doing its job was indistinguishable from a shop that had hung.
  // Apple and Samsung get every build (owner, 2026-10-02): REDstore gives each colour x capacity x
  // SIM build its own page, ~40 for an iPhone 18 Pro Max, and six of them was a sixth of the shop.
  const capOf = id => /^(apple|samsung)$/i.test((phoneById[id] || {}).brand || '') ? Math.max(cap, 48) : cap;
  const want = [];
  const seen = {};
  // names: the shop's own product name for a url, where it publishes one. A page is judged by its
  // address OR its name, so a model the slug spells differently is still read.
  const idOf = u => matchPhone(u) || (names[u] ? matchPhone(names[u]) : null);
  for (const u of urls) {
    const id = idOf(u);
    if (!id) continue;
    seen[id] = (seen[id] || 0) + 1;
    if (seen[id] <= capOf(id)) want.push(u);
  }
  if (want.length > 200)
    process.stdout.write(`
  ${want.length} page(s) to read of ${urls.length} listed, about ${Math.round(want.length * (DELAY_MS + 600) / 60000)} min: `);
  let done = 0;
  for (const u of urls) {
    const urlId = idOf(u);
    if (!urlId) continue;
    per[urlId] = (per[urlId] || 0) + 1;
    if (per[urlId] > capOf(urlId)) continue;     // cap requests per model
    if (want.length > 200 && ++done % 250 === 0) process.stdout.write(`${done} `);
    const html = await get(u); await sleep(DELAY_MS);
    if (!html) continue;
    const p = ldProduct(html), o = ldOffer(p);
    if (!o) continue;
    const price = redstoreCash(html, p.sku, Math.round(Number(o.price)));
    // REDstore names the build in its own spec field ("1 SIM + eSIM" / "2 eSIM"); it rides in the
    // title so the eSIM post-pass, which re-reads title+url, keeps it (2026-12-04).
    const simSpec = redstoreSim(html);
    const title = clean(p.name || '') + (simSpec && !/sim/i.test(p.name || '') ? ` (${simSpec})` : '');
    // The url only decides which pages are worth fetching; what the shop CALLS the thing is in
    // the title, and every other adapter reads both. REDstore slugs the Tab S8 and the Tab S8+
    // alike as "tab-s8", and the plus tablet's price landed on the plain one.
    const id = matchPhone(title + ' ' + u) || urlId;
    if (!price || price < 5000 || !title || !safeUrl(u)) continue;
    const img = Array.isArray(p.image) ? p.image[0] : p.image;
    out.push({
      id, price, title, url: u,
      storage: storageOf(title) ?? storageOf(u),
      // Only an explicit out-of-stock value drops the offer; a missing availability means the
      // shop did not say, and those are kept the way every other adapter keeps them.
      // Pre-order is an offer you can place today at that price (owner, 2026-11-12: "we add
      // preorder, just add tag preorder"), so it is kept and tagged instead of read as out of stock.
      inStock: !/OutOfStock|SoldOut|Discontinued|BackOrder/i.test(String(o.availability || '')),
      preorder: /PreOrder|PreSale/i.test(String(o.availability || '')) || undefined,
      image: safeUrl(String(img || '')) || null,
      sku: p.sku || null
    });
  }
  return out;
}


// A MacBook Air is one product in two screens, so an offer has to say WHICH screen or it would
// show under both. Shops write it as "MacBook Air 13 M4", "Air 13.6\"/M5/16GB" or "Pro 16 M5 Pro".
// The lookahead is what keeps "16GB" and "512GB" out: a number that is immediately a unit is a
// capacity, not a screen. Laptops only - a 15 in a phone title is not inches.
function screenOf(title, id) {
  const cat = (phoneById[id] || {}).category;
  // An iPad Air or Pro is one product in two screens, so the shop's title has to say which:
  // "iPad Air 13 M4", "iPad Pro 11/M5/", "iPad Pro 12.9 M2". Here "11/M5" IS the screen - a
  // tablet's memory never comes first - so only a slash before a digit rules a number out.
  if (cat === 'tablet') {
    const m = String(title || '').match(/\b(10[.,]9|12[.,]9|11|13)(?![\d.,])(?!\s*(?:GB|TB|ԳԲ|ՏԲ|Gen\b|Generation\b|\/\d))/i);
    return m ? parseFloat(m[1].replace(',', '.')) : undefined;
  }
  // A TV's diagonal is in its model code (Xiaomi "L43MB", "L55MB") or written out ("A Pro 43").
  if (cat === 'tv') {
    const t = String(title || ''), m = t.match(/\bL(\d{2,3})M[A-Z]/) || t.match(/\b(32|40|43|50|55|58|65|70|75|85|98|100)(?:\s*(?:"|″|''|inch|-inch))?\b(?!\s*(?:GB|TB|Hz|W\b))/i);
    return m ? +m[1] : undefined;
  }
  if (cat !== 'laptop') return undefined;
  // Apple's real diagonals are 14.2 and 16.2, and a URL slug writes them "14-2" or "16-2" once
  // the punctuation is gone - so the decimal forms have to match a space or a dash too, and they
  // have to come first, or bare "14" would win and the lookahead would then reject it for the "2".
  // "16/512" is 16 GB of memory and a 512 GB disk - the shops' own ram/storage notation - so a
  // slash after the number rules it out as firmly as a "GB" does. ibolit's "Macbook Air M5 16/512"
  // was being sold here as a 16-inch Air, a machine Apple has never made.
  // A bare digit afterwards is NOT a reason to refuse any more: it was there to stop "14 2" being
  // read as a plain 14, and the decimal forms above now match that case themselves, first. Keeping
  // it also threw away "Macbook Air M5 13 16/512", where the 13 is exactly what we are after.
  // CPU generation labels such as i7-13 are not display diagonals. Remove the
  // CPU token before scanning, retaining a separately stated screen in the title.
  const screenTitle = String(title || '').replace(/\b(?:core\s*)?i[3579]\s*[- ]\s*\d{2,5}(?:th|[a-z]{0,3})?\b/gi, ' ');
  // ...but only when what follows the slash is a disk: iStyle's "MacBook Air M5 13/16GB RAM" is a
  // 13-inch with 16 GB of memory, where "16/512" is memory and disk.
  const m = screenTitle.match(/\b(13[.\s-]?6|13[.\s-]?3|14[.\s-]?2|15[.\s-]?3|16[.\s-]?2|13|14|15|16)\b(?!\s*(?:GB|TB|ԳԲ|ՏԲ|\/\s*(?:\d{3,}|\d+\s*(?:TB|ՏԲ))))/i);
  // Some titles carry only Apple's part number ("Macbook Air M5 16/512 MDHE4LLA"). shortcut: one
  // known code; add more here when a MacBook offer shows up without a size.
  if (!m) { const part = /\b(MDHE4)/i.exec(screenTitle); return part ? { MDHE4: 13 }[part[1].toUpperCase()] : undefined; }
  return Math.trunc(parseFloat(m[1].replace(/[\s-]/, '.')));
}
// A product sold in exactly one capacity needs no shop to state it: there is
// only one answer. 133 offers were showing no capacity for a product that has a single tier.
const soleValue = list => { const v = [...new Set((list || []).filter(x => x != null))]; return v.length === 1 ? v[0] : null; };
// A percent-encoded url has to be DECODED before its words can be read. istyle writes
// ".../MacBook%20Air%20M5%2013.6%20%2016%20512GB", and stripping the punctuation out of that
// leaves the "20" of each %20 stuck to the number after it: "2013" instead of "13", so the screen
// size vanished and so did any colour spelled the same way.
const urlWords = u => {
  let s = String(u || '');
  try { s = decodeURIComponent(s); } catch { /* a stray % is not a reason to lose the whole url */ }
  return s.replace(/[^a-zA-Z0-9]+/g, ' ');
};
// An Apple Watch is sold by case finish AND band, and only the title says which band. Without this
// every offer carried band:null, so the band chips on the product page filtered nothing (owner,
// 2026-11-01: "only one variant"). Read against the product's own band list, so a band the
// catalogue does not list stays null rather than inventing a variant.
const BAND_WORDS = [['Milanese Loop', /\bmilanese\b/i], ['Trail Loop', /\btrail loop\b/i], ['Alpine Loop', /\balpine loop\b/i],
  ['Ocean Band', /\bocean band\b/i], ['Sport Loop', /\bsport loop\b/i], ['Sport Band', /\bsport band\b/i], ['Link Bracelet', /\blink bracelet\b/i]];
function bandOf(text, id) {
  const bands = new Set(((phoneById[id] || {}).variants || []).map(v => v.band).filter(Boolean));
  if (!bands.size) return null;
  for (const [name, re] of BAND_WORDS) if (re.test(text) && bands.has(name)) return name;
  return null;
}
// "Black Titanium Case with ... Loop": the case finish is the word before "Titanium Case". A shop
// page's own colour field disagreed with its title for one Viva Ultra 4 (Black filed as Natural).
function caseColorOf(text, colors) {
  const m = String(text).match(/\b([a-z]+)\s+titanium\s+case\b/i);
  if (!m) return null;
  const w = m[1].toLowerCase();
  return (colors || []).find(c => c.toLowerCase() === w || c.toLowerCase() === w + ' titanium') || null;
}
function watchCaseText(text, id) {
  if (!id.startsWith('apple-watch-')) return String(text || '');
  return String(text || '').replace(
    /\b(?:(?:navy|light|dark|deep|jet|space|powder|pebble)\s+)?(?:burgundy|navy|blue|black|white|starlight|midnight|charcoal|gray|grey|pink|orange|green|red|purple|silver|gold|natural)(?:[/-](?:black|white|gray|grey|orange|blue))?\s+(?:sport band|sport loop|ocean band|alpine loop|trail loop|milanese loop|link bracelet)\b/gi,
    ' '
  ).replace(/\b(?:sport band|sport loop|ocean band|alpine loop|trail loop|milanese loop|link bracelet)\b/gi, ' ');
}
// JBL's SKU ends in a colour code: T310CBLK, TFLEX2GBLK, AUTH300BLKUK, GO5PUR, "charge-6pur",
// "flip-7-pur" (Eldorado, Zigzag, 28 Nov 2026). Only for JBL products, only onto their own colours.
function jblSkuColour(text, id, colors) {
  const JBL_CODES = { bk: 'Black', wh: 'White', blk: 'Black', blu: 'Blue', wht: 'White', pur: 'Purple', red: 'Red', grn: 'Green', pnk: 'Pink', gry: 'Gray', sil: 'Silver' };
  if (!/^jbl-/.test(id || '') || !colors || !colors.length) return null;
  const found = new Set();
  for (const tok of String(text || '').toLowerCase().split(/[^a-z0-9]+/)) {
    const m = /^(?:[a-z]*\d[a-z0-9]*?)?(bk|wh|blk|blu|wht|pur|red|grn|pnk|gry|sil)(?:uk|eu|am|as|t)?$/.exec(tok);
    if (m && (tok.length <= 3 || /\d/.test(tok))) found.add(JBL_CODES[m[1]]);
  }
  if (found.size !== 1) return null;
  const c = [...found][0];
  return colors.find(x => x.toLowerCase() === c.toLowerCase()) || null;
}
// A phone or tablet title naming ONE memory figure of 24 GB or less names its RAM - no phone has
// had 8 GB of storage for a decade: Stivo's "Samsung Galaxy A57 8GB", Ucom's "honor 400 5g 8gb".
// "8G" is not read (5G is a network). The url is read too, for RAM only and only up to 32 GB:
// AppZone's ".../macbook-pro-14-m4-pro-24gb-512gb/" (28 Nov 2026).
function extraRam(o) {
  const cat = (phoneById[o.id] || {}).category;
  if (cat === 'phone' || cat === 'tablet') {
    const all = [...String(o.title || '').matchAll(/(?<![\d.])(\d{1,4})\s*(gb|tb|գբ|гб)(?![a-z])/gi)];
    if (all.length === 1 && /gb|գբ|гб/i.test(all[0][2]) && +all[0][1] <= 24 && REAL_CAPACITY.has(+all[0][1])) return +all[0][1];
  }
  const r = ramOf(String(o.url || '').replace(/^[a-z]+:\/\/[^/]+/i, '').replace(/[?#].*$/, '').replace(/[-_/.]+/g, ' '));
  return r && r <= 32 ? r : null;
}
// Other makers put the colour code in the model number too (28 Nov 2026):
// Kenwood KZM35.000GR / HMP30.A0WH / FDP23.380GY, De'Longhi ECAM320.60.B / EC685.M,
// Sony WH-1000XM6/BME / WH-CH720N/BCE, Canon "EOS R50 BK". Only onto the product's own colours.
// Mobile Centre writes the colour in brackets, "Galaxy S26 FE 256GB (Light Green)": a shop word
// that only data/color-aliases.json can turn into the catalogue's name (Pistachio), 2026-12-04.
function bracketAliasColour(title, id) {
  for (const m of String(title || '').matchAll(/\(([^()]{2,30})\)/g)) { const c = typeof aliasColour === 'function' ? aliasColour(id, m[1].trim()) : null; if (c) return c; }
  return null;
}
function makerCodeColour(text, id, colors) {
  if (!colors || !colors.length) return null;
  const t = String(text || ''), hit = new Set();
  const take = (re, map) => { for (const m of t.matchAll(re)) { const c = map[m[1].toLowerCase()]; if (c) hit.add(c); } };
  if (/^kenwood-/.test(id)) take(/\b[A-Z]{2,4}\d{2,3}[A-Z]?\.[A-Z0-9]{2,3}(WH|BK|SI|GR|GY|RD|BL|CP)\b/gi,
    { wh: 'White', bk: 'Black', si: 'Silver', gr: 'Green', gy: 'Grey', rd: 'Red', bl: 'Blue', cp: 'Copper' });
  else if (/^de-longhi-/.test(id)) take(/\b(?:EC|ECAM|EXAM|ETAM)\d{3,4}(?:\.\d{2})?\.(B|M|W|R)\b/gi, { b: 'Black', m: 'Metal', w: 'White', r: 'Red' });
  else if (/^sony-/.test(id)) take(/\/(B)(?:ME|CE|M|C)\b/g, { b: 'Black' });
  else if (/^canon-/.test(id)) take(/\b(BK|WH)\b/g, { bk: 'Black', wh: 'White' });
  else if (/^kitchenaid-/.test(id)) take(/\b5K[A-Z]{2,3}\d{4}E(PT|BM|AC|WH|ER|CU)\b/gi, { pt: 'Pistachio', bm: 'Black Matte', ac: 'Almond Cream', wh: 'White', er: 'Empire Red', cu: 'Contour Silver' });
  else if (/^electrolux-/.test(id)) take(/\b[A-Z]{2,3}\d{5}S(X|W)\b/g, { x: 'Stainless', w: 'White' });
  else if (/^asus-vz/.test(id)) take(/\bVZ\d{2}[A-Z]{2,4}-(W)\b/g, { w: 'White' });
  else if (/^marshall-/.test(id)) take(/\b(Gream)\b/gi, { gream: 'Cream' }); // Eldorado's spelling
  if (hit.size !== 1) return null;
  const c = [...hit][0];
  return colors.find(x => x.toLowerCase() === c.toLowerCase()) || (c === 'Grey' && colors.find(x => x === 'Gray')) || null;
}
// AllSell slugs spell the configuration: ".../samsung-galaxy-a37-white-128-6gb",
// ".../samsung-galaxy-a07-black-4gb-64", ".../iphone-17-pro-blue-dark-256-12gb-esim-esim". Read
// only when the slug has exactly one "<n>gb" (RAM) and exactly one bare capacity >= 32 (storage),
// with RAM the smaller - the shape no model number takes (28 Nov 2026).
function slugConfig(url) {
  const last = String(url || '').toLowerCase().replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop() || '';
  const t = last.split('-');
  const ram = t.map(x => /^(\d{1,2})gb$/.exec(x)).filter(Boolean).map(m => +m[1]);
  const bare = t.filter(x => /^\d{2,4}$/.test(x)).map(Number).filter(n => n >= 32 && REAL_CAPACITY.has(n));
  if (ram.length !== 1 || bare.length !== 1 || !REAL_CAPACITY.has(ram[0]) || ram[0] >= bare[0]) return {};
  return { ram: ram[0], storage: bare[0] };
}
const enrich = o => ({
  ...o,
  band: o.band ?? bandOf(o.title + ' ' + urlWords(o.url), o.id),
  // A watch's "storage" is its case size in mm (40/44, 42/46, 49). A shop title's "64GB" was read
  // as a size and put a "64" chip beside the real ones; keep only sizes the product has.
  storage: (((phoneById[o.id] || {}).category === 'watch' && o.storage != null
      && !((phoneById[o.id] || {}).variants || []).some(v => v.storage === o.storage)) ? null : o.storage)
    ?? ((phoneById[o.id] || {}).category !== 'watch' ? slugConfig(o.url).storage : undefined)
    ?? soleValue(((phoneById[o.id] || {}).variants || []).map(v => v.storage)),
  ram: o.ram ?? ramOf(o.title) ?? slugConfig(o.url).ram ?? extraRam(o),
  // enrich never filled this, so every offer carried size:null and the 14"/16" chips filtered
  // nothing - both buttons showed the whole offer list, at one price. The title is often silent
  // about the screen but the URL slug is not ("macbook-pro-16-2-m5-max"), as with colour below.
  size: o.size ?? screenOf(o.title, o.id)
    ?? screenOf(urlWords(o.url), o.id),
  // iSpace titles name the colour in Armenian ("Սև", "Արծաթագույն") but every shop slugs the
  // English name into the product URL, so the slug is the reliable place to read it from.
  // Last resort, and it works surprisingly often: the shop names the colour in its own photo
  // filename ("...17-pro-orng-1.png"). pixel.am was the only adapter using this; every shop
  // that publishes an image gets it now, which is 32 more offers that can say what they are.
  // Catalogue palettes can be incomplete; a sole colour is not merchant evidence.
  color: caseColorOf(o.title, (phoneById[o.id] || {}).colors) ?? o.color ?? colorOf(watchCaseText(o.title, o.id) + ' ' + watchCaseText(urlWords(o.url), o.id), (phoneById[o.id] || {}).colors)
    ?? (o.image ? colorFromImage(o.image, (phoneById[o.id] || {}).colors) : null)
    ?? jblSkuColour(o.title + ' ' + String(o.url || '').split('/').pop(), o.id, (phoneById[o.id] || {}).colors)
    ?? makerCodeColour(o.title, o.id, (phoneById[o.id] || {}).colors)
    ?? bracketAliasColour(o.title, o.id)
    ?? colorWords(urlWords(o.url))
});

/* ---------- shops ---------- */
// All 21 shops gave the owner crawling approval (2026-10-10), so a category is read page by page
// (?p=2, ?p=3 ...) instead of its first page only. Stops at the first page that adds no product
// link it has not seen - Magento repeats the last page for any p past the end.
async function* catPages(base, linkRe, max = 40) {
  const seen = new Set();
  for (let p = 1; p <= max; p++) {
    const html = await get(p === 1 ? base : `${base}?p=${p}`);
    await sleep(DELAY_MS);
    if (!html) return;
    const links = (html.match(linkRe) || []).filter(u => !seen.has(u));
    if (p > 1 && !links.length) return;
    links.forEach(u => seen.add(u));
    yield html;
  }
}

// Pixel's spec table states the capacity ("MEMORY: 64 GB") where the title does not (owner,
// 2026-11-14: iPad mini 6). Only the table's own label is read, so a related product cannot answer.
// Pixel writes "MEMORY" for the RAM on some pages and the storage on others (owner, 2026-11-14), so
// the figure counts only when it is a capacity this product is really sold in - an 8 GB RAM line can
// never pass for a 256 GB phone - and never below 32 GB, which nothing in the catalogue stores.
const pixelMemory = (h, id) => {
  const t = String(h).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const m = t.match(/(?:MEMORY|Memory|ՀԻՇՈՂՈՒԹՅՈՒՆ|Հիշողություն|ПАМЯТЬ|Память)\s*:\s*(\d+(?:[.,]\d+)?)\s*(GB|TB|ԳԲ|ՏԲ|ГБ|ТБ)/);
  if (!m) return undefined;
  const n = parseFloat(m[1].replace(',', '.'));
  const gb = /^(TB|ՏԲ|ТБ)$/.test(m[2]) ? Math.round(n * 1024) : Math.round(n);
  const vs = (phoneById[id] || {}).variants || [];
  const sold = new Set(vs.map(v => v.storage).filter(Boolean)), ram = new Set(vs.map(v => v.ram).filter(Boolean));
  // a tablet or laptop can carry 32 GB or more of RAM, so a figure that is also one of its RAM sizes is ambiguous
  return gb >= 32 && sold.has(gb) && !ram.has(gb) ? gb : undefined;
};
const SHOPS = {
  // vesta removed from better.am (owner, 28 Nov 2026): reader kept in tools/vesta.mjs, not crawled
  smartbox: {
    name:'SmartBox',site:'https://www.smartbox.am',note:'electronics retailer',
    // ids from data/smartbox-index.json (rebuild: node tools/smartbox.mjs --index) plus pinned pages
    async run(){
      const fs=await import('node:fs');const {collectSmartbox}=await import('./tools/smartbox.mjs');
      let index={};try{index=JSON.parse(fs.readFileSync('data/smartbox-index.json','utf8'));}catch{}
      const pinnedIds=[...PINS.keys()].flatMap(u=>{const m=/^https:\/\/www\.smartbox\.am\/en\/shop\/view\/(\d+)\/$/.exec(u);return m?[m[1]]:[];});
      // 3 Dec: a page with no Storage row ("Redmi Pad 2 Pro (8GB 256GB)", "LOQ ... SSD512GB") kept no capacity at all; read it off the title like every other shop
      const rows=await collectSmartbox({get,pause:()=>sleep(DELAY_MS),matchPhone,pinnedIds,index,colorFor:(id,c)=>colorOf(c,(phoneById[id]||{}).colors)});
      return rows.map(o=>{if(o.storage!=null)return o;const st=storageOf(String(o.title).replace(/ssd(?=\d)/gi,'SSD '));return st!=null?{...o,storage:st}:o;});
    }
  },
  // IP Mobile, Gyumri (owner, 4 Dec 2026): sitemap + each product page's schema.org Offers
  ipmobile:{
    name:'IP Mobile',site:'https://ipmobile.am',note:'electronics retailer, Gyumri',
    async run(){const {collectIpmobile}=await import('./tools/ipmobile.mjs');return collectIpmobile({get,pause:()=>sleep(DELAY_MS),matchPhone,colorFor:(id,c)=>colorOf(c,(phoneById[id]||{}).colors)});}
  },
  // likemobile removed from better.am (owner, 23 Nov 2026): reader kept in tools/likemobile.mjs, not crawled
  miarmenia: {
    name:'Mi Armenia',site:'https://miarmenia.am',note:'Reviewed product pages and cash prices',
    async run(){const {collectMiArmenia}=await import('./tools/miarmenia.mjs');return collectMiArmenia({get,pause:()=>sleep(DELAY_MS)});}
  },
  appzone: {
    name:'AppZone',site:'https://appzone.am',note:'Phones, laptops, headphones and tablets — exact shop configurations',
    async run(){
      const {collectAppzone}=await import('./tools/appzone.mjs');
      return collectAppzone({get,match:matchPhone,pause:()=>sleep(DELAY_MS),products:phones,gone:()=>[404,410].includes(lastStatus())});
    }
  },
  // asbc removed from better.am (owner, 28 Nov 2026): reader kept in tools/asbc.mjs, not crawled
  ispace: {
    name: 'iSpace', site: 'https://ispace.am', note: 'Apple Premium Reseller',
    async run() {
      const out = [];
      const seen = new Set();
      // llms.txt points AI clients at /category/*; every catalogue category we carry is here
      const CATS = ['tv', 'iphone', 'ipad', 'airpods', 'apple-watch', 'mac', 'accessories'];
      // iSpace can omit preorders from category results. Read this catalogued SKU directly
      // so the current product button, rather than its inclusion in the category, decides stock.
      const appleTv = 'https://ispace.am/product/apple-tv-4k-128-gb-mlff4ru-a';
      for (const cat of CATS)
      for (let page = 1; page <= 12; page++) {
        const html = await get(`https://ispace.am/category/${cat}${page > 1 ? '?page=' + page : ''}`);
        await sleep(DELAY_MS);
        const list = ldJson(html || '').find(j => j['@type'] === 'ItemList');
        const urls = (list?.itemListElement || []).map(i => i.url).filter(Boolean);
        if (cat === 'tv' && page === 1 && !urls.includes(appleTv)) urls.unshift(appleTv);
        if (!urls.length) break;
        const fresh = urls.filter(u => !seen.has(u) && matchPhone(u));
        urls.forEach(u => seen.add(u));
        // A product page names its own siblings. The category listing shows ONE build of each
        // phone - the 256 GB Silver - and every other capacity and colour is rendered on that
        // page as <a aria-label="Go to product variant">, server-side, pointing at its own
        // product url. Not following them is why one iPhone 17 Pro reached us where the shop
        // sells five, and why so much of this site stood unchecked: the rows existed, the pages
        // existed, and nothing ever asked for them.
        const queue = [...fresh];
        for (let qi = 0; qi < queue.length && qi < 600; qi++) {
          const u = queue[qi];
          const ph = await get(u); await sleep(DELAY_MS);
          if (!ph) continue;
          for (const m of ph.matchAll(/<a\b[^>]*aria-label="Go to product variant"[^>]*>/gi)) {
            const href = (m[0].match(/href="(\/product\/[a-z0-9-]+)"/) || [])[1];
            if (!href) continue;
            const sib = 'https://ispace.am' + href;
            if (seen.has(sib) || !matchPhone(sib)) continue;
            seen.add(sib); queue.push(sib);
          }
          const pr = ldJson(ph).find(j => j['@type'] === 'Product');
          const price = ispacePagePrice(ph, pr?.offers?.price);
          if (!pr || !price) continue;
          const id = matchPhone(pr.name + ' ' + u);
          const safe = safeUrl(u);
          if (!id || !safe) continue;
          const availability = pr.offers.availability || '';
          const preorder = /(?:^|\/)(?:PreOrder|PreSale)$/i.test(availability) ||
            [...ph.matchAll(/<button\b[^>]*\bdata-test=["']preorder-button["'][^>]*>/gi)]
              .some(([tag]) => !/\s(?:disabled(?:\s|=|>)|aria-disabled=["']true["'])/i.test(tag));
          out.push({ id, price, storage: storageOf(pr.name) ?? storageOf(u), title: pr.name, url: safe,
            sku: pr.sku || null, image: (Array.isArray(pr.image) ? pr.image[0] : pr.image) || null,
            inStock: preorder || /(?:^|\/)InStock$/i.test(availability),
            ...(preorder ? { preorder: true } : {}) });
        }
      }
      return out;
    }
  },

  vega: {
    name: 'Vega', site: 'https://vega.am', note: 'electronics retailer',
    async run() {
      // Every section the catalogue has a category for (owner, 2026-11-08). The reader opened only
      // the first 6 pages of smartphones, while Vega lists ~2,700 products in these sections: 886
      // of them catalogue models (235 in stock) and we priced 7.
      const SECTIONS = ['audio-video-and-photo/tv', 'audio-video-and-photo/smart-speaker', 'audio-video-and-photo/projectors',
        'audio-video-and-photo/soundbars', 'audio-video-and-photo/hi-fi-systems', 'audio-video-and-photo/bluetooth-speakers',
        'audio-video-and-photo/digital-photo-cameras', 'computers-and-accessories/computers', 'computers-and-accessories/computers-all-in-one',
        'computers-and-accessories/notebooks', 'computers-and-accessories/monitors', 'computers-and-accessories/network-devices',
        'phones-and-gadgets/smart-phones', 'phones-and-gadgets/tablets', 'phones-and-gadgets/tws-wireless-headphones',
        'phones-and-gadgets/smart-watches', 'phones-and-gadgets/power-banks', 'major-home-appliances/refrigerators',
        'major-home-appliances/washing-machines', 'major-home-appliances/tumble-dryers', 'major-home-appliances/dishwashers',
        'major-home-appliances/microwave-ovens', 'major-home-appliances/freezers', 'built-in-appliances/built-in-coffee-machines',
        'built-in-appliances/dishwashers-built-in', 'cooling-heating/air-conditioners', 'cooling-heating/air-humidifiers',
        'cooling-heating/air-purifiers', 'cooling-heating/air-dehumidifiers', 'kitchen-house/air-fryers',
        'kitchen-house/coffee-machines-automatic', 'kitchen-house/coffee-machines-semi-automatic', 'kitchen-house/coffee-machines-capsular',
        'kitchen-house/coffee-machines-filter', 'kitchen-house/kitchen-machines', 'kitchen-house/blenders', 'kitchen-house/food-processors',
        'domestic-appliances/vacuum-cleaners', 'domestic-appliances/vacuum-cleaners-wireless', 'domestic-appliances/vacuum-cleaners-robot',
        'domestic-appliances/steamers', 'personal-care/hair-dryers', 'personal-care/hair-stylers', 'personal-care/shavers',
        'personal-care/hair-clippers-trimmers', 'personal-care/tooth-care-and-irrigators', 'game-systems/playstation',
        'game-systems/game-controllers', 'game-systems/games-for-playstation'];
      const out = [], seen = new Set();
      for (const section of SECTIONS) for (let page = 1; page <= 40; page++) {
        // robots.txt disallows limit/sort/order/search params — page is allowed
        const html = await get(`https://vega.am/home-appliances/${section}${page > 1 ? '?page=' + page : ''}`);
        await sleep(DELAY_MS);
        if (!html) break;
        const blocks = html.split('class="product-thumb').slice(1);
        if (!blocks.length) break;
        let fresh = 0;
        for (const b of blocks) {
          const url = (b.match(/href="(https:\/\/vega\.am\/[^"]*\.html)"/) || [])[1];
          const title = clean((b.match(/alt="([^"]{10,})"/) || [])[1] || '');
          const price = vegaCardPrice(b);
          if (!url || !title || !price || !safeUrl(url) || seen.has(url)) continue;
          seen.add(url); fresh++;
          const id = matchPhone(title + ' ' + url, { price, url }) || matchPhone(title, { price, url });
          if (!id) continue;
          // the listing serves 250x250; the same path also serves 500x500 (and 1500x1500)
          const thumb = (b.match(/src="(https:\/\/vega\.am\/image\/cache\/catalog\/[^"]+?\.jpg)"/) || [])[1];
          // Vega marks every tile: instock is "Առկա է", and outofstock covers "Առկա չէ",
          // "Պատվերով" (to order) and "Ճշտել առկայությունը" (ask us) - none of which is a
          // phone you can walk out with. This adapter used to assert inStock: true for all of
          // them, and 60 sold-out Vega listings were being published as buyable offers.
          const stock = (b.match(/class="stock-status (instock|outofstock)"/) || [])[1];
          out.push({ id, price, storage: storageOf(title) ?? storageOf(url), title, url,
            inStock: stock ? stock === 'instock' : undefined,
            image: thumb ? thumb.replace(/-250x250\.jpg$/, '-500x500.jpg') : null });
        }
        // past the last page Vega serves the last one again: nothing new means done
        if (!fresh || blocks.length < 5) break;
      }
      return out;
    }
  },

  mobilecentre: {
    name: 'Mobile Centre', site: 'https://mobilecentre.am', note: 'phone retail chain',
    async run() {
      const out = [];
      // this category ignores ?page= and returns its whole listing in one response,
      // so paging it just refetches the same 140 products
      {
        // one listing per catalogue category we carry; each returns its whole list in one response
        const MC = ['phones/138/0', 'tablets/139/0', 'smart-watches/141/175', 'headphone/146/156', 'computers/144/0',
          // the other device categories the catalogue carries (2026-11-09 coverage check)
          'speaker/146/158', 'power-bank/146/161', 'tvs/143/0', 'game-console/148/174', 'joystick/148/167',
          'racing-wheel/148/170', 'drone/148/166', 'photo-cameras/140/0', 'camera/148/197', 'vacuum-cleaners/178/183',
          'air-fryer/178/631', 'coffee-preparation/178/184', 'hair-dryers/178/195', 'shaver/178/207',
          'hair-clippers/178/200', 'blenders/178/186', 'kettles/178/181', 'microwave/178/201', 'vr-glass/148/172'];
        const hits = [];
        for (const cat of MC) {
        const html = await get(`https://mobilecentre.am/category/${cat}/`);
        await sleep(DELAY_MS);
        if (!html) continue;
        const blocks = html.split('class="listitem"').slice(1);
        if (!blocks.length) continue;
        for (const b of blocks) {
          const url = safeUrl((b.match(/href="(https:\/\/mobilecentre\.am\/product\/[^"]+)"/) || [])[1]);
          const title = clean((b.match(/<h3[^>]*>([\s\S]{2,120}?)<\/h3>/) || [])[1] || '');
          // Two numbers again. data-price belongs to the credit calculator and is the
          // instalment total - the listing labels it "Ապառիկ գին". The price a buyer pays is
          // the one after "Գին՝", and it is lower: 519 900 against 549 900 on the iPhone 16 Pro
          // Max. The old fallback expected a </span> that is not in the markup, so it never
          // matched and the instalment figure always won.
          const price = mcCash(b) || Number((b.match(/data-price="(\d+)"/) || [])[1]);
          if (!url || !title || !price || !safeUrl(url)) continue;
          const id = matchPhone(title + ' ' + url);
          if (!id) continue;
          hits.push({ id, price, title, url });
        }
        }
        // The listing h3 is just the model name. The product page carries the real SKU in
        // og:title - "iPhone 17 Pro 256GB Dual eSIM (Cosmic Orange)" - so capacity and colour
        // come from there instead of being left blank. Only matched products are fetched.
        // The listing carries ONE entry per model and it points at one SKU - "Apple iPhone 17
        // Pro" opens the 256GB Dual eSIM in Deep Blue. Every other build is on that page as an
        // ordinary link whose slug names it in full, ".../iphone-17-pro-512gb-nano-sim-&-esim-
        // _silver_/33185/", each with its own id, its own page and its own price. Following them
        // is the difference between one iPhone 17 Pro and the eighteen this shop actually sells.
        // The page number is what resolves - the slug is decoration, so /samsung-galaxy-a18/34467/,
        // /samsung-galaxy-a18-6gb_128gb-_silver_/34467/ and ?pid=34467 are one page read three times
        // (2026-11-12 probe). Dedupe on the number, not the url.
        const mcPid = u => (String(u).match(/\/(\d+)\/?$/) || String(u).match(/[?&]pid=(\d+)/) || [])[1] || String(u);
        const seenU = new Set();
        const queue = hits.filter(h => !seenU.has(mcPid(h.url)) && seenU.add(mcPid(h.url)));
        // 2500, not 800: with the extra categories (2026-11-11) the 800 ran out before the queued
        // sibling builds and 122 phone offers quietly dropped.
        for (let qi = 0; qi < queue.length && qi < 2500; qi++) {
          const h = queue[qi];
          const page = await get(h.url); await sleep(DELAY_MS);
          const og = page && clean((page.match(/property="og:title" content="([^"]+)"/) || [])[1] || "");
          const SEP = " - ";                                    // og:title is "Mobile Centre. - <sku>"
          // some pages give only the shop's tagline or a bare category ("Smart Watch", "Headphone")
          // as og:title - keep the listing's model name then
          const ogSku = og && og.includes(SEP) ? og.slice(og.indexOf(SEP) + SEP.length) : '';
          const title = ogSku.length > 12 ? ogSku : h.title;
          const img = page && (page.match(/property="og:image" content="([^"]+)"/) || [])[1];
          for (const m of (page || '').matchAll(/href="(https:\/\/mobilecentre\.am\/product\/[^"]*?\/\d+\/)"/g)) {
            const u2 = safeUrl(m[1]);
            if (!safeUrl(u2) || seenU.has(mcPid(u2))) continue;
            // a sibling build of THIS product, not one of the shop's recommendations
            const id2 = matchPhone(u2);
            if (id2 !== h.id) continue;
            seenU.add(mcPid(u2));
            queue.push({ id: h.id, price: 0, title: h.title, url: u2 });
          }
          // The "Առկա գույներ" (colours) block links the other colours as index.php?m=prod&pid=N,
          // which the /product/ pattern above never matches - so the Z Flip 7 512GB reached the
          // site in Coral Red only while Jet Black and Blue Shadow sat at the same price (2026-11-12).
          const ci = (page || '').indexOf('Առկա գույներ');
          if (ci >= 0) for (const m of page.slice(ci, ci + 4000).matchAll(/href="(https:\/\/(?:www\.)?mobilecentre\.am\/index\.php\?m=prod&(?:amp;)?pid=(\d+))"/g)) {
            const pid = m[2];
            if (seenU.has(pid)) continue;
            const u2 = safeUrl(`https://mobilecentre.am/index.php?m=prod&pid=${pid}`);
            if (!u2) continue;
            seenU.add(pid);
            queue.push({ id: h.id, price: 0, title: h.title, url: u2, colourSibling: true });
          }
          // a colour link carries no slug, so its own page title has to name the same product
          if (h.colourSibling && matchPhone(title) !== h.id) continue;
          // A sibling was reached from another page and carries no listing price of its own; the
          // page states it, and mcCash reads the cash figure rather than the instalment one.
          const price = mcCash(page || '') || h.price;
          if (!price || price < 5000) continue;
          // The SIM build comes from the page's own og:title and NOT from the url. This shop's
          // slug is decoration - the id is what resolves, and they disagree: /33157/ is slugged
          // "512gb-nano-sim-&-esim-_cosmic-orange_" and its page says "512GB Dual eSIM (Cosmic
          // Orange)". Letting simBuild read title+url, as it does everywhere else, hands the
          // stale slug a veto over what the page actually says. Marked as read from the page so
          // the eSIM post-pass leaves it alone.
          const said = simBuild(title);
          out.push({ id: h.id, price, storage: storageOf(title) ?? storageOf(h.url), ram: mcRam(page, title), title, url: h.url,
            esim: said, simFromPage: said !== undefined || undefined,
            image: img && safeUrl(img) ? img : null, inStock: !mcUnavailable(page) });
        }
      }
      return out;
    }
  },

  pixel: {
    name: 'Pixel', site: 'https://www.pixel.am', note: 'phone retailer',
    async run() {
      const out = [];
      let cat = '';
      // Nine sections, not five. Dyson lives under hair-dryer, the DJI mics under microphone,
      // and neither is reachable from the five this used to walk - which is why 15 Dyson rows sat
      // unlinked while their pages existed all along.
      const PX = ['phones', 'tablets', 'watches', 'headphones', 'laptops',
                  'accessories', 'pods', 'gamepad', 'hair-dryer', 'microphone', 'drone', 'smart-gadget'];
      for (const section of PX)
      // show=128, not 32: with 32 the listing stopped paginating after page 8 and the walk quietly
      // ended a third of the way through phones.
      for (let page = 1; page <= 12; page++) {
        const part = await get(`https://www.pixel.am/am/products/${section}?show=128&page=${page}`);
        await sleep(DELAY_MS);
        if (!part) break;
        cat += part;
        if (!/\/am\/product\//.test(part)) break;
      }
      if (!cat) return out;
      // Match on the LINK TEXT as well as the url. Pixel's slug for the Nothing Phone 3 is
      // /product/nothng-phone-3 - misspelled on their side - so a url-only filter can never reach
      // it, while the anchor text says "Nothing Phone 3" plainly.
      const named = new Map();
      for (const m of cat.matchAll(/<a[^>]+href="(https:\/\/www\.pixel\.am\/am\/product\/[a-z0-9-]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
        const text = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (text && !named.has(m[1])) named.set(m[1], text);
      }
      const urls = [...new Set([...cat.matchAll(/https:\/\/www\.pixel\.am\/am\/product\/[a-z0-9-]+/g)].map(m => m[0]))]
        .filter(u => matchPhone(u) || matchPhone(named.get(u) || ''));
      for (const u of urls) {
        const h = await get(u); await sleep(DELAY_MS);
        if (!h) continue;
        // <title> is "<name>՝ գինը 274,000 Դրամ"; the variant blob carries every SKU price
        const title = clean((h.match(/<title>([^<]*)<\/title>/) || [])[1] || '').replace(/՝\s*գին[^]*$/, '').trim();
        const prices = [...h.matchAll(/"price":(\d{4,})/g)].map(m => +m[1]).filter(n => n > 1000);
        // Phone pages carry a variant blob with every SKU price. Tablet, watch and laptop
        // pages do not - there the price is only in the <title>.
        if (!prices.length) {
          const ti = h.indexOf("<title>"), te = h.indexOf("</title>");
          const head = ti >= 0 && te > ti ? h.slice(ti, te) : "";
          const at = head.indexOf("Դրամ");
          if (at > 0) {
            let e = at - 1, s = e;
            const sep = " ,. ";
            while (s >= 0 && (sep.indexOf(head[s]) >= 0 || (head[s] >= "0" && head[s] <= "9"))) s--;
            const n = Number(head.slice(s + 1, e + 1).replace(/[^0-9]/g, ""));
            if (n > 1000) prices.push(n);
          }
        }
        if (!title || !prices.length) continue;
        const id = matchPhone(title + ' ' + u);
        const safe = safeUrl(u);
        if (!id || !safe) continue;
        // A title can retain an old price after Pixel replaces the price/cart with
        // "Call". Read the primary availability label, never related-product stock.
        if (pixelStock(h) === false) { out.push({id, title, url:safe, price:0, inStock:false}); continue; }
        // the 800_ render is the shot the shop displays, so its filename names the variant on show
        let shot = null;
        for (let at = h.indexOf('/uploads/products/'); at >= 0 && !shot; at = h.indexOf('/uploads/products/', at + 1)) {
          const from = h.lastIndexOf('http', at);
          if (from < 0) continue;
          let to = at;
          const STOP = String.fromCharCode(34, 39) + " >";   // quote, apostrophe, space, gt
          while (to < h.length && STOP.indexOf(h[to]) < 0) to++;
          const u2 = h.slice(from, to);
          if (u2.includes('800_')) shot = u2;
        }
        const cols = (phoneById[id] || {}).colors;
        const v = pixelVariants(h, cols);
        const color = v.color || (shot ? colorFromImage(shot, cols) : null);
        // Pixel prints TWO numbers and the class names are backwards. .actual-price is labelled
        // "Ապառիկ" - instalment - and is the higher one; the cash price a buyer actually pays is
        // in .cash-price. PRODUCT_VARIANTS carries the instalment price too, so taking its
        // minimum published an inflated figure for every Pixel offer: the Galaxy A37 read
        // 129 000 against a shelf price of 119 000.
        const cash = pixelCash(h);
        const img = shot && safeUrl(shot) ? shot : null;
        // Every build the page sells, each with its own price. Only when there is more than one
        // - a page with a single SKU says nothing the cash price has not already said, and going
        // through the matrix for it would swap a figure read off the page for one read out of a
        // blob for no gain.
        const matrix = pixelMatrix(h, cols, id);
        if (matrix.length > 1 || matrix.reviewedHold) {
          for (const mv of matrix)
            out.push({ id, price: mv.price,
              storage: mv.storage ?? storageOf(title) ?? storageOf(u) ?? v.storage,
              ram: mv.ram ?? undefined, esim: mv.esim, simFromPage: mv.simFromPage,
              title, url: safe, image: mv.image || img, color: mv.color || color, cell: mv.cell, inStock: mv.inStock });
          continue;
        }
        out.push({ id, price: cash || Math.min(...prices),
          storage: storageOf(title) ?? storageOf(u) ?? v.storage ?? pixelMemory(h, id), title, url: safe,
          image: img, color, inStock: true });
      }
      return out;
    }
  },


  ucom: {
    name: 'Ucom', site: 'https://shop.ucom.am', note: 'operator shop',
    async run() {
      const out = [], found = [];
      // Resolve verified shop labels before the shared child filter drops unmapped siblings.
      const aliases = fs.existsSync('data/color-aliases.json') ? JSON.parse(fs.readFileSync('data/color-aliases.json', 'utf8')) : {};
      // robots.txt disallows every URL with a query string, so pagination is off limits and
      // each category contributes only its first page. Categories, not pages, give breadth.
      // Their own nav links 32 category pages and this used to walk five of them. Breadth is the
      // only lever here - no pagination means each category gives one page, so a category we do
      // not name is a page we never see. Accessories, cases, chargers and numbers stay out: the
      // catalogue does not carry them.
      const CATS = ['smartphones', 'tablets', 'smart-watches-bands', 'headphones', 'apple-products',
                    'macbooks', 'notebooks', 'tv', 'speakers', 'gadgets', 'cameras',
                    'smart-home-devices', '5g'];
      for (const cat of CATS) for await (const html of catPages(`https://shop.ucom.am/am/${cat}.html`, /https:\/\/shop\.ucom\.am\/am\/[a-z0-9-]+\.html/g)) {
        // Magento product grid: one <a class="product-item-link"> and one data-price-amount each
        const blocks = html.split('product-item-info').slice(1);
        for (const b of blocks) {
          const hi = b.indexOf(D + "https://shop.ucom.am/am/");
          const url = hi < 0 ? null : b.slice(hi + 1, b.indexOf(D, hi + 1));
          const li = b.indexOf("product-item-link");
          const gt = li < 0 ? -1 : b.indexOf(">", li);
          const title = gt < 0 ? "" : clean(b.slice(gt + 1, b.indexOf("<", gt)));
          const pi = b.indexOf("data-price-amount=" + D);
          const price = pi < 0 ? 0 : Math.round(Number(b.slice(pi + 19, b.indexOf(D, pi + 19))));
          if (!url || !title || !price || !safeUrl(url)) continue;
          const id = matchPhone(title + ' ' + url);
          if (!id) continue;
          const mi = b.indexOf(D + "https://shop.ucom.am/media/catalog/");
          const img = mi < 0 ? null : b.slice(mi + 1, b.indexOf(D, mi + 1));
          found.push({ id, price, title, url, image: img && safeUrl(img) ? img : null });
        }
      }

      // The grid shows ONE price - whichever colour and capacity Magento decided to show first -
      // so a phone sold in four capacities arrived here as a single number, and the picker on
      // the product page had nothing to pick between. Every real SKU is described on the product
      // page itself, in the same jsonConfig every other Magento shop here is read through.
      //
      // robots.txt disallows /*? , /catalog/ , /index.php/ and the rest; a product page is
      // .../en/<slug>.html and is none of those, so it may be fetched.
      // Category first pages omit older models. Revisit known product links too, so
      // their exact configurations can be checked instead of remaining undated.
      const known = [...Object.entries(prev.offers || {}).flatMap(([id, list]) =>
        list.filter(o => o.shop === 'ucom' && safeUrl(o.url)).map(o => ({ ...o, id, fromBacklog: true })))];
      // Ucom has no sitemap and refuses ?p=, so a product past a category's first page is only
      // found from a list: data/ucom-seed.txt, one product url per line (e.g. from an export).
      try {
        for (const u of fs.readFileSync('data/ucom-seed.txt', 'utf8').split('\n').map(s => s.trim()).filter(s => s.startsWith('https://shop.ucom.am/'))) {
          const words = u.split('/').pop().replace(/\.html$/, '').replace(/-/g, ' ');
          const id = matchPhone(words);
          if (id && safeUrl(u)) known.push({ id, url: u, title: words, fromBacklog: true });
        }
      } catch { }
      const seen = new Set();
      for (const f of [...found, ...known]) {
        if (seen.has(f.url)) continue;
        seen.add(f.url);
        const page = await get(f.url);
        await sleep(DELAY_MS);
        if (!page) continue;
        const cartState = magentoCartState(page);
        if (cartState === false) { out.push({ ...f, price: f.price || 0, inStock: false }); continue; }
        const kids = magentoChildren(page, (phoneById[f.id] || {}).colors, aliases[f.id] || {});
        if (!kids.length) {
          // No readable variants is not confirmation of an old configuration's price.
          if (f.fromBacklog) continue;
          // a simple product, with one price and nothing to choose: the grid already had it
          if (cartState === true) out.push({ ...f, storage: storageOf(f.title) ?? storageOf(f.url), inStock: true });
          continue;
        }
        for (const k of kids)
          out.push({ id: f.id, title: f.title, url: f.url, image: f.image,
                     price: k.price, storage: k.storage ?? storageOf(f.title) ?? storageOf(f.url),
                     ram: k.ram, ramFromPage: k.ram != null || undefined,
                     color: k.color, colorRaw: k.colorRaw, inStock: k.inStock !== false });
      }
      return out;
    }
  },

  telecom: {
    name: 'Telecom Armenia', site: 'https://www.telecomarmenia.am/hy/', note: 'operator shop',
    async run() {
      const out = [];
      // Listing pages carry no price at all, so each matched product page is fetched. The page
      // shows TWO numbers: e-shop__main-price is the cash price, product-start-price is the
      // monthly instalment. Reading the wrong one would list a phone at a fiftieth of its price.
      // Two of the seventeen categories their own eshop links. The four added here are the ones
      // the catalogue actually carries; accessories, memory and connectivity are left out.
      // 'other' holds the Dyson Airwraps; 'smart-home' the robot vacuums and air purifiers.
      const CATS = ['smartphones', 'notebooks-and-tablets', 'smart-watches', 'audio',
                    'devices', 'game-pad', 'other', 'smart-home'];
      // Each category is paged (?page=2, 3...; smartphones had six pages on 2026-11-08) and this
      // used to read page 1 only, so most of the shop was never seen. A listing also shows ONE
      // colour per memory size: the other colours are linked only from the product page's colour
      // buttons (iPhone Duo Star White), so links found on a product page join the queue too.
      const seen = new Set();
      // A product's address need not sit under the category that lists it: the smart-watches page
      // links /eshop/hy/accessories/apple-watch-.../2857/ and game-pad links /devices/..., so
      // every watch was skipped until 2026-11-08. Any product address on the page counts.
      const PRODUCT = /^https:\/\/www\.telecomarmenia\.am\/eshop\/hy\/[a-z0-9-]+\/[a-z0-9-]{8,}\/\d+\/$/;
      const links = html => {
        const found = [];
        for (const m of html.matchAll(/"(https:\/\/www\.telecomarmenia\.am\/eshop\/hy\/[^"]+)"/g)) {
          const u = m[1];
          if (PRODUCT.test(u) && !seen.has(u)) { seen.add(u); found.push(u); }
        }
        return found;
      };
      for (const cat of CATS) {
        const urls = [];
        for (let page = 1; page <= 40; page++) {
          const list = await get(`https://www.telecomarmenia.am/eshop/hy/${cat}/` + (page > 1 ? `?page=${page}` : ''));
          await sleep(DELAY_MS);
          if (!list) break;
          const fresh = links(list);
          if (!fresh.length) break;                     // past the last page
          urls.push(...fresh);
        }
        for (let i = 0; i < urls.length; i++) {
          const u = urls[i];
          // Every product page is opened (about 300): judging by the address first threw away
          // AirPods Max 2, Pixel 10 Pro and Galaxy A55, whose addresses are spelled differently.
          // Addresses that are plainly not a product we carry are still skipped.
          if (/aqara|araqa|beacon|router|sim-card|number/.test(u)) continue;
          const h = await get(u); await sleep(DELAY_MS);
          if (!h) continue;
          urls.push(...links(h));                       // the other colours of this model
          const title = clean((h.match(/<title>([^<|]*)/) || [])[1] || '');
          const price = priceAfter(h, 'e-shop__main-price');
          // Title and address together first, as before; then the title alone, without the band an
          // Apple Watch title appends ("... Case with Dark Bronze Milanese Loop"), which reads as
          // an accessory. A colour in the address (iphone-16-plus-white-128gb) could also block it.
          let id = matchPhone(title + ' ' + u) || matchPhone(title.replace(/\s+Case with\b.*$/i, ''));
          // A 46 mm watch is not the 42 mm model the catalogue carries (Series 12, 2026-11-08).
          const mm = title.match(/\b(\d{2})\s?mm\b/i)?.[1], idMm = id?.match(/-(\d{2})mm\b/)?.[1];
          if (mm && idMm && mm !== idMm) id = null;
          if (!id || !price || price < 5000 || !safeUrl(u)) continue;
          const img = (h.match(/property="og:image" content="([^"]+)"/) || [])[1];
          // The title often names no memory ("MacBook Air 13\" M3"); the spec table does. Without it
          // a 16/256 MacBook Air was filed as the catalogue's only build, 16/1TB (2026-11-21).
          const spec = clean(h.replace(/<[^>]+>/g, ' '));
          const specGB = re => { const m = spec.match(re); return m ? (/TB/i.test(m[2]) ? +m[1] * 1024 : +m[1]) : null; };
          const reportedRam = specGB(/Օպերատիվ հիշողություն\s+(\d+)\s*(GB|ԳԲ)/);
          // Team's current specifications repeat 8 GB for these fixed-RAM Apple models.
          const appleRam = {
            'apple-ipad-a16': 6,
            'apple-iphone-17-pro': 12,
            'apple-iphone-17-pro-max': 12,
          }[id];
          const ram = appleRam ?? reportedRam;
          out.push({ id, price, storage: storageOf(title) ?? storageOf(u) ?? specGB(/Ներքին հիշողություն\s+(\d+)\s*(GB|TB|ԳԲ|ՏԲ)/), ...(ram ? { ram } : {}), title, url: u,
            image: img && safeUrl(img) ? img : null, inStock: true });
        }
      }
      return out;
    }
  },

  istore: {
    name: 'iStore', site: 'https://istore.am', note: 'authorised Apple reseller',
    // owner, 5 Dec 2026: iStore is removed except the Apple Pencil (USB-C), the one product it
    // sells cheapest. Only these ids are read or priced; add an id here to bring one back.
    keep: new Set(['apple-pencil-usb-c']),
    async run() {
      // istore publishes a product sitemap with descriptive slugs, so only pages that already
      // look like one of our phones are fetched. robots.txt disallows /product/search - unused.
      const xml = await get('https://istore.am/sitemaps/sitemap-products-1.xml');
      await sleep(DELAY_MS);
      // iStore answers 403 to GitHub's runners (every nightly since the move logged "0 offers
      // across 0 of 2270 models") but serves a home connection normally. So whoever CAN read it
      // leaves the rows in data/istore.json - the owner's Mac does, daily, with a launchd job
      // (~/Movies/Claude code/better-jobs/istore-local.sh) - and a run that is refused prices from that file instead, as long
      // as it is no more than three days old. The rows are re-matched here, never trusted by id.
      if (!xml) {
        let saved = null;
        try { saved = JSON.parse(fs.readFileSync('data/istore.json', 'utf8')); } catch { }
        const back = [];
        for (const r of istoreCachedRows(saved, TODAY)) {
          const id = matchPhone(r.url);
          if (id && SHOPS.istore.keep.has(id) && r.price && safeUrl(r.url)) back.push({ ...r, id });
        }
        console.log(`  [iStore] refused live; ${back.length} dated rows from data/istore.json`);
        return back;
      }
      const urls = [...xml.matchAll(/<loc>(https:\/\/istore\.am\/product\/[^<]+)<\/loc>/g)].map(m => m[1]);
      const out = [], perPhone = {};
      for (const u of urls) {
        const id = matchPhone(u);
        if (!id || !SHOPS.istore.keep.has(id)) continue;
        perPhone[id] = (perPhone[id] || 0) + 1;
        // was 8: the sitemap lists a model's pages black-first, so iPhone 18 Pro (32 pages: 4 sizes x
        // colours x SIM) was read in black only (2026-11-21). 40 covers a whole line; ~480 pages a run.
        if (perPhone[id] > 40) continue;              // cap requests per model
        const html = await get(u); await sleep(DELAY_MS);
        if (!html) continue;
        // ".price is-action" is a sale price; ".price " (trailing space) is the price of anything
        // not on sale - iPhone 17, most MacBooks - which this used to skip, so iStore priced 10
        // models out of the hundreds it sells. ".price text-muted" is the struck-through old one.
        const price = priceAfter(html, 'class="price is-action"') || priceAfter(html, 'class="price "');
        // the part number after the "|" says the region build (MFYP4HX/A = nano-SIM + eSIM), see appleCodeSim
        const part = (html.match(/<title>[^<|]*\|\s*([A-Z0-9]{5,8}\/A)\b/) || [])[1];
        const title = clean((html.match(/<title>([^<|]*)/) || [])[1] || '') + (part ? ` ${part}` : '');
        if (!price || !title) continue;
        if (!safeUrl(u)) continue;
        out.push({ id, price, storage: storageOf(title) ?? storageOf(u), title, url: u,
          ...(istorePreorder(html, u) ? { inStock: true, preorder: true } : { inStock: istoreCartState(html, u) ?? undefined }), checkedAt: FETCH_CHECKED.get(u),
          image: (html.match(/https:\/\/istore\.am\/[^"']*?\.(?:jpg|png|webp)/) || [])[0] || null });
      }
      // what a refused run will price from (see above); the id is left out on purpose
      if (out.length) fs.writeFileSync('data/istore.json', JSON.stringify({ fetched: TODAY,
        rows: out.map(({ id, ...r }) => r) }, null, 1) + '\n');
      return out;
    }
  },

  allsell: {
    name: 'AllSell', site: 'https://allsell.am', note: 'electronics retailer',
    async run() {
      const {reviewAllsellSpecs} = await import('./tools/allsell-specs.mjs');
      // Magento, and its robots.txt names the sitemaps. Same shape as iStore: filter the sitemap
      // by matchPhone first so only pages that can be one of our products are fetched.
      const xml = await get('https://allsell.am/media/sitemap/en.xml');
      await sleep(DELAY_MS);
      const sitemapUrls = [...xml.matchAll(/<loc>(https:\/\/allsell\.am\/en\/[^<]+)<\/loc>/g)].map(m => m[1]);
      // Keep the failed-read guard when the shop refuses the runner.
      if (!sitemapUrls.length) return [];
      // Exact product pins can cover catalogue pages outside the published sitemap.
      const pinnedUrls = [...PINS.keys()].filter(url =>
        /^https:\/\/allsell\.am\/en\/[^/?#]+$/.test(url) && pinnedId(url));
      const urls = new Set([...pinnedUrls, ...sitemapUrls]);
      const out = [], perPhone = {};
      for (const u of urls) {
        const id = matchPhone(u);
        if (!id) continue;
        perPhone[id] = (perPhone[id] || 0) + 1;
        if (perPhone[id] > 30) continue;              // cap requests per model (6 cut off most builds: 23 MacBook Air M5 pages)
        const html = await get(u); await sleep(DELAY_MS);
        if (!html) {
          if ([404, 410].includes(lastStatus())) out.push({ id, url: u, price: 0, inStock: false });
          continue;
        }
        // data-price-amount is Magento's machine-readable final price, the same marker Ucom uses;
        // the visible span carries thousands separators and a currency sign.
        // A sold-out page with no price ("Request price", class "is-no-price") still carries the
        // "Similar models" carousel below it, and its first data-price-amount is another product's:
        // JBL Quantum 100M2 was published at 79 500, the AirPods next to it (shop check 2026-12-02).
        if (/\bis-no-price\b/.test(html)) { out.push({ id, url: u, price: 0, inStock: false }); continue; }
        const pi = html.indexOf('data-price-amount=' + D);
        if (pi < 0) continue;
        const price = Math.round(Number(html.slice(pi + 19, html.indexOf(D, pi + 19))));
        const title = clean((html.match(/<title>([^<|]*)/) || [])[1] || '');
        if (!price || price < 5000 || !title || !safeUrl(u)) continue;
        // The page was picked by its url, which never says "case": "iphone-17-pro-max-keep-hone-x-crystal" is
        // "Պատյան iPhone 17 Pro Max Keep Hone X-Crystal". The title has the last word (shop check 2026-11-20).
        if (looksLikeAccessory(title)) continue;
        // Magento prints class="stock available" / class="stock unavailable". The old test looked
        // for the bare word OutOfStock anywhere in the page, and every configurable product
        // carries "canDisplayShowOutOfStockStatus":true in its swatch config - so 103 of
        // AllSell's 113 offers were being thrown away as sold out.
        const inStock = stockOf(html);
        const img = (html.match(/https:\/\/allsell\.am\/media\/catalog\/product\/[^"']*?\.(?:jpg|png|webp)/) || [])[0] || null;
        // A configurable product is ONE page and SEVERAL real SKUs. The visible price and title
        // belong to whichever child Magento happened to preselect; jsonConfig carries every
        // child's own price, stock, colour and capacity. Reading it is why the colour used to
        // say "variant not stated", why a sold-out colour was published as available, and why
        // the capacity came from parsing a title.
        const kids = magentoChildren(html, (phoneById[id] || {}).colors);
        if (kids.length) { for (const k of kids) out.push({ id, title, url: u, image: img, ...k }); continue; }
        const review = phoneById[id]?.category === 'laptop' ? reviewAllsellSpecs(html) : null;
        if (review?.conflicts.length) {
          console.warn(`AllSell configuration held (${review.conflicts.join(', ')}): ${u}`);
          out.push({id, price, title:review.title || title, url:u, inStock, specConflict:review.conflicts});
          continue;
        }
        out.push({ id, price, storage: review?.storage ?? storageOf(title) ?? storageOf(u),
          ...(review?.ram != null ? {ram:review.ram} : {}),
          ...(review?.verified ? {specReviewed:new Date().toISOString().slice(0,10)} : {}),
          title: review?.title || title, url: u, inStock, image: img });
      }
      return out;
    }
  },

  redstore: {
    name: 'REDstore', site: 'https://redstore.am', note: 'electronics retailer',
    async run() {
      // robots.txt allows /product/ and names no sitemap, but /sitemap.xml is a normal index.
      const idx = await get('https://redstore.am/sitemap.xml'); await sleep(DELAY_MS);
      const maps = [...idx.matchAll(/<loc>(https:\/\/redstore\.am\/sitemaps\/products\/\d+\.xml)<\/loc>/g)].map(m => m[1]);
      const urls = [];
      for (const m of maps) {
        const xml = await get(m); await sleep(DELAY_MS);
        // each product is listed three times, once per locale; the English page is the one we read
        for (const u of xml.matchAll(/<loc>(https:\/\/redstore\.am\/en\/product\/[^<]+)<\/loc>/g)) urls.push(u[1]);
      }
      return crawlLd(urls);
    }
  },

  planet3d: {
    name: '3DPlanet', site: 'https://3dplanet.am', note: 'Apple and electronics retailer',
    async run() {
      // Their sitemap lists four pages and no products, so the store index and the category
      // pages it links to are the crawl. robots.txt forbids query strings, so the filtered
      // category links (?brands[]=3) are dropped here rather than requested.
      const {collectSmartGlasses} = await import('./tools/smart-glasses.mjs');
      const reviewed = await collectSmartGlasses({get, pause: () => sleep(DELAY_MS)});
      const reviewedUrls = new Set(reviewed.map(o => o.url.replace('www.', '').replace(/\/$/, '')));
      const pages = new Set(['https://3dplanet.am/en/store']);
      const prods = new Set();
      for (const page of pages) {                 // a Set visits values added while iterating
        const html = await get(page); await sleep(DELAY_MS);
        if (!html) continue;
        for (const m of html.matchAll(/href="(https:\/\/3dplanet\.am\/en\/store\/[^"?]+)"/g)) {
          if (m[1].includes('/product/')) prods.add(m[1]);
          else if (pages.size < 40) pages.add(m[1]);
        }
      }
      // A category shows its first page only; the rest come from ?page=N&ajax=1 as JSON (owner
      // approved crawling every shop, 2026-10-10). Without them 78 matched products went unread.
      for (const page of [...pages].filter(p => !p.endsWith('/store'))) {
        for (let n = 2; n <= 40; n++) {
          const before = prods.size;
          const raw = await get(`${page}?page=${n}&ajax=1`); await sleep(DELAY_MS);
          let html = ''; try { html = JSON.parse(raw || '{}').html || ''; } catch { break; }
          for (const m of html.matchAll(/(?:href|data-url)="((?:https:\/\/3dplanet\.am)?\/en\/store\/product\/[^"?]+)"/g))
            prods.add(m[1].startsWith('http') ? m[1] : 'https://3dplanet.am' + m[1]);
          if (prods.size === before) break;
        }
      }
      const out = [...reviewed];
      for (const u of prods) {
        if (reviewedUrls.has(u.replace('www.', '').replace(/\/$/, ''))) continue;
        const id = matchPhone(u); if (!id) continue;
        const html = await get(u); await sleep(DELAY_MS);
        if (!html || !safeUrl(u)) continue;
        const p = ldProduct(html), o = ldOffer(p);
        const title = clean((p && p.name) || '');
        const img = safeUrl(String((Array.isArray(p && p.image) ? p.image[0] : p && p.image) || '')) || null;
        // Each capacity is its own button with its own price and its own variation id, and
        // /variations/<id>/modifiers answers with the colours, their price deltas and - the part
        // that matters - is_active, which is 0 for a colour the shop has sold out of.
        const tiers = readPlanetStorage(html, capOf);
        if (!tiers.length) {
          const price = Math.round(Number((o && o.price) || 0));
          if (!(price >= 5000 && title)) continue;
          const base = { id, price, title, url: u, image: img, storage: storageOf(title) ?? storageOf(u), inStock: true };
          // no storage choice: the colours still come from the one hidden variation's modifiers
          const vid = readPlanetVariation(html);
          const cols = vid ? ((await planetModifiers(vid)).color || []).filter(c => c.active) : [];
          if (vid) await sleep(DELAY_MS);
          if (!cols.length) { out.push(vid ? { ...base, inStock: false } : base); continue; }   // every colour inactive = sold out (audit 2 Dec)
          for (const c of cols) out.push({ ...base, price: price + c.price,
            color: colorOf(c.name, (phoneById[id] || {}).colors) || null, colorRaw: c.name });
          continue;
        }
        for (const t of tiers) {
          if (t.disabled) {
            out.push({ id, url: u, title, storage: t.storage, price: t.price, inStock: false, unavailableStorage: true });
            continue;
          }
          const mod = await planetModifiers(t.varId); await sleep(DELAY_MS);
          const cols = mod.color || [];
          const sims = mod.sim || [];
          // Every real combination is SIM build x colour. A dimension this product does not
          // offer contributes exactly one pass-through option, so the loop still runs once per
          // colour on an Android phone and once per SIM build on a lone-colour iPhone.
          const simOpts = sims.length ? sims : [{ name: null, price: t.price, active: true }];
          const colOpts = cols.length ? cols : [{ name: null, price: 0, active: true }];
          for (const z of planetSizeOptions(mod)) for (const r of planetRamOptions(mod)) for (const s of simOpts) for (const c of colOpts) {
            if (!z.active || !r.active || !s.active || !c.active) continue;
            out.push({
              id, url: u, image: img, storage: t.storage, ram:r.ram, ramFromPage:r.ram!=null,
              // SIM's own value already IS the final price for that build; a colour delta rides
              // on top of it exactly as it would on the plain tier price.
              price: Math.max(sims.length ? s.price : t.price, r.price, z.price) + c.price,
              size: z.size ?? undefined,
              // same rule as magentoChildren: a colour name of 3DPlanet's own that maps to
              // none of the product's colours is left unstated rather than invented
              color: c.name ? (colorOf(c.name, (phoneById[id] || {}).colors) || aliasColour(id, c.name)) : null,
              colorRaw: c.name || undefined, // data/color-aliases.json maps 3DPlanet's generic names (Pixel: Dark Green -> Jade)
              // The SIM build's own label rides in the title too, the way every other shop's
              // does - ibolit's url says "-1sim", redstore's title says "eSim". A later pass
              // re-derives esim from title+url for every shop and would DELETE a value it
              // cannot itself confirm; without the label in the title that pass saw a plain
              // "Apple iPhone 18 Pro" and erased the very field this line sets.
              title: (sims.length ? `${title} (${s.name})` : title) + (r.ram!=null ? ` (${r.ram}GB RAM)` : '') + (z.size ? ` ${z.size}"` : ''),
              esim: sims.length ? simBuild(s.name) : undefined,
              inStock: true
            });
          }
        }
      }
      return out;
    }
  },

  vlv: {
    name: 'VLV', site: 'https://vlv.am', note: 'electronics and home retailer',
    // promo_price while a promotion is running, selling_price otherwise. robots.txt allows this
    // path - the price endpoints it does disallow (/price/ajax, /getHomeActionPrice) are other
    // paths, and are not touched. 0 means "could not tell", and the caller keeps the ld+json.
    async price(vid) { return (await vlvInfo(vid)).price; },
    async run() {
      // Their sitemap lists 13 003 products as /Product/<number> with no name in the URL, so
      // there is nothing to filter on before fetching. The title IS on the page, so the id ->
      // title map is built once into data/vlv-index.json and only the products that matched one
      // of ours are re-read each night. Rebuild it with: node tools/vlv-index.mjs
      const IDX = 'data/vlv-index.json';
      let index = {};
      try { index = JSON.parse(fs.readFileSync(IDX, 'utf8')); } catch { }
      const productUrl = vid => `https://vlv.am/en/Product/${vid}`;
      const indexed = Object.entries(index).filter(([vid, title]) => matchPhone(title + ' ' + productUrl(vid))).map(([vid]) => vid);
      const pinned = [...PINS.keys()].flatMap(url => {
        const match = /^https:\/\/vlv\.am\/en\/Product\/(\d+)$/.exec(url);
        return match && matchPhone(url) ? [match[1]] : [];
      });
      const ids = [...new Set([...indexed, ...pinned])];
      // No index yet: fall back to the handful of products we already know the numbers for, so
      // the shop still reports prices instead of nothing.
      const SEEDS = ['44014', '41419', '39879'];
      const out = [];
      for (const vid of (ids.length ? ids : SEEDS)) {
        const u = productUrl(vid);
        const html = await get(u); await sleep(DELAY_MS);
        // Suppress a missing destination in the offer output, retaining its
        // index entry so the same URL can recover on a later check.
        if (!html && [404, 410].includes(lastStatus()) && index[vid]) {
          out.push({id: matchPhone(index[vid] + ' ' + u), title: index[vid], url: u, price: 0, inStock: false});
        }
        if (!html || !safeUrl(u)) continue;
        const p = ldProduct(html);
        if (!p) continue;
        const o = ldOffer(p);
        const title = clean((p && p.name) || (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '')
          .replace(/^s*Buys+/i, '').replace(/s+in the VLV[^]*$/i, '');
        // Exact URL pins take precedence over the shop's naming.
        const id = matchPhone(title + ' ' + u);
        // The ld+json price is the catalogue figure and is neither always current nor ever the
        // discounted one: the 65" S95F printed 1,111,000 on the page while its ld+json still said
        // 1,587,000 and its own selling_price said 1,325,810. Three numbers, and the one the
        // customer pays is the smallest. So ask the endpoint the page itself asks.
        const live = await vlvInfo(vid); await sleep(DELAY_MS);
        const price = live.price || Math.round(Number((o && o.price) || 0));
        if (!id || !price) continue;
        const reference = Number(phoneById[id]?.priceAmd);
        // A pinned inexpensive product with explicit stock can have a real sub-5000 price.
        const verifiedBudgetProduct = pinnedId(u) === id && reference > 0 && reference < 5000
          && price >= reference * 0.3 && /(?:^|\/)InStock$/i.test(String(o?.availability || ''));
        if (price < 5000 && !verifiedBudgetProduct) continue;
        // the gallery first; the page's own advertised picture only if the gallery is empty
        const img = (live.image && safeUrl(live.image))
          || safeUrl(String((Array.isArray(p.image) ? p.image[0] : p.image) || '')) || null;
        out.push({ id, price, title, url: u, image: img, ...vlvTitleColor(title, (phoneById[id] || {}).colors),
          storage: storageOf(title), ram: ramOf(title),
          inStock: !/OutOfStock|SoldOut/i.test(String((o && o.availability) || '')) });
      }
      return out;
    }
  },

  eldorado: {
    name: 'Eldorado', site: 'https://eldorado.am', note: 'electronics retailer',
    async run() {
      // eldorado.am sits behind a WAF that answers 403 to plain fetch(), robots.txt included.
      // Read through a browser-grade client their robots.txt allows product pages - it disallows
      // only checkout, search and Magento's internal paths, and names no crawler it refuses - so
      // tools/eldorado-fetch.py reads the category listings with scrapling at the 7-second delay
      // their robots asks of Googlebot, and leaves the result here. This adapter only matches and
      // prices it, so a machine without Python simply reports the last fetch instead of nothing.
      let rows = [];
      try { rows = JSON.parse(fs.readFileSync('data/eldorado.json', 'utf8')); } catch { }
      const out = [];
      for (const r of rows) {
        const id = (PINS.has(r.url) ? matchPhone(r.url) : matchPhone(r.title)) || r.id;
        if (!id || !r.price || r.price <= 0 || !safeUrl(r.url) || !/^\d{4}-\d{2}-\d{2}$/.test(r.checked || '')) continue;
        out.push({ id, price: r.price, title: r.title, url: r.url,
          storage: phoneById[id]?.variantUnit === 'mm' ? storageOf(r.title) : (r.storage ?? storageOf(r.title)),
          ram: r.ram ?? ramOf(r.title), color: eldoradoColour(id, r) || undefined, seen: eldoradoCheckedDay(r), checkedAt: r.checkedAt, inStock: r.inStock !== false,
          ...(r.preorder ? { preorder: true } : {}) });
      }
      return out;
    }
  },

  ibolit: {
    name: 'iBolit', site: 'https://ibolit.mobi', note: 'audio and gadget retailer',
    async run() {
      // WooCommerce: the sitemap index names four product sitemaps, and every product page
      // carries a schema.org Product inside an @graph, which crawlLd already reads.
      const idx = await get('https://ibolit.mobi/wp-sitemap.xml'); await sleep(DELAY_MS);
      const maps = [...idx.matchAll(/<loc>([^<]*wp-sitemap-posts-product[^<]*)<\/loc>/g)].map(m => m[1]);
      const urls = [];
      for (const m of maps) {
        const xml = await get(m); await sleep(DELAY_MS);
        urls.push(...[...xml.matchAll(/<loc>(https:\/\/ibolit\.mobi\/product\/[^<]+)<\/loc>/g)].map(a => a[1]));
      }
      // 16 pages a model, not 6: iBolit gives each colour its own page - the JBL Clip 4 has 13,
      // the Charge 5 and Redmi Note 15 Pro 10 - and 6 left those colours out (2026-11-08).
      // WooCommerce's public product list gives every product's own name, 100 a request: 17 catalogue
      // models (Z Fold 8 Ultra, iPhone 18 Pro, iPad Air 11 M4...) have slugs the matcher cannot read.
      const names = {};
      for (let page = 1; page <= 100; page++) {
        const json = await get(`https://ibolit.mobi/wp-json/wc/store/v1/products?per_page=100&page=${page}`); await sleep(DELAY_MS);
        let list = []; try { list = JSON.parse(json || '[]'); } catch { }
        if (!Array.isArray(list) || !list.length) break;
        for (const x of list) if (x.permalink && x.name) names[x.permalink] = clean(x.name);
      }
      return crawlLd(urls, 16, names);
    }
  },

  istyle: {
    // rebranded to Stivo (stivo.am) in Nov 2026; the internal key stays 'istyle' for history and pins
    name: 'Stivo', site: 'https://stivo.am', note: 'Apple and premium audio retailer (formerly iStyle)',
    async run() {
      // robots.txt is "Allow: /" with a published sitemap, so this is an ordinary crawl. The only
      // awkwardness is where the price lives: the page renders it with JavaScript, but the data is
      // already in the HTML as an HTML-escaped JSON payload - "price_override":125000 inside a
      // variants array. Unescape and read it; no browser needed.
      const idx = await get('https://stivo.am/sitemap-en.xml'); await sleep(DELAY_MS);
      const urls = [...idx.matchAll(/<loc>([^<]*\/product\/[^<]+)<\/loc>/g)].map(m => m[1]);
      const out = [];
      for (const raw of urls) {
        // the sitemap prints the product name unencoded, spaces and all
        const name = clean(decodeURIComponent(raw.split('/product/')[1] || '')).replace(/\s+/g, ' ').trim();
        let id = matchPhone(name);
        if (!id) continue;
        // The link is built from the name exactly as the sitemap prints it: istyle's own slug for
        // the 13.6" MacBook Air M5 carries a double space, and the collapsed one answered 404.
        let exact = raw.split('/product/')[1] || '';
        try { exact = decodeURIComponent(exact); } catch { }
        const u = raw.split('/product/')[0] + '/product/' + encodeURIComponent(exact);
        if (!safeUrl(u)) continue;
        const html = await get(u); await sleep(DELAY_MS);
        if (!html) continue;
        // The page also carries the variants of everything it recommends. The first block is
        // this product's - the one whose price the page prints at the top - and every SKU in it
        // is a real offer: capacity and SIM build, each at its own price.
        const vs = istyleVariants(html);
        // The sitemap often omits RAM wording that the current product name includes.
        let pageTitle = name;
        try {
          const encoded = html.match(/data-page="([^"]+)"/)?.[1];
          const decoded = encoded?.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'");
          pageTitle = JSON.parse(decoded).props?.product?.name?.en || name;
        } catch {}

        // The retailer calls its 2025 A16 model 'iPad 10'; it is not the older A14.
        if (/\bipad\b/i.test(pageTitle) && /\ba16\b/i.test(pageTitle)) id = 'apple-ipad-a16';
        if (!vs.length) continue;
        for (const v of vs)
          out.push({ id, price: v.price, title: clean(pageTitle), url: u + v.variant,
            color: v.color ? colorLoose(v.color, (phoneById[id] || {}).colors) || v.color : undefined,
            storage: v.storage ?? storageOf(pageTitle), ram: v.ram ?? ramOf(pageTitle),
            // Missing SIM information is unknown; preserve only the exact variant attribute.
            esim: v.esim, simFromPage: v.simFromPage, inStock: v.inStock });
      }
      return out;
    }
  },

  yerevanmobile: {
    name: 'Yerevan Mobile', site: 'https://www.yerevanmobile.am', note: 'phone retailer',
    async run() {
      // Crawled since 2026-09-20. Their robots.txt is one User-agent: * block with fourteen path
      // rules and nothing about AI at all; product pages are allowed. "Disallow: /*?" rules out
      // pagination, so as with Ucom the breadth has to come from categories rather than pages.
      // Accessories is left out: the catalogue does not carry them.
      // Accessories itself is left out, but these sub-sections hold devices the catalogue carries
      // (earphones, AirTag, Apple keyboard/mouse/Pencil, power banks) - 2026-11-11 coverage check.
      const CATS = ['phones', 'tablets', 'watches', 'computers', 'accessories/earphones', 'accessories/airtag',
        'accessories/keyboards', 'accessories/mouses', 'accessories/pencils', 'accessories/power-bank',
        // Laptops moved out of electronics/computers into their own top-level section around
        // 2026-11-10 (every MacBook and Acer offer stopped updating that day): a leading '/' marks a
        // path that is not under /en/electronics/.
        '/notebooks'];
      const out = [];
      for (const cat of CATS) for await (const html of catPages(`https://www.yerevanmobile.am/en${cat.startsWith('/') ? cat : '/electronics/' + cat}.html`, /https:\/\/www\.yerevanmobile\.am\/en\/[a-z0-9-]+\.html/g)) {
        // Magento product grid. Ucom's index-scanning does not transfer: here the anchor writes
        // href BEFORE class, so reading "the first url in the block" picks up a hover widget
        // rather than the product. Match the anchor itself.
        const A = /<a[^>]*href="(https:\/\/www\.yerevanmobile\.am\/en\/[^"]+\.html)"[^>]*class="[^"]*product-item-link[^"]*"[^>]*>([\s\S]*?)<\/a>/i;
        for (const b of html.split('product-item-info').slice(1)) {
          const a = A.exec(b);
          if (!a) continue;
          const url = a[1];
          const title = clean(a[2].replace(/<[^>]+>/g, ' '));
          const pi = b.indexOf('data-price-amount=' + D);
          const price = pi < 0 ? 0 : Math.round(Number(b.slice(pi + 19, b.indexOf(D, pi + 19))));
          if (!url || !title || !price || price < 5000 || !safeUrl(url)) continue;
          if (/\/electronics\/|\/notebooks(?:\/|\.html)/.test(url)) continue;   // a category, not a product
          const id = matchPhone(title, { price, url }) || matchPhone(url);
          if (!id) continue;
          // The grid gives one price for the whole product. The page behind it is an ordinary
          // Magento configurable and names every SKU it sells: the Apple Watch SE 3 40mm is two
          // colours there and reached us as one row, which is also why its two rows sat on the
          // site at the same price with nothing to tell them apart.
          const page = await get(url); await sleep(DELAY_MS);
          if (!page) continue;
          const cartState = magentoCartState(page);
          if (cartState === false) { out.push({ id, price, title, url, inStock: false }); continue; }
          const kids = magentoChildren(page, (phoneById[id] || {}).colors);
          if (kids.length) {
            for (const k of kids)
              out.push({ id, price: k.price, title, url,
                storage: k.storage ?? storageOf(title) ?? storageOf(url),
                ram: k.ram ?? ramOf(title), color: k.color, colorRaw: k.colorRaw, esim: k.esim, simFromPage: k.simFromPage,
                inStock: k.inStock !== false });
            continue;
          }
          // This exact factory Matte Glass edition is sold only as 8/256 GB.
          // Xiaomi's reviewed SKU: https://www.mi.com/de/support/terms/spring-sale-2026/
          const matteGlass = id === 'xiaomi-redmi-pad-2-pro'
            && new URL(url).pathname === '/en/xiaomi-redmi-pad-2-pro-matte-glass-version.html'
            && /^Xiaomi Redmi Pad 2 Pro Matte Glass Version$/i.test(title);
          const ymCol = ymSpecColour(page);
          if (cartState === true) out.push({ id, price, title, url,
            storage: matteGlass ? 256 : storageOf(title) ?? storageOf(url),
            ram: matteGlass ? 8 : ramOf(title), ramFromPage: matteGlass || undefined, inStock: true,
            ...(ymCol ? { color: colorOf(ymCol, (phoneById[id] || {}).colors) || aliasColour(id, ymCol), colorRaw: ymCol } : {}) });
        }
      }
      // The grids are first pages only (no ?p=), so most products never showed up in them and
      // were typed in by hand or read by clicking every swatch in a browser. Every product page
      // already carries all its builds as Magento jsonConfig, so each page we know of from
      // data/listings.csv is read directly - one request per page, every colour x capacity x SIM
      // with its own price (owner, 2026-10-02: "find the data feed behind the picker").
      const seenUrl = new Set(out.map(o => o.url));
      const known = new Set();
      try {
        for (const f of parseCsv(fs.readFileSync('data/listings.csv', 'utf8'))) {
          if (f[0] === 'yerevanmobile' && /^https:\/\/www\.yerevanmobile\.am\/en\/[^?]+\.html$/.test(f[4] || '')) known.add(f[4]);
        }
      } catch {}
      for (const url of known) {
        if (seenUrl.has(url)) continue;
        const page = await get(url); await sleep(DELAY_MS);
        if (!page) continue;
        const title = clean(((page.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '').replace(/<[^>]+>/g, ' '));
        const id = matchPhone(title, { url }) || matchPhone(url);
        if (!id) continue;
        const cartState = magentoCartState(page);
        if (cartState === false) { out.push({ id, title, url, price: 0, inStock: false }); continue; }
        const kids = magentoChildren(page, (phoneById[id] || {}).colors);
        for (const k of kids)
          out.push({ id, price: k.price, title, url,
            storage: k.storage ?? storageOf(title) ?? storageOf(url),
            ram: k.ram ?? ramOf(title), color: k.color, colorRaw: k.colorRaw, esim: k.esim, simFromPage: k.simFromPage,
            inStock: k.inStock !== false });
      }
      return out;
    }
  },

  // Viva (shop.viva.am) gave the owner permission on 2026-10-03; its robots.txt is "Allow: /". Its
  // firewall answers 503 to the BetterBot name and to anything quick, so it is read under the
  // same honest name tools/confirm-hand.mjs uses, 4 s apart. The sitemap robots.txt points at is
  // gone (404), so the device sections are walked page by page (Bitrix ?PAGEN_1=, 12 to a page).
  // A card names the build and colour and carries the price; a Buy button means in stock.
  viva: {
    name: 'Viva', site: 'https://shop.viva.am', note: 'mobile operator shop',
    async run() {
      const UA_VIVA = 'Better.am price check (+https://better.am/)';
      const CATS = ['smartphones', 'tablets', 'notebook', 'routers', 'smart-things', 'accessories/watches',
        'accessories/-/headphones', 'accessories/-/wireless_headphones', 'accessories/-/wireless-acoustics'];
      const out = [], seen = new Set();
      for (const cat of CATS) {
        for (let pg = 1; pg <= 60; pg++) {
          const html = await get(`https://shop.viva.am/en/catalog/${cat}${pg > 1 ? '?PAGEN_1=' + pg : ''}`, 2, UA_VIVA);
          await sleep(4000);
          const cards = html ? html.split('class="new-card-item"').slice(1) : [];
          let fresh = 0;
          for (const c of cards) {
            const head = c.slice(0, 5000);
            const title = clean((head.match(/aria-label="([^"]+)"/) || [])[1] || '');
            const href = (head.match(/href="(\/en\/product\/[^"]+)"/) || [])[1];
            const price = +((head.match(/nc-price-row">\s*<span data-val="([\d\s ]+)/) || [])[1] || '').replace(/\D/g, '');
            if (!title || !href || !price) continue;
            const url = 'https://shop.viva.am' + href;
            if (seen.has(url)) continue;
            seen.add(url); fresh++;
            const id = matchPhone(title, { price, url }) || matchPhone(url);
            if (!id) continue;
            // A card with a pre-order button instead of the basket (iPhone 18 Pro 1TB/2TB, Nov 2026)
            // is on sale today: kept and tagged (owner, 2026-11-12).
            const basket = /addToBasket/.test(head), pre = !basket && /pre_order/i.test(head);
            out.push({ id, price, title, url, storage: storageOf(title) ?? storageOf(url), ram: ramOf(title),
              inStock: basket || pre, ...(pre ? { preorder: true } : {}) });
          }
          // past the last page Bitrix serves the last one again: nothing new means done
          if (!fresh) break;
        }
      }
      // Reviewed newer-template URLs need their primary buy control read directly.
      // Listing cards and an enabled pre-order button do not prove immediate stock.
      const {vivaProductPage} = await import('./tools/viva-data.mjs');
      let reviewed = [];
      try { reviewed = JSON.parse(fs.readFileSync('data/viva-reviewed-pages.json', 'utf8')); }
      catch (e) { if (e.code !== 'ENOENT') throw e; }
      const pageKey = u => String(u).replace(/\/$/, '').replace(/^(https?:\/\/[^/]+)\/(?:en|am|ru)\//i, '$1/');
      for (const config of reviewed) {
        const u = new URL(config.url);
        if (u.hostname !== 'shop.viva.am' || !u.pathname.startsWith('/product/') || !phoneById[config.id]) continue;
        const html = await get(config.url, 2, UA_VIVA); await sleep(4000);
        const row = vivaProductPage(html);
        if (!row || row.inStock == null || clean(row.title) !== config.expectedTitle) {
          console.warn('Viva reviewed SKU unresolved:', config.url); continue;
        }
        for (let i = out.length - 1; i >= 0; i--) if (pageKey(out[i].url) === pageKey(config.url)) out.splice(i, 1);
        const {expectedTitle, ...dimensions} = config;
        out.push({...dimensions, ...row, title:clean(row.title), detailVerified:true});
      }
      return out;
    }
  },

  // Notebook Centre has no adapter, and not for want of permission: their robots.txt allows
  // product pages and names six AI crawlers it refuses, none of them this one. The site simply
  // cannot be read. Every product page is a client-rendered shell - 2,345 characters of body
  // text, and neither the product's name nor its SKU appears in the server HTML, only the slug
  // already in the url. The data arrives from /get-products, which their robots.txt disallows.
  //
  // So their 216 rows stay hand-recorded. Reading them would mean either running their JavaScript
  // or fetching the endpoint they asked crawlers not to touch.
  notebookcentre: { name: 'Notebook Centre', site: 'https://notebookcentre.am', note: 'electronics retailer' },

  zigzag: {
    name: 'Zigzag', site: 'https://www.zigzag.am', note: 'electronics retailer',
    async run() {
      // zigzag.am sits behind a WAF that answers 403 to plain fetch(). Their robots.txt allows
      // product pages - it disallows checkout, Magento's internals and every URL with a query
      // string - and names no crawler it refuses, so tools/zigzag-fetch.py reads them with
      // scrapling and leaves the result here. This adapter only matches and prices it, so a
      // machine without Python reports the last fetch instead of nothing.
      //
      // The query-string ban is why that fetcher walks known product urls rather than their
      // catalogue: pagination is ?p=2 and search is ?q=, and both are off limits.
      let rows = [];
      try { rows = JSON.parse(fs.readFileSync('data/zigzag.json', 'utf8')); } catch { }
      // Zigzag titles JBL and Harman Kardon by SKU code - "JBL CHARGE6BLK/T", "Harman Kardon
      // HKCITAONEMK3GRY" - which names no model the matcher can see, so 83 listings of products
      // the catalogue already carries went unpriced (2026-10-10). Read the code as model + colour.
      const SKU = [['BOOMBOX4', 'Boombox 4'], ['CHARGE6', 'Charge 6'], ['CHARGE5', 'Charge 5'], ['FLIP7', 'Flip 7'],
        ['CLIP5', 'Clip 5'], ['GO5', 'Go 5'], ['GO4', 'Go 4'], ['XTREME4', 'Xtreme 4'], ['PB130', 'PartyBox 130'],
        ['AUTH500', 'Authentics 500'], ['AUTH300', 'Authentics 300'], ['AUTH200', 'Authentics 200'],
        ['TBEAM2', 'Tune Beam 2'], ['TOM3AVI', 'Tour One M3'], ['TOURPRO2', 'Tour Pro 2'], ['T780NC', 'Tune 780NC'],
        ['T770NC', 'Tune 770NC'], ['T730BT', 'Tune 730BT'], ['T680NC', 'Tune 680NC'], ['T530BT', 'Tune 530BT'],
        ['T530C', 'Tune 530C'], ['T530', 'Tune 530'], ['T520C', 'Tune 520C'], ['T500', 'Tune 500'],
        ['ENDURPEAK3', 'Endurance Peak 3'], ['LIVEFLEX3', 'Live Flex 3'], ['Q350WL', 'Quantum 350 Wireless'],
        ['QTUM100M2', 'Quantum 100 M2'], ['QUANTUM100', 'Quantum 100'], ['SNDGEARSNS', 'Soundgear Sense'],
        ['HKCITAONEMK3', 'Citation One MK3'], ['CITATION200', 'Citation 200'], ['HKAURAS5', 'Aura Studio 5'],
        ['HKCITASURR', 'Citation Surround'], ['HKCITATIONSUB', 'Citation Sub'], ['HKGOPLAY3', 'Go + Play 3']];
      const HUE = [['SQUAD', 'Black Camo'], ['BLK', 'Black'], ['BLU', 'Blue'], ['PUR', 'Purple'], ['WHT', 'White'],
        ['WT', 'White'], ['PINK', 'Pink'], ['PIK', 'Pink'], ['RED', 'Red'], ['BEG', 'Beige'], ['LAV', 'Lavender'],
        ['CYN', 'Cyan'], ['GRY', 'Grey']];
      const fromSku = title => {
        const m = /^(JBL|Harman Kardon)\s+([A-Z0-9/]+)$/.exec(title.replace(/#+/g, ' ').replace(/\s+/g, ' ').trim());
        if (!m) return { title };
        const code = m[2].split('/')[0], hit = SKU.find(([k]) => code.startsWith(k));
        if (!hit) return { title };
        const rest = code.slice(hit[0].length), hue = HUE.find(([k]) => rest.startsWith(k));
        return { title: `${m[1]} ${hit[1]}`, colorRaw: hue && hue[1] };
      };
      const out = [];
      for (const r0 of rows) {
        const sk = fromSku(r0.title || ''), r = { ...r0, title: sk.title };
        const id = matchPhone(r.title) || matchPhone(r.url);
        if (!id || !r.price || r.price < 5000 || !safeUrl(r.url) || !/^\d{4}-\d{2}-\d{2}$/.test(r.checked || '')) continue;
        out.push({ id, price: r.price, title: r.title, url: r.url,
          storage: storageOf(r.title) ?? storageOf(r.url), ram: ramOf(r.title), seen: r.checked, checkedAt: r.checkedAt,
          ...(sk.colorRaw ? { colorRaw: sk.colorRaw } : {}),
          inStock: r.inStock === true });
      }
      return out;
    }
  }
};

// A shop whose hosting account is suspended (AppZone, 2026-11-08: every page redirected to
// name.am's "Account Suspended") is not a shop having a bad night. Keeping its last offers
// listed sends every click to that page, so a closed shop's offers are dropped. Only the host's
// own suspension or expiry page counts; any other failure keeps the previous offers as before.
async function shopSuspended(key) {
  const site = SHOPS[key]?.site;
  if (!site) return false;
  try {
    const r = await fetch(site, { redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': UA } });
    const head = (await r.text()).slice(0, 4000);
    return /suspendedpage\.cgi/i.test(r.url) || /<title>[^<]*(?:account suspended|domain (?:has )?expired)[^<]*<\/title>/i.test(head);
  } catch { return false; }
}

/* ---------- run ---------- */
// One shop or several: a whole run takes hours and the shops that matter for one question are
// usually two or three of them.
const picked = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--skip' && all[i - 1] !== '--probe');
// --handonly fetches nothing and only re-runs the merge below over data/listings.csv. An export
// arrives as a spreadsheet of prices with no urls in it, and crawling seventeen shops to publish
// numbers somebody has already read off the shelf is an hour of network for no new fact.
// --skip a,b leaves those shops out (tools/refresh.mjs reads the cache-fed shops in a second pass).
const skipped = process.argv.includes('--skip') ? process.argv[process.argv.indexOf('--skip') + 1].split(',') : [];
const names = process.argv.includes('--handonly') ? []
  : Object.keys(SHOPS).filter(k => (picked.length ? picked.includes(k) : !SHOPS[k].disabled && SHOPS[k].run) && !skipped.includes(k));
// no run(): a shop whose rows come from elsewhere (notebookcentre: tools/nbc-import.mjs)
const unknown = picked.filter(k => !SHOPS[k]);
if (unknown.length) { console.error('no such shop: ' + unknown.join(', ')); process.exit(1); }

// Running one shop must not throw away the others. Start from what is already on disk and
// replace only the shops this run actually covers.
// Older snapshots sometimes omit each row's id and rely on the containing key.
// Restore that identity before adapter failure/collapse paths flatten the buckets.
function restoreOfferIdentity(buckets, products, match) {
  const known=new Set(products.map(p=>p.id)), result={};
  for (const [bucket,rows] of Object.entries(buckets||{})) for (const row of rows) {
    const id=known.has(bucket)?bucket:match(`${row.title||''} ${row.url||''}`);
    if (known.has(id)) (result[id]||=[]).push({...row,id});
  }
  return result;
}

const TODAY = new Date().toLocaleDateString('en-CA', {timeZone: 'Asia/Yerevan'});   // Yerevan day, not UTC: a read at 00:00-04:00 was stamped yesterday (6 Dec)
const PRICES_FILE = 'data/prices.json';
let prev = { shops: {}, offers: {} };
if (fs.existsSync(PRICES_FILE)) {
  try { prev = JSON.parse(fs.readFileSync(PRICES_FILE, 'utf8')); } catch { }
}
prev.offers = restoreOfferIdentity(prev.offers, phones, matchPhone);
for (const [k, s] of Object.entries(SHOPS)) if (s.disabled && !names.includes(k)) console.log(`[${s.name}] skipped — ${s.disabled}`);
const offers = {};
const rehomed = [];
for (const [id, list] of Object.entries(prev.offers || {})) {
  // Hand rows are rebuilt from data/listings.csv further down, so the previous run's copies are
  // dropped here. Inheriting them made the csv write-only: a row whose url was corrected still
  // lost to the stale copy sitting in the base, because dedupe keys on shop+storage+build and
  // the old one got there first. 23 dead links and 38 category urls survived several edits that
  // way.
  // ...and re-derived, not just copied. enrich() only ever FILLS a null - it cannot overwrite
  // what a shop said - so running it again is idempotent except where a rule has got better
  // since, which is the whole point: teaching capacitiesOf that "12/512GB" names a RAM gave 362
  // offers across twelve shops a memory figure they had been missing, and without this they
  // would each have waited for their own shop's next crawl to get it.
  const keep = list.filter(o => !names.includes(o.shop) && !o.seeded).map(o => {
    // ...and WITHOUT the SIM build it was written with. That field is an output of the post-pass
    // at the bottom of this file, which re-decides it from title, url, SIMPINS and NANO_ONLY on
    // every run - so carrying it forward feeds a conclusion back in as evidence. The hand-row
    // merge compares it before that post-pass runs, so a carried offer was being judged on last
    // night's answer while a freshly crawled one was judged on the raw reading, and the two
    // disagreed: REDstore's 519,000 Silver and 579,000 Dual iPhone 17 Pros were dropped as
    // duplicates of an eSIM row that only looked like a tray row because last night said so.
    // ...unless the adapter read it off the shop's own variant data, which is a fact the page
    // stated rather than a conclusion drawn from a title, and is not re-derivable from one:
    // pixel gives all eight builds of a phone the same title.
    const { esim, ...rest } = o;
    // A previously unknown/quarantined finish needs merchant evidence, not a palette guess.
    return enrich(o.simFromPage ? o : rest);
  });
  // An offer we are not re-fetching keeps the date it already had. One that predates the field
  // gets the date of the file it came out of, which is when it was last confirmed present -
  // borrowing today's would be the same false claim the field exists to remove.
  for (const o of keep) if (!o.seen) o.seen = (prev.generated || '').slice(0, 10) || TODAY;
  // A pin written after the crawl decides now, not at that shop's next crawl (iBolit refuses us
  // since 2026-09-21, so that may never come): a carried offer whose url links.csv files under
  // another product moves there, and one filed under "-" goes. The Zenbook 14 UX3405CA carried
  // UM3402YA/UM3406HA/UX3405MA prices, and the MacBook Pro 14 M5 Max a 16-inch one, this way.
  for (let i = keep.length - 1; i >= 0; i--) {
    const pin = pinnedId(keep[i].url);
    if (pin === undefined || pin === id) continue;
    const [o] = keep.splice(i, 1);
    if (pin !== '-') rehomed.push({ ...o, id: pin });
  }
  // The product this offer was matched to has since been merged away or removed - three listings
  // of the same iPad 9 folded into one, say. A carried offer keeps the id it was given at crawl
  // time, so it would sit under an id nothing reads until its shop is crawled again, and a shop
  // that has started refusing us (iBolit, from 2026-09-21) may not offer that chance. Match it
  // again on its own words; one that no longer names anything carried goes, as it would on a
  // fresh crawl. Collected and applied after the loop: assigning offers[nid] here would be
  // overwritten when the loop reaches nid itself.
  if (!phoneById[id]) {
    for (const o of keep) {
      const nid = matchPhone((o.title || '') + ' ' + (o.url || ''));
      if (nid && phoneById[nid]) rehomed.push({ ...o, id: nid });
    }
    continue;
  }
  if (keep.length) offers[id] = keep;
}
for (const o of rehomed) (offers[o.id] ||= []).push(o);
if (rehomed.length) console.log(`${rehomed.length} carried offer(s) re-matched after their product was merged or removed`);
const report = [];
import {modelEsimOnly} from './tools/sim-hardware.mjs';
// Parser-only audit tools stop at this marker; runtime helpers belong after it.
import { purchasableOffer, magentoCartState, unavailableSourceKeys, unavailableStorageKeys, storageStockKey, checkpointShopRows, istoreCartState, istorePreorder, istoreCachedRows } from './tools/cache-availability.mjs';
import {resumablePartial} from './tools/refresh-recovery.mjs';
import { caseSize } from './tools/spec-values.mjs';


// A whole run's work used to live only in memory until the very end, so anything that stopped
// the process - and on this machine that means the OS reclaiming memory - threw away every shop
// already crawled. One run died 77 minutes in, during the twelfth of eighteen shops, and the
// eleven behind it went with it.
//
// Each shop's offers are now written out as it finishes. A run started again the same day reads
// them back and skips those shops, so a death costs the shop it happened in rather than the day.
// --fresh ignores the file and crawls everything, which is what the nightly job wants.
const PARTIAL = '.scrape-partial.json';
const fresh = process.argv.includes('--fresh');
let done = { date: '', shops: {} };
if (!fresh && fs.existsSync(PARTIAL)) {
  try {
    const d = JSON.parse(fs.readFileSync(PARTIAL, 'utf8'));
    if (resumablePartial(d, TODAY, process.argv.includes('--resume-checkpoint'))) {
      done = d;
      const have = Object.keys(done.shops).filter(k => names.includes(k));
      if (have.length) console.log(`resuming: ${have.length} shop(s) already read today (${have.join(', ')}) - --fresh to ignore`);
    }
  } catch { }
}

// node scrape.mjs --match < titles.txt : print the catalogue id each shop title matches (coverage checks).
if (process.argv.includes('--match')) {
  const fs = await import('node:fs');
  for (const t of fs.readFileSync(0, 'utf8').split('\n').filter(Boolean)) console.log(`${matchPhone(t) || '-'}\t${t}`);
  process.exit(0);
}
// node scrape.mjs --probe <shop> : run one shop's reader, print what it found, write nothing.
if (process.argv.includes('--probe')) {
  const key = process.argv[process.argv.indexOf('--probe') + 1];
  // A shop without run() is filled from elsewhere (notebookcentre: tools/nbc-import.mjs); say so instead of crashing
  if (!SHOPS[key]?.run) { console.log(`${key}: no reader here${SHOPS[key] ? ' - its rows come from an import (see the no run() note in SHOPS)' : ' - unknown shop'}`); process.exit(SHOPS[key] ? 0 : 1); }
  const got = await LANE.run({ shop: key, status: 0 }, () => SHOPS[key].run());
  console.log(`\n${key}: ${got.length} offers, ${new Set(got.map(o => o.id)).size} models`);
  for (const o of got.slice(0, process.argv.includes("--all") ? 1e6 : 40)) console.log(`  ${o.id} | ${o.price} | ${o.storage ?? ''} | ${o.inStock} | ${o.url}` + (process.argv.includes('--titles') ? ` | ${o.title ?? ''}` : ''));
  process.exit(0);
}
const sourceUnavailable = new Set(), handUnavailable = new Set();   // hand sold-out rows never beat an offer the crawl saw in stock today (audit 2 Dec)
const sourceStorageUnavailable = new Set();
function recordUnavailable(shop, rows) {
  for (const key of unavailableSourceKeys(shop, rows)) sourceUnavailable.add(key);
  for (const key of unavailableStorageKeys(shop, rows)) sourceStorageUnavailable.add(key);
}
const hiddenHandUrls = new Set();
// Fetch first, several shops at once (owner, 2026-10-16: the nightly run hit GitHub's 6-hour cap).
// Each shop is still asked one page at a time at its own pace - only different shops overlap.
// The results are then processed below in the usual order, so the output does not change.
const LANES = Math.max(1, +process.env.SCRAPE_LANES || 1);
const fetched = new Map();
{
  const queue = names.filter(k => !done.shops[k]);
  await Promise.all(Array.from({ length: Math.min(LANES, queue.length) }, async () => {
    while (queue.length) {
      const key = queue.shift(), t0 = Date.now();
      try { fetched.set(key, { got: await LANE.run({ shop: key, status: 0 }, () => SHOPS[key].run()) }); }
      catch (e) { fetched.set(key, { error: e }); }
      if (LANES > 1) console.log(`  [${SHOPS[key].name}] fetched in ${((Date.now() - t0) / 60000).toFixed(1)} min`);
    }
  }));
}
for (const key of names) {
  const s = SHOPS[key];
  CURSHOP_SEQ = key;
  // Already read today, in a run that did not finish. Take it rather than ask the shop again.
  if (done.shops[key]) {
    recordUnavailable(key, done.shops[key]);
    for (const o of done.shops[key]) (offers[o.id] ||= []).push(o);
    const models = new Set(done.shops[key].map(o => o.id));
    console.log(`[${s.name}] ${done.shops[key].length} offers across ${models.size} models (already read today)`);
    report.push({ shop: key, offers: done.shops[key].length, models: models.size });
    continue;
  }
  process.stdout.write(`[${s.name}] `);
  let got = [], threw = false;
  const f = fetched.get(key) || {};
  if (f.error) { threw = true; console.warn('adapter failed:', f.error.message); } else got = f.got || [];
  // A shop that blocks us (403) reads as an empty list, not an error: Pixel went from 737 offers to
  // none on 2026-11-11. Nothing at all from a shop that had plenty last night is a failed read.
  const hadBefore = Object.values(prev.offers || {}).flat().filter(o => o.shop === key).length;
  if (!threw && got.length === 0 && hadBefore >= 20) { threw = true; console.warn(`read nothing (had ${hadBefore} last run) - treated as a failed read`); }
  if (threw && await shopSuspended(key)) {
    console.log('the shop\'s site is suspended - its offers are dropped until it returns');
    report.push({ shop: key, offers: 0, models: 0, suspended: true });
    continue;
  }
  if (threw) {
    // keep what this shop had last night rather than dropping every one of its prices
    const kept = Object.values(prev.offers || {}).flat().filter(o => o.shop === key);
    for (const o of kept) (offers[o.id] ||= []).push(o);
    console.log(`kept ${kept.length} offer(s) from the previous run`);
    report.push({ shop: key, offers: kept.length, models: new Set(kept.map(o => o.id)).size, stale: true });
    continue;
  }
  recordUnavailable(key, got);
  // keep the cheapest offer per (phone, storage)
  const best = new Map();
  // Two different reasons, counted apart. A sold-out listing is perfectly plausible; calling it
  // implausible in the log made a third of AllSell's catalogue look like a parsing fault.
  let soldOut = 0, tooCheap = 0;
  for (const raw of got) {
    if (raw.specConflict?.length) continue; // Evidence stays in the checkpoint, not in public offers.
    const o = enrich(raw);
    // A price on a sold-out page is not an offer anyone can take, so it has no business on a
    // price-comparison site. Only an explicit false counts - adapters that cannot read stock
    // leave it undefined, and dropping those would empty the catalogue.
    if (o.inStock === false) { soldOut++; continue; }
    // Catches accessories that do not use any of the words above: nothing legitimately sells
    // at under a third of the model's own reference price.
    const ref = (phoneById[o.id] || {}).priceAmd;
    if (ref && o.price < ref * 0.3) { tooCheap++; continue; }
    // A Nano-SIM build is a genuinely more expensive product, not a worse price on the same
    // one - and it was losing every time. The key that decides "same offer, keep the cheaper"
    // did not include the SIM build, so a shop's own Nano-SIM row was always more expensive
    // than its own eSIM row for the same phone/storage/colour and got silently thrown away
    // here, before esim/tray labelling or the pairing logic below ever saw it. Three states,
    // not two, in the key as much as in the field: true, false and unstated must each survive.
    const k = offerKey(o);
    if (!best.has(k) || o.price < best.get(k).price) best.set(k, o);
  }
  // An adapter returning nothing is not the same as a shop having nothing in stock. A WAF page,
  // a changed layout or a redirect all parse to zero offers WITHOUT throwing, and since this run
  // has already dropped the shop's previous rows, that silently deletes every price it had. It
  // is how the nightly job published 1165 offers over 11 shops on the same day a local run found
  // 1482 over 13. Yesterday's price is stale; no price at all is worse.
  // Crawled rows only, on both sides. This counted the shop's HAND rows too, so a shop the
  // catalogue carries mostly by hand always looked like it had collapsed: Yerevan Mobile has
  // found 7 or 8 offers by crawl for as long as there are records, and its 103 seeded rows made
  // that read as "COLLAPSED from 104" every single night. Comparing a crawl against a crawl is
  // the only comparison that means anything, and it is what makes a real collapse visible.
  const had = Object.values(prev.offers || {}).flat().filter(o => o.shop === key && !o.seeded);
  if (!best.size && had.length && await shopSuspended(key)) {
    console.log(`parsed 0 - the shop's site is suspended: dropped its ${had.length} previous offer(s)`);
    report.push({ shop: key, offers: 0, models: 0, suspended: true });
    continue;
  }
  if (!best.size && had.length) {
    for (const o of had) (offers[o.id] ||= []).push(o);
    console.log(`parsed 0 - kept ${had.length} offer(s) from the previous run`);
    report.push({ shop: key, offers: had.length, models: new Set(had.map(o => o.id)).size, stale: true });
    continue;
  }
  // Read from the shop's own page just now, so it is dated. An offer carried over from a shop
// that failed keeps whatever date it already had, which is the point of having one.
const rows = [...best.values()].map(o => ({ ...o, shop: key, seen: o.seen ?? TODAY, checkedAt: o.checkedAt ?? (!o.seen ? FETCH_CHECKED.get(o.url) : undefined), size: ['appzone','likemobile','miarmenia'].includes(key) ? o.size ?? screenOf(o.title, o.id) : screenOf(o.title, o.id) }));
  for (const o of rows) (offers[o.id] ||= []).push(o);
  // AppZone reads every reviewed parent page and its complete variant inventory.
  // Failed pages throw and retain the previous shop; a successful read must not
  // revive a sold-out child variant just because its sibling remains available.
  const kept = ['appzone','likemobile','miarmenia'].includes(key) ? [] : keepThroughCollapse(had, best);
  for (const o of kept) (offers[o.id] ||= []).push(o);
  if (kept.length) console.log(`    read ${best.size} of the ${had.length} it had last time - the shop, not the stock: kept ${kept.length} previous offer(s) with their old dates`);
  // Written now, not at the end: this shop is read and should stay read even if the run dies in
  // the next one. Small enough that the cost is nothing beside the hour it saves.
  done.date = TODAY; done.savedAt = new Date().toISOString(); done.shops[key] = checkpointShopRows(key, rows, kept, got);
  try { fs.writeFileSync(PARTIAL, JSON.stringify(done)); } catch { }
  const models = new Set([...best.values()].map(o => o.id));
  const collapse = had.length >= 20 && best.size < had.length * 0.25 ? `  <- COLLAPSED from ${had.length}` : '';
  const why = [soldOut && `${soldOut} sold out`, tooCheap && `${tooCheap} too cheap to be the product`].filter(Boolean);
  console.log(`${best.size} offers across ${models.size} of ${phones.length} models` + (why.length ? ` (${why.join(', ')})` : '') + collapse);
  report.push({ shop: key, offers: best.size, models: models.size });
}

// Hand-collected listings. A category crawl only sees what the shop chose to put on the pages it
// walks, so Eldorado's own laptop and audio aisles never reached data/eldorado.json, and zigzag
// refuses non-browser clients outright. Rows recorded by hand in data/listings.csv fill exactly
// those gaps. They are a floor, never an override: a row is added only when the live scrape found
// nothing for that shop, product and capacity, so a real price always wins.
// robots.txt governs what this crawler may FETCH, not what a price is: rows for the shops that
// disallow us (yerevanmobile, list.am, notebookcentre) are recorded by hand and carried here.
let seeded = 0;
try {
  const raw = parseCsv(fs.readFileSync('data/listings.csv', 'utf8')).slice(1)
    // A seventh column, and the rows written before it existed simply leave it empty. Ucom prices
    // the Galaxy A17 at 65,900 with 4 GB of memory and 73,900 with 6, both at 128 GB and in the
    // same three colours - two real configurations that nothing in six columns could tell apart.
    // A ninth column, seen: the day somebody opened that shop's own product page and read this
    // price off it. Without it every hand row printed "not checked" forever, including the ones
    // just confirmed - the crawl is the only thing that ever dated an offer, and these are the
    // rows no crawl can reach. Blank still means unverified, which is the honest default.
    .map(fields => { const [shop, title, cap, color, url, price, ram, check, seen, inStock] = fields; return { shop, title, cap, color, url, price, ram, check, seen, inStock }; });
  const {verifiedHandUnavailableKeys, refreshCarriedHandOffer} = await import('./tools/cache-availability.mjs');
  for (const key of verifiedHandUnavailableKeys(raw, TODAY)) { sourceUnavailable.add(key); handUnavailable.add(key); }
  // hand rows are not a crawl: their misses go to data/hand-unmatched.txt, not under whichever
  // shop the crawl read last (that filed Zigzag's titles under Vega, iSpace, Telecom...)
  for (const row of raw) {
    if (row.inStock === 'link-hidden' && row.url) hiddenHandUrls.add(row.shop + '|' + row.url);
  }
  CURSHOP_SEQ = null;
  const shared = new Map(), dropped = [];
  for (const r of raw) if (r.url) shared.set(r.url, (shared.get(r.url) || 0) + 1);
  // a shop found suspended this run sells nothing, hand rows included
  const suspended = new Set(report.filter(r => r.suspended).map(r => r.shop));
  const rows = raw.filter(r => r.inStock !== 'link-hidden' && !suspended.has(r.shop))
    // A hand row's url is read ONLY when somebody pinned it AND no other row names that same
    // url. Pixel's DJI mic kits say "Charging case" in their titles, the accessory filter threw
    // all four out, and the pin written to overrule that was keyed by url and so was never
    // consulted. But a third of these rows carry the url of the LISTING they were read off -
    // .../electronics/tablets.html, ...&page=3 - and 128 Yerevan Mobile rows share one of them.
    // The count comes from this file, which is the only place that knows: prices.json cannot
    // say, because by the time it is written the rows in question have already been thrown away.
    .map(r => ({ ...r, id: (PINS.has(r.url) && shared.get(r.url) === 1) ? matchPhone(r.url)
                           : matchPhone(r.title),
                 storage: r.cap ? +r.cap : null, ram: r.ram ? +r.ram : ramOf(r.title),
                 esim: simBuild(`${r.title} ${r.url}`) }))
    .filter(r => Number.isFinite(+r.price) && +r.price > 0)
    .filter(r => r.id || (dropped.push(`${r.shop}: ${r.title}`) && false))
    .flatMap(expandHandColours);
  // A row that names no product used to vanish without a word - two Bose headphones lost every
  // offer that way (2026-10-03). Say how many, and keep the list where somebody can read it.
  if (dropped.length) {
    console.log(`  ${dropped.length} hand row(s) match no product - data/hand-unmatched.txt`);
    fs.writeFileSync('data/hand-unmatched.txt', dropped.join('\n') + '\n');
  }

  // pixel.am serves one product page under both /am/ and /en/. The crawl reads the Armenian
  // path and a hand row was written against the English one, so comparing the two literally
  // meant pass 1 never recognised the row it was meant to tag and pass 2 added a second copy
  // beside it - the same shop, the same price, the same colour, twice on the offers page. Only
  // a leading two-letter segment is dropped, which is a locale everywhere it appears here.
  const canonUrl = u => String(u || '').replace(/\/+$/, '')
    .replace(/^(https?:\/\/[^/]+)\/[a-z]{2}(\/)/i, '$1$2');

  // Pass 1 - TAG, not add. A crawler can only read the axes the page exposes, and 3DPlanet's
  // page shows no SIM option at all: its four prices are the eSIM build, which nothing on the
  // page says. A hand row carrying that shop's own price for a row we already have is telling us
  // which build it is, so it lends the row its title and the eSIM post-pass below re-reads it.
  let tagged = 0;
  for (const r of rows) {
    // url as well as price: a hand row names one page, and matching on shop+storage+price alone
    // tagged whichever row happened to share that price - two redstore rows at the same price got
    // opposite flags, the dedupe below then kept whichever came first, and the build alternated.
    const hit = (offers[r.id] || []).find(o => o.shop === r.shop && canonUrl(o.url) === canonUrl(r.url)
      && (o.storage ?? null) === r.storage && o.price === +r.price);
    if (hit && !!hit.esim !== !!r.esim) { hit.title = r.title; hit.esim = r.esim; tagged++; }
  }

  // Pass 2 - ADD the builds still missing. Split from pass 1 so a file that happens to list the
  // tray row before the eSIM row cannot change the outcome.
  for (const r of rows) {
    const list = offers[r.id] ||= [];
    // A retained crawl miss is older evidence than today's exact single-page hand read.
    if (shared.get(r.url) === 1) for (const offer of list) refreshCarriedHandOffer(offer, r, TODAY);
    // This adapter reads every configuration on a successfully fetched iStyle page.
    // Older hand rows for that page cannot supply another SKU or override today's prices.
    if (r.shop === 'istyle' && list.some(o => o.shop === 'istyle' && !o.seeded
        && istyleProductPage(o.url) === istyleProductPage(r.url))) continue;
    // The same single-product page read by today's crawl supersedes an older hand reading of it.
    // Vega re-reads every listings.csv url nightly, and the hand row's 12 Nov price (Karcher RCV 5
    // at 111,800) stayed on the site beside the shop's 149,900 as the "cheapest" (2026-11-13).
    if (shared.get(r.url) === 1 && list.some(o => o.shop === r.shop && !o.seeded
        && canonUrl(o.url) === canonUrl(r.url))) continue;

    // Colour belongs in this key as much as SIM build does: AirPods Max has no storage variant
    // at all, so every one of its colours shared the same (shop, storage, esim) key, and only
    // the first hand row ever written for a given shop could exist - iBolit's Red, Silver and
    // Sky Blue were silently dropped in favour of whichever colour got crawled or seeded first.
    // Colour alone still was not enough: iBolit's "Red" and "Silver" are not among the five
    // colours this product is actually catalogued in, so colorOf() left both null - the same
    // null, colliding with each other the moment the second one was checked against the first,
    // which this very loop had just pushed. Each hand row names its own real product page, so
    // the url is what tells two same-null-colour rows apart when colour itself cannot.
    if (list.some(o => o.shop === r.shop && (o.storage ?? null) === r.storage
                     // Read the same way on both sides, off the shop's own words. One side's
                     // stored flag is a previous run's conclusion and the other's is today's raw
                     // reading, and comparing the two made REDstore's 519,000 Silver vanish into
                     // its 509,000 eSIM sibling - a different page, a different price, a
                     // different phone. Where the ADAPTER read the build out of the shop's own
                     // variant data, that is the shop's word and the title is not consulted:
                     // pixel gives all eight builds of a phone one title, so deriving from it
                     // would fail to match the hand row that says the same thing and the two
                     // would sit side by side at the same price.
                     && !!(o.simFromPage ? o.esim : simBuild(`${o.title || ''} ${o.url || ''}`)) === !!r.esim
                     // A hand row with no colour in it is not a DIFFERENT colour, it is an
                     // unspecified one - and against a crawled row of the same build at the same
                     // price it says nothing the crawl has not already said today. 73 offers sat
                     // on the site twice for exactly this reason: pixel's iPhone 17 Pro 256GB at
                     // 474,000 read off the shop this morning, and beside it the same shop, the
                     // same capacity, the same 474,000, saying "not checked".
                     && ((o.color || null) === (r.color || null)
                         || (!r.color && !o.seeded && o.price === +r.price))
                     && (o.ram ?? null) === (r.ram ?? null)
                     // Wi-Fi vs cellular likewise: Mobile Centre's Tab S10 Lite 5G 128 Gray was
                     // taken for its Wi-Fi 128 Gray sibling and never added.
                     && !!(o.cell ?? cellOf(`${o.title || ''} ${o.url || ''}`)) === !!cellOf(`${r.title} ${r.url}`)
                     // ...but only between two HAND rows. A crawled row is the shop's own page
                     // read today, and it covers this configuration whatever url somebody once
                     // wrote the hand row against - which is usually a category listing, or
                     // nothing at all. Requiring the urls to match here meant every hand row
                     // survived beside the crawled one it duplicates: zigzag showed 147 rows for
                     // 66 real offers, half of them dated and linked, half saying "not checked".
                     && (!o.seeded || canonUrl(o.url) === canonUrl(r.url)))) continue;
    // the title has to travel with the row: the eSIM post-pass re-derives o.esim from title+url,
    // and without it a seeded row is re-judged on its url alone.
    // enrich(), exactly as a crawled offer gets. It only ever fills a null, and a hand row
    // arrives with more nulls than any crawled one: the colour is usually not in the csv at all
    // but is sitting in plain sight in the url the row names. Four viva rows for the Galaxy A57
    // at 166,900 - .../a57-8gb-128gb-navy/, -iceblue/, -gray/, -lilac/ - all published with no
    // colour, so the page showed the same shop four times at one price with nothing to tell them
    // apart, and every one of them wearing a "check colour" badge over a link that says navy.
    list.push(enrich({ id: r.id, shop: r.shop, title: r.title, price: +r.price, storage: r.storage,
                ram: r.ram ?? undefined, size: screenOf(r.title, r.id),
                color: r.color || undefined, url: r.url, seeded: true, esim: r.esim,
                inStock: r.inStock === 'true' ? true : r.inStock === 'false' ? false : undefined,
                seen: /^\d{4}-\d{2}-\d{2}$/.test((r.seen || '').trim()) ? r.seen.trim() : undefined,
                checkColor: (r.check || '').trim() === 'color' || undefined,
                // this shop prices the configuration, not the page: tools/confirm-hand.mjs has
                // checked that the link opens the product, which is the only thing there is to
                // check, so the site says "by hand" rather than "not checked".
                pickOnSite: (r.check || '').trim() === 'config' || undefined }));
    seeded++;
  }
  if (tagged) console.log(`${tagged} crawled offer(s) had their SIM build named by a hand row`);
} catch (e) { if (e.code !== 'ENOENT') console.warn('listings.csv:', e.message); }
if (seeded) console.log(`\n${seeded} hand-recorded listing(s) filled gaps the crawl could not reach`);

// A shop page that names no capacity still has a price, and the other shops say what each
// capacity costs. If that price falls inside exactly ONE tier's band and outside every other,
// the tier is not a guess - AllSell's 278 500 iPhone 15 sits inside the 128 GB band (262 000 to
// 299 900) and nowhere near the 256 GB one, so it is a 128 GB. Ambiguous prices stay unstated.
// Retain exact manually verified selection facts when a retailer omits an axis.
{ const {attachVerifiedOfferAxes}=await import('./tools/offer-configs.mjs'); attachVerifiedOfferAxes(offers); }
let placed = 0;
for (const list of Object.values(offers)) {
  const band = new Map();
  for (const o of list) {
    if (o.storage == null) continue;
    const b = band.get(o.storage) || { lo: Infinity, hi: -Infinity };
    b.lo = Math.min(b.lo, o.price); b.hi = Math.max(b.hi, o.price);
    band.set(o.storage, b);
  }
  if (band.size < 2) continue;
  for (const o of list) {
    if (o.storage != null) continue;
    const fits = [...band].filter(([, b]) => o.price >= b.lo && o.price <= b.hi);
    if (fits.length === 1) { o.storage = fits[0][0]; placed++; }
  }
}
if (placed) console.log(`${placed} capacity-less offers placed in a tier by their price`);

for (const id of Object.keys(offers)) offers[id].sort((a, b) => a.price - b.price);

const shops = { ...(prev.shops || {}) };
for (const k of names) shops[k] = { name: SHOPS[k].name, site: SHOPS[k].site, note: SHOPS[k].note };
// A shop that only ever appears in data/listings.csv has no adapter, so nothing above names it.
// Without an entry here the offer row would print the raw key - "miarmenia" rather than "Mi Armenia".
const HAND = {
  miarmenia: { name: 'Mi Armenia', site: 'https://miarmenia.am', note: 'Xiaomi brand store' },
  // mtech removed from better.am (owner, 5 Dec 2026)
  zigzag: { name: 'Zigzag', site: 'https://www.zigzag.am', note: 'electronics retailer' },
  // Viva's own shop, added 2026-09-20 from an export the owner took that day. Its robots.txt is
  // "Allow: /" with a sitemap and its product pages carry ld+json prices, so this is a shop that
  // could be crawled rather than carried by hand - the rows are here because the export was what
  // arrived, not because the shop refuses anything.
  viva: { name: 'Viva', site: 'https://shop.viva.am', note: 'mobile operator shop' },
  // A partner with no website (owner 4 Dec 2026): give it whatsapp (international digits, e.g.
  // '37491123456') and/or instagram (handle), and its listings.csv rows with an empty url get an
  // "Ask availability" button that opens that chat instead of a shop page. e.g.
  // partnerkey: { name: 'Partner', site: '', note: 'partner shop', whatsapp: '37491123456', instagram: 'partner.am' },
};
for (const [k, v] of Object.entries(HAND)) if (!shops[k] || v.whatsapp || v.instagram) shops[k] = { ...v };

// "eSIM" in the name does NOT mean eSIM-only. 3DPlanet's two options read "E-Sim" and
// "1 Սիմ քարտ + Esim" - the second is the phone WITH a nano tray, and matching on esim alone
// would file it as the tray-less build and put its price under the wrong button.
// Shops that are official representatives import through the official channel, and that channel
// brings the physical nano tray only - so their listing never states a SIM build because there is
// only one to state, and reading nothing is not the same as there being nothing to read.
// A human's '!' still wins: this is a rule about a shop, and a rule can have an exception.
// viva, istore, vega and redstore import the same way, confirmed by the owner on 2026-09-21:
// if their listing does not say otherwise in its own name, it is the nano tray.
// istyle and asbc too (owner, 2026-10-16: "istyle and asbc are nano sim").
// a capacity somebody read off the shop's own page, for an offer whose title names none
for (const list of Object.values(offers)) for (const o of list)
  if (o.storage == null && STORPINS.has(o.url)) o.storage = STORPINS.get(o.url);
// No storage in the title, but the page address names it: Telecom's "/samsung-a36-8-128g-lavender/"
// is titled just "Samsung A36". Taken only when the address names exactly one of the product's
// own capacities, so a RAM figure or a model number cannot pass for one.
function urlStorage(url, sizes) {
  const hits = [...String(url || '').toLowerCase().matchAll(/(?:^|[^a-z0-9])(\d{2,4})(?:g|gb)(?=[^a-z0-9]|$)/g)].map(m => +m[1]).filter(n => sizes.has(n));
  return new Set(hits).size === 1 ? hits[0] : undefined;
}
for (const [id, list] of Object.entries(offers)) {
  const sizes = new Set(((phoneById[id] || {}).variants || []).map(v => v.storage).filter(Boolean));
  if (sizes.size < 2) continue;
  for (const o of list) if (o.storage == null) { const st = urlStorage(o.url, sizes); if (st) o.storage = st; }
}
for (const [id, list] of Object.entries(offers)) for (const o of list)
  if (!o.color && COLPINS.has(o.url) && (phoneById[id]?.colors || []).includes(COLPINS.get(o.url))) o.color = COLPINS.get(o.url);
// Assign SIM builds from confirmed evidence before applying catalogue fallbacks.
for (const [id, list] of Object.entries(offers)) {
  for (const o of list) {
    // Prefer the exact hardware and the shop variant evidence to any model fallback.
    const said = simBuild(`${o.title || ''} ${o.url || ''}`);
    // A build the ADAPTER read out of the shop's own variant data is not a guess and is not
    // re-derived here. pixel gives all eight builds of a phone the same title, so re-reading
    // that title would collapse the distinction the page went to the trouble of stating.
    const hardware = modelEsimOnly(id);
    const b = hardware !== undefined ? hardware
      : o.simFromPage && o.esim !== undefined ? o.esim
      : SIMPINS.has(o.url) ? SIMPINS.get(o.url)
      : said;
    if (b === undefined) delete o.esim; else o.esim = b;
  }
}

// The physical nano tray ALWAYS costs more than the eSIM-only build - a shop never charges less
// for the extra hardware. A pair that comes back the other way round is therefore mislabelled,
// and the one thing we must not do is guess which half is wrong: an earlier version swapped the
// two prices, which flipped the urls, which made the next run re-read the labels off the swapped
// urls and swap them straight back - the price under each button alternated nightly.
// So we drop the claim instead. Both rows keep their own price and their own page; they simply
// stop asserting which build they are, the SIM picker does not appear, and nobody is shown a
// price under the wrong button. Deleting is idempotent, which swapping was not.
// One shop's price against every other shop's, which is a far better test of "is this real"
// than the static reference price: that one passes anything above 30% of a spec-sheet figure,
// and iBolit's iPhone 17 Pro Max 512 GB came back at 279 000 against a 668 900 median and sailed
// through - then led "Where you save most" on the front page with a 390 000 saving that did not
// exist. The shop's own page reads 625 000, so the crawl misread it. A price under half what
// three or more shops agree the same capacity costs is a scrape error, not a bargain.
let outliers = 0;
for (const [id, list] of Object.entries(offers)) {
  const byCap = new Map();
  for (const o of list) {
    const k = String(o.storage ?? 'base');
    (byCap.get(k) || byCap.set(k, []).get(k)).push(o);
  }
  for (const group of byCap.values()) {
    if (group.length < 3) continue;                 // too few to call anything a consensus
    const floor = medianOf(group.map(o => o.price)) * 0.5;
    for (const o of group) {
      if (o.price >= floor) continue;
      offers[id] = offers[id].filter(v => v !== o);
      outliers++;
      console.warn(`    ! ${id} ${o.shop} ${o.price} dropped: under half the ${Math.round(floor * 2)} median for this capacity`);
    }
  }
}
if (outliers) console.log(`${outliers} price(s) dropped as scrape errors`);

// true = Wi-Fi + Cellular, false = Wi-Fi only (see the tablet pass below)
// Samsung's own model code says it too: a tablet code ending in 5 or 6 is the LTE/5G build
// (X115, X205, X216, X516, X135G), one ending in 0 the Wi-Fi build (X110, X200, X510).
function cellOf(title) { return /cellular|\bcell\b|\blte\b|\b[45]g\b|\+\s*sim|\b(?:sm-)?[xt]\d{2}[56]g?\b/i.test(String(title || '')); }
function medianOf(a) { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }

// A screen size that the product is not made in is a misread, and enrich() cannot correct it:
// it only ever FILLS a null, so yesterday's wrong answer would outlive the fix that caught it.
// The catalogue knows which screens each laptop comes in, so it can simply say no.
let badSize = 0;
for (const [id, list] of Object.entries(offers)) {
  const made = new Set(((phoneById[id] || {}).variants || []).map(v => v.size).filter(v => v != null));
  if (made.size < 1) continue;
  for (const o of list) if (o.size != null && !made.has(o.size)) { delete o.size; badSize++; }
}
if (badSize) console.log(`${badSize} offer(s) claimed a screen size the product is not sold in - cleared`);

// A tablet is sold Wi-Fi only or Wi-Fi + Cellular, one product with two prices - like its storage.
// Shops always name the cellular model ("WiFi + Cellular", "LTE", "5G"); a title that does not is
// the Wi-Fi one. Tablets only: a phone's "5G" is not this question.
for (const [id, list] of Object.entries(offers)) {
  const product = phoneById[id] || {};
  if (product.category !== 'tablet') continue;
  // Identity comes from the title/model code, not relative shop prices. Repair old
  // false flags when the source explicitly names Cellular, LTE or a cellular model.
  for (const o of list) o.cell = cellOf(o.title) || cellOf(product.name) || (typeof o.cell === 'boolean' ? o.cell : false);
}
// Nano-texture glass (MacBook Pro, iPad Pro / mini, iMac, Studio Display) is a dearer build of the
// same product, like the cellular tablet. Owner 2026-11-20: a listing that does not say
// nano-texture is the standard glass. Only products with at least one nano-texture offer get the flag.
function ntOf(t) { return /nano[\s_-]*texture|нано[\s-]*текстур|նանո[\s-]*տեքստուր/i.test(String(t || '')); }
for (const [, list] of Object.entries(offers)) {
  const any = list.some(o => ntOf(`${o.title || ''} ${o.url || ''}`));
  for (const o of list) if (any) o.nt = ntOf(`${o.title || ''} ${o.url || ''}`); else delete o.nt;
}
// A capacity under 32 GB on anything but a watch is the memory read as storage: iBolit's
// "Tab S9 Ultra 12GB 256GB X916 Beige" came through as 12. The title says the real one.
for (const [id, list] of Object.entries(offers)) {
  const p = phoneById[id] || {};
  if (p.variantUnit === 'mm' || !['phone', 'tablet', 'laptop'].includes(p.category)) continue;
  // "12GB/512Cobalt Violet" (iBolit, S26) writes the storage bare after the slash
  for (const o of list) if (o.storage != null && o.storage < 32)
    o.storage = storageOf(o.title) ?? (+(/\b\d{1,2}\s*gb\s*\/\s*(\d{3,4})/i.exec(o.title) || [])[1] || null);
}

// Owner rules, 2026-11-27: every Samsung phone sold here is the Nano-SIM build; VLV only sells the
// Nano-SIM build unless its title says eSIM (simBuild already turns "eSIM" into true).
// Apple's own model tables (support.apple.com/108044, specs pages, checked 2026-12-04): the A-number or the
// part-number region says which build a page sells. "Other countries" A-numbers and the AF/HX/ZD part
// numbers (paired with them on Vega's pages) have a nano-SIM tray; US/Gulf/Japan numbers are eSIM-only;
// iPhone Air is eSIM-only everywhere.
function appleCodeSim(text, id) {
  const APPLE_TRAY_A = new Set(['A3520', 'A3523', 'A3526', 'A3634', 'A3714', 'A3717', 'A3720', 'A3521', 'A3524', 'A3527', 'A3635', 'A3715', 'A3718', 'A3721']);
  const APPLE_ESIM_A = new Set(['A3258', 'A3519', 'A3256', 'A3522', 'A3257', 'A3525', 'A3575', 'A3472', 'A3713', 'A3473', 'A3716', 'A3447', 'A3719', 'A3260', 'A3516', 'A3517', 'A3518']);
  if (!/^apple-iphone-(1[7-9]|air|duo)/.test(id || '')) return undefined;
  if (/^apple-iphone-air/.test(id)) return true;
  const t = String(text || '').toUpperCase();
  for (const a of t.match(/\bA3\d{3}\b/g) || []) { if (APPLE_TRAY_A.has(a)) return false; if (APPLE_ESIM_A.has(a)) return true; }
  if (/\b[A-Z0-9]{4,5}(AF|HX|ZD)[\/-]?A\b/.test(t)) return false;
  if (/\b[A-Z0-9]{4,5}LL[\/-]?A\b/.test(t)) return true;
  return undefined;
}
function shopSimRule(o, phone) {
  if (o.esim !== undefined || !phone || phone.category !== 'phone') return o.esim;
  if (phone.brand === 'Google') return undefined;
  if (phone.brand === 'Samsung' || o.shop === 'vlv') return false;
  // Owner, 2026-11-28: Android phones sold here all have a SIM tray. Google Pixels can be US eSIM-only builds, so they stay unlabelled.
  if (phone.brand !== 'Apple') return false;
  // Owner, 2026-11-28: iPhone 16 and older pages that name no build are the Nano-SIM build here.
  if (phone.brand === 'Apple' && /^apple-iphone-(1[0-6]e?|se)\b/.test(phone.id)) return false;
  return appleCodeSim(`${o.title || ''} ${o.url || ''}`, phone.id);
}
for (const list of Object.values(offers)) for (const o of list) { const e = shopSimRule(o, phoneById[o.id]); if (e !== undefined) o.esim = e; }
let simDropped = 0;
for (const list of Object.values(offers)) simDropped += dropUnrankableSim(list);
if (simDropped) console.log(`${simDropped} eSIM/nano pair(s) unlabelled (the tray was priced at or below the eSIM)`);

// What makes two offers the same offer: product, capacity, colour, SIM build.
function HAS_SIM_ID(id) { return (phoneById[id] || {}).category === 'phone'; }
function offerKey(o) {
  // Wi-Fi vs cellular for the same reason as the SIM build: a tablet's cellular build is a dearer
  // product, and without it here Pixel's Tab S9 Ultra Cellular lost to its own Wi-Fi row every time.
  // The build may not be decided yet when this runs (the shop-by-shop "keep the cheaper" pass comes
  // before the final SIM pass), so read it from the shop's own words here too. Without that
  // iBolit's ".../1tb-sim-black" and ".../1tb-esim-black" shared one key and the cheaper eSIM row
  // erased every physical-SIM iPhone it sells (2026-11-08).
  const esim = o.esim ?? (HAS_SIM_ID(o.id) ? simBuild(`${o.title || ''} ${o.url || ''}`) : undefined);
  return [o.id, o.ram ?? '?', o.storage ?? '?', o.size ?? '?', o.band ?? '?', o.color ?? '?',
    esim === true ? 'e' : esim === false ? 'n' : '?', o.cell === true ? 'c' : o.cell === false ? 'w' : '?', o.nt ? 't' : ''].join('|');
}
// A shop that parses to NOTHING is caught above and carried forward whole. One that answers some
// pages and refuses the rest parses to FEWER offers, and slipped straight past that: on 2026-09-21
// iBolit read 464 of its 755, 676 of its product pages answered 403, five products lost every price
// they had, and the shop itself was fine - it had started refusing this machine. Night-to-night
// churn is a percent or two. Losing more than COLLAPSE of a shop's offers in one night is the shop,
// not its stock, so every previous offer this run could not see is kept - with its OLD date, which
// the page prints, so it reads as stale rather than as fresh. Stale and labelled beats missing.
function keepThroughCollapse(had, best) {
  const COLLAPSE = 0.3;
  if (had.length < 20 || best.size >= had.length * (1 - COLLAPSE)) return [];
  return had.filter(o => !best.has(offerKey(o)));
}

// Declared as a function so it hoists above the --selftest block, which exercises this exact
// code rather than a copy of it.
function dropUnrankableSim(list) {
  // Group ALL rows per key, not one representative each: prices.json is re-read as the base of
  // the next run, so a rule that depends on which row it happened to look at first changes its
  // mind every night. Comparing the cheapest of each side, and clearing every eSIM row in the
  // group, is order-independent and settles after one pass.
  const groups = new Map();
  for (const o of list) {
    const k = `${o.shop}|${o.storage ?? ''}|${(o.color || '').toLowerCase()}`;
    const g = groups.get(k) || { esim: [], tray: [] };
    if (o.esim === true) g.esim.push(o); else if (o.esim === false) g.tray.push(o);
    groups.set(k, g);
  }
  let n = 0;
  for (const { esim, tray } of groups.values()) {
    if (!esim.length || !tray.length) continue;
    const lowE = Math.min(...esim.map(o => o.price));
    const lowT = Math.min(...tray.map(o => o.price));
    if (lowT >= lowE) continue;                 // tray dearer or the same: both builds stand (owner 2026-11-27: Pixel sells both at one price)
    if (SIM_NAMED_SHOPS.has(esim[0].shop)) continue; // owner 2026-11-28: these shops name the build reliably, trust it even when eSIM is dearer
    for (const o of esim) delete o.esim;
    n++;
  }
  return n;
}

// An offer that arrived without a capacity but whose title states one. iBolit writes
// "iPHONE 17 256 Lavander ESIM" with no GB, so those rows used to land with storage null - and a
// null-capacity offer stands in for the BASE configuration of the product, which put a 256GB
// price on the cheapest tier of a phone that also sells at 512GB and 1TB. Re-derived on every
// run, so rows already on disk heal without a re-crawl.
let recap = 0;
for (const list of Object.values(offers)) {
  for (const o of list) {
    if (o.storage != null || !o.title) continue;
    const c = capacitiesOf(o.title);
    if (c.length === 1) { o.storage = c[0]; recap++; }
  }
}
if (recap) console.log(`${recap} offer(s) given the capacity their title states`);

// The opposite mistake: a capacity that is really the memory. A laptop titled "16GB/512GB" or
// "8ԳԲ/256ԳԲ" states both, and whichever parsed first won the capacity column - so the offers
// page offered "16 GB" and "24 GB" as storage tiers beside 512 GB and 1 TB. No laptop ships a
// 16 GB disk, so when the title names a bigger capacity, the small number was the memory all
// along. Only laptops and desktops: a watch's 44 is millimetres and a Kindle's 16 GB is real.
let remem = 0;
for (const [id, list] of Object.entries(offers)) {
  const c = (phoneById[id] || {}).category;
  // phones and tablets too: Ucom titles name only the memory ("Redmi 15 6GB"), and no phone or
  // tablet here ships a disk under 32 GB (owner, 2026-10-04)
  const pc = c === 'laptop' || c === 'desktop';
  if (!pc && c !== 'phone' && c !== 'tablet') continue;
  for (const o of list) {
    if (o.storage == null || o.storage >= (pc ? 64 : 32) || !o.title) continue;
    // "SSD512" and "SSD 1TB" state a capacity with no GB after the number, which capacitiesOf
    // cannot see, and that is exactly how these titles are written.
    const ssd = [...o.title.matchAll(/(?:SSD\s*|\dGB\s*\/\s*)(\d{3,4})(?!\d)/gi)].map(m => +m[1]);   // "SSD512", "12GB/512Cobalt"
    const big = [...capacitiesOf(o.title), ...ssd].filter(v => v >= 64);
    if (big.length) {
      if (o.ram == null) o.ram = o.storage;
      o.storage = Math.min(...big);
      remem++;
      continue;
    }
    // No capacity anywhere in the title. It does not matter what the title calls the number:
    // no laptop ships a disk under 64 GB, so this is the memory whether the shop said so or
    // not. Admitting the disk is unknown beats publishing a 16 GB one.
    if (o.ram == null) o.ram = o.storage;
    o.storage = null;
    remem++;
  }
}
if (remem) console.log(`${remem} offer(s) had memory in the capacity column`);

// Which SIM you get is normally not a choice a shop prices - but for the iPhone 17 and 18 Pro
// families it is: REDstore sells the 18 Pro 256GB at 799,000 as dual-eSIM and 879,000 with a
// tray. Tagging the offer lets the product page turn SIM into a real picker exactly where the
// two differ, and leave it as a stated fact everywhere else.

// One shop page can be reached under several colours, and each reading wrote its own row: the
// Xiaomi 17 Pro Max carried the same allsell URL four times, and 328 of 1600 offers site-wide
// were exact repeats. Deduping here rather than in each adapter covers the crawl, the hand-kept
// listings and any adapter added later - all of them land in `offers` before this point.
// A shop's own name for a colour, read onto ours: istyle calls the Galaxy A57's Awesome Navy
// "Deep Blue", so picking Awesome Navy on our page skipped that offer. data/color-aliases.json
// is written by a person (tools/color-aliases.mjs only proposes - half its guesses were wrong).
try {
  const AL = JSON.parse(fs.readFileSync('data/color-aliases.json', 'utf8'));
  let n = 0;
  // Pixel reads its /am/ pages, where a colour is "Սև" or "Վարդագույն ոսկի". data/terms.json
  // already knows the English for most of them, so an unknown label is put back into English
  // first and then matched and aliased like any other shop's.
  const EN = new Map();
  for (const [en, tr] of Object.entries(TERMS_FILE)) for (const t of [].concat(tr)) if (!EN.has(String(t).toLowerCase())) EN.set(String(t).toLowerCase(), en);
  for (const [id, list] of Object.entries(offers)) { const c = (phoneById[id] || {}).colors || [];
    for (const o of list) if (o.color && !c.includes(o.color) && !(AL[id] || {})[o.color]) {
      const en = EN.get(o.color.toLowerCase()); if (en) o.color = c.find(x => x.toLowerCase() === en.toLowerCase()) || en; } }
  for (const [id, map] of Object.entries(AL)) for (const o of offers[id] || []) {
    if (o.color && map[o.color]) { o.color = map[o.color]; n++; }
    else if (!o.color && o.colorRaw && map[o.colorRaw]) { o.color = map[o.colorRaw]; n++; } }
  if (n) console.log(`${n} offer colour(s) renamed to the catalogue's name (data/color-aliases.json)`);
  // A title that names exactly one of the product's own colours in full outranks the colour a
  // shop's swatch or filter gave the row: ucom filed the Galaxy A36 "Awesome Lavender" under
  // Awesome Lime. A longer name beats one it contains (Midnight Black over Black); a title naming
  // two of the colours (a watch case and its band) is left as it was.
  // A page selling several colours under one title (its default colour's name) is skipped: there
  // each row's colour comes from the page's own variant data, not from the title.
  let byTitle = 0;
  for (const [id, list] of Object.entries(offers)) { const cs = (phoneById[id] || {}).colors || [];
    if (cs.length < 2) continue;
    const perUrl = new Map();
    for (const o of list) if (o.url && o.color) (perUrl.get(o.url) || perUrl.set(o.url, new Set()).get(o.url)).add(o.color);
    for (const o of list) { if (!o.color || !o.title || (perUrl.get(o.url)?.size || 0) > 1) continue;
      const t = watchCaseText(o.title, id).toLowerCase();
      const hits = cs.filter(c => new RegExp('(^|[^\\p{L}\\p{N}])' + c.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=$|[^\\p{L}\\p{N}])', 'u').test(t));
      const top = hits.filter(h => !hits.some(k => k !== h && k.toLowerCase().includes(h.toLowerCase())));
      if (top.length === 1 && o.color !== top[0]) { o.color = top[0]; byTitle++; } } }
  if (byTitle) console.log(`${byTitle} offer colour(s) taken from a title that names the colour in full`);
  // An offer naming no colour often names it in its own link or title, just not the way we spell
  // it: iBolit "lavander", REDstore "charkoal" and "blueberr", iStore "blk", Eldorado "wht", and
  // "charcoal" for our "Awesome Charcoal". Taken only when exactly one of the product's colours
  // fits - the whole name first, then its last word.
  const FIX = { lavander: 'lavender', charkoal: 'charcoal', blk: 'black', wht: 'white', gry: 'gray', grey: 'gray',
    blu: 'blue', grn: 'green', slv: 'silver', blueberr: 'blueberry', graygreen: 'gray green', pistacho: 'pistachio',
    lightgray: 'light gray', gbgray: 'gray', squad: 'black camo', camouflage: 'black camo', fuchisa: 'fuchsia' };
  // a shop's lavender is our Purple on some products and the other way round
  const SYN = { lavender: 'purple', purple: 'lavender' };
  let named = 0;
  for (const [id, list] of Object.entries(offers)) { const cs = (phoneById[id] || {}).colors || [];
    if (cs.length < 2) continue;
    for (const o of list) { if (o.color) continue;
      const w = ` ${watchCaseText(o.title, id) + ' ' + watchCaseText(urlWords(o.url), id)} `.toLowerCase().replace(/[^a-z]+/g, ' ')
        .replace(/\b[a-z]+\b/g, t => FIX[t] || t);
      const norm = c => c.toLowerCase().replace(/grey/g, 'gray').replace(/[^a-z]+/g, ' ').trim();
      let hit = cs.filter(c => w.includes(` ${norm(c)} `)), loose = false;
      if (!hit.length) { loose = true; hit = cs.filter(c => w.includes(` ${norm(c).split(' ').pop()} `)); }
      if (!hit.length) hit = cs.filter(c => { const l = norm(c).split(' ').pop(); return SYN[l] && w.includes(` ${SYN[l]} `); });
      if (hit.length === 1 && !(loose && foreignColour(w, hit[0]))) { o.color = hit[0]; named++; } } }
  if (named) console.log(`${named} offer colour(s) read from the shop's own link or title`);
  // A colour that is still not one of the product's own reads as "not stated", which the page
  // shows under every swatch - left as it was, it vanished the moment a reader picked any colour.
  let q = 0;
  // Kept, not just counted: data/colour-report.json lists every shop colour that matched none of the
  // product's own, so a new spelling or a missing finish shows up after the crawl instead of in a
  // hand check (2026-11-12: one Mobile Centre check turned up 50 such names and a misfiled watch).
  const unknown = new Map();
  for (const [id, list] of Object.entries(offers)) { const c = (phoneById[id] || {}).colors;
    if (c?.length) for (const o of list) if (o.color && !c.includes(o.color)) {
      { const fix = colorLoose(o.color, c) || aliasColour(id, o.color); if (fix && c.includes(fix)) { o.color = fix; continue; } }   // every shop gets the loose match, not only Eldorado (audit 2 Dec)
      const k = `${o.shop}|${id}|${o.color}`;
      if (!unknown.has(k)) unknown.set(k, { shop: o.shop, id, colour: o.color, ours: c, title: o.title || '', url: o.url || '' });
      o.color = null; q++; } }
  if (q) console.log(`${q} offer colour(s) the product does not come in - left unstated`);
  // And every offer whose own title names a colour word its chosen colour lacks - the nightly list
  // of rows to look at (owner, 2026-11-14: "every random product we pick has bugs"). Not changed
  // here: band colours on watches and "Black & Brass" speakers land in it too.
  const squash = t => String(t).toLowerCase().replace(/grey/g, 'gray').replace(/[^a-z]/g, '');
  const colourNamed = (title, colour) => squash(title).includes(squash(colour));
  const conflicts = [];
  for (const [id, list] of Object.entries(offers)) {
    const titleColors = new Map();
    for (const offer of list) {
      if (!offer.url || !offer.title || !offer.color) continue;
      const key = JSON.stringify([offer.url, offer.title]);
      if (!titleColors.has(key)) titleColors.set(key, new Set());
      titleColors.get(key).add(offer.color);
    }
    for (const o of list) {
      const pin = COLPINS.get(o.url);
      if (pin === 'Unstated' || (phoneById[id]?.colors || []).includes(pin)) {
        o.color = pin === 'Unstated' ? null : pin;
        continue;
      }
      if (!o.color || !o.title || titleColors.get(JSON.stringify([o.url, o.title]))?.size > 1) continue;
      let title = watchCaseText(o.title, id);
      for (const [alias, canonical] of Object.entries(AL[id] || {})) {
        if (canonical !== o.color) continue;
        const literal = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        title = title.replace(new RegExp('(^|[^\\p{L}\\p{N}])' + literal + '(?=$|[^\\p{L}\\p{N}])', 'giu'), '$1' + canonical);
      }
      if (!colourNamed(title, o.color) && foreignColour(title, o.color))
        conflicts.push({ shop: o.shop, id, colour: o.color, title: o.title, url: o.url || '' });
    }
  }
  if (conflicts.length) console.log(`${conflicts.length} offer(s) whose title names a different colour - data/colour-report.json`);
  fs.writeFileSync('data/colour-report.json', JSON.stringify({ generated: new Date().toISOString(),
    rows: [...unknown.values()].sort((a, b) => a.shop.localeCompare(b.shop) || a.id.localeCompare(b.id)),
    conflicts: conflicts.sort((a, b) => a.id.localeCompare(b.id) || a.shop.localeCompare(b.shop)) }, null, 1) + '\n');
} catch (e) { if (e.code !== 'ENOENT') console.warn('color-aliases.json:', e.message); }
// Re-read authoritative VLV titles after generic palette quarantine, including carried rows.
const vlvColorChanges = applyVlvTitleColors(phones, offers, JSON.parse(fs.readFileSync('data/color-aliases.json','utf8')));
if(vlvColorChanges.length) console.log(`${vlvColorChanges.length} VLV finish label(s) preserved from merchant titles`);
// Which colours a page really sells, per capacity, read off the page by a person (owner,
// 2026-09-27): allsell's Flip 7 page is black only, ucom's S25+ has no Icyblue at 512. An offer in
// another colour is dropped; one naming no colour becomes one row per listed colour.
// { url: { "256": ["Black"], "*": [...] } } - a capacity not listed is left alone.
try {
  const PIN = {}, canon = u => String(u || '').replace(/\/+$/, '').replace(/^(https?:\/\/[^/]+)\/[a-z]{2}(\/)/i, '$1$2');
  for (const [u, m] of Object.entries(JSON.parse(fs.readFileSync('data/offer-colors.json', 'utf8')))) PIN[canon(u)] = m;
  let n = 0;
  for (const id of Object.keys(offers)) offers[id] = offers[id].flatMap(o => {
    const m = PIN[canon(o.url)], want = m && (m[o.storage] || m['*']);
    if (!want) return [o];
    n++;
    return o.color ? (want.includes(o.color) ? [o] : []) : want.map(color => ({ ...o, color }));
  });
  if (n) console.log(`${n} offer(s) set to the colours their page sells (data/offer-colors.json)`);
} catch (e) { if (e.code !== 'ENOENT') console.warn('offer-colors.json:', e.message); }
// Zero, negative and malformed prices are unavailable prices, never free configurations.
// Apply this to carried and hand-entered offers too, before history and public data are written.
for (const id of Object.keys(offers)) {
  offers[id] = offers[id].filter(o => purchasableOffer(o)
    && !(phoneById[id]?.category === 'tablet' && looksLikeAccessory(o.title))
    && !/\boutlet\b|աութլեթ/i.test(o.title || ''));
}
// A capacity no device is sold in is a misreading, not a configuration: Telecom's Tab M9 came
// through as 9216 GB and offered every tablet shopper a '9 TB' filter (2026-10-24). Only where the
// number means storage - a watch keeps its case size in the same field.
for (const id of Object.keys(offers)) {
  if (!['phone', 'tablet', 'laptop', 'desktop', 'console'].includes(phoneById[id]?.category)) continue;
  for (const o of offers[id]) if (o.storage != null && !REAL_CAPACITY.has(+o.storage)) o.storage = null;
}
// A price-only refresh must not release a hardware contradiction or change
// a model's processor identity through a cached/manual/direct adapter ID.
{
  const {specOfferAllowed} = await import('./tools/allsell-specs.mjs');
  const holds = fs.existsSync('data/price-review-holds.json')
    ? JSON.parse(fs.readFileSync('data/price-review-holds.json', 'utf8')) : [];
  for (const id of Object.keys(offers)) offers[id] = offers[id].filter(o => specOfferAllowed(o, holds, id));
}
// A sold-out or zero-price listing must also suppress its older hand price.
// Match only that shop and URL: another shop or configuration remains available.
const {cacheOfferKey, unavailableCacheKeys} = await import('./tools/cache-availability.mjs');
const noPriceUrls = new Set(sourceUnavailable);
const priceUrlKey = cacheOfferKey;
for (const shop of ['eldorado', 'zigzag']) {
  try {
    for (const key of unavailableCacheKeys(shop, JSON.parse(fs.readFileSync(`data/${shop}.json`, 'utf8'))))
      noPriceUrls.add(key);
  } catch (e) { if (e.code !== 'ENOENT') console.warn(`${shop} availability check:`, e.message); }
}
let noPriceCount = 0;
for (const id of Object.keys(offers)) {
  const before = offers[id].length;
  offers[id] = offers[id].filter(o => (!noPriceUrls.has(priceUrlKey(o.shop, o.url)) || (handUnavailable.has(priceUrlKey(o.shop, o.url)) && o.inStock !== false && o.seen === TODAY))
    && !sourceStorageUnavailable.has(storageStockKey(o.shop, o))
    && !hiddenHandUrls.has(o.shop + '|' + o.url));
  noPriceCount += before - offers[id].length;
}
if (noPriceCount) console.log(`${noPriceCount} older offer(s) removed: shop reports unavailable or 0 AMD`);
// Do not carry prices whose exact product destinations were verified unavailable.
// A timeout or blocked request is not proof that a product is gone. Repeated
// server-error evidence is transport unavailability, never a stock assertion.
try {
  const {verifiedUnavailable} = await import('./tools/unavailable-offers.mjs');
  const rows = JSON.parse(fs.readFileSync('data/unavailable-offers.json', 'utf8')).rows || [];
  const evidence = new Map();
  for (const row of rows) {
    if (!evidence.has(row.url)) evidence.set(row.url, []);
    evidence.get(row.url).push(row);
  }
  let removed = 0;
  for (const id of Object.keys(offers)) {
    const before = offers[id].length;
    offers[id] = offers[id].filter(o => !(evidence.get(o.url) || []).some(row => verifiedUnavailable(o, row)));
    removed += before - offers[id].length;
  }
  if (removed) console.log(`${removed} older offer(s) removed: verified unavailable destinations`);
} catch (e) { if (e.code !== 'ENOENT') throw e; }
// A current exact Eldorado page wins over its older hand row, including when a sale
// expires or the fixed SKU changes RAM. Category cards cannot suppress product evidence.
try {
  const {exactEldoradoEvidence, keepEldoradoOffer} = await import('./tools/eldorado-offers.mjs');
  const evidence = exactEldoradoEvidence(JSON.parse(fs.readFileSync('data/eldorado.json', 'utf8')));
  for (const id of Object.keys(offers)) offers[id] = offers[id].filter(o => keepEldoradoOffer(o, evidence, phoneById[id]));
} catch (e) { if (e.code !== 'ENOENT') throw e; }
// Hidden while the shop's own page says sold out (owner, 2026-09-25). data/soldout.json is
// rewritten by every full `python tools/check-links.py --all`, so a restocked page comes back
// on its own; nothing is pinned or deleted.
try {
  const SOLD = new Set(JSON.parse(fs.readFileSync('data/soldout.json', 'utf8')).urls || []);
  // the owner's own reports live apart, because check-links rewrites soldout.json from scratch
  try {
    const restocked = new Set(JSON.parse(fs.readFileSync('data/eldorado.json', 'utf8'))
      .filter(r => r.detailVerified && r.inStock === true && r.checked === TODAY).map(r => r.url));
    for (const u of JSON.parse(fs.readFileSync('data/soldout-owner.json', 'utf8')).urls || [])
      if (!restocked.has(u)) SOLD.add(u);
  } catch {}
  let n = 0;
  for (const id of Object.keys(offers)) { const k = offers[id].length; offers[id] = offers[id].filter(o => !SOLD.has(o.url)); n += k - offers[id].length; }
  if (n) console.log(`${n} sold-out offer(s) hidden (data/soldout.json)`);
} catch (e) { if (e.code !== 'ENOENT') console.warn('soldout.json:', e.message); }
// A watch with one case size: whatever a shop wrote in the capacity slot (3DPlanet's "64" for
// the Ultra 2's 64 GB) is not a second size, and the offers page showed "49 GB / 64 GB" chips.
for (const [id, list] of Object.entries(offers)) {
  const p = phoneById[id], v = p?.variants || [];
  if (p?.variantUnit === 'mm') for (const o of list) {
    if (v.length === 1) o.storage = v[0].storage;
    else if (o.storage == null) o.storage = caseSize(o, v.map(row => row.storage));
  }
}
// RAM read off the product's own builds where its capacity allows only one: Apple sells the iPad
// Pro M5 at 256/512 GB with 12 GB and 1/2 TB with 16 GB, and no shop title says so.
for (const [id, list] of Object.entries(offers)) {
  const vs = (phoneById[id] || {}).variants || [];
  const known = new Set(vs.map(v => v.ram).filter(r => r != null));
  for (const o of list) {
    // the title says it in a form capacitiesOf misses: "4/128", "16 512GB", "(8GB)", "24GB RAM"
    if (o.ram == null && known.size > 1) {
      const t = o.title || '';
      for (const re of [/\b(\d{1,2})\s*\/\s*\d{2,4}\b/, /\b(\d{1,2})\s*GB\s*RAM\b/i, /\((\d{1,2})\s*GB\)/i,
                        /\/\s*(\d{1,2})\s*RAM\b/i, /\b(\d{1,2})\s+\d{3,4}\s*GB\b/i]) {
        const m = t.match(re);
        if (m && known.has(+m[1])) { o.ram = +m[1]; break; }
      }
    }
    if (o.ram == null && o.storage != null) {
      const r = [...new Set(vs.filter(v => v.storage === o.storage && v.ram != null).map(v => v.ram))];
      if (r.length === 1) o.ram = r[0];
    }
  }
}
let deduped = 0;
for (const [id, list] of Object.entries(offers)) {
  const seen = new Set();
  offers[id] = list.filter(o => {
    // the SIM build belongs in the key: without it two rows for one page that differ only by
    // build collapse into whichever the loop reached first, and since this file is re-read as the
    // next run's base, the survivor alternated from night to night.
    // Colour belongs in it for the same reason the SIM build does. Ucom sells the iPhone 18 Pro
    // in four colours at one price from one page, and without colour here those four rows are
    // one row: the phone arrived with a single swatch and the picker had nothing to pick. An
    // exact repeat still collapses, because an exact repeat repeats the colour too.
    const k = [o.shop, String(o.url || '').replace(/^(https?:\/\/[^/]+)\/[a-z]{2}(\/)/i, '$1$2'), o.price, o.storage ?? '', o.color ?? '', o.ram ?? '',
               o.esim === true ? 'e' : o.esim === false ? 'n' : '?', o.cell ? 'c' : '', o.nt ? 't' : ''].join('|');
    return seen.has(k) ? (deduped++, false) : (seen.add(k), true);
  });
}
// The same page read twice, once with the memory or colour and once without (pixel's /am/ crawl
// and its /en/ hand row): the vaguer copy says nothing the fuller one does not, and the offers
// page showed Pixel 9 at 285 000 twice. Dropped only when a fuller sibling exists.
for (const [id, list] of Object.entries(offers)) {
  const k = o => [o.shop, String(o.url || '').replace(/^(https?:\/\/[^/]+)\/[a-z]{2}(\/)/i, '$1$2'), o.price, o.storage ?? '', o.esim ?? '', o.cell ? 'c' : '', o.nt ? 't' : ''].join('|');
  offers[id] = list.filter(o => (o.ram != null && o.color) || !list.some(v => v !== o && k(v) === k(o)
    && (v.ram ?? o.ram) === (o.ram ?? v.ram) && (v.color || o.color) === (o.color || v.color)
    && (v.ram != null) + !!v.color > (o.ram != null) + !!o.color) || (deduped++, false));
}
if (deduped) console.log(`${deduped} duplicate offer row(s) collapsed`);

// What the shops are selling that this catalogue does not list. Only the shops that ran are
// rewritten, so a single-shop run does not erase the others' readings.
const MISSF = 'data/unmatched.json';
const missPrev = fs.existsSync(MISSF) ? JSON.parse(fs.readFileSync(MISSF, 'utf8')) : { shops: {} };
for (const [shop, m] of MISSED)
  missPrev.shops[shop] = [...m.values()].sort((a, b) => a.title.localeCompare(b.title));
missPrev.generated = new Date().toISOString();
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync(MISSF, JSON.stringify(missPrev, null, 1));
const missN = [...MISSED.values()].reduce((n, m) => n + m.size, 0);
const missPriced = [...MISSED.values()].reduce((n, m) => n + [...m.values()].filter(r => r.price).length, 0);
console.log(`${missN} title(s) on the shelves that the catalogue has no entry for -> ${MISSF}`);
if (missPriced) console.log(`   ${missPriced} of them carry a price and a link, so tools/add.mjs can read them`);

// An offer nobody has seen on the shop's own page for STALE_DAYS is gone, not slow: on 2026-10-10
// a hand check of the 92 rows older than three days found 26 sold out or delisted and 18 repriced.
// Carrying them showed buyers prices they could not pay. Dropped here, after every carry-forward.
const STALE_DAYS = 3;
const staleCut = new Date(Date.parse(TODAY) - STALE_DAYS * 864e5).toISOString().slice(0, 10);
let staleN = 0;
for (const [id, list] of Object.entries(offers)) {
  const fresh = list.filter(o => !o.seen || o.seen >= staleCut);
  staleN += list.length - fresh.length;
  if (fresh.length) offers[id] = fresh; else delete offers[id];
}
if (staleN) console.log(`${staleN} offer(s) not seen since before ${staleCut} dropped as stale`);

// Reconcile old hand/cache IDs too, so stale pins cannot mix Max generations again.
const maxRows=[];
for(const id of ['apple-airpods-max-2','apple-airpods-max-usb-c-2024']){
  maxRows.push(...(offers[id]||[]));delete offers[id];
}
for(const o of maxRows){
  const id=airpodsMaxId((o.title||'')+' '+(o.url||'')+' '+(o.color||''));
  if(id&&phoneById[id])(offers[id]||=[]).push({...o,id});
}
fs.writeFileSync('data/prices.json', JSON.stringify({
  generated: new Date().toISOString(),
  shops, offers
}, null, 1));

/* ---------- price history ----------
   History cannot be backfilled: it only exists from the first run that records it. Each run
   appends ONE point per phone per day (cheapest offer + how many shops), replacing the point
   if the same day is scraped twice. The chart stays honest - it plots only days we actually saw. */
const HIST = 'data/history.json';
const hist = fs.existsSync(HIST) ? JSON.parse(fs.readFileSync(HIST, 'utf8')) : { points: {} };
hist.points ||= {};
const day = TODAY;
let hadded = 0;
for (const [id, all] of Object.entries(offers)) {
  // Only offers a buyer can take today: an out-of-stock 128 GB iPhone 16 Pro at 295 000 set the
  // chart's low for days (Codex history audit, 2026-11-14). A product with nothing in stock
  // records no point that day rather than a price nobody can pay.
  const list = all.filter(o => o.inStock !== false && o.price > 0);
  if (!list.length) continue;
  const lo = Math.min(...list.map(o => o.price));
  const hi = Math.max(...list.map(o => o.price));
  const shops = new Set(list.map(o => o.shop)).size;
  // History is what the site's credibility rests on, so a point is only recorded if it is
  // plausible. An accessory once slipped through as a 20 900 AMD "iPhone 15" and was baked
  // into day one; these guards stop a bad scrape becoming permanent history.
  const ref = (phoneById[id] || {}).priceAmd;
  if (ref && lo < ref * 0.45) { console.warn(`    ! history skipped ${id}: lo ${lo} implausible vs ${ref}`); continue; }
  if (hi / lo > 3) { console.warn(`    ! history skipped ${id}: spread ${lo}-${hi} too wide`); continue; }
  const prev = (hist.points[id] || []).filter(pt => pt.d !== day).slice(-1)[0];
  // A jump is held back as a probable bad read - but only while it is new. Compared with the last
  // RECORDED point, a real move (the cheap shop sold out, a new configuration) was refused every
  // night for ever: 17 series had stopped on 2026-10-13..24 (MacBook Air M3 489 000 -> 949 000),
  // freezing their chart and price-drop figures. Once the new level has stood for over two days it
  // is the price, and the guards above still stop the implausible readings.
  const settled = prev && Date.parse(day) - Date.parse(prev.d) > 2 * 864e5;
  if (prev && Math.abs(lo - prev.lo) / prev.lo > 0.5 && !settled) {
    console.warn(`    ! history skipped ${id}: ${prev.lo} -> ${lo} is a >50% jump`); continue;
  }
  const arr = (hist.points[id] ||= []);
  const i = arr.findIndex(pt => pt.d === day);
  const pt = { d: day, lo, hi, shops };
  // lo and hi span every configuration, so a 1 TB listing appearing moved the band although no
  // price changed, and the chart could not follow the size a reader picked. The cheapest price
  // per storage size is kept alongside ('base' where the product comes in one size).
  const sizes = new Set(((phoneById[id] || {}).variants || []).map(v => v.storage).filter(v => v != null));
  // ...and per screen, where the product comes in more than one ("256@13"): an 11-inch and a
  // 13-inch iPad with the same storage are different prices, and the chart follows the one picked.
  const screens = new Set(((phoneById[id] || {}).variants || []).map(v => v.size).filter(v => v != null));
  const t = {};
  for (const o of list) {
    let k = o.storage != null ? String(o.storage) : sizes.size > 1 ? null : 'base';
    if (k && screens.size > 1) k = o.size != null ? k + '@' + o.size : null;
    if (k && (t[k] == null || o.price < t[k])) t[k] = o.price;
  }
  if (Object.keys(t).length) pt.t = t;
  if (i >= 0) arr[i] = pt; else { arr.push(pt); hadded++; }
  arr.sort((a, b) => a.d.localeCompare(b.d));
  if (arr.length > 400) arr.splice(0, arr.length - 400);   // ~13 months, plenty
}
hist.updated = day;
fs.writeFileSync(HIST, JSON.stringify(hist));
const days = new Set(Object.values(hist.points).flat().map(p => p.d)).size;
console.log(`data/history.json - ${hadded} new points, ${days} day(s) tracked so far`);

const covered = Object.keys(offers).length;
console.log(`\ndata/prices.json written — ${covered}/${phones.length} models have at least one real offer`);
const missing = phones.filter(p => !offers[p.id]).map(p => p.id);
if (missing.length) console.log('no offers found for:', missing.join(', '));
