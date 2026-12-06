// Builds three outputs from _shell.html + _app.js + data/.
//   index.html           standalone page, loads images/ from disk  <- open this locally
//   index.embedded.html  standalone single file, images inlined    <- one file to email/host
//   artifact.html        head-less fragment, images inlined        <- for publishing as an Artifact
// Run: node build.mjs
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import {applyVlvTitleColors} from './tools/vlv-colors.mjs';
import crypto from 'node:crypto';
import path from 'node:path';
import { transformSync } from 'esbuild';
import { pairs } from './tools/pairs.mjs';
import { attachOfferConfigs } from './tools/offer-configs.mjs';
import { photoQuality } from './tools/photo-quality.mjs';
import { megabytePhoneMemory } from './tools/spec-values.mjs';
import { goatScript } from './tools/analytics.mjs';
import { prerender, productRenderer } from './tools/prerender.mjs';
import { pack, unpackSource, groupCatalogue, catalogueSource, unpackCatalogueSource, restoreCatalogueBundleSource } from './tools/compact-data.mjs';
import { catalogueIndex } from './tools/catalogue-index.mjs';
import { canonicalColors, canonicalColorPhotos } from './tools/canonical-colors.mjs';
import { assertCaseStableBrands } from './tools/brand-integrity.mjs';
import { assertCatalogueData, assertPriceSnapshot } from './tools/catalogue-validation.mjs';
import {categorySeed,productSeedSource,fullCatalogueSource}from'./tools/product-startup.mjs';
const rd = f => fs.readFileSync(f, 'utf8');
const sourceProducts = JSON.parse(rd('data/phones.json'));
const phones = sourceProducts.filter(p => p.appliance?.type !== 'turkish_coffee');
assertCaseStableBrands(phones);
// Product photos, thumbnails and share cards live in Cloudflare R2 behind img.better.am (2026-11-07):
// together they were 900 MB of the 1.2 GB Pages upload, which kept timing out. They stay in git
// (the build reads them) and .github/workflows/pages.yml copies new ones to R2 before each deploy.
// IMG_HOST= (empty) keeps every path local, for a build opened straight from disk.
const IMG_HOST = process.env.IMG_HOST ?? 'https://img.better.am/';
const ON_R2 = /^\/?images\/(?:cut|thumb|social)\//;
// A replaced photo keeps its file name, so browsers and the CDN kept showing the old one for hours
// (owner, 28 Nov: Redmi Buds 6 Lite). Cut photos carry a short content hash; thumbnails already do.
const VTAG = new Map();
const vtag = s => { const f = s.replace(/^\//, '').split('?')[0]; if (!/^images\/cut\//.test(f)) return ''; if (!VTAG.has(f)) { let v = ''; try { v = '?v=' + crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex').slice(0, 8); } catch { } VTAG.set(f, v); } return VTAG.get(f); };
const pub = s => typeof s === 'string' && IMG_HOST && ON_R2.test(s) ? IMG_HOST + s.replace(/^\//, '') + vtag(s) : s;
// an image path as a page writes it: on R2 it is absolute, otherwise from the site root
const imgUrl = s => { const u = pub(s); return /^https?:/.test(u) ? u : '/' + String(u).replace(/^\//, ''); };
const IMG_ORIGIN = IMG_HOST ? ' ' + new URL(IMG_HOST).origin : '';
const heroPreviews = Object.fromEntries(Object.entries(fs.existsSync('data/photo-previews.json') ? JSON.parse(rd('data/photo-previews.json')) : {})
  .map(([file, v]) => [pub(file), { ...v, src: pub(v.src) }]));
const STR = { hy: {}, ru: {}, en: {} };
for (const s of JSON.parse(rd('data/strings.json'))) { STR.hy[s.key] = s.hy; STR.ru[s.key] = s.ru; STR.en[s.key] = s.en; }
// real shop offers from scrape.mjs; optional, the site falls back to estimates without it
const HISTORY = fs.existsSync('data/history.json') ? JSON.parse(rd('data/history.json')) : { points: {} };
const TERMS = JSON.parse(rd('data/terms.json'));
// Announced, not yet on sale. Kept OUT of phones.json on purpose: these have no spec sheet we
// can stand behind and no offer anyone can buy today, and inventing either is the one thing
// this catalogue must not do. A name, a shop's pre-order price and a date is all we know.
const COMING = fs.existsSync('data/coming.json') ? JSON.parse(rd('data/coming.json')) : { when: {}, items: [] };
// colour photos whose shape fights the main shot: fine on the product page, a lurch in the
// card carousel. Regenerate with: python tools/pageonly.py
const PAGEONLY = fs.existsSync('data/pageonly.json') ? JSON.parse(rd('data/pageonly.json')) : {};
// duplicate id -> the product it was folded into, written by tools/merge.mjs
const MERGED = fs.existsSync('data/merged.json') ? JSON.parse(rd('data/merged.json')) : {};
// articles, newest first; data/blog.json holds each in hy, ru and en
const BLOG = (fs.existsSync('data/blog.json') ? JSON.parse(rd('data/blog.json')) : []).sort((a, b) => b.date.localeCompare(a.date));
const PRICES = fs.existsSync('data/prices.json') ? JSON.parse(rd('data/prices.json')) : { shops: {}, offers: {} };
// owner 3 Dec: articles never name an Armenian shop. 'Pixel' is skipped - it is also Google's phone.
{ const names = Object.values(PRICES.shops || {}).map(v => v.name).filter(n => n && n.length > 2 && !/^pixel$/i.test(n));
  const re = names.length && new RegExp(`(?<![\\p{L}\\d.])(${names.map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\d])`, 'iu');
  const hits = re ? BLOG.flatMap(a => ['hy', 'ru', 'en'].flatMap(l => [a[l].title, a[l].lead, ...a[l].body.filter(s => !/^!(items|list|fig):/.test(s)),
    ...(a[l].faq || []).flatMap(f => [f.q, f.a])].filter(s => re.test(s)).map(s => `${a.id} (${l}): ${s.match(re)[0]}`))) : [];
  if (hits.length) throw new Error('Shop names in articles (not allowed):\n  ' + hits.join('\n  ')); }
// Shops whose offers are not shown, whatever the crawl kept (owner, 2026-11-08). AppZone's hosting
// account is suspended - every link opens "Account Suspended" - so its prices are hidden until its
// site works again; then remove it here. (scrape.mjs also drops a suspended shop on its own.)
// ipmobile: hidden for now (owner, 5 Dec 2026); its reads keep running, so removing it here brings it back.
const HIDDEN_SHOPS = new Set(['ipmobile']);
for (const [id, list] of Object.entries(PRICES.offers || {})) {
  const kept = list.filter(o => !HIDDEN_SHOPS.has(o.shop));
  if (kept.length !== list.length) PRICES.offers[id] = kept;
}
assertPriceSnapshot(PRICES);
assertCatalogueData(sourceProducts, PRICES.offers);
for (const product of sourceProducts) {
  if (product.appliance?.type !== 'turkish_coffee') continue;
  delete PRICES.offers[product.id];
  if (HISTORY.points) delete HISTORY.points[product.id];
}
// Publish each offer's verification day in Armenia. Older offers may only have a saved date.
const offerCheckDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Yerevan' });
for (const offers of Object.values(PRICES.offers || {})) {
  for (const offer of offers) {
    const checked = Date.parse(offer.checkedAt);
    if (Number.isFinite(checked)) offer.seen = offerCheckDay.format(checked);
  }
}
const COLOR_ALIASES = JSON.parse(rd('data/color-aliases.json'));
// A newer colour alias must work with snapshots produced before it was introduced.
for (const [id, offers] of Object.entries(PRICES.offers || {})) {
  if (!Object.hasOwn(COLOR_ALIASES, id)) continue;
  for (const offer of offers) {
    if (offer.color) [offer.color] = canonicalColors(id, [offer.color], COLOR_ALIASES);
  }
}
attachOfferConfigs(phones, PRICES.offers || {});
applyVlvTitleColors(phones, PRICES.offers || {}, COLOR_ALIASES);
// Popularity nobody set (unsure) was a flat default of 40 on 1,100 products, so "popular" sorted
// them in file order. How many shops stock a product is a real, nightly-updated signal. It used to
// replace the estimate outright, capped at 60, so a Galaxy S26 Ultra in 14 shops (estimate 92) sat at
// 60 under every hand-set iPhone and the front page was all Apple (owner, 4 Dec). Now the estimate
// and the shop signal (1 shop -> 19, 15+ shops -> 90) count half each. A number set by hand is never touched.
for (const p of phones) if ((p.unsure || []).includes('popularity'))
  p.popularity = Math.round(((p.popularity || 40) + Math.min(90, 14 + 5 * new Set((PRICES.offers[p.id] || []).map(o => o.shop)).size)) / 2);
// Blog price guides (owner, 2026-11-13): "!list:cat=phone&brand=Apple&max=200000&n=8" in an
// article body is resolved here, on every build, into "!items:<id>,<id>,..." - the products that
// match, cheapest in-stock offer first. Both the app and the static b/ pages render !items as
// product cards, so "the cheapest X today" is true on the day it is read, not the day it was written.
// Keys: cat, brand, type (appliance.type), size (display inches), min, max (AMD), q (regex on the
// name and aliases), shops (at least this many shops), hz (display refresh at least), n (default 8),
// sort=price|shops|drop (shops: most shops first; drop: the real price drops, biggest first).
const lowNow = (id, ready = false) => { const l = (PRICES.offers[id] || []).filter(o => o.inStock !== false && o.price > 0 && (!ready || !o.preorder)); return l.length ? Math.min(...l.map(o => o.price)) : null; };
const shopsNow = id => new Set((PRICES.offers[id] || []).filter(o => o.inStock !== false).map(o => o.shop)).size;
const GUIDES_H = { hy: 'Գների ուղեցույցներ', ru: 'Гиды по ценам', en: 'Price guides' };
const blogList = (spec, ready = false, list = phones) => {
  const q = Object.fromEntries(new URLSearchParams(spec));
  const re = q.q ? new RegExp(q.q, 'i') : null, n = +q.n || 8;
  const hits = list.filter(p => {
    const lo = lowNow(p.id, ready);
    if (lo == null || (ready && !productImage(p))) return false;
    if (ready && /iphone/i.test(p.name || '')) return false;   // gift guides (ready=giftGuide): owner 2 Dec - the latest iPhones are not gift ideas
    if (q.cat && !q.cat.split(',').includes(p.category === 'earbuds' ? 'headphones' : p.category)) return false;
    if (q.brand && !q.brand.split(',').some(b => b.toLowerCase() === String(p.brand).toLowerCase())) return false;
    if (q.type && !q.type.split(',').includes(p.appliance?.type)) return false;
    if (q.size && Math.round(p.display?.size || 0) !== +q.size) return false;
    if (q.min && lo < +q.min) return false;
    if (q.max && lo > +q.max) return false;
    if (q.shops && shopsNow(p.id) < +q.shops) return false;
    if (q.hz && (p.display?.refresh || 0) < +q.hz) return false;
    if (q.sort === 'drop' && !DROPS.some(d => d.id === p.id)) return false;
    if (re && !re.test([p.brand, p.name, ...(p.aliases || [])].join(' '))) return false;
    return true;
  });
  const fall = id => { const d = DROPS.find(x => x.id === id); return d ? d.fall / (d.lo + d.fall) : 0; };
  hits.sort(q.sort === 'drop' ? (a, b) => fall(b.id) - fall(a.id) : q.sort === 'shops' ? (a, b) => shopsNow(b.id) - shopsNow(a.id) || lowNow(a.id, ready) - lowNow(b.id, ready) : q.sort === 'popular' ? (a, b) => (b.popularity || 0) - (a.popularity || 0) || lowNow(a.id, ready) - lowNow(b.id, ready) : (a, b) => lowNow(a.id, ready) - lowNow(b.id, ready));
  return hits.slice(0, n).map(p => p.id);
};

// The shop's own page title rides along in prices.json because the capacity re-derivation reads
// it, but nothing in the app renders it - and inlining it puts a shop's marketing copy
// ("... - Warranty - AllSell") into our page and adds weight for nothing.
// ...and the id, which every offer repeated although the offers are already stored UNDER that
// id. 4,949 copies of a key the reader is holding anyway: 135 KB of the page, for nothing. The
// one place that read it had the product in scope all along.
// inStock, seeded and simFromPage are the crawler's bookkeeping, and an empty field reads the same
// as a missing one everywhere the app looks: ~100 KB of the page for nothing.
for (const list of Object.values(PRICES.offers || {})) for (const o of list) {
  delete o.title; delete o.sku; delete o.image; delete o.id; delete o.seeded; delete o.simFromPage; delete o.specReviewed; delete o.specConflict;
  for (const k of Object.keys(o)) if (o[k] == null || o[k] === '') delete o[k];
}

// Prices that really fell, for the front page. The history's first weeks grew from one shop to
// nine for a new iPhone and the cheapest price fell with every shop added: that is coverage, not
// a price cut. So a fall counts only across the latest run of days on which the SAME number of
// shops was read, the run has to be a week long, the fall at least 5%, and the cheapest offer
// today has to be the price the history ends on. Worked out here because the served page does not
// carry the history until a product page asks for it.
const DROPS = [];
for (const p of phones) {
  const pts = (HISTORY.points || {})[p.id], offs = ((PRICES.offers || {})[p.id] || []).slice().sort((a, b) => a.price - b.price);
  if (!pts || pts.length < 7 || !offs.length) continue;
  const last = pts[pts.length - 1];
  if (last.lo !== offs[0].price || last.shops < 2) continue;   // one shop flipping between two listings is noise
  let i = pts.length - 1;
  // A shop leaving (owner removed Vesta/ASBC 28 Nov) can only raise the lowest price, never fake a fall,
  // so earlier days with MORE shops stay in the run; only a new shop arriving starts it again.
  // ...and the walk stops at the first day a shop joined, wherever the count ends (review 29 Nov)
  while (i > 0 && pts[i - 1].shops >= last.shops && pts[i].shops <= pts[i - 1].shops) i--;
  const run = pts.slice(i);
  if (run.length < 7) continue;
  // the LAST day the higher price was seen, so a price that bounced back up and down again is
  // dated from its latest fall, not its first
  const top = run.reduce((a, b) => b.lo >= a.lo ? b : a);
  // A spike then a return is not a fall: BaByliss ST394E went 24 900 -> 34 900 -> 27 900 and Sony K-75S30
  // 549 990 -> 759 900 -> 549 900. The fall counts from the lowest price before the peak, not from the peak.
  if (run.some(v => v.lo < last.lo)) continue;
  const base = Math.min(...run.slice(0, run.lastIndexOf(top) + 1).map(v => v.lo));
  if ((base - last.lo) / base < 0.05) continue;
  DROPS.push({ id: p.id, lo: last.lo, since: top.d, fall: base - last.lo, run: run.map(v => v.lo),
    loShop: offs[0].shop, shops: last.shops, pop: p.popularity || 0 });
}
DROPS.sort((a, b) => b.pop - a.pop);
// The one price badge on every card (owner 11-21): the last move of the cheapest price, green down /
// red up, shown for 7 days after that move and gone if nothing changes in that week. Only when the
// history ends on the latest day, today's point is today's cheapest offer, the two points around the
// move are at most 3 days apart, and the move is under half (the history guard drops bigger jumps).
{
  const pts0 = Object.values(HISTORY.points || {}).map(v => v[v.length - 1]?.d).filter(Boolean).sort();
  const latest = pts0[pts0.length - 1];
  for (const p of phones) {
    const pts = (HISTORY.points || {})[p.id], offs = (PRICES.offers || {})[p.id] || [];
    if (!pts || pts.length < 2 || !offs.length) continue;
    const a = pts[pts.length - 1];
    if (a.d !== latest || a.lo !== Math.min(...offs.map(o => o.price))) continue;
    let i = pts.length - 1;
    while (i > 0 && pts[i - 1].lo === pts[i].lo) i--;
    if (i === 0) continue;
    const moved = pts[i], before = pts[i - 1];
    if (Date.parse(latest) - Date.parse(moved.d) > 7 * 864e5) continue;
    if (Date.parse(moved.d) - Date.parse(before.d) > 3 * 864e5) continue;
    const pct = (moved.lo - before.lo) / before.lo * 100;
    if (Math.abs(pct) < 50) { p.dchg = Math.abs(pct) < 1 ? Math.round(pct * 10) / 10 : Math.round(pct); }
  }
}

// A configuration a shop actually sells is a real configuration. phones.json carries the spec
// sheet, which lags: the MacBook Pro 14 sells at 512 GB, the Pixel 11 Pro XL at 12/256, and
// neither was listed, so their cheapest offers could not be selected or even seen.
for (const p of phones) {
  if (p.variantUnit === 'mm') continue;                    // watch case sizes are not capacities
  const seen = new Set((p.variants || []).map(v => `${v.ram ?? ''}|${v.storage ?? ''}`));
  const add = [];
  for (const o of (PRICES.offers && PRICES.offers[p.id]) || []) {
    // A shop typo is not a configuration, and neither is one number sitting in two fields: viva
    // published the whole Galaxy S26 range with the RAM copied into the capacity column, and this
    // minted "12 GB" and "16 GB" buttons in the STORAGE row of an S26 Ultra. Nothing in this
    // catalogue stores less than the 32 GB of a Galaxy Tab A8, so below that it is a memory size
    // that has wandered, not a disk.
    if (!(o.storage >= 32 && o.storage <= 8192)) continue;
    if (o.ram != null && o.storage === o.ram) continue;
    const compatible = (p.variants || []).filter(v => v.storage === o.storage && (o.size == null || v.size == null || v.size === o.size));
    const knownRAM = [...new Set(compatible.map(v => v.ram).filter(v => v != null))];
    const ram = o.ram ?? (knownRAM.length === 1 ? knownRAM[0] : null);
    if (ram == null && (p.variants || []).some(v => v.ram != null)) continue;
    const k = `${ram ?? ''}|${o.storage}`;
    if (seen.has(k)) continue;
    seen.add(k);
    add.push({ ram, storage: o.storage, ...(o.size != null ? { size: o.size } : {}), priceAmd: o.price });
  }
  if (add.length) {
    p.variants = [...(p.variants || []), ...add]
      .sort((a, b) => (a.storage || 0) - (b.storage || 0) || (a.ram || 0) - (b.ram || 0));
  }
}

// Nothing here is sold with one gigabyte of storage. A "1" in that column is a terabyte whose
// unit got dropped on the way in - 83 laptops shipped that way and every one of them published
// "1 GB" on its page. The importer that did it was a one-off script, so the guard lives at the
// gate every product must pass rather than in whatever writes phones.json next. Watches and
// video cards measure something else in that field, and say so with variantUnit.
// The other way this goes wrong: a shop writes the configuration as "12/512GB" and the figure on
// the LEFT of the slash is taken. 8 and 12 clear the guard above, so the RAM ships as the capacity
// - and scrape.mjs then refuses every title that states a real one, leaving the product
// unreachable and the next import proposing a duplicate of it. No phone, tablet or laptop is sold
// with under 32 GB; a Kindle at 16 GB and an RTX 4060 at 8 GB are neither, so the floor is per
// category. Warned rather than refused: each one is settled by reading a shelf, not by a rule.
const RAMISH = [];
for (const p of phones)
  for (const v of p.variants || []) {
    if (!p.variantUnit && v.storage != null && v.storage < 8 && !megabytePhoneMemory(p, v)) {
      console.error(`build: ${p.id} says ${v.storage} GB of storage - a dropped TB?`);
      process.exit(1);
    }
    if (!p.variantUnit && v.storage != null && v.storage < 32 && !megabytePhoneMemory(p, v) &&
        ['phone', 'tablet', 'laptop', 'desktop'].includes(p.category))
      RAMISH.push(`${p.id} (${p.category}) ${v.storage} GB`);
  }
if (RAMISH.length)
  console.warn(`  ! ${RAMISH.length} variant(s) hold what looks like RAM in the storage field: ` +
               RAMISH.slice(0, 8).join(', ') + (RAMISH.length > 8 ? ` +${RAMISH.length - 8} more` : ''));

// No price, no entry. A comparison with nothing to compare is an empty page wearing a product's
// name. Warned rather than refused, because a shop that was down on crawl day also leaves a
// product with no offers, and that is a bad day rather than a product gone: node tools/prune.mjs
// decides, after a clean crawl.
{
  const dead = phones.filter(p => !((PRICES.offers || {})[p.id] || []).length);
  if (dead.length) console.warn(`  ! ${dead.length} product(s) nothing sells - node tools/prune.mjs: ` +
    dead.slice(0, 6).map(p => p.id).join(', ') + (dead.length > 6 ? ', ...' : ''));
}


// A price series for a product that left the catalogue is dead weight nothing can render.
for (const k of Object.keys(HISTORY.points || {}))
  if (!phones.some(p => p.id === k)) { console.warn('  ! history for a product not in the catalogue:', k); delete HISTORY.points[k]; }

// transparent cutouts made by tools/cutout.mjs: images/cut/<phoneId>__<colourSlug>.webp
// "<id>__main.webp" is the default shot; the rest are per-colour.
const CUT = 'images/cut';
const photoProductIds = new Set(phones.map(p => p.id));
const cutFiles = fs.existsSync(CUT) ? fs.readdirSync(CUT).filter(f => f.endsWith('.webp') && photoProductIds.has(f.split('__')[0])) : [];

// small: the 600 px copy where one exists. The product page wants the full-size colour shot;
// the card cycling through the same colours in a 123 px box does not.
// The same 600px floor tools/cutout.py mattes to; a floor of its own here would build cutouts the
// page cannot show. (A temporary 500px floor for unpopular products ran 2026-09-21 to 10-04.)
const colourFloor = () => 600;

const DUPES = fs.existsSync('data/photo-dupes.json') ? JSON.parse(rd('data/photo-dupes.json')) : {};
// The refresh already canonicalizes shop offers. Apply the same curated names to product
// choices so obsolete aliases do not survive as duplicate, disabled swatches.
for (const p of phones) p.colors = canonicalColors(p.id, p.colors, COLOR_ALIASES);
const colourSlug = c => String(c).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function cutMap(inline, small) {
  const m = {};
  for (const f of cutFiles) {
    const [id, rest] = f.replace(/\.webp$/, '').split('__');
    if (!id || !rest) continue;
    // 600px is the catalogue's floor for any photo. This used to be a fraction of the main
    // shot's width, which punished the good main shots: the Fold 8's 719px colours were thrown
    // out against its 1200px main while the Ultra's 937px ones squeaked past the same ratio.
    // A verified lower-resolution colour photo still answers a colour selection.
    // Never substitute another finish solely because its image is larger.
    // colours whose photo is another colour's photo (tools/photo-dupes.py): a dot for them would
    // show the wrong colour, so they have no colour photo until a real one is supplied
    if (rest !== 'main' && (DUPES[id] || []).includes(rest)) continue;
    (m[id] ||= {})[rest] = inline
      ? 'data:image/webp;base64,' + fs.readFileSync(`${CUT}/${f}`).toString('base64')
      : `${CUT}/${f}`;
  }
  for (const id of Object.keys(m)) m[id] = canonicalColorPhotos(id, m[id], COLOR_ALIASES);
  return m;
}
const productImages = cutMap(false);
const productImage = p => (p.colors || []).map(c => productImages[p.id]?.[colourSlug(c)]).find(Boolean)
  || productImages[p.id]?.main || Object.values(productImages[p.id] || {})[0] || null;

// the blog's live lists (blogList, above) - resolved here after price and image data are available
for (const a of BLOG) for (const lang of ['hy', 'ru', 'en']) if (a[lang]?.body)
  a[lang].body = a[lang].body.map(s => s.startsWith('!list:') ? '!items:' + blogList(s.slice(6), a.giftGuide).join(',') : s);


// The photo backlog, published. Every build writes what still needs a picture to a file that
// goes live with the site, so whoever is finding images can read the current list over HTTP
// instead of being handed a stale copy:
//     https://better.am/data/photos-needed.json
//
// Two different jobs, and they are not interchangeable. MISSING is a grey box on the page.
// TOO SMALL needs a LARGER ORIGINAL and never an enlargement - a 545px picture stretched to 600
// is the same picture with softer edges, which is the trade this floor exists to refuse.
{
  const FLOOR = 600;
  const metrics = fs.existsSync('data/photo-native-metrics.json') ? JSON.parse(rd('data/photo-native-metrics.json')) : {};
  const need = [];
  for (const p of phones) {
    // a product shown by its colour photos alone (no __main) is not missing: the card uses them
    const f = productImage(p) || `${CUT}/${p.id}__main.webp`;
    const shops = new Set(((PRICES.offers || {})[p.id] || []).map(o => o.shop)).size;
    const row = { id: p.id, brand: p.brand, name: p.name, category: p.category, shops,
                  // what to type into an image search to find the right thing
                  query: `${p.brand} ${p.name}`.replace(/\s+/g, ' ').trim() };
    if (!fs.existsSync(f)) { need.push({ ...row, what: 'missing', width: 0 }); continue; }
    const quality = photoQuality(f, metrics);
    if (quality.state !== 'adequate') need.push({ ...row, what: quality.state, file: f, ...quality });
  }
  // the ones people actually land on first: a missing photo costs most where the shops agree
  need.sort((a, b) => (a.what === b.what ? 0 : a.what === 'missing' ? -1 : 1)
    || b.shops - a.shops || (b.width ? 1 : 0) - (a.width ? 1 : 0) || a.id.localeCompare(b.id));
  // Colours a buyer can pick that have no photo of their own: the page keeps another colour's
  // picture and says "Photo may show another colour". Same rule as colorPhoto() in _app.js - a
  // main shot only answers a product with one colour. Wrong-colour photos: tools/colour-check.py.
  const colourGaps = [];
  for (const p of phones) {
    const ph = productImages[p.id] || {}, palette = [...new Set((p.colors || []).map(colourSlug))];
    const lone = palette.length === 1 && ph.main && Object.keys(ph).every(k => k === 'main' || k === palette[0] || k.startsWith(palette[0] + '-'));
    const gaps = (p.colors || []).filter(c => !ph[colourSlug(c)] && !lone);
    if (gaps.length) colourGaps.push({ id: p.id, brand: p.brand, name: p.name,
      shops: new Set(((PRICES.offers || {})[p.id] || []).map(o => o.shop)).size, colours: gaps });
  }
  colourGaps.sort((a, b) => b.shops - a.shops || a.id.localeCompare(b.id));
  fs.writeFileSync('data/photos-needed.json', JSON.stringify({
    generated: new Date().toISOString().slice(0, 10),
    floorPx: FLOOR,
    measurement: 'native visible product long edge, alpha > 128; SHA256-bound to cutout',
    note: 'Images below600px visible native long edge need a larger exact original, never enlargement. Unmeasured/stale cutouts need tools/thumbnails.py. Identity, finish and cutout quality still require visual review.',
    unmeasured: need.filter(n => n.what === 'unmeasured').length,
    total: phones.length,
    missing: need.filter(n => n.what === 'missing').length,
    tooSmall: need.filter(n => n.what === 'too small').length,
    products: need,
    colourPhotosMissing: colourGaps.reduce((n, g) => n + g.colours.length, 0),
    colourPhotos: colourGaps,
  }, null, 1));
  console.log(`  photos-needed.json: ${need.filter(n => n.what === 'missing').length} missing, ` +
              `${need.filter(n => n.what === 'too small').length} under ${FLOOR}px visible body, ${need.filter(n => n.what === 'unmeasured').length} unmeasured, ` +
              `${colourGaps.reduce((n, g) => n + g.colours.length, 0)} colour(s) on ${colourGaps.length} product(s) without their own photo`);
}



// The stylesheet must balance. One brace left open by a merge put every rule after it inside
// "@media (max-width:760px)", and the whole desktop site shipped unstyled; one stray "}" makes a
// browser drop the rule after it. Neither shows up as an error anywhere - so the build refuses.
{
  const s = rd('_shell.html'), css = s.slice(s.indexOf('<style>'), s.indexOf('</style>'))
    .replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, ' ')).replace(/"[^"\n]*"|'[^'\n]*'/g, q => q.replace(/[{}]/g, ' '));
  const base = s.slice(0, s.indexOf('<style>')).split('\n').length - 1;
  let depth = 0, line = 1, opened = [];
  for (const c of css) {
    if (c === '\n') line++;
    if (c === '{') opened.push(line + base), depth++;
    if (c === '}') { if (!depth) { console.error(`build: _shell.html line ${line + base} closes a block that was never opened`); process.exit(1); } depth--; opened.pop(); }
  }
  if (depth) { console.error(`build: _shell.html line ${opened.pop()} opens a block that is never closed`); process.exit(1); }
}

// One check: pull the real tr() out of _app.js and prove the dictionary fires.
// If a term stops matching (bad boundary, key typo) the build fails here, not in the browser.
{
  const src = rd('_app.js');
  const a = src.indexOf('const TERMKEYS'), b = src.indexOf('/* TR_END */');
  // indexOf returns -1 on a renamed marker, and slice(-1, n) would build a bogus function that
  // either throws somewhere unrelated or passes while asserting nothing.
  if (a < 0 || b <= a) { console.error('build: cannot find the tr() markers in _app.js (const TERMKEYS / TR_END)'); process.exit(1); }
  const body = src.slice(a, b);
  const tr = new Function('TERMS', body + '; return tr;')(TERMS);
  const cases = [
    ['Octa-core (2x2.0 GHz Cortex-A75 & 6x1.8 GHz Cortex-A55)', 'hy', 'Ութմիջուկ (2x2.0 GHz Cortex-A75 & 6x1.8 GHz Cortex-A55)'],
    ['Aluminum frame, glass back', 'ru', 'Алюминиевая рамка, стеклянная задняя панель'],
    ['Awesome Lime', 'hy', 'Լայմ'],
    ['Titanium Jetblack', 'ru', 'Титановый Глубокий чёрный'],
    ['Nano-SIM + eSIM', 'en', 'Nano-SIM + eSIM'],
  ];
  for (const [input, lang, want] of cases) {
    const got = tr(input, lang);
    if (got !== want) { console.error(`terms: ${lang} "${input}"
  got  ${got}
  want ${want}`); process.exit(1); }
  }
  console.log('terms self-test: ' + cases.length + ' checks pass');
}

// The app's own checks. Run here so a build cannot ship logic that fails them; the scraper had
// 96 checks and the 1800 lines a visitor touches had none.
{
  const r = spawnSync(process.execPath, ['tools/app-test.mjs'], { encoding: 'utf8' });
  process.stdout.write(r.stdout || '');
  if (r.status !== 0) { process.stderr.write(r.stderr || ''); process.exit(1); }
}

// SEO. The router lives in the hash, so a crawler only ever sees ONE url - there is no point
// emitting a sitemap of #/p/... fragments, because fragments are not indexed as separate pages.
// What does carry weight on a single page: a real title and description, the social card, a
// canonical, and an ItemList that names the products and their cheapest Armenian price.
const SITE = 'https://better.am/';
const pricesOf = p => ((PRICES.offers && PRICES.offers[p.id]) || [])
  .map(o => o.price).filter(Number.isFinite);
const bestOf = p => { const l = pricesOf(p); return l.length ? Math.min(...l) : p.priceAmd; };
// A single Offer says "this costs X" and throws away the two facts this site exists to publish:
// how many shops sell it and what the spread is. AggregateOffer carries both, and it is what
// earns a price range in a search result rather than one bare number.
// Better.am is not a merchant: always an AggregateOffer over the shops, one Offer per shop (its
// cheapest) with that shop as seller, so Google reads a comparison, not an incomplete merchant
// listing (audit 2026-11-28). No ratings: we have none.
const offerOf = p => {
  const all = ((PRICES.offers && PRICES.offers[p.id]) || []).filter(o => Number.isFinite(o.price));
  if (!all.length) return undefined;
  const best = new Map();
  for (const o of all) if (!best.has(o.shop) || o.price < best.get(o.shop).price) best.set(o.shop, o);
  const per = [...best.values()].sort((a, b) => a.price - b.price);
  return {
    '@type': 'AggregateOffer', priceCurrency: 'AMD',
    lowPrice: Math.min(...all.map(o => o.price)), highPrice: Math.max(...all.map(o => o.price)), offerCount: per.length,
    offers: per.map(o => ({ '@type': 'Offer', priceCurrency: 'AMD', price: o.price,
      seller: { '@type': 'Organization', name: (PRICES.shops && PRICES.shops[o.shop] && PRICES.shops[o.shop].name) || o.shop },
      ...(o.inStock === true ? { availability: 'https://schema.org/InStock' } : {}),
      ...(o.url && /^https?:\/\//.test(o.url) ? { url: o.url } : {}) })),
  };
};
const SEO = {
  url: SITE,
  img: 'images/social/better-am.jpg',
  title: 'Better.am — սարքերի գների համեմատություն Հայաստանում',
  desc: 'Համեմատեք հեռախոսների, նոութբուքերի և այլ սարքերի գները Հայաստանի խանութներում և գտեք լավագույն առաջարկը։',
  ld: {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Better.am',
    // the 50 most popular: every product now has its own page, which is where a crawler finds it
    numberOfItems: Math.min(50, phones.length),
    itemListElement: phones.filter(p => pricesOf(p).length && productImage(p)).sort((a, b) => (b.popularity || 0) - (a.popularity || 0)).slice(0, 50).map((p, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': 'Product',
        name: (p.name.toLowerCase().startsWith(p.brand.toLowerCase()) ? p.name : p.brand + ' ' + p.name),
        brand: { '@type': 'Brand', name: p.brand },
        category: p.category || 'phone',
        ...(productImage(p) ? { image: SITE + productImage(p) } : {}),
        url: SITE + 'p/' + p.id + '/',
        offers: (({ offers, ...summary }) => summary)(offerOf(p))  // per-shop offers live on the product page; the home stays light
      }
    }))
  }
};

// A static site on GitHub Pages knows nothing about its own visitors: no server, no log anyone
// can read. Counting them needs a third party, so which one is a file and not a code change,
// and with no file there is no counter, no third-party request and no change to the policy
// below. data/analytics.json: { "provider": "umami", "id": "<site id>", "host": "<origin>" }
// or { "provider": "goatcounter", "id": "<your code>" }.
const AN = fs.existsSync('data/analytics.json') ? JSON.parse(rd('data/analytics.json')) : null;
const COUNTER = !AN?.provider ? { tag: '', script: [], connect: [], img: [] }
  : AN.provider === 'umami' ? {
      tag: `<script defer src="${AN.host || 'https://cloud.umami.is'}/script.js" data-website-id="${AN.id}"><\/script>`,
      script: [AN.host || 'https://cloud.umami.is'], connect: [AN.host || 'https://cloud.umami.is'], img: [] }
  : AN.provider === 'goatcounter' ? {
      tag: `<script defer src="/data/site-analytics.js"><\/script>`,
      script: ['https://gc.zgo.at'], connect: [`https://${AN.id}.goatcounter.com`], img: [`https://${AN.id}.goatcounter.com`] }
  : (() => { throw new Error('data/analytics.json: unknown provider ' + AN.provider); })();
if (AN) console.log(`visitor counter: ${AN.provider}`);
if (AN?.provider === 'goatcounter') fs.writeFileSync('data/site-analytics.js', goatScript(AN.id));
if (AN?.googleMeasurementId) {
  if (!/^G-[A-Z0-9]+$/.test(AN.googleMeasurementId)) throw new Error('Invalid Google Analytics measurement ID');
  COUNTER.tag += `\n<script defer src="/data/site-google-analytics.js" data-meta-pixel="${!!AN.metaPixelId}"><\/script>`;
  COUNTER.script.push('https://www.googletagmanager.com');
  COUNTER.img.push('https://www.googletagmanager.com', 'https://*.google-analytics.com');
  COUNTER.connect.push('https://www.google-analytics.com', 'https://*.google-analytics.com', 'https://www.googletagmanager.com');
  fs.writeFileSync('data/site-google-analytics.js', rd('tools/google-analytics.js').replaceAll('G-VN0T8DTQWX', AN.googleMeasurementId));
}
if (AN?.metaPixelId) {
  if (!/^\d+$/.test(AN.metaPixelId)) throw new Error('Invalid Meta Pixel ID');
  COUNTER.tag += `\n<script defer src="/data/site-meta-pixel.js"><\/script>`;
  COUNTER.script.push('https://connect.facebook.net');
  COUNTER.connect.push('https://www.facebook.com');
  COUNTER.img.push('https://www.facebook.com');
  fs.writeFileSync('data/site-meta-pixel.js', rd('tools/meta-pixel.js').replaceAll('1658738078984776', AN.metaPixelId));
}

// DataFast (owner, 2026-10-09): their tag as given, on every page that carries COUNTER.tag
if (AN?.datafast) {
  if (!/^dfid_[A-Za-z0-9]+$/.test(AN.datafast.websiteId)) throw new Error('Invalid DataFast website id');
  COUNTER.tag += `
<script defer data-website-id="${AN.datafast.websiteId}" data-domain="${AN.datafast.domain}" src="https://datafa.st/js/script.js"></script>`;
  COUNTER.script.push('https://datafa.st');
  COUNTER.connect.push('https://datafa.st');
}

const THEME_JS = `try{var _t=JSON.parse(localStorage.getItem('better.v2')||localStorage.getItem('mycatalog.v2')||'{}').theme;if(_t&&_t!=='auto')document.documentElement.dataset.theme=_t}catch(e){}`;
const sha = js => "'sha256-" + crypto.createHash('sha256').update(js, 'utf8').digest('base64') + "'";

// GitHub Pages serves no custom headers, so the policy has to travel in the document. Both
// inline scripts are named by HASH rather than allowed wholesale with 'unsafe-inline': the page
// then cannot run a script this build did not produce, which is the point of having a CSP at all
// on a page that renders scraped shop names. Styles still need 'unsafe-inline' - the colour
// swatches carry a style attribute - and img-src keeps data: for the embedded build.
// connect-src is 'self' and nothing more. It was 'none', which is the right answer for a page
// that fetches nothing; the served build now fetches data/verdicts.json and data/history.json
// from its own origin when somebody opens a product page. 'self' permits exactly those two
// and no destination off this site, so nothing the page holds can be sent anywhere.
// frame-ancestors is NOT here: a meta element cannot deliver it and the browser logs an error
// on every load. Clickjacking cover would need a real header, which GitHub Pages does not serve.
// A stable, crawlable square PNG lets search engines discover the brand icon.
const FAVICON = '/images/favicon-96.png';
const HEAD_OPEN = appJs => `<!doctype html>
<html lang="hy"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' ${sha(THEME_JS)} ${sha(ROUTE_START_JS)} ${sha(appJs)}${COUNTER.script.map(h => ' ' + h).join('')}; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:${IMG_ORIGIN}${COUNTER.img.map(h => ' ' + h).join('')}; connect-src ${["'self'", ...COUNTER.connect].join(' ')};  manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="strict-origin-when-cross-origin">
<link rel="icon" href="/favicon.ico?v=2" sizes="48x48">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#F7F3EC" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#12151D" media="(prefers-color-scheme: dark)">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Better.am">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="icon" type="image/png" sizes="96x96" href="${FAVICON}?v=2">
<link rel="icon" type="image/png" sizes="192x192" href="/images/favicon-192.png?v=2">
<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=2">
<meta name="description" content="${SEO.desc}">
<link rel="canonical" href="${SEO.url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Better.am">
<meta property="og:locale" content="hy_AM">
<meta property="og:locale:alternate" content="ru_RU">
<meta property="og:locale:alternate" content="en_US">
<meta property="og:title" content="${SEO.title}">
<meta property="og:description" content="${SEO.desc}">
<meta property="og:url" content="${SEO.url}">
<meta property="og:image" content="${SEO.url}${SEO.img}?v=${crypto.createHash('sha256').update(fs.readFileSync(SEO.img)).digest('hex').slice(0, 12)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:alt" content="Better.am — electronics price comparison in Armenia">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${SEO.title}">
<meta name="twitter:description" content="${SEO.desc}">
<meta name="twitter:image" content="${SEO.url}${SEO.img}">
<script type="application/ld+json">${JSON.stringify([homeListLD('hy'),
  { '@context': 'https://schema.org', '@type': 'WebSite', '@id': SITE + '#website', name: 'Better.am', alternateName: 'better.am', url: SITE, inLanguage: ['hy', 'ru', 'en'] },
  { '@context': 'https://schema.org', '@type': 'Organization', '@id': SITE + '#organization', name: 'Better.am', url: SITE, logo: SITE + 'images/brand-icon-512.png', sameAs: ['https://www.instagram.com/better__am/', 'https://www.facebook.com/profile.php?id=61595532145841'] }
]).replace(/</g, String.fromCharCode(92) + "u003c")}<\/script>
${alts('')}
<style>body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style>
<script>${THEME_JS}<\/script>
<script>${ROUTE_START_JS}<\/script>
${COUNTER.tag}
`;
const HEAD_CLOSE = `</head><body>
`;

// The artifact platform supplies its own <head>, so the fragment build stays as-is. The
// standalone files are whole documents, and there <title>/<link>/<style> were landing in
// <body> - valid only because browsers hoist them, and it delays the webfont.
// The shell ships a placeholder <title> so the file opens sensibly on its own; the build puts
// the real one in. _app.js overwrites document.title per route, so this is what a crawler and
// the first paint see, and it is the line a search result prints.
function preloadImage(tag, media) {
    const attr = key => tag?.match(new RegExp(`\\b${key}="([^"]+)"`))?.[1];
    const set = attr('srcset')?.replace(/(^|,\s*)(images\/)/g, '$1/$2');
    const sizes = attr('sizes');
    const single = set && !/\s/.test(set);
    const src = (single ? set : attr('src'))?.replace(/^images\//, '/images/');
    if (!set && !src) return '';
    return `<link rel="preload" as="image"${media ? ` media="${media}"` : ''}${set && !single ? ` imagesrcset="${set}"${sizes ? ` imagesizes="${sizes}"` : ''}` : ` href="${src}"`} fetchpriority="high">`;
}

function seoTitle(shell) {
  // Font declarations are tiny; inline them so first paint needs no CSS round trip.
  const fonts = rd('fonts/fonts.css').replace(/url\(([^)]+)\)/g, 'url(/fonts/$1)');
  const preload = '<link rel="preload" href="/fonts/noto-sans-armenian-armenian-16.woff2" as="font" type="font/woff2" crossorigin>';
  return shell.replace('<title>Better.am</title>', `<title>${SEO.title}</title>`)
    // every photo comes from img.better.am: open that connection while the HTML is still parsing
    .replace('<link rel="stylesheet" href="fonts/fonts.css">', `<link rel="preconnect" href="https://img.better.am">${preload}<style>${fonts}</style>`)
    .replace(/<style>([\s\S]*?)<\/style>/g, (_, css) =>
      `<style>${transformSync(css, { loader: 'css', minify: true, legalComments: 'none' }).code}</style>`);
}

function splitShell(shell) {
  const i = shell.lastIndexOf('</style>');
  return i < 0 ? { head: '', body: shell } : { head: shell.slice(0, i + 8), body: shell.slice(i + 8) };
}

// rAF runs just before the first frame, the timeout just after it.
// A saved English/Russian choice used to paint the Armenian home first, then repaint; go to the right page before paint.
const ROUTE_START_JS = `(function(){try{var lp=location.pathname;if((lp==='/'||lp==='/index.html')&&!/[?&]lang=/.test(location.search)){var r=localStorage.getItem('better.v2'),o=localStorage.getItem('mycatalog.v2'),sl=r?(JSON.parse(r)||{}).lang:null;if(!r&&!o&&/^ru\\b/i.test((navigator.languages&&navigator.languages[0])||navigator.language||''))sl='ru';if(sl==='en'||sl==='ru'){location.replace('/'+sl+'/'+location.search+location.hash);return}}}catch(e){}var h=location.hash,p=location.pathname.match(/\\/p\\/([a-z0-9-]+)\\/?$/);if(h.indexOf('#/')===0&&h!=='#/'&&!(p&&h==='#/p/'+p[1])){document.documentElement.classList.add('route-pending');var l=(new URLSearchParams(location.search)).get('lang')||document.documentElement.lang;document.documentElement.dataset.routeLabel=h==='#/compare'?({hy:'Համեմատություն',ru:'Сравнение',en:'Compare'})[l]||'Compare':({hy:'Բեռնվում է…',ru:'Загрузка…',en:'Loading…'})[l]||'Loading…'}})();`;
const BOOT_JS = rd('tools/site-boot.js');

function writeBundle(file, content) {
  const temporary = file + '.tmp-' + process.pid;
  try { fs.writeFileSync(temporary, content); fs.renameSync(temporary, file); }
  finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
  const hash = crypto.createHash('sha256').update(content).digest('hex').slice(0, 10);
  const fingerprinted = file.replace(/(\.[^.]+)$/, `.${hash}$1`);
  if (!fs.existsSync(fingerprinted)) fs.writeFileSync(fingerprinted, content);
  return `${fingerprinted}?v=${hash}`;
}
let renderProduct;
const detailUrlsById = new Map();
const productSeedUrls = new Map();
function build({ inline, standalone }) {
  const colors = cutMap(inline);
  // the same colour shots at 600 px, for the card that cycles through them in a 123 px box
  // Cards show the very photo the product page shows (owner, 2026-10-02): a separate thumbnail
  // set kept drifting out of step with it, so there is none - THUMB() falls through to IMG().
  const derived = fs.existsSync('data/thumbnails.json') ? JSON.parse(rd('data/thumbnails.json')) : {};
  const small = f => {
    const dest = derived[f];
    if (!dest || !fs.existsSync(dest) || !fs.existsSync(dest.replace(/\.webp$/, '-240.webp')) || !fs.existsSync(f)) return f;
    const digest = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 12);
    return dest.endsWith('-' + digest + '.webp') ? dest : f;
  };
  const colorThumbs = inline ? {} : Object.fromEntries(Object.entries(colors).map(([id, shots]) =>
    [id, Object.fromEntries(Object.entries(shots).map(([color, f]) => [color, small(f)]))]));
  const at = f => inline ? 'data:image/webp;base64,' + fs.readFileSync(f).toString('base64') : f;
  const main = {}, thumb = {};
  for (const p of [...phones, ...(COMING.items || [])]) {
    const cut = `${CUT}/${p.id}__main.webp`;
    // The card shows what the product page opens on: the first listed colour that has its own
    // photo. A main shot in a finish nobody here sells (a pink Band 10 over Black/Silver) made the
    // card promise a colour the page did not have (owner, 2026-10-02).
    // A product with colour photos and no __main used to be skipped here, so every IMG() caller
    // (compare-with cards, the hero) showed the empty placeholder for 95 products.
    const first = (p.colors || []).map(c => (colors[p.id] || {})[c.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')]).find(Boolean)
      || Object.values(colors[p.id] || {})[0];
    if (!first && !fs.existsSync(cut)) { console.warn('  ! missing image for', p.id); continue; }
    main[p.id] = first || at(cut);
    if (!inline) thumb[p.id] = small(main[p.id]);
    // The embedded build carries every photo as a data URI. Inlining a second copy of all 198
    // would add 7 MB to a file nobody downloads over a network, so there it keeps one size and
    // THUMB() falls through to IMG().

  }
  if (!inline) {
    for (const t of [main, thumb]) for (const k in t) t[k] = pub(t[k]);
    for (const t of [colors, colorThumbs]) for (const id in t) for (const c in t[id]) t[id][c] = pub(t[id][c]);
  }
  let imgdata = `const IMGDATA=${JSON.stringify(main)};\nconst THUMBDATA=${JSON.stringify(thumb)};\n`
    + `const COLORIMG=${JSON.stringify(colors)};\nconst COLORTHUMB=${JSON.stringify(colorThumbs)};\n`;
  const renderData = {DATA:phones, STR, PRICES, TERMS, HISTORY, COMING, PAGEONLY, MERGED, BLOG,
    DROPS, IMGDATA:main, THUMBDATA:thumb, COLORIMG:colors, COLORTHUMB:colorThumbs,
    COMPARE_WITH:pairs(phones, PRICES.offers || {}), PBOX:JSON.parse(rd('data/photo-box.json')), HEROPREVIEWS:heroPreviews};
  const initial = prerender(renderData, {deferPhotos:!inline});
  if (!inline && !renderProduct) renderProduct = productRenderer(renderData, {deferPhotos:true});
  const realLinks = html => html.replace(/href="#\/p\/([^"#]+)"/g, 'href="/p/$1/" data-route="#/p/$1"')
    .replace(/href="#\/c\/([^"#]+)"/g, 'href="/c/$1/" data-route="#/c/$1"')
    .replace(/href="#\/blog(?:\/([^"#]+))?"/g, (_, id) => `href="/b/${id ? id + '/' : ''}" data-route="#/blog${id ? '/' + id : ''}"`);
  const heroImage = initial.hero.match(/<img\b[^>]*fetchpriority="high"[^>]*>/)?.[0] || '';
  const mobileSource = initial.hero.match(/<picture class="bx-deal-picture">(<source[^>]*>)/)?.[1];
  const heroPreload = preloadImage(mobileSource, '(max-width:800px)') +
    preloadImage(heroImage, mobileSource ? '(width > 800px)' : '');
  // The shell is a head fragment; HEAD_CLOSE is added after splitShell below.
  // Put the responsive hero preload before the title rather than a missing </head>.
  const shell = seoTitle(rd('_shell.html')).replace('<title>', `${heroPreload}<title>`)
    .replace('<main id="main" tabindex="-1"></main>', `<main id="main" tabindex="-1" data-prerender="hy">${realLinks(initial.main)}</main>`)
    .replace('id="masthero" hidden></div>', `id="masthero">${realLinks(initial.hero)}</div>`)
    .replace('id="nav"></nav>', `id="nav">${realLinks(initial.nav)}</nav>`)
    .replace('id="langs"></span>', `id="langs">${initial.langs}</span>`)
    .replace('id="foot"></div>', `id="foot">${initial.foot}</div>`);
  // the script BODY is hashed for the CSP, so it is built once and wrapped separately
  // The verdict sentences and the price history are read on a PRODUCT page and nowhere else,
  // and together they are 531 KB of the 3.26 MB this file makes a browser parse before it can
  // paint one card. The served build leaves them out and fetches data/verdicts.json and
  // data/history.json the first time somebody opens a product - both are already published,
  // because the repo root is the Pages publish root. The single-file builds keep carrying them:
  // a file somebody mails or pastes has nothing to fetch from.
  const lazy = !inline;
  // A shop title holding '</script>' would end this script early and blank the site.
  // < is the same character to JS, and the HTML parser never sees a tag.
  const J = o => JSON.stringify(o).replace(/</g, '\\u003c');
  // The served build keeps the products and the prices in two files of their own (owner, 2026-10-04):
  // prices change every night, products rarely and the app code less, so a returning visitor
  // re-downloads only what moved. Plain classic scripts, run in order before the app, so their
  // top-level consts are the same globals the app always read and no app code had to change.
  const detailExtras = { compareWith: pairs(phones, PRICES.offers || {}),
    photoBoxes: fs.existsSync('data/photo-box.json') ? JSON.parse(rd('data/photo-box.json')) : {} };
  const extrasBody = J({ compareWith: detailExtras.compareWith });
  const extrasUrl = 'data/product-extras.json?v=' + crypto.createHash('sha256').update(extrasBody).digest('hex').slice(0, 10);
  if (lazy) fs.writeFileSync('data/product-extras.json', extrasBody + '\n');
  const compactJ = o => lazy ? `betterUnpack(${J(pack(o))})` : J(o);
  const chunkSize = 48, chunkUrls = [];
  const fullProducts = phones.map(({summaryEn,sources,...p},i) => lazy ? {...p,_detailChunk:Math.floor(i/chunkSize)} : p);
  const fullModels = Object.fromEntries(fullProducts.map(p=>[p.id,p]));
  const firstIds = new Set([...initial.main.matchAll(/data-id="([^"]+)"/g)].map(m => m[1]));
  const pick = (map, ids) => Object.fromEntries([...ids].filter(id => map[id]).map(id => [id, map[id]]));
  if (lazy) {
    fs.mkdirSync('data/details', {recursive:true});
    for (let start = 0; start < phones.length; start += chunkSize) {
      const index = start / chunkSize, ids = new Set(phones.slice(start,start+chunkSize).map(p => p.id));
      const previews = Object.fromEntries(Object.entries(heroPreviews).filter(([file]) => ids.has(file.split('/').pop().split('__')[0])));
      const payload = {models:pick(fullModels,ids),offers:pick(PRICES.offers,ids), colors:pick(colors,ids), thumbs:pick(colorThumbs,ids),history:pick(HISTORY.points || {},ids),compareWith:pick(detailExtras.compareWith,ids),previews};
      const body = `(()=>{const d=betterUnpack(${J(pack(payload))});for(const [id,full]of Object.entries(d.models||{})){const p=DATA.find(p=>p.id===id);if(p)Object.assign(p,full);}Object.assign(PRICES.offers,d.offers);Object.assign(COLORIMG,d.colors);Object.assign(COLORTHUMB,d.thumbs);Object.assign(COMPARE_WITH,d.compareWith);Object.assign(HEROPREVIEWS,d.previews);Object.assign(window.betterDetailHistory ||= {},d.history);if(typeof HISTORY!=='undefined')Object.assign(HISTORY.points,d.history);(window.betterDetailChunks ||= []).push(${index});})();`;
      const compact = transformSync(body,{minify:true,target:'es2020'}).code;
      const f = `data/details/chunk-${index}.js`;
      const url = writeBundle(f,compact);
      chunkUrls.push(url);
      for (const id of ids) detailUrlsById.set(id, url);
    }
    imgdata = `const {IMGDATA,THUMBDATA,COLORIMG,COLORTHUMB}=\n${compactJ({IMGDATA:main,THUMBDATA:thumb,COLORIMG:pick(colors,firstIds),COLORTHUMB:pick(colorThumbs,firstIds)})};\n`;
  }
  const coreProducts = lazy ? fullProducts.map(catalogueIndex) : fullProducts;
  const catalogue = lazy ? groupCatalogue(coreProducts, {IMGDATA:main,THUMBDATA:thumb,
    COLORIMG:pick(colors,firstIds),COLORTHUMB:pick(colorThumbs,firstIds),PBOX:detailExtras.photoBoxes}) : null;
  const products = (lazy ? unpackSource + unpackCatalogueSource + catalogueSource + restoreCatalogueBundleSource
      + `let DATA, IMGDATA, THUMBDATA, COLORIMG, COLORTHUMB, PBOX;\n`
      + `window.betterProductsReady=betterUnpackBundle(${J(pack(catalogue))},betterUnpack).then(data=>betterRestoreBundle(data,betterCatalogue)).then(data=>({DATA,IMGDATA,THUMBDATA,COLORIMG,COLORTHUMB,PBOX}=data));\n`
      + `const DETAIL_CHUNKS=${J(chunkUrls)};\nconst HEROPREVIEWS={};\n`
      : `const DATA=${J(coreProducts)};\nconst PBOX=${J(detailExtras.photoBoxes)};\n`)
    + (lazy ? `let COMPARE_WITH={};\nconst DETAIL_DATA_URL=${J(extrasUrl)};\n`
      : `const COMPARE_WITH=${J(detailExtras.compareWith)};\n`);
  // Scraper evidence stays in prices.json; the browser uses the verified image maps,
  // never the shop's raw image URLs or titles. Don't download those a second time.
  const browserPrices = { ...PRICES, offers: Object.fromEntries(Object.entries(PRICES.offers || {}).map(([id, list]) =>
    [id, list.map(({ image, title, url, ...offer }) => {
      if (!lazy) return {...offer,url};
      // Verification timestamps stay in the full detail chunk. Listing prices,
      // freshness and every configuration remain in the startup payload.
      const {checkedAt, ...listing} = offer;
      return listing;
    })])) };
  const prices = lazy
    ? `let PRICES;\nwindow.betterPricesReady=betterUnpackBundle(${J(pack(browserPrices))},betterUnpack).then(data=>PRICES=data);\nconst DROPS=${J(DROPS)};\n`
    : `const PRICES=${J(browserPrices)};\nconst DROPS=${J(DROPS)};\n`;
  if(lazy){
    fs.mkdirSync('data/startup',{recursive:true});
    const maps={IMGDATA:main,THUMBDATA:thumb,COLORIMG:pick(colors,firstIds),COLORTHUMB:pick(colorThumbs,firstIds),PBOX:detailExtras.photoBoxes};
    const minify=source=>transformSync(source,{minify:true,target:'es2020',charset:'utf8',legalComments:'none'}).code;
    const catalogueUrl=writeBundle('data/startup/catalogue.js',minify(fullCatalogueSource({catalogue,prices:browserPrices,drops:DROPS})));
    for(const category of new Set(coreProducts.map(p=>p.category||'phone'))){
      const seed=categorySeed(coreProducts,maps,browserPrices,DROPS,category);
      const body=productSeedSource(seed,{chunks:chunkUrls,extrasUrl,catalogueUrl});
      productSeedUrls.set(category,writeBundle(`data/startup/category-${category}.js`,minify(body)));
    }
    fs.writeFileSync('data/startup-manifest.json',JSON.stringify({catalogue:catalogueUrl,categories:Object.fromEntries(productSeedUrls)},null,2)+'\n');
  }

  const urls = [];
  if (lazy) {
    for (const [f, body] of [['data/site-products.js', products], ['data/site-prices.js', prices]]) {
      const compact = transformSync(body, { minify: true, target: 'es2020', legalComments: 'none' }).code;
      urls.push(writeBundle(f, compact));
    }
  }
  let appJs = '\n'
    + (lazy ? '' : products + prices)
    + `const STR=${J(STR)};\n`
    + (lazy ? 'let HISTORY={points:window.betterDetailHistory || {}};\nconst LAZYDATA=true;\n'
            : `const HISTORY=${J(HISTORY)};\nconst LAZYDATA=false;\n`)
    // Wrapping this in JSON.parse was tried and measured: 268 ms to interactive against 294 ms
    // for the literal, three loads each, same machine - 9% - and it cost 77 KB of backslashes.
    // Not worth carrying the escaping for that, so the literal stays.
    + `const TERMS=${J(TERMS)};\n`
    + `const COMING=${J(COMING)};\n`
    + `const PAGEONLY=${J(PAGEONLY)};\n`
    + `const MERGED=${J(MERGED)};\n`
    + `const BLOG=${compactJ(BLOG)};\n`
    + (lazy ? '' : imgdata) + rd('_app.js') + '\n';
  // The CSP pins a sha256 of this script and the HTML parser normalises CRLF to LF before it
  // hashes. A Windows checkout with core.autocrlf=true hands us CRLF, so the hash written here
  // and the hash the browser computes disagree, the browser refuses to run the app at all, and
  // the page comes up blank on the machine that built it. Emit what the parser will see.
  appJs = appJs.replace(/\r\n/g, '\n');
  // Download all three scripts together, then execute in document order. The crawlable
  // catalogue stays usable while they load; an inline app would run before deferred data.
  // They start AFTER the first paint: every page is prerendered, and as plain defer scripts their
  // 450 KB landed ahead of the first frame on a phone - PageSpeed mobile put FCP at 2.9 s and LCP
  // (the home h1, already in the HTML) at 4.8 s, score 73. async=false keeps them in order.
  let script;
  if (lazy) {
    appJs = transformSync(appJs, { minify: true, target: 'es2020', charset: 'utf8', legalComments: 'none' }).code;
    urls.push(writeBundle('data/site-app.js', appJs));
    const bootUrl = writeBundle('data/site-boot.js', BOOT_JS);
    script = `\n<script defer src="${bootUrl}" data-src="${urls.join(' ')}"><\/script>\n`;
  } else script = '\n<script>' + appJs + '<\/script>\n';
  if (!standalone) return shell + script;          // the artifact platform supplies the <head>
  const { head, body } = splitShell(shell);
  return HEAD_OPEN(appJs) + head + HEAD_CLOSE + body + script + '\n</body></html>\n';
}

// Search, link previews, and the owner's Google-Extended exception are listed below.
// Google-Extended controls Gemini grounding and training. Googlebot controls Search crawling.
//
// Allowed: everything else, which is search (Googlebot, Bingbot, YandexBot, DuckDuckBot, Applebot)
// and the link previews (TelegramBot, facebookexternalhit, Twitterbot) that make a shared link show
// its product. Bing's own crawler also feeds Copilot and cannot be split from Bing search, so it
// stays in - the price of being in Bing at all.
//
// robots.txt is a request, not a lock: the named companies honour it, a scraper that ignores it
// is not stopped by it.
// Owner, 28 Nov: AI SEARCH bots (they fetch a page to answer a person's question and link to it)
// may read the site; AI TRAINING crawlers (collecting pages for their own models) stay blocked.
// Google cuts titles near 60 characters (SEO audit 28 Nov: a third of product titles were longer).
// Drop the brand suffix first, then fall back to "<name> <price word>" so the search word survives.
const fitTitle = (full, n, lang) => full.length <= 60 ? full
  : full.replace(/ \| Better\.am$/, '').length <= 60 ? full.replace(/ \| Better\.am$/, '')
  : `${n} ${({ hy: 'գին', ru: 'цена', en: 'price' })[lang] || 'price'}`;
const AI_SEARCH = ['OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User',
  'DuckAssistBot', 'MistralAI-User', 'YouBot'];
const AI_BOTS = [
  'GPTBot',                                                     // OpenAI training
  'ClaudeBot', 'anthropic-ai',                                  // Anthropic training
  'GoogleOther', 'GoogleOther-Image', 'GoogleOther-Video', 'Google-CloudVertexBot',
  'Applebot-Extended',
  'meta-externalagent', 'meta-externalfetcher', 'FacebookBot',
  'Amazonbot', 'Bytespider', 'CCBot', 'cohere-ai', 'cohere-training-data-crawler',
  'Diffbot', 'AI2Bot', 'Ai2Bot-Dolma',
  'PanguBot', 'Timpibot', 'ImagesiftBot', 'Omgilibot', 'omgili', 'Kangaroo Bot', 'Webzio-Extended',
  'YandexAdditional', 'YandexAdditionalBot',                     // Yandex's AI answers (Neuro)
];
// Default-deny crawling also covers new/unknown AI user agents. Ordinary visitors
// are unaffected. Search indexing and social link previews retain explicit access.
// 'Yandex' names every Yandex search robot (images, mobile, renderer, availability check); 'YandexBot'
// alone left the rest under the default deny, and Yandex could not render or verify the pages
// (owner, 2026-10-09). Google-InspectionTool is Search Console's live test.
const PUBLIC_CRAWLERS = ['Googlebot', 'Googlebot-Image', 'Google Favicon', 'Google-InspectionTool', 'Storebot-Google', 'Bingbot', 'msnbot',
  'Yandex', 'YandexBot', 'DuckDuckBot', 'Applebot',
  'facebookexternalhit', 'Facebot', 'Twitterbot', 'LinkedInBot', 'WhatsApp',
  'TelegramBot', 'Discordbot', 'Slackbot', 'Pinterestbot'];
fs.writeFileSync('robots.txt', '# AI training crawlers are blocked; AI search assistants are allowed below.\n'
  + AI_BOTS.map(b => `User-agent: ${b}`).join('\n') + `
Disallow: /

${PUBLIC_CRAWLERS.map(b => `User-agent: ${b}`).join('\n')}
Allow: /

# AI search assistants: answer a person's question with a link back.
${AI_SEARCH.map(b => `User-agent: ${b}`).join('\n')}
Allow: /

# Gemini grounding and model training.
User-agent: Google-Extended
Allow: /
Content-Signal: ai-input=yes,ai-train=yes

# Every other crawler: Cloudflare's managed rules in front of this file already say
# search=yes, ai-train=no for User-agent: * - a second '*' group here contradicted them (SEO audit 28 Nov).

Sitemap: ${SITE}sitemap-index.xml
`);
const today = new Date().toISOString().slice(0, 10);
const previousPages = fs.existsSync('data/page-manifest.json') ? JSON.parse(rd('data/page-manifest.json')) : {};
const generatedPages = {};
function writePage(file, html) {
  const key = file.replaceAll('\\', '/');
  // Asset cache-busters and CSP script hashes change on every build; leaving them in made every
  // page's sitemap lastmod "today", so Google learned to ignore it. Hash the page's own content.
  const hash = crypto.createHash('sha256').update(html.replace(/\?v=[0-9a-f]+/g, '').replace(/'sha256-[^']+'/g, '')).digest('hex');
  generatedPages[key] = { hash, modified: previousPages[key]?.hash === hash ? previousPages[key].modified : today };
  // Windows antivirus/indexers briefly lock files in this large generated tree.
  // Retry only transient sharing errors, and still fail if the file stays locked.
  for (let attempt = 0; ; attempt++) {
    try { fs.writeFileSync(file, html); break; }
    catch (error) {
      if (process.platform !== 'win32' || !['UNKNOWN', 'EBUSY', 'EPERM'].includes(error.code) || attempt >= 5) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100 * (attempt + 1));
    }
  }
}
// One real page per product, and one per section. A #/p/... link says nothing to a crawler or to
// Telegram - the fragment never reaches a server - and these used to be a meta refresh into the
// app, which a search engine reads as "this url is the front page". Now each is a complete page:
// the name, where it sells and for how much, the key specs and a link into the app for filtering
// and comparing. No script runs here, so the policy stays script-free.
//
// These colours are literals because a standalone page cannot read the CSS variables in
// _shell.html. They mirror the tokens as of 2026-09-20: #F7F3EC --bg, #FFFFFF --surface,
// #161C28 --text, #4A5262 --body, #626974 --muted, #6E2433 --brand, and for dark #12151D --bg,
// #1A1E29 --surface, #F2EEE7 --text, #B3BBC9 --body, #6E2433 --brand (burgundy, 2026-11-08). A palette change has to
// be made here too.
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const nameOf = p => p.name.toLowerCase().startsWith(p.brand.toLowerCase()) ? p.name : p.brand + ' ' + p.name;
const amd = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0\u058f';
const offersOf = p => ((PRICES.offers && PRICES.offers[p.id]) || []).slice().sort((a, b) => a.price - b.price);
const shopsOf = p => new Set(offersOf(p).map(o => o.shop)).size;
const shopName = k => (PRICES.shops && PRICES.shops[k] && PRICES.shops[k].name) || k;
const ldJson = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}<\/script>`;
// Every static page is written three times: Armenian at the root, Russian under ru/, English under
// en/ (owner, 2026-10-04 - people here search in Russian as much as in Armenian). Each names the
// other two with hreflang, so a search engine shows the reader's own language.
const LANGS = ['hy', 'ru', 'en'];
const PRE = { hy: '', ru: 'ru/', en: 'en/' };
// the section names the app shows, read from its own three tables (hy, ru, en, in that order)
const CATS = Object.fromEntries([...rd('_app.js').matchAll(/cats: \{([^}]*)\}/g)].slice(0, 3).map((m, i) =>
  [LANGS[i], Object.fromEntries([...m[1].matchAll(/(\w+): '([^']*)'/g)].map(x => [x[1], x[2]]))]));
const catOf = p => p.category === 'earbuds' ? 'headphones' : (p.category || 'phone');
const catLabel = (c, l = 'hy') => (CATS[l] || {})[c] || c;
const METHOD = { hy: 'Better.am-ը խանութ չէ։ Համեմատում ենք խանութների հրապարակած գները՝ նույն RAM-ի, հիշողության և այլ տարբերակների համար։ Գինը, առկայությունը, երաշխիքն ու վերադարձի պայմանները վերջնականապես ստուգեք խանութում։ Չճշտված բնութագրերը նշվում են որպես անորոշ։', ru: 'Better.am сравнивает опубликованные цены магазинов для одинаковых конфигураций RAM, накопителя и других параметров. Мы не продаём товары. Окончательную цену, наличие, гарантию и возврат уточняйте у магазина. Неподтверждённые характеристики отмечены.', en: 'Better.am compares shops’ published prices for matching RAM, storage and other configurations. We do not sell products. Confirm the final price, availability, warranty and returns with the shop. Unconfirmed specifications are marked.' };
const homeContent = (lang, interactive = false, images = {}) => {
  const pre = PRE[lang], title = { hy: 'Սարքերի գների համեմատություն Հայաստանում', ru: 'Сравнение цен на электронику в Армении', en: 'Compare electronics prices in Armenia' }[lang];
  const method = METHOD[lang];
  // same brand mix as the app's default order (no brand in more than 2 of any 5 cards), so the
  // pre-rendered front page matches what the app paints over it
  const byPop = phones.filter(p => offersOf(p).length).sort((a, b) => b.popularity - a.popularity), products = [];
  while (products.length < 50 && byPop.length) {
    const recent = products.slice(-4), seen = b => recent.filter(p => p.brand === b).length;
    let i = 0;
    for (let k = 0; k < Math.min(40, byPop.length); k++) if (seen(byPop[k].brand) < 2) { i = k; break; }
    products.push(byPop.splice(i, 1)[0]);
  }
  const cards = interactive ? `<div class="grid" data-nosnippet>${products.map(p => {
    const photo = images[p.id] || '';
    return `<article class="pcard"><div class="pshot">${photo ? `<img class="pimg" src="${esc(photo)}" alt="${esc(nameOf(p))}" loading="lazy" decoding="async">` : ''}</div><div class="pbody"><span class="eyebrow">${esc(p.brand || '')}</span><h2><a href="${pre}p/${p.id}/">${esc(nameOf(p))}</a></h2><div class="pfoot"><span class="pprice num">${amd(bestOf(p))}</span></div></div></article>`;
  }).join('')}</div>` : `<ul class="pl">${products.map(p => `<li><a href="${pre}p/${p.id}/">${esc(nameOf(p))}</a><span>${L[lang].from(amd(bestOf(p)))}</span></li>`).join('')}</ul>`;
  return `<div class="shell${interactive ? ' boot-catalog' : ''}"><h1>${esc(title)}</h1><p class="boot-method">${esc(method)}</p><nav class="boot-categories" aria-label="Categories">${cats.map(c => `<a href="${pre}c/${c}/">${esc(catLabel(c, lang))}</a>`).join(interactive ? '' : ' · ')}</nav>${cards}<p><a href="${pre}b/">${esc(L[lang].blog)}</a></p></div>`;
};
const L = {
  hy: { locale: 'hy_AM', from: a => `${a}-ից`,
    desc: (a, n) => n ? `Գինը՝ ${a}-ից, գների համեմատություն Better.am-ում։` : 'Այս պահին հայկական խանութներում առկա չէ։',
    title: n => `${n} գին Երևանում | Better.am`,   // 2 Dec keyword research: people search "<model> gin" / "<model> yerevan"
    lead: (n, lo, k, hi, low) => `${n}-ի գինը Հայաստանում՝ ${lo}-ից։${hi ? ` Ամենաթանկ առաջարկը՝ ${hi}։` : ''}${low ? ` Վերջին 30 օրվա ամենացածր գինը՝ ${low}։` : ''}`,
    go: 'Համեմատել Better.am-ում', prices: 'Գները խանութներում', th: ['Խանութ', 'Տարբերակ', 'Գին'], gb: 'ԳԲ', tb: 'ՏԲ',
    specs: 'Հիմնական բնութագրեր', sk: ['Էկրան', 'Պրոցեսոր', 'Մարտկոց', 'Քաշ', 'Թողարկում'], hz: 'Հց', mah: 'մԱժ', g: 'գ',
    checked: 'Գները ստուգվել են՝ ',
    ctitle: c => `${c}: գները Հայաստանի խանութներում | Better.am`,
    cdesc: (k, a) => `${k} մոդել, ${a}-ից։ Համեմատեք գները և գնեք ամենամատչելին Հայաստանի խանութներում (gin, gnel)։`,
    cgo: 'Զտել և համեմատել Better.am-ում', models: 'Մոդելներ և գներ',
    facts: (c, cp, w, k, lo, hi, s) => `Ամենամատչելին՝ ${c}՝ ${cp}։ Ամենատարածվածը՝ ${w}։ Գները՝ ${lo}–${hi}։`, others: 'Այլ ապրանքանիշեր՝ ',
    blog: 'Նորություններ', bdesc: 'Տեխնիկայի նորություններ, գների ուղեցույցներ և գնման խորհուրդներ Հայաստանում։', read: 'Կարդալ Better.am-ում', sources: 'Աղբյուրներ՝ ' },
  ru: { locale: 'ru_RU', from: a => `от ${a}`,
    desc: (a, n) => n ? `Цена от ${a}, сравнение цен на Better.am.` : 'Сейчас нет в продаже в магазинах Армении.',
    title: n => `${n}: цена в Ереване | Better.am`,
    lead: (n, lo, k, hi, low) => `Цена ${n} в Армении — от ${lo}.${hi ? ` Самое дорогое предложение — ${hi}.` : ''}${low ? ` Самая низкая цена за 30 дней — ${low}.` : ''}`,
    go: 'Сравнить на Better.am', prices: 'Цены в магазинах', th: ['Магазин', 'Вариант', 'Цена'], gb: 'ГБ', tb: 'ТБ',
    specs: 'Основные характеристики', sk: ['Экран', 'Процессор', 'Аккумулятор', 'Вес', 'Выход'], hz: 'Гц', mah: 'мА·ч', g: 'г',
    checked: 'Цены проверены: ',
    ctitle: c => `${c}: цены в магазинах Армении | Better.am`,
    cdesc: (k, a) => `Моделей: ${k}, от ${a}. Сравните цены и купите дешевле в магазинах Армении.`,
    cgo: 'Фильтровать и сравнивать на Better.am', models: 'Модели и цены',
    facts: (c, cp, w, k, lo, hi, s) => `Дешевле всего — ${c}, ${cp}. Больше всего предложений у ${w}. Цены: ${lo}–${hi}.`, others: 'Другие бренды: ',
    blog: 'Новости', bdesc: 'Новости техники, гиды по ценам и советы по покупке в Армении.', read: 'Читать на Better.am', sources: 'Источники: ' },
  en: { locale: 'en_US', from: a => `from ${a}`,
    desc: (a, n) => n ? `From ${a}, prices compared on Better.am.` : 'Not currently sold in Armenian shops.',
    title: n => `${n} price in Armenia, Yerevan | Better.am`,
    lead: (n, lo, k, hi, low) => `${n} price in Armenia: from ${lo}.${hi ? ` The most expensive offer is ${hi}.` : ''}${low ? ` Lowest price in the last 30 days: ${low}.` : ''}`,
    go: 'Compare on Better.am', prices: 'Prices in shops', th: ['Shop', 'Version', 'Price'], gb: 'GB', tb: 'TB',
    specs: 'Key specs', sk: ['Display', 'Chip', 'Battery', 'Weight', 'Released'], hz: 'Hz', mah: 'mAh', g: 'g',
    checked: 'Prices checked: ',
    ctitle: c => `${c}: prices in Armenian shops | Better.am`,
    cdesc: (k, a) => `${k} models, from ${a}. Compare prices and buy cheaper in Armenian shops.`,
    cgo: 'Filter and compare on Better.am', models: 'Models and prices',
    facts: (c, cp, w, k, lo, hi, s) => `Cheapest: ${c} at ${cp}. Most widely sold: ${w}. Prices ${lo}–${hi}.`, others: 'Other brands: ',
    blog: 'News', bdesc: 'Tech news, price guides and buying tips in Armenia.', read: 'Read on Better.am', sources: 'Sources: ' },
};
// GSC 2 Dec: buyers search "<model> գնել" / "купить" / "buy ... in Armenia"
const BUY = { hy: n => ` ${n} գնել Հայաստանում, Երևանում (gin, gnel)։`, ru: n => ` Где купить ${n} в Ереване, Армения.`, en: n => ` Where to buy ${n} in Armenia (gin, gnel).` };
// Owner 6 Dec: "<product> in Armenia (3 languages), <product> gnel (Armenian and Latin)". Listed in the folded
// line under the product (visible on a tap, never hidden text: Google treats hidden keywords as spam).
const SEARCHES = { hy: n => [`${n} գին`, `${n} գնել`, `${n} Հայաստանում`, `${n} gin`, `${n} gnel`],
  ru: n => [`${n} цена в Армении`, `купить ${n} в Ереване`], en: n => [`${n} price in Armenia`, `buy ${n} in Yerevan`, `${n} gin`, `${n} gnel`] };
// Other names people search a product by (owner 5 Dec: "GTA and grand theft auto, fifa, Samsung Galaxy +
// and plus"): series short names (GTA, FIFA, CoD, RDR...), Roman numerals as digits, "+" said as "Plus",
// Galaxy without the word, and on the Armenian and Russian pages the name as typed in their own letters
// (այֆոն 17 պրո մաքս). They go into the page's description, its structured data (alternateName) and a
// folded "also known as" line (owner 5 Dec: "can this exist, but hide?"), so Google can match them; the app's search reads the same spellings.
const ALT_SERIES = [[/^Grand Theft Auto\b/, 'GTA'], [/^Call of Duty:?/, 'CoD'], [/^Red Dead Redemption\b/, 'RDR'],
  [/^The Last of Us\b/, 'TLOU'], [/^Need for Speed:?/, 'NFS'], [/^Mortal Kombat\b/, 'MK'], [/^God of War\b/, 'GoW'],
  [/^Assassin['’]s Creed:?/, 'AC'], [/^Resident Evil\b/, 'RE'], [/^The Legend of Zelda:?/, 'Zelda'], [/^EA Sports FC\b/, 'FIFA'],
  [/^EA Sports FC\b/, 'FC'], [/^Marvel['’]s Spider-Man\b/, 'Spider-Man'], [/^Marvel['’]s Spider-Man\b/, 'Spiderman'],
  [/^Gran Turismo\b/, 'GT'], [/^Tom Clancy['’]s /, ''], [/^Pokémon\b/, 'Pokemon']];
const ROMAN_N = { II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };
const NATIVE = (() => {   // the app's own table of native spellings, read so the two never disagree
  const src = rd('_app.js'), m = /const SEARCH_ALIASES = new Map\((\[[\s\S]*?\])\);/.exec(src);
  const pairs = m ? Function('return ' + m[1])() : [], out = { hy: new Map(), ru: new Map() };
  for (const [w, latin] of pairs) { const l = /[԰-֏]/.test(w) ? 'hy' : /[Ѐ-ӿ]/.test(w) ? 'ru' : null; if (l && !out[l].has(latin)) out[l].set(latin, w); }
  for (const l of ['hy', 'ru']) for (const k of ['laptop', 'tablet', 'fc']) out[l].delete(k);
  return out;
})();
const ALT_LINES = new Set(['iphone', 'ipad', 'macbook', 'airpods', 'galaxy', 'redmi', 'pixel', 'playstation']), ALT_WORDS = new Set(['pro', 'max', 'mini', 'ultra', 'plus']);
const MODEL_CATS = new Set(['phone', 'tablet', 'watch', 'headphones', 'speaker', 'console']);
function altNames(p, lang = 'en', bare = false) {
  const n = nameOf(p), out = [], add = s => { s = s.replace(/\s+/g, ' ').replace(/\s+:/g, ':').trim(); if (s && s.toLowerCase() !== n.toLowerCase() && !out.some(o => o.toLowerCase() === s.toLowerCase())) out.push(s); };
  const digits = s => s.replace(/\b(II|III|IV|V|VI|VII|VIII|IX|X)\b/g, r => ROMAN_N[r]);
  if (p.category === 'game') {
    const plat = bare ? '' : { PS5: 'PS5', Xbox: 'Xbox', 'Nintendo Switch': 'Switch' }[p.brand] || p.brand, t = p.name;
    for (const [re, short] of ALT_SERIES) if (re.test(t)) { const s = t.replace(re, short); add(`${s} ${plat}`); add(`${digits(s)} ${plat}`); }
    if (digits(t) !== t) add(`${digits(t)} ${plat}`);
    if (/[^\x00-\x7f]/.test(t)) add(`${t.normalize('NFKD').replace(/[̀-ͯ]/g, '')} ${plat}`);
  } else {
    if (/[\w)]\+(?=\s|$)|\s\+$/.test(n)) add(n.replace(/\s?\+(?=\s|$)/g, ' Plus'));
    if (MODEL_CATS.has(p.category) && /\bPlus\b/.test(n)) add(n.replace(/\s?\bPlus\b/g, '+'));
    if (p.brand === 'Samsung' && /^Galaxy /.test(p.name)) add('Samsung ' + p.name.slice(7).replace(/\s?\+(?=\s|$)/g, ' Plus'));
  }
  const nat = NATIVE[lang];
  if (nat) {   // only when the model line itself has a native spelling: "այֆոն 17 պրո", not "Dell" with one word changed
    const words = (p.name.toLowerCase().startsWith(p.brand.toLowerCase()) ? p.name.slice(p.brand.length) : p.name).trim().split(/\s+/);
    const first = words[0]?.toLowerCase(), brandN = nat.get(String(p.brand).toLowerCase());
    // model words only ("pro", "max"...); "Air" stays Latin unless the line is an Apple one (MacBook Air)
    const said = (ws, air) => ws.join(' ').replace(/\s?\+(?=\s|$)/g, ' plus').split(' ').map(w => { const k = w.toLowerCase();
      return (ALT_LINES.has(k) || ALT_WORDS.has(k) || (air && k === 'air')) && nat.get(k) || w; }).join(' ');
    if (ALT_LINES.has(first)) add((brandN && p.brand !== 'Apple' ? brandN + ' ' : '') + said(words, p.brand === 'Apple'));
    else if (brandN && (MODEL_CATS.has(p.category) || p.category === 'tv') && p.category !== 'game') add(brandN + ' ' + said(words, false));
  }
  return out.slice(0, 4);
}
// Game pages name the short form people search in the title too ("gta 6 գին", owner 5 Dec: "use gta for boosting"):
// "PS5 Grand Theft Auto VI (GTA 6) գին Երևանում". Only when it still fits; otherwise the plain title.
const gameTitle = (p, n, lang) => {
  const t = L[lang], a = p.category === 'game' && (b => b.find(x => /\d/.test(x)) || b[0])(altNames(p, lang, true));
  const f = a && fitTitle(t.title(`${n} (${a})`), `${n} (${a})`, lang);
  return f && f.length <= 65 ? f : fitTitle(t.title(n), n, lang);
};
const AKA = { hy: 'Նաև փնտրում են', ru: 'Также ищут', en: 'People also search' };
const DESC = (p, l = 'hy') => { const a = altNames(p, l, true).slice(0, 2); return nameOf(p) + (a.length ? ` (${a.join(', ')})` : '') + '. ' + L[l].desc(amd(bestOf(p)), shopsOf(p)) + (shopsOf(p) ? BUY[l](nameOf(p)) : ''); };
const homeListLD = lang => ({ ...SEO.ld, itemListElement: SEO.ld.itemListElement.map(entry => {
  const p = phones.find(p => entry.item.url === SITE + 'p/' + p.id + '/');
  return { ...entry, item: { ...entry.item, ...(p ? { description: DESC(p, lang) } : {}) } };
}) });
// lowest price of the last 30 days, from the history the nightly crawl keeps
const low30 = p => {
  const pts = (HISTORY.points || {})[p.id] || [];
  const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const l = pts.filter(x => x.d >= since).map(x => x.lo).filter(Number.isFinite);
  return l.length > 1 ? Math.min(...l) : null;
};
// the day the price last moved (lowest or highest), from the nightly history - what lastmod should say
const movedOn = p => {
  const pts = (HISTORY.points || {})[p.id] || [];
  for (let i = pts.length - 1; i > 0; i--) if (pts[i].lo !== pts[i - 1].lo || pts[i].hi !== pts[i - 1].hi) return pts[i].d;
  return pts.length ? pts[0].d : null;
};
// a list page changes when any of its products' prices moves
const lastMoved = list => list.map(movedOn).filter(Boolean).sort().pop() || null;
// one row per shop and capacity, its cheapest - five colours of one phone at one price are one
// offer to a reader, and colour names would be English on an Armenian page
const rows = offs => { const seen = new Set(); return offs.filter(o => {
  const k = [o.shop, o.cpu, o.storage, o.ram, o.size, o.band, o.esim, o.cell, o.nt].join('|');
  return !seen.has(k) && seen.add(k);
}); };
const configLabel = (p, o, t) => [o.cpu || '', o.ram != null ? o.ram + ' ' + t.gb + ' RAM' : '',
  o.storage && p.variantUnit !== 'mm' ? (o.storage >= 1024 ? o.storage / 1024 + ' ' + t.tb : o.storage + ' ' + t.gb) : '',
  o.size ? o.size + '″' : '', o.band || '', o.cell === true ? 'Wi-Fi + Cellular' : '', o.nt === true ? 'Nano-texture' : '',
  o.esim === true ? 'eSIM' : o.esim === false ? 'Nano-SIM' : ''].filter(Boolean).join(' · ') || '—';
const specRows = (p, l) => {
  const d = p.display || {}, c = p.chipset || {}, b = p.battery || {}, w = (p.body || {}).weight, t = L[l];
  return [
    [t.sk[0], [d.size && `${d.size}″`, d.resolution, d.refresh && `${d.refresh} ${t.hz}`].filter(Boolean).join(', ')],
    [t.sk[1], c.name],
    [t.sk[2], b.capacity && `${b.capacity} ${p.category === 'laptop' ? 'Wh' : t.mah}`],
    [t.sk[3], w && `${w} ${t.g}`],
    [t.sk[4], p.released],
    [({hy:'Գրաֆիկա',ru:'Видеокарта',en:'Graphics'})[l], p.category === 'laptop' && (p.graphics || {}).name],
    ...(['type', 'volume', 'power', 'load', 'btu', 'settings', 'wet_dry', 'power_range', 'power_source', 'batteries', 'speeds', 'temperature', 'programs', 'control'].map(key => {
      const a = p.appliance || {}, v = a[key === 'power_source' ? 'powerSource' : key === 'power_range' ? 'powerRange' : key === 'wet_dry' ? 'wetDry' : key];
      const value = key === 'type' ? STR[l]['appliance.' + v]
        : key === 'control' ? STR[l]['appliance.control.' + v]
        : key === 'volume' ? v ? `${new Intl.NumberFormat(l).format(v)} ${STR[l]['appliance.litre']}` : Object.entries(a.volumeByVariant || {}).map(([model,volume]) => `${model}: ${new Intl.NumberFormat(l).format(volume)} ${STR[l]['appliance.litre']}`).join(' / ')
        : key === 'wet_dry' ? v == null ? null : STR[l][v ? 'common.yes' : 'common.no']
        : key === 'power_source' ? STR[l]['appliance.power_source.' + v]
        : key === 'load' ? v && `${v} ${({hy:'կգ',ru:'кг',en:'kg'})[l]}`
        : key === 'btu' ? v && `${v} BTU`
        : key === 'power' ? v && `${v} ${({hy:'Վտ',ru:'Вт',en:'W'})[l]}` : v;
      return [STR[l]['f.appliance_' + key], value];
    })),
  ].filter(([, v]) => v);
};
const STYLE = `<script>${THEME_JS}</script><link rel="stylesheet" href="/fonts/fonts.css"><style>
:root{--bg:#f1ede8;--surface:#fffdfa;--surface2:#e8e1dc;--text:#1d1b20;--body:#554f59;--muted:#6a636e;--line:#d9d0cc;--brand:#6E2433;--brand-ink:#fffdfa;--brand-soft:#EFE1E3;--good:#1f6b49;--good-soft:#d9eee3;--ui:Manrope,'Noto Sans Armenian',system-ui,sans-serif;--wordmark:Fraunces,'Noto Serif Armenian',Georgia,serif}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#111217;--surface:#1b1c24;--surface2:#252630;--text:#f5f0ec;--body:#c2bdca;--muted:#aaa5b3;--line:#30303c;--brand:#7A2A3A;--brand-ink:#fffdfa;--brand-soft:#33191F;--dp-fg:#F0B8C2;--good:#87d7b0;--good-soft:#19382c}}
:root[data-theme=dark]{--bg:#111217;--surface:#1b1c24;--surface2:#252630;--text:#f5f0ec;--body:#c2bdca;--muted:#aaa5b3;--line:#30303c;--brand:#7A2A3A;--brand-ink:#fffdfa;--brand-soft:#33191F;--dp-fg:#F0B8C2;--good:#87d7b0;--good-soft:#19382c}
*{box-sizing:border-box}body{margin:0;font:16px/1.6 var(--ui);background:var(--bg);color:var(--text)}
a{color:inherit}img{max-width:100%}
.top,main,nav.bc,.ft>div{max-width:1200px;margin:0 auto;padding-inline:16px}
.bar{background:var(--bg);border-bottom:1px solid var(--line)}@media (min-width:700px){.bar{position:sticky;top:0;z-index:5}}
.top{display:flex;align-items:center;flex-wrap:wrap;gap:4px 18px;min-height:64px;padding-block:8px}
.wm{font:800 30px/1 var(--wordmark);letter-spacing:-.03em;text-decoration:none;color:var(--text);margin-right:8px}.wm em{font-style:normal;color:var(--brand)}
.tn{display:flex;flex-wrap:wrap;gap:0 16px;font-size:14px;font-weight:600}.tn a{display:inline-flex;align-items:center;min-height:44px;color:var(--body);text-decoration:none}.tn a:hover{color:var(--text)}
.lg{display:flex;gap:8px;margin-left:auto;font-size:12px;font-weight:700}.lg a,.lg span{display:inline-flex;align-items:center;min-height:44px;padding-inline:4px;color:var(--muted);text-decoration:none}.lg span{color:var(--text);box-shadow:inset 0 -2px 0 var(--brand)}
.tni{display:none}
@media (max-width:640px){.top{flex-wrap:nowrap;gap:6px}.tn,.lg{display:none}.tni{display:flex;align-items:center;gap:2px;margin-left:auto}
.ti{display:inline-flex;align-items:center;justify-content:center;width:38px;height:40px;border-radius:10px;color:var(--text);text-decoration:none}
.ti svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.tdeal{width:36px;height:36px;border-radius:50%;background:var(--brand);color:#FBFAF7;font:800 16px/1 var(--ui,inherit);margin-right:4px}
.lgd{position:relative}.lgd summary{list-style:none;display:inline-flex;align-items:center;gap:5px;min-height:40px;padding:0 6px;font-size:13px;font-weight:700;color:var(--text);cursor:pointer}.lgd summary::-webkit-details-marker{display:none}
.lgd summary i{width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-top:5px solid currentColor}
.lgd>div{position:absolute;right:0;top:100%;z-index:5;display:flex;flex-direction:column;min-width:84px;padding:6px;border-radius:12px;background:var(--surface,var(--bg));box-shadow:0 8px 24px #0004}
.lgd>div a{padding:10px 12px;font-size:13px;font-weight:700;color:var(--text);text-decoration:none;border-radius:8px}}
@media (max-width:340px){.top{gap:2px}.wm{font-size:24px;margin-right:2px}.ti{width:30px}.tdeal{width:30px;height:30px;font-size:14px;margin-right:2px}.lgd summary{padding:0 3px;font-size:12px}}
nav.bc{font-size:13px;color:var(--muted);margin-top:14px}nav.bc a{color:var(--body)}
@media (max-width:800px){nav.bc a:first-child{display:inline-flex;align-items:center;min-height:44px}}
h1{font-size:clamp(28px,4.4vw,44px);font-weight:800;letter-spacing:-.025em;line-height:1.12;margin:10px 0 8px;overflow-wrap:break-word}h2{font-size:21px;font-weight:800;letter-spacing:-.015em;line-height:1.25;margin:32px 0 12px}
.lead{color:var(--body);margin:0 0 14px;max-width:70ch}main>p{max-width:70ch}.shot{display:block;max-width:min(360px,100%);height:auto;margin:14px 0}
a.go{display:inline-flex;align-items:center;min-height:46px;background:var(--brand);color:var(--brand-ink);text-decoration:none;padding:8px 22px;border-radius:50px;font-weight:700}a.go:hover{filter:brightness(1.08)}
.pills{display:flex;flex-wrap:wrap;gap:6px;margin:16px 0 0;padding:0;list-style:none}.pills a{display:inline-flex;align-items:center;min-height:44px;padding:6px 14px;border:1px solid var(--line);border-radius:50px;background:var(--surface);font-size:14px;font-weight:600;text-decoration:none}.pills a:hover{border-color:var(--text)}
table{width:100%;border-collapse:collapse;background:var(--surface);font-size:15px}th,td{padding:9px 10px;border-bottom:1px solid var(--line);text-align:left}
td.n,th.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.tw{overflow-x:auto}
dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 18px;margin:0}dt{color:var(--muted)}dd{margin:0}
ul.pl{list-style:none;padding:0;margin:0}ul.pl li{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid var(--line)}
ul.pg{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,210px),1fr));gap:12px}
@media (max-width:520px){ul.pg{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}}@media (max-width:300px){ul.pg{grid-template-columns:minmax(0,1fr)}}
.cd{display:flex;flex-direction:column;height:100%;padding:10px;border:1px solid var(--line);border-radius:16px;background:var(--surface);text-decoration:none;transition:transform .15s ease,border-color .15s ease}.cd:hover{transform:translateY(-2px);border-color:var(--muted)}
.cd .ph{display:block;aspect-ratio:1;border-radius:10px;background:var(--surface2);overflow:hidden}.cd img{display:block;width:100%;height:100%;object-fit:contain;padding:8%}.cd .bc16{aspect-ratio:1200/630}.cd .bc16 img{object-fit:cover;padding:0}
.cd b{display:block;margin-top:10px;font-size:15px;font-weight:700;line-height:1.3;overflow-wrap:anywhere}
.cd .pr{margin-top:auto;padding-top:8px;font-size:17px;font-weight:800;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.cd .sh{font-size:13px;color:var(--muted)}.cd .dp{align-self:flex-start;margin-top:8px;padding:4px 10px;border-radius:8px;background:var(--brand-soft);color:var(--dp-fg,var(--brand));font-size:16px;font-weight:700;font-variant-numeric:tabular-nums}
details.more{margin-top:16px}details.more summary{display:inline-flex;align-items:center;min-height:46px;padding:8px 20px;border:1px solid var(--line);border-radius:50px;background:var(--surface);font-weight:700;cursor:pointer}details.more ul{margin-top:12px}ul.pl a{min-width:0;overflow-wrap:anywhere}ul.pl span{flex:none;font-variant-numeric:tabular-nums}
.upd{font-size:13px;color:var(--muted);margin:18px 0 40px}
.ft{border-top:1px solid var(--line);margin-top:40px;padding-block:22px;font-size:14px;color:var(--muted)}.ft>div{display:flex;flex-wrap:wrap;align-items:center;gap:0 18px}.ft a{display:inline-flex;align-items:center;min-height:40px;color:var(--body);text-decoration:none}.ft a:hover{color:var(--text)}.ft-soc{display:inline-flex;gap:4px;margin-left:auto}.ft .ft-soc a{justify-content:center;width:40px;height:40px;border-radius:50%;color:var(--muted)}.ft .ft-soc a:hover{color:var(--text);background:var(--line)}.ft-soc svg{width:20px;height:20px}@media(max-width:700px){.ft-soc{margin-left:-10px;flex-basis:100%}}
a:focus-visible{outline:2px solid var(--brand);outline-offset:2px}
.nl-wrap,nav.bc:has(+ .nl-wrap){max-width:1080px;margin-inline:auto}
.nl-hd{margin:18px 0 26px}
.nl-hd h1{font-size:clamp(28px,8.5vw,56px);overflow-wrap:normal;font-weight:800;letter-spacing:-.035em;line-height:1.05;margin:0}
.nl-hd h1 .nl-pn{color:var(--muted);font-weight:700}
.nl-hd p{color:var(--muted);font-size:15px;line-height:1.5;margin:10px 0 0}
.nl-top{display:grid;gap:18px;padding-bottom:30px;border-bottom:1px solid var(--line);color:var(--text);text-decoration:none}
.nl-tx{display:block;min-width:0}
.nl-k{display:block;font-weight:600;font-size:12px;line-height:1.4;font-family:var(--mono,var(--ui));color:var(--save-fg,var(--dp-fg,var(--brand)))}
.nl-top h2{font-size:clamp(24px,2.6vw,34px);font-weight:800;letter-spacing:-.03em;line-height:1.12;margin:8px 0 12px;overflow-wrap:break-word}
.nl-top p{color:var(--body);font-size:16px;line-height:1.6;margin:0 0 16px;max-width:60ch}
.nl-go{font-weight:700;font-size:15px;color:var(--save-fg,var(--dp-fg,var(--brand)))}
.nl-im{display:block;overflow:hidden;aspect-ratio:16/9;border-radius:12px;background:var(--shot,var(--surface2))}
.nl-top .nl-im{border-radius:18px}
.nl-im img{display:block;width:100%;height:100%;object-fit:cover;transition:transform .35s cubic-bezier(.2,.8,.2,1)}
.nl-top:hover .nl-im img,.nl-row:hover .nl-im img{transform:scale(1.03)}
.nl-top:hover h2,.nl-row:hover h2{color:var(--save-fg,var(--dp-fg,var(--brand)))}
.nl-list{list-style:none;margin:0;padding:0}
.nl-list>li{border-bottom:1px solid var(--line)}
.nl-row{display:grid;grid-template-columns:240px minmax(0,1fr);gap:24px;align-items:center;padding:20px 0;color:var(--text);text-decoration:none}
.nl-row h2{font-size:20px;font-weight:750;letter-spacing:-.015em;line-height:1.28;margin:5px 0 6px;overflow-wrap:break-word}
.nl-row p{color:var(--body);font-size:15px;line-height:1.55;margin:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.nl-pg{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin:32px 0 48px}
.nl-pg a,.nl-pg span{display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;padding:0 14px;border:1px solid var(--line);border-radius:50px;font-weight:700;font-size:15px;color:var(--text);text-decoration:none}
.nl-pg a:hover{border-color:var(--text)}
.nl-pg [aria-current]{background:var(--text);border-color:var(--text);color:var(--bg)}
@media (min-width:900px){.nl-top{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:40px;align-items:center}}
@media (max-width:640px){.nl-hd{margin:12px 0 18px}.nl-top{gap:14px;padding-bottom:22px}.nl-top .nl-im{border-radius:14px}.nl-top p{font-size:15px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
  .nl-row{grid-template-columns:118px minmax(0,1fr);gap:14px;padding:14px 0}.nl-im{border-radius:10px}
  .nl-row h2{font-size:16px;line-height:1.3;margin:3px 0 0;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.nl-row p{display:none}}
@media (max-width:340px){.nl-row{grid-template-columns:92px minmax(0,1fr);gap:12px}.nl-row h2{font-size:15px}}
@media (prefers-reduced-motion:reduce){.nl-im img{transition:none}.nl-top:hover .nl-im img,.nl-row:hover .nl-im img{transform:none}}
@media (prefers-reduced-motion:reduce){.cd{transition:none}.cd:hover{transform:none}}</style>`;
// The same logo, menu, languages and footer as the app. A visitor from Google lands on these pages,
// and they used to look like a different site with no way onward (audit, 2026-11-07).
const CHROME = {
  hy: { catalog: 'Կատալոգ', deals: 'Զեղչեր', blog: 'Նորություններ' },
  ru: { catalog: 'Каталог', deals: 'Скидки', blog: 'Новости' },
  en: { catalog: 'Catalogue', deals: 'Deals', blog: 'News' },
};
const LANG_NAMES = { hy: 'ՀԱՅ', ru: 'РУС', en: 'ENG' };
// A section can hold 445 products. The most popular get cards; the rest fold into one plain list,
// which stays in the page so every product keeps its link from here.
const CARD_LIMIT = 48;
const FAQ_W = { hy: 'Հաճախ տրվող հարցեր', ru: 'Частые вопросы', en: 'Frequently asked questions' };
// head categories with their own price-led title (hy genitive plural, ru/en headline nouns)
const CAT_NOUN = {
  tv: { hy: 'Հեռուստացույցների', ru: 'Телевизоры', en: 'TV' },
  tablet: { hy: 'Պլանշետների', ru: 'Планшеты', en: 'Tablet' },
  laptop: { hy: 'Նոութբուքերի', ru: 'Ноутбуки', en: 'Laptop' },
  phone: { hy: 'Սմարթֆոնների', ru: 'Смартфоны', en: 'Smartphone' },
  ereader: { hy: 'Kindle-ի և էլեկտրոնային գրքերի', ru: 'Kindle и электронные книги', en: 'Kindle and e-reader' },
  headphones: { hy: "Ականջակալների", ru: "Наушники", en: "Headphone" },
  watch: { hy: "Խելացի ժամացույցների", ru: "Умные часы", en: "Smartwatch" },
  vacuum: { hy: "Փոշեկուլների", ru: "Пылесосы", en: "Vacuum cleaner" },
  kitchen: { hy: "Խոհանոցային տեխնիկայի", ru: "Кухонная техника", en: "Kitchen appliance" },
  console: { hy: "Խաղային կոնսոլների", ru: "Игровые приставки", en: "Game console" },
  game: { hy: "Տեսախաղերի", ru: "Видеоигры", en: "Video game" },
  monitor: { hy: "Մոնիտորների", ru: "Мониторы", en: "Monitor" },
  camera: { hy: "Ֆոտոխցիկների", ru: "Фотоаппараты", en: "Camera" },
  speaker: { hy: "Բարձրախոսների", ru: "Колонки", en: "Speaker" },
  // owner 3 Dec (SEO): price-led titles for the other categories that get impressions ("coffee machine" at position 7)
  coffee: { hy: "Սուրճի մեքենաների", ru: "Кофемашины", en: "Coffee machine" },
  smartglasses: { hy: "Խելացի ակնոցների", ru: "Умные очки", en: "Smart glasses" },
  drone: { hy: "Դրոնների", ru: "Дроны", en: "Drone" },
  haircare: { hy: "Ֆենների և վարսահարդարիչների", ru: "Фены и стайлеры", en: "Hair dryer and styler" },
  projector: { hy: "Պրոյեկտորների", ru: "Проекторы", en: "Projector" },
  desktop: { hy: "Համակարգիչների", ru: "Компьютеры", en: "Desktop computer" },
  purifier: { hy: "Օդի մաքրիչների", ru: "Очистители воздуха", en: "Air purifier" },
};
const CAT_GUIDE = {
  headphones: {
    hy: "Աղմկոտ միջավայրի համար համեմատեք աղմուկի ակտիվ նվազեցումը, իսկ երկար օգտագործման համար՝ հարմարավետությունն ու մարտկոցի աշխատանքը։",
    ru: "Для шумных мест сравните активное шумоподавление, а для долгого ношения — удобство посадки и автономность.",
    en: "Compare active noise cancellation for noisy places, and check fit and battery life for longer listening.",
  },
  watch: {
    hy: "Ստուգեք հեռախոսի համատեղելիությունը, պատյանի չափը և արդյոք ձեզ պետք է GPS կամ բջջային կապ։",
    ru: "Проверьте совместимость с телефоном, размер корпуса и необходимость GPS или мобильной связи.",
    en: "Check phone compatibility and case size, and decide whether you need GPS or cellular connectivity.",
  },
  vacuum: {
    hy: "Ընտրեք ըստ հատակի տեսակի։ Ռոբոտի համար ստուգեք շեմերի բարձրությունը, իսկ անլար մոդելի համար՝ աշխատանքի տևողությունը։",
    ru: "Учитывайте тип пола. Для робота проверьте высоту порогов, для беспроводной модели — время работы.",
    en: "Start with your floor type. Check threshold clearance for robots and runtime for cordless models.",
  },
  kitchen: {
    hy: "Համեմատեք տարայի ծավալը, սարքի չափերը և թե որ մասերն են հանվում մաքրելու համար։",
    ru: "Сравните объём чаши, размеры прибора и наличие съёмных деталей для очистки.",
    en: "Compare capacity, counter space and which parts come off for cleaning.",
  },
  console: {
    hy: "Եթե սկավառակներով խաղեր ունեք, ստուգեք սկավառակի ընթերցիչի առկայությունը։ Համեմատեք նաև հիշողությունն ու փաթեթի պարունակությունը։",
    ru: "Если у вас игры на дисках, проверьте наличие дисковода. Сравните объём памяти и комплектацию.",
    en: "Check for a disc drive if you own physical games. Compare storage and what comes in the box.",
  },
  game: {
    hy: "Ստուգեք հարթակը․ PS5-ի սկավառակը չի աշխատում Xbox-ում կամ Switch-ում, իսկ Digital Edition կոնսոլը սկավառակի ընթերցիչ չունի։",
    ru: "Проверьте платформу: диск для PS5 не работает на Xbox или Switch, а у консоли Digital Edition нет дисковода.",
    en: "Check the platform: a PS5 disc does not play on Xbox or Switch, and a Digital Edition console has no disc drive.",
  },
  monitor: {
    hy: "Համեմատեք անկյունագիծը, լուծաչափը և թարմացման հաճախականությունը։ Ստուգեք՝ ձեր սարքն ինչ պորտով է ապահովում ցանկալի ռեժիմը։",
    ru: "Сравните диагональ, разрешение и частоту обновления. Проверьте, какой разъём вашего устройства поддерживает нужный режим.",
    en: "Compare screen size, resolution and refresh rate, then check which port on your device supports that combination.",
  },
  camera: {
    hy: "Համեմատելիս պարզեք՝ գինը միայն ֆոտոխցիկի՞ համար է, թե ներառում է օբյեկտիվ։ Ստուգեք նաև օբյեկտիվների համատեղելիությունը։",
    ru: "Уточните, входит ли объектив в цену, и проверьте совместимость объективов с байонетом камеры.",
    en: "Check whether the price includes a lens and which lenses fit the camera mount.",
  },
  speaker: {
    hy: "Տանը օգտագործելու համար ստուգեք միացումները, իսկ տեղափոխվող մոդելի համար՝ քաշը, մարտկոցի աշխատանքը և ջրակայունությունը։",
    ru: "Для дома проверьте разъёмы, для портативной модели — вес, автономность и защиту от воды.",
    en: "Check inputs for home use. For a portable speaker, compare weight, battery life and water resistance.",
  },
};
const BUYER_Q = { hy: "Ի՞նչ ստուգել գնելուց առաջ։", ru: "Что проверить перед покупкой?", en: "What should I check before buying?" };
const SHOW_ALL = { hy: n => `Ցույց տալ բոլոր ${n} մոդելները`, ru: n => `Показать все модели: ${n}`, en: n => `Show all ${n} models` };
// owner 2 Dec: on a narrow screen the static pages get the app's phone header - icons, one language button with a triangle
const ICO = { cat: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  cmp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/></svg>',
  srch: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/></svg>' };
const TOP_CMP = { hy: 'Համեմատություն', ru: 'Сравнение', en: 'Compare' }, TOP_SRCH = { hy: 'Որոնում', ru: 'Поиск', en: 'Search' };
const TOP = (lang, path) => {
  const pre = PRE[lang], c = CHROME[lang], app = lang === 'hy' ? '/' : `/?lang=${lang}`;
  return `<div class="bar"><header class="top"><a class="wm" href="${app}" aria-label="Better.am">better<em>.</em></a>
<nav class="tn"><a href="${app}">${c.catalog}</a><a href="/${pre}deals/">${c.deals}</a><a href="/${pre}b/">${c.blog}</a></nav>
<div class="lg">${LANGS.map(l => l === lang ? `<span aria-current="true">${LANG_NAMES[l]}</span>` : `<a href="/${PRE[l]}${path}" hreflang="${l}">${LANG_NAMES[l]}</a>`).join('')}</div>
<nav class="tni" aria-label="Better.am"><a class="ti tdeal" href="/${pre}deals/" aria-label="${c.deals}">%</a><a class="ti" href="${app}#/catalog" aria-label="${c.catalog}">${ICO.cat}</a><a class="ti" href="${app}#/compare" aria-label="${TOP_CMP[lang]}">${ICO.cmp}</a><a class="ti" href="${app}#/search" aria-label="${TOP_SRCH[lang]}">${ICO.srch}</a>
<details class="lgd"><summary>${LANG_NAMES[lang]}<i aria-hidden="true"></i></summary><div>${LANGS.filter(l => l !== lang).map(l => `<a href="/${PRE[l]}${path}" hreflang="${l}">${LANG_NAMES[l]}</a>`).join('')}</div></details></nav>
</header></div>`;
};
const ABOUT_T = { hy: 'Մեր մասին', ru: 'О нас', en: 'About' };
const FOOT = lang => {
  const pre = PRE[lang], c = CHROME[lang];
  const home = '/' + pre, A = { hy: ['Կապ', 'Գաղտնիություն', 'Պայմաններ', 'Թարմացվել է'], ru: ['Контакты', 'Конфиденциальность', 'Условия', 'Обновлено'], en: ['Contact', 'Privacy', 'Terms', 'Updated'] }[lang];
  return `<footer class="ft"><div><b>Better.am</b><span>${A[3]} ${today.split('-').reverse().join('.')}</span><a href="/${pre}about/">${ABOUT_T[lang]}</a><a href="/${pre}contact/">${A[0]}</a><a href="/${pre}privacy/">${A[1]}</a><a href="/${pre}terms/">${A[2]}</a><small>${{ hy: 'Խանութ չենք, միայն համեմատում ենք գները', ru: 'Мы не магазин, только сравниваем цены', en: 'Not a shop, we only compare prices' }[lang]}</small><span class="ft-soc"><a href="https://www.facebook.com/profile.php?id=61595532145841" target="_blank" rel="noopener" aria-label="Facebook"><svg viewBox="0 0 256 256" aria-hidden="true"><path fill="currentColor" d="M256 128C256 57.3 198.7 0 128 0S0 57.3 0 128c0 63.9 46.8 116.8 108 126.4V165H75.5v-37H108V99.8c0-32.1 19.1-49.8 48.3-49.8 14 0 28.7 2.5 28.7 2.5V84h-16.1c-15.9 0-20.9 9.9-20.9 20V128h35.5l-5.7 37H148v89.4c61.2-9.6 108-62.5 108-126.4"/></svg></a><a href="https://www.instagram.com/better__am/" target="_blank" rel="noopener" aria-label="Instagram"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1.1" fill="currentColor" stroke="none"/></svg></a></span></div></footer>`;
};
const THUMBS = fs.existsSync('data/thumbnails.json') ? JSON.parse(rd('data/thumbnails.json')) : {};
const cardImg = p => {
  const hero = productImage(p), t = hero && THUMBS[hero], small = t && t.replace(/\.webp$/, '-320.webp');
  const src = small && fs.existsSync(small) ? small : t || hero;
  return `<span class="ph">${src ? `<img src="${imgUrl(src)}" alt="${esc(nameOf(p))}" width="320" height="320" loading="lazy" decoding="async">` : ''}</span>`;
};
// path: the page's place under the site root ('p/apple-iphone-17/'), the same in every language
const alts = path => LANGS.map(l => `<link rel="alternate" hreflang="${l}" href="${SITE}${PRE[l]}${path}">`).join('\n')
  + `\n<link rel="alternate" hreflang="x-default" href="${SITE}${path}">`;
// Google shows about 160 characters of a description (audit 6 Dec: 5625 pages longer). Keep whole
// sentences; a single sentence that is itself too long ends on a word with an ellipsis.
const fitDesc = d => { const c = [...(d || '')]; if (c.length <= 160) return d;
  const head = c.slice(0, 160).join(''), end = Math.max(...['։', '. ', '! ', '? '].map(m => head.lastIndexOf(m)));
  return end >= 60 ? head.slice(0, end + 1).trim() : head.slice(0, head.lastIndexOf(' ', 157)).trim() + '…'; };
const HEAD = ({ title, desc, url, img, ld, lang = 'hy', path, robots }) => {
  desc = fitDesc(desc);
  if ([...title].length > 60) title = title.replace(/ \| Better\.am$/, '');   // the words people search for outrank the brand suffix
  // general pages share the plain logo card (owner, 2026-10-10)
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data:${IMG_ORIGIN}${COUNTER.img.map(h => ' ' + h).join('')}; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self' ${sha(THEME_JS)}${COUNTER.script.map(h => ' ' + h).join('')}${COUNTER.connect.length ? '; connect-src ' + COUNTER.connect.join(' ') : ''};  manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'">
<link rel="icon" href="/favicon.ico?v=2" sizes="48x48">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#F7F3EC" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#12151D" media="(prefers-color-scheme: dark)">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Better.am">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="icon" type="image/png" sizes="96x96" href="${FAVICON}?v=2">
<link rel="icon" type="image/png" sizes="192x192" href="/images/favicon-192.png?v=2">
<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=2">
<title>${esc(title)}</title>
${COUNTER.tag}
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
${robots ? `<meta name="robots" content="${robots}">\n` : ''}${path != null ? alts(path) : ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="Better.am">
<meta property="og:locale" content="${L[lang].locale}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${img}${img.endsWith('.jpg') && fs.existsSync(img.replace(SITE, '').replace(IMG_HOST || SITE, '')) ? '?v=' + crypto.createHash('sha256').update(fs.readFileSync(img.replace(SITE, '').replace(IMG_HOST || SITE, ''))).digest('hex').slice(0, 12) : ''}">
${img.includes('/images/social/') ? '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/jpeg">' : ''}
<meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${img}">
${ld.map(ldJson).join('\n')}
${STYLE}
</head><body>`;
};
const crumbs = list => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: list.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) });

// Reuse the app shell and deferred bundles on canonical product pages. Keep their
// product-specific crawlable HTML and metadata while JavaScript initializes.
const interactiveHome = build({ inline: false, standalone: true });
const productCSS = [...interactiveHome.split('</head>')[0].matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
fs.writeFileSync('data/site-ui.css', productCSS);
// Some edge caches reuse a response across query versions. A changed pathname
// prevents a new HTML release from receiving the previous design's stylesheet.
const productCSSHash = crypto.createHash('sha256').update(productCSS).digest('hex').slice(0, 10);
const productCSSFile = `data/site-ui.${productCSSHash}.css`;
fs.writeFileSync(productCSSFile, productCSS);
const productCSSLink = `<link rel="stylesheet" href="/${productCSSFile}?v=${productCSSHash}">`;
// Reopening Home reuses the same content-hashed stylesheet as product pages.
const sharedHome=interactiveHome.replace(/<style>[\s\S]*?<\/style>/g,'').replace('</head>',productCSSLink+'</head>');

// Home is the landing page: paint it from the rules its own markup can match, inlined, and load the
// full sheet at the end of <body> (it no longer blocks the first paint; deferred scripts still wait
// for it, so app-rendered views never show unstyled). Selectors are matched by their class/id
// tokens only, so a kept rule may not apply but a needed one is never dropped.
function criticalCSS(css, html) {
  const have = new Set();
  for (const m of html.matchAll(/\sclass="([^"]*)"/g)) for (const c of m[1].split(/\s+/)) c && have.add('.' + c);
  for (const m of html.matchAll(/\sid="([^"]*)"/g)) have.add('#' + m[1]);
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) for (const w of m[1].matchAll(/[\w-]+/g)) have.add('.' + w[0]);
  const may = sel => sel.split(',').some(s => {
    let t = s, prev;
    do { prev = t; t = t.replace(/:(?:not|is|where|has|nth-[\w-]+)\((?:[^()]|\([^()]*\))*\)/g, ''); } while (t !== prev);
    return (t.replace(/\[[^\]]*\]/g, '').match(/[.#](?:\\.|[\w-])+/g) || []).every(tok => have.has(tok.replace(/\\/g, '')));
  });
  const walk = src => {
    let res = '', k = 0;
    while (k < src.length) {
      const open = src.indexOf('{', k); if (open < 0) break;
      const head = src.slice(k, open).trim();
      let d = 0, j = open; for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; }
      const body = src.slice(open + 1, j);
      if (/^@(media|supports|container)/.test(head)) { const inner = walk(body); if (inner) res += head + '{' + inner + '}'; }
      else if (head.startsWith('@') || may(head)) res += head + '{' + body + '}';
      k = j + 1;
    }
    return res;
  };
  return walk(css.replace(/\/\*[\s\S]*?\*\//g, ''));
}
const inlineCritical = html => html.replace(productCSSLink, () => `<style>${criticalCSS(productCSS, html)}</style>`).replace(/<\/body>(?![\s\S]*<\/body>)/, () => productCSSLink + '</body>');

function interactiveProduct(page, lang, product, relLinks = '', priceGuide = '') {
  const rendered = renderProduct(product, lang);
  const image = rendered.main.match(/<img[^>]*id="hpShot"[^>]*>/)?.[0];
  const mobileSource = rendered.main.match(/<picture class="pdp-photo">(<source[^>]*>)/)?.[1];
  const preload = preloadImage(mobileSource, '(max-width:760px)') +
    preloadImage(image, mobileSource ? '(width > 760px)' : '');
  const detailUrl = detailUrlsById.get(product.id);
  const detailPreload = detailUrl ? `<link rel="preload" as="script" href="/${detailUrl}" fetchpriority="low">` : '';
  const seoTags = /<title>[\s\S]*?<\/title>|<meta (?:name="(?:description|robots|twitter:[^"]+)"|property="og:[^"]+")[^>]*>|<link rel="(?:canonical|alternate)"[^>]*>|<script type="application\/ld\+json">[\s\S]*?<\/script>/g;
  const productHead = page.split('</head>')[0];
  const head = interactiveHome.split('</head>')[0].replace(seoTags, '')
    .replace(/<style>[\s\S]*?<\/style>/g, '')
    .replace(/<link[^>]*rel="preload"[^>]*as="image"(?:"[^"]*"|[^">])*>/g, '')
    .replace('<meta name="viewport" content="width=device-width,initial-scale=1">', `<meta name="viewport" content="width=device-width,initial-scale=1">${preload}`)
    .replace(/(href|src)="((?:images|data)\/)/g, '$1="/$2')
    .replace('<html lang="hy">', `<html lang="${lang}">`)
    .replace('noto-sans-armenian-armenian-16.woff2', lang === 'en' ? 'manrope-latin-15.woff2' : lang === 'ru' ? 'manrope-cyrillic-13.woff2' : 'noto-sans-armenian-armenian-16.woff2')
    .replace("base-uri 'none'", "base-uri 'self'")
    + '<base href="/">' + detailPreload + productCSSLink + (productHead.match(seoTags) || []).join('\n');
  const content = rendered.main
    .replace(/(href|src)="(?:\.\.\/)+/g, '$1="/');
  const seedUrl=productSeedUrls.get(product.category||'phone');
  const body = interactiveHome.slice(interactiveHome.indexOf('</head>') + 7)
    .replace(/(<script\b[^>]*\bdata-src="[^"]+")/,`$1 data-product-seed="${seedUrl}"`)
    .replace(/<main id="main"[\s\S]*?<\/main>/, `<main id="main" tabindex="-1" data-prerender-product="${product.id}" data-prerender-lang="${lang}">${content}</main>`)
    .replace(/(<nav class="nav" id="nav">)[\s\S]*?<\/nav>/, `$1${rendered.nav}</nav>`)
    .replace(/(<span class="langs" id="langs">)[\s\S]*?<\/span>/, `$1${rendered.langs}</span>`)
    .replace('<footer class="ft">', `${priceGuide}<footer class="ft"><nav class="shell" aria-label="${esc(catLabel(catOf(product), lang))}">${relLinks}</nav>`);
  return head + '</head>' + emptyDiv(body, 'id="masthero"');
}
// The home masthead (cover, stats bar, savings strip) is nested divs; a lazy regex stopped at the
// first </div> and left the stats and twenty other products' deals above every product's own h1.
// Cut to the matching close tag and leave the empty, hidden container the app fills on Home.
function emptyDiv(html, marker) {
  const at = html.indexOf(marker);
  if (at < 0) return html;
  const open = html.lastIndexOf('<div', at), start = html.indexOf('>', at) + 1;
  const tag = /<\/?div\b/g; tag.lastIndex = start;
  for (let depth = 1, m; (m = tag.exec(html));) {
    if (m[0] === '<div') depth++;
    else if (--depth === 0) return html.slice(0, open) + html.slice(open, start - 1).replace(/\s+hidden\b/, '') + ' hidden>' + html.slice(m.index);
  }
  return html;
}

let shared = 0;
const sitemapRows = [];
const SECTIONS_H = { hy: 'Բաժիններ', ru: 'Разделы', en: 'Sections' };
const RU_APPLE_PRICES = new Set(['apple-macbook-pro-14-m5', 'apple-macbook-neo-13', 'apple-iphone-duo', 'apple-ipad-a16']);
const ruAppleLinks = cat => phones.filter(p => RU_APPLE_PRICES.has(p.id) && (!cat || catOf(p) === cat) && lowNow(p.id, true) != null)
  .map(p => `<a href="/ru/p/${p.id}/">${esc(nameOf(p))} — от ${amd(lowNow(p.id, true))}</a>`).join('');
const NEWS_W = { hy: 'Նորություն', ru: 'Новости', en: 'News' };
const SECTION_N = { hy: n => `${n} մոդել`, ru: n => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'модель' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'модели' : 'моделей'}`, en: n => `${n} model${n === 1 ? '' : 's'}` };
const DEAL_LINK = { hy: 'Զեղչեր', ru: 'Скидки', en: 'Deals' };
const cats = [...new Set(phones.map(catOf))];
// A section page exists only once something in it has a price (see the c/ loop); until then links and
// redirects must not point at it, or Google files them as 404s (new Games section, 4 Dec).
const BUILT_CATS = new Set(phones.filter(p => offersOf(p).length).map(catOf));
for (const lang of LANGS) {
  // R: back up to the site root from a page two folders deep (three under ru/ and en/)
  const t = L[lang], pre = PRE[lang], home = SITE + pre, app = lang === 'hy' ? '' : `?lang=${lang}`;
  const R = pre ? '../../../' : '../../';
  for (const p of phones) {
    const card = `images/social/${p.id}.jpg`;
    const hero = productImage(p);
    const src = fs.existsSync(card) ? card : hero || SEO.img, img = ON_R2.test(src) && IMG_HOST ? pub(src) : SITE + src;
    const path = `p/${p.id}/`, url = home + path, cat = catOf(p), catUrl = BUILT_CATS.has(cat) ? `${home}c/${cat}/` : null;
    const offs = offersOf(p), lo = offs.length ? offs[0].price : null, hi = offs.length ? offs[offs.length - 1].price : null;
    const low = low30(p), seen = offs.map(o => o.seen).filter(Boolean).sort().pop();
    // the same photo the app shows on the card and opens the page on: the first listed colour's own
    const n = nameOf(p), sr = specRows(p, lang), alts = altNames(p, lang);
    const base = lo != null ? lo : bestOf(p) || 0;
    const near = phones.filter(q => q.id !== p.id && catOf(q) === cat && bestOf(q)).sort((x, y) => Math.abs(bestOf(x) - base) - Math.abs(bestOf(y) - base)).slice(0, 8);
    const simLabel = ({hy:'Նման մոդելներ',ru:'Похожие модели',en:'Similar models'})[lang];
    // The app redraws #main with #/ links, which Google does not follow, so every product page was a
    // dead end for the crawler (2026-10-18: product pages "Discovered - currently not indexed").
    // These plain links sit in the footer, outside what the app redraws.
    const searched = [...alts, ...(shopsOf(p) ? SEARCHES[lang](n) : [])];
    const relLinks = `${searched.length ? `<details style="margin:0 0 12px;font-size:.85em;opacity:.75"><summary style="cursor:pointer;width:max-content">${AKA[lang]}</summary><p style="margin:6px 0 0">${esc(searched.join(' · '))}</p></details>` : ''}<span class="ft-links">${catUrl ? `<a href="/${pre}c/${cat}/">${esc(catLabel(cat, lang))}</a>` : ''}${near.length ? `<span>${simLabel}:</span>${near.map(q => `<a href="/${pre}p/${q.id}/">${esc(nameOf(q))}</a>`).join('')}` : ''}</span>`;
    const ld = [
      { '@context': 'https://schema.org', '@type': 'Product', name: n, ...(alts.length ? { alternateName: alts } : {}), brand: { '@type': 'Brand', name: p.brand },
        category: cat, ...(hero ? { image: SITE + hero } : {}), description: DESC(p, lang), url, offers: offerOf(p) },
      crumbs([['Better.am', SITE + app], ...(catUrl ? [[catLabel(cat, lang), catUrl]] : []), [n, url]]),
    ];
    // A page with one shop or none compares nothing; it stays reachable but out of the index until a
    // second shop sells it (audit 2026-11-28: such pages were "Discovered - currently not indexed").
    const thinProduct = shopsOf(p) < 1; // owner 28 Nov: only pages with no shop are hidden; a one-shop page still answers "<model> price"
    const guideLow = lang === 'ru' && RU_APPLE_PRICES.has(p.id) ? lowNow(p.id, true) : null;
    const guideTitle = guideLow == null ? null : `${n} — цена в Армении от ${amd(guideLow)} | Better.am`;
    const guideIntro = guideLow == null ? null : `${n} в Армении от ${amd(guideLow)}. Сравните предложения по конфигурациям и магазинам.`;
    const priceGuide = guideIntro ? `<section class="shell" aria-labelledby="apple-price-guide"><details><summary id="apple-price-guide" class="sh">Цены по конфигурациям</summary>
<p>${esc(guideIntro)}</p>
<div style="overflow-x:auto"><table><thead><tr><th>Магазин</th><th>Конфигурация</th><th>Цена</th></tr></thead>
<tbody>${offs.filter(o => o.inStock !== false).map(o => `<tr><td>${esc(shopName(o.shop))}</td><td>${esc(configLabel(p, o, t))}</td><td>${amd(o.price)}${o.preorder ? ' · Предзаказ' : ''}</td></tr>`).join('')}</tbody></table></div>
</details></section>` : '';
    const page = HEAD({ title: guideTitle ? (guideTitle.length > 60 ? guideTitle.replace(/ \| Better\.am$/, '') : guideTitle) : gameTitle(p, n, lang), desc: guideIntro || DESC(p, lang), url, img, ld, lang, path, robots: thinProduct ? 'noindex,follow' : '' }) + `
<header><a href="${R}${app}">Better.am</a></header>
<nav class="bc" aria-label="Breadcrumb"><a href="${R}${app}">Better.am</a> › <a href="${R}${pre}c/${cat}/">${esc(catLabel(cat, lang))}</a> › <span>${esc(n)}</span></nav>
<main>
<h1>${esc(n)}</h1>
<p class="lead">${esc(lo != null ? t.lead(n, amd(lo), shopsOf(p), hi > lo ? amd(hi) : '', low != null && low < lo ? amd(low) : '') : DESC(p, lang))}</p>
<a class="go" href="${R}${app}#/p/${p.id}">${t.go}</a>
${hero ? `<img class="shot" src="${R}${hero}" alt="${esc(n)}" width="360" height="360">` : ''}
${offs.length ? `<h2>${t.prices}</h2>
<div class="tw"><table><thead><tr><th>${t.th[0]}</th><th>${t.th[1]}</th><th class="n">${t.th[2]}</th></tr></thead><tbody>
${rows(offs).map(o => `<tr><td>${/^https?:\/\//i.test(o.url || '') ? `<a href="${esc(o.url)}" rel="nofollow noopener" data-shop="${esc(o.shop)}" data-pid="${esc(p.id)}" data-price="${o.price || ''}">${esc(shopName(o.shop))}</a>` : esc(shopName(o.shop))}</td><td>${esc(configLabel(p, o, t))}</td><td class="n">${amd(o.price)}</td></tr>`).join('\n')}
</tbody></table></div>` : ''}
${sr.length ? `<h2>${t.specs}</h2>
<dl>${sr.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
${near.length ? `<h2>${simLabel}</h2>
<ul class="sim">${near.map(q => `<li><a href="${R}${pre}p/${q.id}/">${esc(nameOf(q))}</a> — ${t.from(amd(bestOf(q)))}</li>`).join('')}</ul>` : ''}
${seen ? `<p class="upd">${t.checked}${seen.split('-').reverse().join('.')}</p>` : ''}
</main></body></html>
`;
    fs.mkdirSync(pre + path, { recursive: true });
    writePage(`${pre}${path}index.html`, interactiveProduct(page, lang, p, relLinks, priceGuide));
    // owner 3 Dec: the sitemap lists only pages that compare 2+ shops (crawl budget); one-shop pages stay live and indexable
    if (shopsOf(p) >= 2) sitemapRows.push([url, movedOn(p), 0.7, 'products']);
    shared++;
  }
  // One page per section, and one per brand inside it ("Samsung phones") wherever a brand has three
  // priced products or more: every product with its cheapest price, linking to its own page.
  // Price-led title, a factual intro and an FAQ for the head categories (audit 2026-11-28: shops and
  // aggregators that answer "how much" outrank a bare list). Every sentence is computed from today's
  // prices; no shop counts, no claims we cannot check.
  // Google cuts titles near 60 characters: the model count goes first, then the price (audit 6 Dec: 1196 long titles)
  const fit60 = (...opts) => opts.find(o => [...o].length <= 60) ?? opts.at(-1);
  const catSeo = (c, list) => {
    const N = CAT_NOUN[c]; if (!N) return null;
    // "coffee machine price" must not be answered with a grinder (2026-12-04)
    const by = list.filter(p => !(c === 'coffee' && p.appliance?.type === 'coffee_grinder')).sort((a, b) => bestOf(a) - bestOf(b)), lo = by[0], hiP = Math.max(...list.map(p => offersOf(p).at(-1).price));
    const top = list.slice(0, 3), n = list.length, f = t.from, nm = nameOf;
    const topTxt = top.map(p => `${nm(p)} (${f(amd(bestOf(p)))})`).join(', ');
    const C = { hy: {
      title: fit60(`${N.hy} գներ Հայաստանում՝ ${amd(bestOf(lo))}-ից, ${n} մոդել | Better.am`, `${N.hy} գներ Հայաստանում՝ ${amd(bestOf(lo))}-ից | Better.am`, `${N.hy} գներ Հայաստանում | Better.am`),
      desc: `${N.hy} գները Հայաստանում՝ ${amd(bestOf(lo))}-ից ${amd(hiP)}, ${n} մոդել։ Ամենամատչելին՝ ${nm(lo)}։ Գները թարմացվում են ամեն օր։`,
      intro: `Better.am-ում այսօր ${n} մոդել է՝ ${amd(bestOf(lo))}-ից մինչև ${amd(hiP)}։ Ամենամատչելին՝ ${nm(lo)}՝ ${amd(bestOf(lo))}։ Ամենահայտնիները՝ ${topTxt}։ Գները թարմացվում են ամեն օր, համեմատվում է նույն տարբերակի գինը։`,
      faq: [[`Որքա՞ն արժե ամենամատչելի մոդելը։`, `Այսօր ամենամատչելին ${nm(lo)}-ն է՝ ${amd(bestOf(lo))}։`],
        [`Ի՞նչ գներով են վաճառվում Հայաստանում։`, `${n} մոդելի գները՝ ${amd(bestOf(lo))}-ից մինչև ${amd(hiP)}։`],
        [`Ո՞ր մոդելներն են ամենահայտնին։`, `Better.am-ում ամենահայտնիները՝ ${topTxt}։`]] },
    ru: {
      title: fit60(`${N.ru} в Армении: цены от ${amd(bestOf(lo))}, ${SECTION_N.ru(n)} | Better.am`, `${N.ru} в Армении: цены от ${amd(bestOf(lo))} | Better.am`, `${N.ru} в Армении: цены | Better.am`),
      desc: `${N.ru} в Армении: цены от ${amd(bestOf(lo))} до ${amd(hiP)}, ${SECTION_N.ru(n)}. Дешевле всего — ${nm(lo)}. Цены обновляются ежедневно.`,
      intro: `Сегодня на Better.am ${SECTION_N.ru(n)} — от ${amd(bestOf(lo))} до ${amd(hiP)}. Дешевле всего — ${nm(lo)}, ${amd(bestOf(lo))}. Популярные: ${topTxt}. Цены обновляются каждый день, сравнивается одна и та же конфигурация.`,
      faq: [[`Сколько стоит самая доступная модель?`, `Сегодня дешевле всего ${nm(lo)} — ${amd(bestOf(lo))}.`],
        [`Какие цены в Армении?`, `${SECTION_N.ru(n)}, цены от ${amd(bestOf(lo))} до ${amd(hiP)}.`],
        [`Какие модели самые популярные?`, `Самые популярные на Better.am: ${topTxt}.`]] },
    en: {
      title: fit60(`${N.en} prices in Armenia: from ${amd(bestOf(lo))}, ${n} models | Better.am`, `${N.en} prices in Armenia: from ${amd(bestOf(lo))} | Better.am`, `${N.en} prices in Armenia | Better.am`),
      desc: `${N.en} prices in Armenia from ${amd(bestOf(lo))} to ${amd(hiP)}, ${n} models. Cheapest: ${nm(lo)}. Prices updated daily.`,
      intro: `Better.am lists ${n} models today, from ${amd(bestOf(lo))} to ${amd(hiP)}. The cheapest is ${nm(lo)} at ${amd(bestOf(lo))}. Most popular: ${topTxt}. Prices are updated every day and compared for the same configuration.`,
      faq: [[`How much is the cheapest model?`, `Today the cheapest is ${nm(lo)} at ${amd(bestOf(lo))}.`],
        [`What do they cost in Armenia?`, `${n} models, priced from ${amd(bestOf(lo))} to ${amd(hiP)}.`],
        [`Which models are the most popular?`, `Most popular on Better.am: ${topTxt}.`]] } }[lang];
    // the heading says what people type ("kindle price", "պլանշետ գին"), not the bare section name (2026-12-04)
    C.h1 = { hy: `${N.hy} գներ Հայաստանում`, ru: `${N.ru} в Армении: цены`, en: `${N.en} prices in Armenia` }[lang];
    const guide = CAT_GUIDE[c]?.[lang];
    if (guide) {
      C.intro += ` ${guide}`;
      C.faq.push([BUYER_Q[lang], guide]);
    }
    // "kindle price" typed in Latin letters finds the Armenian page at #4-5 with 0 clicks in 4 weeks
    // (Search Console, Nov 2026): the Armenian title carries the Latin words people actually typed
    if (c === 'ereader' && lang === 'hy') { C.title = fit60(`Kindle գին Հայաստանում (Kindle price)՝ ${amd(bestOf(lo))}-ից, ${n} մոդել | Better.am`, `Kindle գին Հայաստանում (Kindle price)՝ ${amd(bestOf(lo))}-ից | Better.am`); C.desc = `Kindle price in Armenia — ${C.desc}`; }
    // "kindle price" 201 impressions at #9, 0 clicks on the English page (Search Console, 6 Dec)
    if (c === 'ereader' && lang === 'en') C.title = fit60(`Kindle price in Armenia: e-readers from ${amd(bestOf(lo))}, ${n} models | Better.am`, `Kindle price in Armenia: e-readers from ${amd(bestOf(lo))} | Better.am`);
    if (c === 'ereader' && lang === 'ru') C.title = `Kindle цена в Армении: электронные книги от ${amd(bestOf(lo))} | Better.am`;
    // the section holds grinders too; "coffee grinder" finds it with 0 clicks (6 Dec)
    if (c === 'coffee') C.title = fit60(C.title.replace(N[lang], { hy: 'Սուրճի մեքենաների և սրճաղացների', ru: 'Кофемашины и кофемолки', en: 'Coffee machine and grinder' }[lang]), { hy: `Սուրճի մեքենաների և սրճաղացների գներ | Better.am`, ru: `Кофемашины и кофемолки: цены | Better.am`, en: `Coffee machine and grinder prices | Better.am` }[lang]);
    return C;
  };
  // thin: a brand or type sub-section of 3 products or fewer - reachable, not indexed (audit 2026-11-28)
  // UX review 2 Dec: the models grid sits straight after the button (on phones it was 3 screens down)
  // A brand page answers "Dyson vacuum price" the way a head category does (Search Console, Dec 2026:
  // "dyson vacuum", "toshiba vacuum cleaners" at positions 10-15 under a bare "Dyson — Vacuum cleaners").
  const brandSeo = (c, brand, list) => {
    const N = CAT_NOUN[c]; if (!N || !brand) return null;
    const lo = amd(Math.min(...list.map(bestOf))), n = list.length;
    const en = N.en.replace(/^(?!TV|Kindle)./, ch => ch.toLowerCase()), hy = N.hy.replace(/^(?!Kindle)./, ch => ch.toLowerCase());
    const h1 = { hy: `${brand} ${hy} գներ Հայաստանում`, ru: `${N.ru} ${brand} в Армении: цены`, en: `${brand} ${en} prices in Armenia` }[lang];
    const tail = { hy: `՝ ${lo}-ից, ${n} մոդել`, ru: ` от ${lo}, ${SECTION_N.ru(n)}`, en: `: from ${lo}, ${n} models` }[lang];
    const short = { hy: `՝ ${lo}-ից`, ru: ` от ${lo}`, en: `: from ${lo}` }[lang];
    return { h1, title: fit60(`${h1}${tail} | Better.am`, `${h1}${short} | Better.am`, `${h1} | Better.am`), lead: `${h1}${tail}${lang === "hy" ? "։" : "."}` };
  };
  const listPage = ({ list, path, label, trail, appHash, brands = [], others = [], sections = [], thin = false, brand = '' }) => {
    // one sentence of facts only this list has, so a brand page is more than a list of links
    const factsOf = l => { const c = l.slice().sort((a, b) => bestOf(a) - bestOf(b)), w = l.slice().sort((a, b) => shopsOf(b) - shopsOf(a))[0];
      return t.facts(nameOf(c[0]), amd(bestOf(c[0])), nameOf(w), shopsOf(w), amd(bestOf(c[0])), amd(Math.max(...l.map(p => offersOf(p).at(-1).price))), new Set(l.flatMap(p => offersOf(p).map(o => o.shop))).size); };
    const R = '../'.repeat(path.split('/').length - 1 + (pre ? 1 : 0)), url = home + path;
    const seo = !trail.length ? catSeo(path.split('/')[1], list) : null, bseo = brandSeo(path.split('/')[1], brand, list);
    // type sub-sections say what buyers type, like head and brand pages: "coffee grinder" from Armenia sat at
    // position 3.5, 177 impressions, 0 clicks under "Coffee grinders: prices in Armenian shops" (6 Dec)
    const lo = amd(Math.min(...list.map(bestOf))), n = list.length;
    const sub = !seo && !bseo && trail.length ? { h1: { hy: /եր$/.test(label) ? `${label}ի գներ Հայաստանում` : `${label}՝ գներ Հայաստանում`, ru: `${label} в Армении: цены`, en: `${label}: prices in Armenia` }[lang],   // Armenian genitive plural: -ների
      tail: { hy: `՝ ${lo}-ից, ${n} մոդել`, ru: ` от ${lo}, ${SECTION_N.ru(n)}`, en: ` from ${lo}, ${n} models` }[lang] } : null;
    const desc = seo ? seo.desc : bseo ? `${bseo.lead} ${factsOf(list)}` : (sub ? `${sub.h1}${sub.tail}${lang === 'hy' ? '։' : '.'} ${factsOf(list)} ${{ hy: 'Գնեք ամենամատչելին Հայաստանում (gin, gnel)։', ru: 'Купите дешевле в Армении.', en: 'Buy for less in Armenia.' }[lang]}` : label + '. ' + t.cdesc(n, lo));
    const faqLd = seo ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: seo.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] : [];
    // people search "Kindle price", not "e-reader": 36 impressions a month at position 5 (Search Console, Nov 2026)
    const page = HEAD({ title: seo ? seo.title : bseo ? bseo.title : sub ? fit60(`${sub.h1}${sub.tail} | Better.am`, `${sub.h1}${{ hy: `՝ ${lo}-ից`, ru: ` от ${lo}`, en: ` from ${lo}` }[lang]} | Better.am`, `${sub.h1} | Better.am`) : t.ctitle(path === 'c/ereader/' ? `Kindle, ${label}` : label), desc, url, img: SITE + SEO.img,
      ld: [crumbs([['Better.am', SITE + app], ...trail.map(([n, u]) => [n, home + u]), [label, url]]), ...faqLd], lang, path, robots: thin ? 'noindex,follow' : '' }) + `
${TOP(lang, path)}
<nav class="bc" aria-label="Breadcrumb"><a href="${R}${app}">Better.am</a> › ${trail.map(([n, u]) => `<a href="${R}${pre}${u}">${esc(n)}</a> › `).join('')}<span>${esc(label)}</span></nav>
<main>
<h1>${esc(seo?.h1 || bseo?.h1 || sub?.h1 || label)}</h1>
<p class="lead">${esc(seo ? seo.intro : desc)}</p>
${!trail.length && lang === 'ru' && ruAppleLinks(path.split('/')[1]) ? `<nav class="tn" aria-label="Цены Apple">${ruAppleLinks(path.split('/')[1])}</nav>` : ''}
<a class="go" href="${R}${app}#/${appHash}">${t.cgo}</a>
<h2>${t.models}</h2>
<ul class="pg">${list.slice(0, CARD_LIMIT).map(p => `<li><a class="cd" href="${R}${pre}p/${p.id}/">${cardImg(p)}<b>${esc(nameOf(p))}</b><span class="pr">${t.from(amd(bestOf(p)))}</span></a></li>`).join('\n')}</ul>
${list.length > CARD_LIMIT ? `<details class="more"><summary>${SHOW_ALL[lang](list.length)}</summary><ul class="pl">${list.slice(CARD_LIMIT).map(p => `<li><a href="${R}${pre}p/${p.id}/">${esc(nameOf(p))}</a><span>${t.from(amd(bestOf(p)))}</span></li>`).join('\n')}</ul></details>` : ''}
${others.length ? `<p class="lead" style="margin:18px 0 0">${t.others}</p><ul class="pills" style="margin-top:6px">${others.map(([n, u]) => `<li><a href="${R}${pre}${u}">${esc(n)}</a></li>`).join('')}</ul>` : ''}
${sections.length ? `<h2>${SECTIONS_H[lang]}</h2>
<ul class="pg sec">${sections.map(([n, u, l]) => `<li><a class="cd" href="${R}${pre}${u}">${cardImg(l[0])}<b>${esc(n)}</b><span class="pr">${SECTION_N[lang](l.length)} · ${t.from(amd(Math.min(...l.map(bestOf))))}</span></a></li>`).join('\n')}</ul>` : ''}
<ul class="pills">${brands.map(([n, u]) => `<li><a href="${R}${pre}${u}">${esc(n)}</a></li>`).join('')}<li><a href="${R}${pre}deals/">${DEAL_LINK[lang]}</a></li></ul>
${(() => { const g = BLOG.filter(a => (a.cats || []).includes(path.split('/')[1])); return g.length ? `<h2>${GUIDES_H[lang]}</h2><ul class="pills">${g.map(a => `<li><a href="${R}${pre}b/${a.id}/">${esc(a[lang].title)}</a></li>`).join('')}</ul>` : ''; })()}
${!trail.length && CAT_GUIDE[path.split('/')[1]] ? '' : `<p style="margin-top:22px">${esc(factsOf(list))}</p>`}
${seo ? `<h2>${FAQ_W[lang]}</h2>\n${seo.faq.map(([q, a]) => `<h3>${esc(q)}</h3>\n<p>${esc(a)}</p>`).join('\n')}` : ''}
<p class="upd">${today.split('-').reverse().join('.')}</p>
</main>${FOOT(lang)}</body></html>
`;
    fs.mkdirSync(pre + path, { recursive: true });
    writePage(`${pre}${path}index.html`, page);
    if (!thin) sitemapRows.push([url, lastMoved(list), 0.8]);
  };
  const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  for (const c of cats) {
    const list = phones.filter(p => catOf(p) === c && offersOf(p).length)
      .sort((a, b) => (b.popularity || 0) - (a.popularity || 0) || bestOf(a) - bestOf(b));
    if (!list.length) continue;   // a new section has no prices until its first nightly crawl
    const label = catLabel(c, lang);
    // 4+ products: a 3-model brand page was thin and kept out of Google anyway (audit, 6 Dec); its old
    // url now forwards to the category through the gone-brand redirects below
    const byBrand = Object.entries(Object.groupBy(list, p => p.brand)).filter(([, l]) => l.length >= 4)
      .sort((x, y) => y[1].length - x[1].length);
    for (const [brand, l] of byBrand)
      listPage({ list: l, path: `c/${c}/${slug(brand)}/`, label: `${brand} — ${label}`, trail: [[label, `c/${c}/`]], appHash: `c/${c}`, brand,
        others: byBrand.filter(([b]) => b !== brand).map(([b]) => [b, `c/${c}/${slug(b)}/`]) });
    // Sub-sections by product type (fridges, washing machines, capsule coffee machines...): a big
    // category is one long list otherwise (owner, 2026-11-11: "make a lot new sections").
    const byType = Object.entries(Object.groupBy(list.filter(p => p.appliance?.type), p => p.appliance.type))
      .filter(([k, l]) => l.length >= 2 && STR[lang]['section.' + k]).sort((x, y) => y[1].length - x[1].length);
    const sections = byType.length >= 2 ? byType.map(([k, l]) => [STR[lang]['section.' + k], `c/${c}/${slug(k)}/`, l, k]) : [];
    for (const [n, u, l, k] of sections)
      listPage({ list: l, path: u, label: n, trail: [[label, `c/${c}/`]], appHash: `c/${c}/${k}`, thin: l.length <= 3,
        others: sections.filter(x => x[3] !== k).map(([n2, u2]) => [n2, u2]) });
    listPage({ list, path: `c/${c}/`, label, trail: [], appHash: `c/${c}`, brands: byBrand.map(([b]) => [b, `c/${c}/${slug(b)}/`]), sections });
  }
}
// The blog, as real pages a search engine can index (the app reads the same articles from BLOG).
// Armenian, like the rest of the static pages; the app offers all three languages.
// {{price:<id>}} and {{diff:<a>|<b>}} are today's prices, the same as the app shows (see LIVE there)
const livePrice = id => { const p = phones.find(q => q.id === id); return p && offersOf(p).length ? offersOf(p)[0].price : null; };
const LIVE = s => s.replace(/\{\{price:([\w-]+)\}\}/g, (m, id) => livePrice(id) != null ? amd(livePrice(id)) : '—')
  .replace(/\{\{diff:([\w-]+)\|([\w-]+)\}\}/g, (m, a, b) =>
    livePrice(a) != null && livePrice(b) != null ? amd(Math.abs(livePrice(b) - livePrice(a))) : '—');
// "## " starts a heading, "- " a list item (consecutive ones form one list), anything else a paragraph
const FROM_W = { hy: 'սկսած', ru: 'от', en: 'from' };
// "!items:<id>,..." (resolved from !list above) as the same cards as the price-drops page
const itemsHTML = (ids, lang, root, giftGuide) => {
  const ps = ids.split(',').map(id => phones.find(p => p.id === id)).filter(p => p && offersOf(p).length);
  return ps.length ? `<ul class="pg">${ps.map(p => `<li><a class="cd" href="${root}${PRE[lang]}p/${p.id}/">${cardImg(p)}<b>${esc(nameOf(p))}</b><span class="pr">${FROM_W[lang]} ${amd(giftGuide ? lowNow(p.id, true) : offersOf(p)[0].price)}</span></a></li>`).join('\n')}</ul>\n` : '';
};
const bodyHTML = (list, lang = 'hy', root = '../../', giftGuide = false) => {
  let html = '', inList = false;
  for (const s of list) {
    const li = s.startsWith('- ');
    if (li && !inList) html += '<ul>';
    if (!li && inList) html += '</ul>\n';
    inList = li;
    if (s.startsWith('!items:')) { html += itemsHTML(s.slice(7), lang, root, giftGuide); continue; }
    if (s.startsWith('### ')) { html += `<h3>${esc(s.slice(4))}</h3>\n`; continue; }
    const fig = /^!fig:(images\/blog\/[\w.-]+)\|(.*)$/.exec(s);
    if (fig) { html += `<figure style="margin:20px 0;max-width:560px"><img src="../../${fig[1]}" alt="${esc(fig[2])}" loading="lazy" style="width:100%;height:auto;border-radius:12px"><figcaption style="font-size:13px;color:#626974;margin-top:6px">${esc(fig[2])}</figcaption></figure>\n`; continue; }
    html += s.startsWith('## ') ? `<h2>${esc(s.slice(3))}</h2>\n` : li ? `<li>${LIVE(esc(s.slice(2)))}</li>` : `<p>${LIVE(esc(s))}</p>\n`;
  }
  return html + (inList ? '</ul>\n' : '');
};
// Price drops as a real page: the same strict DROPS as the front page, all of them, biggest first.
// It is also a hub - every product on it gets a link from a page Google visits often.
const DEAL_T = {
  hy: { h1: 'Զեղչեր', title: 'Զեղչեր և գների անկում Հայաստանում. ինչն է էժանացել | Better.am',
    lead: n => `${n} ապրանք, որոնց ամենացածր գինը իրականում իջել է։ Հաշվում ենք միայն առնվազն 5% անկումը, երբ գները համեմատվել են նույն թվով խանութներում առնվազն մեկ շաբաթ։`,
    since: d => `${d}-ից`, link: 'Ինչն է էժանացել' },
  ru: { h1: 'Скидки', title: 'Скидки и снижение цен в Армении: что подешевело | Better.am',
    lead: n => `Товаров, чья минимальная цена действительно снизилась: ${n}. Считаем только падение от 5%, когда цены сравнивались в том же числе магазинов минимум неделю.`,
    since: d => `с ${d}`, link: 'Что подешевело' },
  en: { h1: 'Deals', title: 'Deals and price drops in Armenia: what got cheaper | Better.am',
    lead: n => `${n} products whose lowest price really fell. We count only falls of 5% or more, with prices compared across the same number of shops for at least a week.`,
    since: d => `since ${d}`, link: 'What got cheaper' },
};
const dealRows = DROPS.map(d => ({ ...d, p: phones.find(q => q.id === d.id), pct: d.fall / (d.lo + d.fall) }))
  .filter(d => d.p).sort((a, b) => b.pct - a.pct);
if (dealRows.length) for (const lang of LANGS) {
  const t = DEAL_T[lang], pre = PRE[lang], home = SITE + pre, app = lang === 'hy' ? '' : `?lang=${lang}`, url = `${home}deals/`;
  const R = pre ? '../../' : '../', shop = k => PRICES.shops?.[k]?.name || k;
  const dmy = d => d.split('-').reverse().slice(0, 2).join('.');
  fs.mkdirSync(`${pre}deals`, { recursive: true });
  writePage(`${pre}deals/index.html`, HEAD({ title: t.title, desc: t.lead(dealRows.length), url, img: SITE + SEO.img,
    ld: [crumbs([['Better.am', SITE + app], [t.h1, url]])], lang, path: 'deals/' }) + `
${TOP(lang, 'deals/')}
<nav class="bc" aria-label="Breadcrumb"><a href="${R}${app}">Better.am</a> › <span>${t.h1}</span></nav>
<main>
<h1>${t.h1}</h1>
<p class="lead">${esc(t.lead(dealRows.length))}</p>
<ul class="pg">${dealRows.map(d => `<li><a class="cd" href="${R}${pre}p/${d.id}/">${cardImg(d.p)}<b>${esc(nameOf(d.p))}</b><span class="dp">−${amd(d.fall)} (−${Math.round(d.pct * 100)}%)</span><span class="pr">${amd(d.lo)}</span><span class="sh">${esc(shop(d.loShop))} · ${t.since(dmy(d.since))}</span></a></li>`).join('\n')}</ul>
<p class="upd">${today.split('-').reverse().join('.')}</p>
</main>${FOOT(lang)}</body></html>
`);
  sitemapRows.push([url, lastMoved(dealRows.map(d => d.p)), 0.8]);
}
// "Cheapest in Yerevan today" pages (owner 2 Dec): one page per popular model + storage, built from
// tonight's prices, for searches like "iphone 17 pro 256 gin" / "цена ... Ереван" / "... price Armenia".
const GIN_T = {
  hy: { h1: (n, g) => `${n}${g} գինը Երևանում`, title: (n, g, lo) => `${n}${g} գին Երևանում՝ ${lo}-ից`, lead: (lo, sh, k, d) => `Այսօր ամենամատչելի գինը ${lo} է (${sh})։ Թարմացվել է ${d}։`,
    th: ['Խանութ', 'Գին'], hist: (mn, mx) => `Վերջին 30 օրում՝ ${mn} – ${mx}։`, more: 'Բոլոր տարբերակները և գնի պատմությունը',
    faq: [['Որտե՞ղ է ամենամատչելին', (sh, lo) => `Այսօր՝ ${sh}-ում, ${lo}։`], ['Գինը ճի՞շտ է', () => 'Գները ամեն գիշեր կարդում ենք խանութների կայքերից։ Գնելուց առաջ ստուգեք խանութի էջում։']] },
  ru: { h1: (n, g) => `${n}${g}: цена в Ереване`, title: (n, g, lo) => `${n}${g} цена в Ереване от ${lo}`, lead: (lo, sh, k, d) => `Сегодня самая низкая цена ${lo} (${sh}). Обновлено ${d}.`,
    th: ['Магазин', 'Цена'], hist: (mn, mx) => `За 30 дней: ${mn} – ${mx}.`, more: 'Все варианты и история цены',
    faq: [['Где дешевле всего?', (sh, lo) => `Сегодня в ${sh}: ${lo}.`], ['Цена точная?', () => 'Цены читаем с сайтов магазинов каждую ночь. Перед покупкой проверьте на сайте магазина.']] },
  en: { h1: (n, g) => `${n}${g} price in Yerevan`, title: (n, g, lo) => `${n}${g} price in Yerevan from ${lo}`, lead: (lo, sh, k, d) => `Lowest price today: ${lo} at ${sh}. Updated ${d}.`,
    th: ['Shop', 'Price'], hist: (mn, mx) => `Last 30 days: ${mn} – ${mx}.`, more: 'All versions and price history',
    faq: [['Where is it cheapest?', (sh, lo) => `Today at ${sh}: ${lo}.`], ['Is the price accurate?', () => 'We read prices from shop websites every night. Check the shop page before you buy.']] },
};
const ginList = [];
for (const p of [...phones].filter(p => shopsNow(p.id) >= 2).sort((a, b) => (b.popularity || 0) - (a.popularity || 0)).slice(0, 150)) {
  const offs = (PRICES.offers[p.id] || []).filter(o => o.inStock !== false && o.price > 0 && !o.preorder);
  const byStor = new Map();
  for (const o of offs) { const k = o.storage ?? ''; if (!byStor.has(k)) byStor.set(k, []); byStor.get(k).push(o); }
  for (const [stor, list] of byStor) {
    const best = new Map(); for (const o of list) if (!best.has(o.shop) || o.price < best.get(o.shop).price) best.set(o.shop, o);
    if (best.size < 2) continue;
    if (stor === '' && byStor.size > 1) continue;
    ginList.push({ p, stor, rows: [...best.values()].sort((a, b) => a.price - b.price) });
  }
}
for (const g of ginList) for (const lang of LANGS) {
  const t = GIN_T[lang], pre = PRE[lang], slug = g.p.id + (g.stor !== '' ? `-${g.stor >= 1024 ? g.stor / 1024 + 'tb' : g.stor + 'gb'}` : '');
  const app = lang === 'hy' ? '' : `?lang=${lang}`, url = `${SITE}${pre}gin/${slug}/`, R = pre ? '../../../' : '../../';
  const gb = g.stor !== '' ? ' ' + (g.stor >= 1024 ? g.stor / 1024 + ' TB' : g.stor + ' GB') : '', n = nameOf(g.p), lo = amd(g.rows[0].price), sh = shopName(g.rows[0].shop);
  const pts = ((HISTORY.points || {})[g.p.id] || []).slice(-30).map(x => (x.t && g.stor !== '' ? x.t[String(g.stor)] : x.lo)).filter(v => v > 0);
  const d = today.split('-').reverse().join('.');
  fs.mkdirSync(`${pre}gin/${slug}`, { recursive: true });
  writePage(`${pre}gin/${slug}/index.html`, HEAD({ title: t.title(n, gb, lo) + ' | Better.am', desc: t.lead(lo, sh, g.rows.length, d), url, img: SITE + SEO.img,
    ld: [crumbs([['Better.am', SITE + app], [n, `${SITE}${pre}p/${g.p.id}/`], [t.h1(n, gb), url]]),
      { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: t.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a(sh, lo) } })) }], lang, path: `gin/${slug}/` }) + `
${TOP(lang, `gin/${slug}/`)}
<nav class="bc" aria-label="Breadcrumb"><a href="${R}${app}">Better.am</a> › <a href="${R}${pre}p/${g.p.id}/">${esc(n)}</a> › <span>${esc(t.h1(n, gb))}</span></nav>
<main>
<h1>${esc(t.h1(n, gb))}</h1>
<p class="lead">${esc(t.lead(lo, sh, g.rows.length, d))}${pts.length > 1 ? ' ' + esc(t.hist(amd(Math.min(...pts)), amd(Math.max(...pts)))) : ''}</p>
<table class="pt"><thead><tr><th>${t.th[0]}</th><th>${t.th[1]}</th></tr></thead><tbody>${g.rows.map(o => `<tr><td>${esc(shopName(o.shop))}</td><td>${amd(o.price)}</td></tr>`).join('')}</tbody></table>
<p><a href="${R}${pre}p/${g.p.id}/">${esc(t.more)} →</a></p>
${t.faq.map(([q, a]) => `<h2>${esc(q)}</h2><p>${esc(a(sh, lo))}</p>`).join('\n')}
</main>${FOOT(lang)}</body></html>
`);
  sitemapRows.push([url, today, 0.6, 'products']);
}
console.log(`${ginList.length} "cheapest in Yerevan" pages per language`);
if (BLOG.length) for (const lang of LANGS) {
  const t = L[lang], pre = PRE[lang], home = SITE + pre, app = lang === 'hy' ? '' : `?lang=${lang}`;
  const R1 = pre ? '../../' : '../', R2 = '../' + R1;     // back to the root from b/ and from b/<id>/
  const bUrl = `${home}b/`;
  fs.mkdirSync(`${pre}b`, { recursive: true });
  // owner 3 Dec: lead story big with its picture beside the title, the rest as rows, 13 a page (same as _app.js)
  const PER = 13, pages = Math.max(1, Math.ceil((BLOG.length - 1) / PER)), PG_W = { hy: 'էջ', ru: 'страница', en: 'page' }[lang];
  const kick = a => `${a.news ? NEWS_W[lang] + ' · ' : ''}${a.date.split('-').reverse().join('.')}`;
  for (let page = 1; page <= pages; page++) {
    const dir = page === 1 ? `${pre}b/` : `${pre}b/page/${page}/`, url = page === 1 ? bUrl : `${bUrl}page/${page}/`;
    const R = page === 1 ? R1 : '../../' + R1, up = page === 1 ? '' : '../../';   // to the root, and back to b/
    const top = page === 1 ? BLOG[0] : null, rows = BLOG.slice(1 + (page - 1) * PER, 1 + page * PER);
    const im = (a, big) => a.cover && fs.existsSync(a.cover) ? `<span class="nl-im"><img src="${R}${big ? a.cover : a.cover.replace(/\.webp$/, '-card.webp')}" alt="${esc(a[lang].title)}" width="${big ? 1600 : 800}" height="${big ? 900 : 450}"${big ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async"></span>` : '<span class="nl-im"></span>';
    const href = n => n === 1 ? up || './' : `${up}page/${n}/`;
    fs.mkdirSync(dir, { recursive: true });
    writePage(`${dir}index.html`, HEAD({ title: `${t.blog}${page > 1 ? ` · ${PG_W} ${page}` : ''} | Better.am`, desc: t.bdesc, url, img: SITE + SEO.img,
      ld: [crumbs([['Better.am', SITE + app], [t.blog, bUrl]])], lang, path: page === 1 ? 'b/' : `b/page/${page}/` }) + `
${TOP(lang, 'b/')}
<nav class="bc" aria-label="Breadcrumb"><a href="${R}${app}">Better.am</a> › ${page === 1 ? `<span>${t.blog}</span>` : `<a href="${up}">${t.blog}</a> › <span>${PG_W} ${page}</span>`}</nav>
<main class="nl-wrap">
<header class="nl-hd"><h1>${t.blog}${page > 1 ? ` <span class="nl-pn">· ${page}</span>` : ''}</h1><p>${t.bdesc}</p></header>
${top ? `<a class="nl-top" href="${top.id}/">${im(top, true)}<span class="nl-tx"><time class="nl-k" datetime="${top.date}">${kick(top)}</time><h2>${esc(top[lang].title)}</h2><p>${LIVE(esc(top[lang].lead))}</p><span class="nl-go">${t.read.replace(/ .*/, '')} →</span></span></a>` : ''}
<ul class="nl-list">${rows.map(a => `<li><a class="nl-row" href="${up}${a.id}/">${im(a, false)}<span class="nl-tx"><time class="nl-k" datetime="${a.date}">${kick(a)}</time><h2>${esc(a[lang].title)}</h2><p>${LIVE(esc(a[lang].lead))}</p></span></a></li>`).join('\n')}</ul>
${pages > 1 ? `<nav class="nl-pg" aria-label="${PG_W}">${page > 1 ? `<a href="${href(page - 1)}" rel="prev" aria-label="←">←</a>` : ''}${Array.from({ length: pages }, (_, i) => i + 1).map(n => n === page ? `<span aria-current="page">${n}</span>` : `<a href="${href(n)}">${n}</a>`).join('')}${page < pages ? `<a href="${href(page + 1)}" rel="next" aria-label="→">→</a>` : ''}</nav>` : ''}
</main>${FOOT(lang)}</body></html>
`);
    if (page > 1) sitemapRows.push([url, BLOG[1 + (page - 1) * PER].date, 0.4]);
  }
  sitemapRows.push([bUrl, BLOG[0].date, 0.6]);
  // an article taken out of data/blog.json takes its page with it, or the old url stays live
  // The checked output pruner below removes obsolete index pages after generation.
  for (const a of BLOG) {
    const A = a[lang], url = `${bUrl}${a.id}/`;
    const articleImage = a.cover && fs.existsSync(a.cover) ? a.cover : fs.existsSync(`images/blog/${a.id}.jpg`) ? `images/blog/${a.id}.jpg` : null;
    const ld = [{ '@context': 'https://schema.org', '@type': a.news ? 'NewsArticle' : 'Article', headline: A.title, description: A.lead,
      datePublished: a.date, ...(A.body.some(s => s.startsWith('!items:')) ? {} : { dateModified: a.modified || a.date }), inLanguage: lang, url, mainEntityOfPage: url,
      ...(articleImage ? { image: SITE + articleImage } : {}),
      ...((a.tags || []).length ? { keywords: a.tags.map(g => g.tag).join(', ') } : {}),
      author: { '@type': 'Organization', name: 'Better.am', url: SITE },
      publisher: { '@type': 'Organization', name: 'Better.am', url: SITE } },
      crumbs([['Better.am', SITE + app], [t.blog, bUrl], [A.title, url]])];
    fs.mkdirSync(`${pre}b/${a.id}`, { recursive: true });
    const og = `images/blog/${a.id}.jpg`;
    // bodyHTML writes figure paths for a page two folders deep
    const body = bodyHTML(A.body, lang, R2, a.giftGuide).replaceAll('src="../../', `src="${R2}`)
      + ((A.faq || []).length ? `<h2>${FAQ_W[lang]}</h2>\n` + A.faq.map(f => `<h3>${esc(f.q)}</h3>\n<p>${LIVE(esc(f.a))}</p>\n`).join('') : '');
    if ((A.faq || []).length) ld.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: A.faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: LIVE(f.a) } })) });
    const items = A.body.filter(s => s.startsWith('!items:')).flatMap(s => s.slice(7).split(',')).filter(Boolean);
    if (items.length) ld.push({ '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: items.map((id, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}${pre}p/${id}/` })) });
    writePage(`${pre}b/${a.id}/index.html`, HEAD({ title: `${A.title} | Better.am`, desc: A.lead, url, img: articleImage && ON_R2.test(articleImage) && IMG_HOST ? pub(articleImage) : SITE + (articleImage || SEO.img), ld, lang, path: `b/${a.id}/` }) + `
${TOP(lang, `b/${a.id}/`)}
<nav class="bc" aria-label="Breadcrumb"><a href="${R2}${app}">Better.am</a> › <a href="../">${t.blog}</a></nav>
<main>
<h1>${esc(A.title)}</h1>
<p class="lead">${LIVE(esc(A.lead))}</p>
${a.cover && fs.existsSync(a.cover) ? `<img src="${R2}${a.cover}" alt="${esc(A.title)}" width="1600" height="900" style="width:100%;height:auto;border-radius:16px;margin:4px 0 18px">` : ''}
${body}
${(a.tags || []).length ? `<p class="upd tags">${a.tags.map(g => g.href ? `<a href="${R2}${pre}${esc(g.href)}">#${esc(g.tag.replace(/\s+/g, ''))}</a>` : `#${esc(g.tag.replace(/\s+/g, ''))}`).join(' ')}</p>` : ''}
${(a.sources || []).length ? `<p class="upd">${t.sources}${a.sources.filter(s => /^https:\/\//.test(s.url)).map(s => `<a href="${esc(s.url)}" rel="nofollow noopener">${esc(s.name)}</a>`).join(' · ')}</p>` : ''}
<p>${(m => m ? `<a class="go" href="${R2}${pre}p/${m[1]}/">${esc(a.cta[lang] || a.cta.en)} →</a>` : `<a class="go" href="../">${t.blog} →</a>`)(a.cta && /^#\/p\/([\w-]+)$/.exec(a.cta.href))}</p>
<p class="upd">${a.date.split('-').reverse().join('.')}</p>
</main>${FOOT(lang)}</body></html>
`);
    sitemapRows.push([url, A.body.some(s => s.startsWith('!items:')) ? lastMoved(items.map(id => phones.find(p => p.id === id)).filter(Boolean)) || a.modified || a.date : a.modified || a.date, 0.7]);
  }
}
// Terms, privacy, contact and about as real pages (audit 2026-11-28: the app's #/ routes are one url
// to a crawler). The text is the app's own, from data/strings.json; the about page is the method note.
for (const lang of LANGS) {
  const pre = PRE[lang], home = SITE + pre, app = lang === 'hy' ? '' : `?lang=${lang}`, T = k => STR[lang][k] || STR.hy[k] || '';
  const docs = {
    about: { title: ABOUT_T[lang], paras: [METHOD[lang]] },
    contact: { title: T('contact.title'), paras: ['p1', 'p2'].map(p => T('contact.' + p)) },
    privacy: { title: T('privacy.title'), paras: ['p1', 'p2', 'p15', 'p16', 'p3', 'p4', 'p5', 'p6', 'p13', 'p14', 'p7', 'p8', 'p9', 'p10', 'p17', 'p18', 'p19', 'p20', 'p21', 'p22', 'p23', 'p24', 'p11', 'p12', 'p25', 'p26'].map(p => T('privacy.' + p)) },
    terms: { title: T('terms.title'), paras: Array.from({ length: 25 }, (_, i) => T('terms.p' + (i + 1))) },
  };
  for (const [key, d] of Object.entries(docs)) {
    const path = `${key}/`, url = home + path, R = pre ? '../../' : '../';
    const mail = T('contact.email'), email = key === 'contact' && mail && !/_HERE$/.test(mail)
      ? (/^https?:\/\//i.test(mail) ? `<p><a href="${esc(mail)}" rel="noopener">${esc(mail.replace(/^https?:\/\//, ''))}</a></p>` : `<!--email_off--><p><a href="mailto:${esc(mail)}">${esc(mail)}</a></p><!--/email_off-->`) : '';
    const paras = d.paras.filter(Boolean);
    fs.mkdirSync(pre + key, { recursive: true });
    writePage(`${pre}${path}index.html`, HEAD({ title: `${d.title} | Better.am`, desc: paras[0].replace(/^## /, '').slice(0, 155), url, img: SITE + SEO.img,
      ld: [crumbs([['Better.am', SITE + app], [d.title, url]])], lang, path }) + `
${TOP(lang, path)}
<nav class="bc" aria-label="Breadcrumb"><a href="${R}${app}">Better.am</a> › <span>${esc(d.title)}</span></nav>
<main>
<h1>${esc(d.title)}</h1>
${paras.map(p => p.startsWith('## ') ? `<h2>${esc(p.slice(3))}</h2>` : `<p>${esc(p)}</p>`).join('\n')}
${email}
</main>${FOOT(lang)}</body></html>
`);
    sitemapRows.push([url, null, 0.3]);
  }
}
// A product folded into another keeps its url: the share page and any link to it that was
// already posted or indexed send the visitor, and a crawler, to the survivor instead of a 404.
let moved = 0;
for (const lang of LANGS) for (const [from, to] of Object.entries(MERGED)) {
  if (!phones.some(p => p.id === to) || phones.some(p => p.id === from)) continue;
  const pre = PRE[lang];
  fs.mkdirSync(`${pre}p/${from}`, { recursive: true });
  writePage(`${pre}p/${from}/index.html`, `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' ${COUNTER.script.join(' ')}; connect-src 'self' ${COUNTER.connect.join(' ')}; img-src 'self'${IMG_ORIGIN} ${COUNTER.img.join(' ')};  manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'">
${COUNTER.tag}
<meta http-equiv="refresh" content="0;url=../${to}/">
<link rel="canonical" href="${SITE}${pre}p/${to}/">
<title>Better.am</title>
</head><body><a href="../${to}/">${esc(nameOf(phones.find(p => p.id === to)))}</a></body></html>
`);
  moved++;
}
console.log(`${shared} product page(s) under p/, ${cats.length} section page(s) under c/` + (moved ? `, ${moved} redirect(s) for merged products` : ''));
// A product that leaves the site - pruned, removed with a shop, hidden (Turkish coffee makers) or
// renamed - keeps its url as a redirect to its closest live relative (same category, longest shared
// id start, e.g. honor-magic7 -> honor-magic8), else to its category page. Google then reports a
// quiet "Page with redirect" instead of a new "Not found (404)" (owner 3 Dec 2026: hiding a product
// must never raise an indexing issue). data/known.json remembers every id ever published, so it
// is append-only: this build adds today's ids, and git keeps it.
const KNOWN = fs.existsSync('data/known.json') ? JSON.parse(rd('data/known.json')) : {};
let knownGrew = false;
for (const p of sourceProducts) if (!KNOWN[p.id]) { KNOWN[p.id] = { cat: p.category || 'phone', brand: p.brand || '' }; knownGrew = true; }
if (knownGrew) fs.writeFileSync('data/known.json', JSON.stringify(Object.fromEntries(Object.entries(KNOWN).sort(([a], [b]) => a < b ? -1 : 1)), null, 0).replace(/^\{/, '{\n').replace(/\},"/g, '},\n"') + '\n');
const livePage = new Set(phones.map(p => p.id));
const sharedStart = (a, b) => { const x = a.split('-'), y = b.split('-'); let i = 0; while (i < x.length && i < y.length && x[i] === y[i]) i++; return i; };
const goneTarget = (id, cat) => {
  let best = null, bs = 1;
  for (const q of phones) {
    if (catOf(q) !== cat) continue;
    const sc = sharedStart(id, q.id);
    if (sc > bs || (sc === bs && best && shopsOf(q) > shopsOf(best))) { best = q; bs = sc; }
  }
  return best && bs >= 2 ? `p/${best.id}/` : cats.includes(cat) ? `c/${cat}/` : '';
};
const writeRedirect = (file, lang, dest) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writePage(file, `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' ${COUNTER.script.join(' ')}; connect-src 'self' ${COUNTER.connect.join(' ')}; img-src 'self'${IMG_ORIGIN} ${COUNTER.img.join(' ')};  manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'">
${COUNTER.tag}
<meta http-equiv="refresh" content="0;url=${dest}">
<link rel="canonical" href="${dest}">
<title>Better.am</title>
</head><body><a href="${dest}">Better.am</a></body></html>
`);
};
let gone = 0;
for (const [id, k] of Object.entries(KNOWN)) {
  if (livePage.has(id) || MERGED[id]) continue;
  const to = goneTarget(id, catOf({ category: k.cat }));
  for (const lang of LANGS) {
    const pre = PRE[lang], dest = `${SITE}${pre}${to}`;
    writeRedirect(`${pre}p/${id}/index.html`, lang, dest);
  }
  gone++;
}
if (gone) console.log(`${gone} redirect(s) for products no longer on the site`);
// GSC 3 Dec: brand pages (c/<cat>/<brand>/, 4+ products) vanish when a brand drops below four;
// Google kept requesting them as 404s. Point each at its category instead.
let goneBrands = 0;
{ const bslug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const seen = new Set();
  // known.json keeps a product's first category; these brand pages came from products later moved (GSC 404 list, 3 Dec)
  const moved = [['appliance', 'Hisense'], ['appliance', 'Samsung'], ['appliance', 'Levoit'], ['appliance', 'Electrolux'], ['largeappliance', 'Panasonic'], ['largeappliance', 'Carrier']];
  for (const k of [...Object.values(KNOWN), ...moved.map(([cat, brand]) => ({ cat, brand }))]) {
    const cat = catOf({ category: k.cat }), b = bslug(k.brand || ''), key = `c/${cat}/${b}/`;
    if (!b || seen.has(key)) continue; seen.add(key);
    if (generatedPages[`${key}index.html`]) continue;
    for (const lang of LANGS) writeRedirect(`${PRE[lang]}${key}index.html`, lang, `${SITE}${PRE[lang]}${BUILT_CATS.has(cat) ? `c/${cat}/` : ''}`);
    goneBrands++;
  }
}
if (goneBrands) console.log(`${goneBrands} redirect(s) for brand pages no longer on the site`);


// A mistyped product url, or one from a product that has since left the catalogue, gets
// GitHub's own 404 - a black page in English about a repository. This one is the catalogue's,
// in the catalogue's language, and it offers the way back.
// Old share links pointed at /offers/<id>/ (and /en/, /ru/); the offers list now lives on the
// product page as #/offers/<id>. The 404 page loads this to send those visitors there.
fs.writeFileSync('404.js', "(function(){var m=location.pathname.match(/^\\/(en\\/|ru\\/)?offers\\/([a-z0-9-]+)\\/?$/);if(m)location.replace('/'+(m[1]||'')+'p/'+m[2]+'/#/offers/'+m[2]);})();\n");
fs.writeFileSync('404.html', `<!doctype html>
<html lang="hy"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' ${COUNTER.script.join(' ')}; connect-src 'self' ${COUNTER.connect.join(' ')}; img-src 'self'${IMG_ORIGIN} ${COUNTER.img.join(' ')}; style-src 'unsafe-inline';  manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'">
${COUNTER.tag}
<script src="/404.js"></script>
<title>Էջը չի գտնվել | Better.am</title>
<meta name="robots" content="noindex">
<style>body{margin:0;font:16px/1.6 system-ui,sans-serif;background:#F7F3EC;color:#161C28;
display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;text-align:center}
h1{font-size:26px;margin:0 0 6px}p{margin:0 0 20px;color:#4A5262}
a{display:inline-block;background:#6E2433;color:#fff;text-decoration:none;padding:12px 22px;border-radius:50px}
@media (prefers-color-scheme:dark){body{background:#12151D;color:#F2EEE7}p{color:#B3BBC9}a{background:#7A2A3A;color:#fff}}</style>
</head><body><div>
<h1>Էջը չի գտնվել</h1>
<p>Հնարավոր է՝ այս ապրանքը այլևս կատալոգում չէ։</p>
<a href="${SITE}">Բացել կատալոգը</a>
</div></body></html>
`);

writePage('index.html', inlineCritical(sharedHome));
for (const lang of ['ru','en']) {
  const pre=PRE[lang],url=SITE+pre,title=lang==='ru'?'Сравнение цен на электронику в Армении | Better.am':'Compare electronics prices in Armenia | Better.am';
  const rendered=renderProduct(null,lang);
  const seoTags=/<title>[\s\S]*?<\/title>|<meta (?:name="(?:description|twitter:[^"]+)"|property="og:[^"]+")[^>]*>|<link rel="(?:canonical|alternate)"[^>]*>|<script type="application\/ld\+json">[\s\S]*?<\/script>/g;
  const translatedHead=HEAD({title,desc:lang==='ru'?'Сравните реальные цены на электронику в магазинах Армении.':'Compare real electronics prices across Armenian shops.',url,img:SITE+SEO.img,ld:[homeListLD(lang),{'@context':'https://schema.org','@type':'WebSite','@id':SITE+'#website',name:'Better.am',alternateName:'better.am',url:SITE,inLanguage:lang},{'@context':'https://schema.org','@type':'Organization','@id':SITE+'#organization',name:'Better.am',url:SITE,logo:SITE+'images/brand-icon-512.png',sameAs:['https://www.instagram.com/better__am/','https://www.facebook.com/profile.php?id=61595532145841']}],lang,path:''}).split('</head>')[0];
  let head=sharedHome.split('</head>')[0].replace(seoTags,'').replace('<html lang="hy">','<html lang="'+lang+'">').replace('noto-sans-armenian-armenian-16.woff2',lang==='en'?'manrope-latin-15.woff2':'manrope-cyrillic-13.woff2').replace("base-uri 'none'","base-uri 'self'")+'<base href="/">'+(translatedHead.match(seoTags)||[]).join('\n');
  const links=html=>html.replace(/href="#\/p\/([^"#]+)"/g,(_,id)=>'href="/'+pre+'p/'+id+'/" data-route="#/p/'+id+'"').replace(/href="#\/c\/([^"#]+)"/g,(_,cat)=>'href="/'+pre+'c/'+cat+'/" data-route="#/c/'+cat+'"').replace(/href="#\/blog(?:\/([^"#]+))?"/g,(_,id)=>'href="/'+pre+'b/'+(id?id+'/':'')+'" data-route="#/blog'+(id?'/'+id:'')+'"');
  let body=emptyDiv(sharedHome.slice(sharedHome.indexOf('</head>')+7),'id="masthero"');
  body=body.replace(/(<div[^>]*id="masthero"[^>]*>)\s*<\/div>/,(_,open)=>open.replace(/\s+hidden\b/,'')+links(rendered.hero)+'</div>')
    .replace(/<main id="main"[\s\S]*?<\/main>/,'<main id="main" tabindex="-1" data-prerender="'+lang+'">'+links(rendered.main)+'</main>')
    .replace(/(<nav class="nav" id="nav">)[\s\S]*?<\/nav>/,'$1'+links(rendered.nav)+'</nav>')
    .replace(/(<span class="langs" id="langs">)[\s\S]*?<\/span>/,'$1'+rendered.langs+'</span>')
    .replace('<footer class="ft">', `${lang === 'ru' ? `<nav class="shell tn" aria-label="Цены Apple">${ruAppleLinks()}</nav>` : ''}<footer class="ft">`)
    .replace(/(<div class="shell" id="foot">)[\s\S]*?<\/div><\/footer>/,'$1'+links(rendered.foot)+'</div></footer>');
  writePage(pre+'index.html',inlineCritical(head+'</head>'+body));sitemapRows.push([url,lastMoved(phones),1]);
}
// Only generated index files inside the known publication trees are removed. Keep
// unrelated files, and keep every translated merged-product redirect.
const prunePages = dir => {
  const root = path.resolve(dir), workspace = path.resolve('.');
  if (!root.startsWith(workspace + path.sep)) throw new Error('Unsafe publication directory: ' + root);
  if (!fs.existsSync(root)) return;
  const walk = folder => {
    for (const d of fs.readdirSync(folder, { withFileTypes: true })) if (d.isDirectory()) walk(path.join(folder, d.name));
    const index = path.join(folder, 'index.html'), key = path.relative(workspace, index).replaceAll('\\', '/');
    if (fs.existsSync(index) && !generatedPages[key]) fs.unlinkSync(index);
    if (folder !== root && fs.readdirSync(folder).length === 0) fs.rmdirSync(folder);
  };
  walk(root);
};
for (const pre of ['', 'ru/', 'en/']) for (const tree of ['p', 'c', 'b']) prunePages(pre + tree);
fs.writeFileSync('data/page-manifest.json', JSON.stringify(generatedPages, null, 1) + '\n');
// lastmod = the day the content really changed: a product's last price move, a list's newest move,
// an article's own date (audit 2026-11-28: the live sitemaps had almost no lastmod, because a clean CI
// checkout has no page manifest). The manifest is only a fallback for pages without such a date.
const sitemapLastmod = (url, knownDate) => {
  const key = new URL(url).pathname.slice(1) + 'index.html';
  const modified = knownDate || (previousPages[key] ? generatedPages[key]?.modified : null);
  return modified ? `<lastmod>${modified}</lastmod>` : '';
};
const langOf = u => /^\/(ru|en)\//.exec(new URL(u).pathname)?.[1] || 'hy';
const localPath = u => new URL(u).pathname.replace(/^\/(?:ru|en)\//, '/').slice(1);
const sitemapKind = u => {
  const path = localPath(u);
  if (path.startsWith('p/') || path.startsWith('gin/')) return 'products';
  if (path.startsWith('b/')) return 'blog';
  if (!path || path.startsWith('c/') || path === 'deals/') return 'categories';
  return null;
};
const homeMoved = lastMoved(phones);
const indexableRows = [[SITE, homeMoved, 1], ...sitemapRows].filter(([u]) => sitemapKind(u));
const indexableUrls = new Set(indexableRows.map(([url]) => url));
const urlset = rows => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${rows.map(([url, date]) => {
  const path = localPath(url);
  const links = [...LANGS, 'x-default'].map(lang => {
    const href = SITE + (PRE[lang] || '') + path;
    return indexableUrls.has(href) ? `<xhtml:link rel="alternate" hreflang="${lang}" href="${esc(href)}"/>` : '';
  }).join('');
  return ` <url><loc>${esc(url)}</loc>${sitemapLastmod(url, date)}${links}</url>`;
}).join('\n')}
</urlset>
`;
// One index, with separate coverage buckets for each content type and locale.
const indexParts = [];
for (const old of fs.readdirSync('.').filter(f => /^sitemap-(hy|ru|en)(-\w+)?\.xml$/.test(f))) fs.unlinkSync(old);
for (const lang of LANGS) {
  const rows = indexableRows.filter(([u]) => langOf(u) === lang);
  const parts = Object.fromEntries(['products', 'categories', 'blog'].map(kind =>
    [kind, rows.filter(([url]) => sitemapKind(url) === kind)]));
  for (const [kind, list] of Object.entries(parts)) {
    // 50,000 urls per file is the protocol's limit; 5,000 keeps each one small to fetch
    for (let i = 0, n = 1; i < list.length; i += 5000, n++) {
      const file = `sitemap-${lang}-${kind}${n > 1 ? n : ''}.xml`, chunk = list.slice(i, i + 5000);
      fs.writeFileSync(file, urlset(chunk));
      const newest = chunk.map(r => r[1]).filter(Boolean).sort().pop();
      indexParts.push(` <sitemap><loc>${SITE}${file}</loc>${newest ? `<lastmod>${newest}</lastmod>` : ''}</sitemap>`);
    }
  }
}
const sitemapIndex = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${indexParts.join('\n')}
</sitemapindex>
`;
fs.writeFileSync('sitemap-index.xml', sitemapIndex);
fs.writeFileSync('sitemap.xml', sitemapIndex);
// The two single-file builds inline every photograph as a data URI. That was ~18 MB each when
// this was written and is 211 MB each now, so a plain build wrote 422 MB nobody asked for -
// GitHub Pages serves index.html and nothing else, and both files are gitignored. They are
// still one command away for anyone who wants a self-contained copy to mail or to paste:
//
//   node build.mjs --all
// Messenger/Instagram reply bot (tools/msg-bot/worker.js): a small per-brand index of the models on sale, so the
// Worker reads a few KB per question instead of parsing the 4 MB catalogue on its 10 ms CPU budget.
{
  const bslug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const groups = Object.groupBy(phones.filter(p => p.brand && offersOf(p).length), p => bslug(p.brand));
  fs.rmSync('data/bot', { recursive: true, force: true });
  fs.mkdirSync('data/bot', { recursive: true });
  const brands = {};
  for (const [b, list] of Object.entries(groups)) {
    if (!b) continue;
    brands[b] = list[0].brand;
    const vals = (l, k) => [...new Set((l.variants || []).map(v => v[k]).filter(Boolean))].sort((x, y) => x - y);
    // [id, name, aliases, storages, rams, category, colours, sold both as eSIM and as nano-SIM, lowest price (sorting only, never sent)]
    const simSplit = p => { const o = offersOf(p); return o.some(x => x.esim === true) && o.some(x => x.esim === false); };
    fs.writeFileSync(`data/bot/${b}.json`, JSON.stringify(list.map(p => [p.id, p.name, p.aliases || [], vals(p, 'storage'), vals(p, 'ram'), catOf(p), p.colors || [], simSplit(p) ? 1 : 0, offersOf(p)[0].price])));
  }
  // the cheapest model of each category across all brands, for "what is your cheapest phone?"
  const cheap = {};
  for (const p of phones.filter(p => p.brand && bslug(p.brand) && offersOf(p).length)) {
    const c = catOf(p), lo = offersOf(p)[0].price;
    if (!cheap[c] || lo < cheap[c][3]) cheap[c] = [p.id, bslug(p.brand), p.name, lo];
  }
  fs.writeFileSync('data/bot/cheap.json', JSON.stringify(cheap));
  fs.writeFileSync('data/bot/brands.json', JSON.stringify({ built: today, brands }));
}
const written = ['index.html'];
if (process.argv.includes('--all')) {
  fs.writeFileSync('index.embedded.html', build({ inline: true, standalone: true }));
  fs.writeFileSync('artifact.html', build({ inline: true, standalone: false }));
  written.push('index.embedded.html', 'artifact.html');
}
const kb = f => (fs.statSync(f).size / 1024).toFixed(0) + ' KB';
for (const f of written) console.log(f.padEnd(22), kb(f));
if (written.length === 1) console.log('(single-file builds skipped - node build.mjs --all writes them)');
