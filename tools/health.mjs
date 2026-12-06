// What the nightly run should SAY, beyond the prices it wrote. Three readings, no judgements:
// nothing here decides anything, it only puts on screen the three things that go quietly wrong
// between runs and used to be found on the live site instead.
//
//   node tools/health.mjs
import fs from 'node:fs';

const P = JSON.parse(fs.readFileSync('data/prices.json', 'utf8'));
const D = JSON.parse(fs.readFileSync('data/phones.json', 'utf8'));
const PRODUCTS = Array.isArray(D) ? D : (D.products || D.phones);
const rows = Object.values(P.offers).flat();

// 1. Every "Go to shop" button has to land on the product. A row with no url, or one pointing at
//    a category listing, is a button that wastes the reader's click - there were 51 and 94 of
//    those on 2026-09-20 and both are meant to stay at zero.
// A query string marks a listing - except istyle's ?variant=N&color=N, which opens one colour
// of one product (every istyle offer carries one since 2026-09-25), and mobilecentre's
// ?m=prod&pid=N, which is its product page.
// Stivo (was iStyle) product pages carry ?color=N&variant=N[&option], and an Eldorado product page can end in /category/N/ - both are
// product pages, which made 465 false alarms (2026-12-05).
const LISTING = /(?<!stivo\.am\/[a-z]{2}\/product\/[^?]*)[?](?!variant=\d+&color=\d+|m=prod&pid=\d+$)|(?<!\/catalog\/product\/view\/id\/\d+\/s\/[^/]+)\/category\/|\/brand\/|electronics(\/|\.html)/;
const noLink = rows.filter(o => !o.url || !/^https?:/.test(o.url));
const listing = rows.filter(o => o.url && LISTING.test(o.url));

// 2. An offer nobody has confirmed. A crawled row is dated by the crawl; a hand row is dated by
//    the seen column in data/listings.csv, written the day somebody opened that shop's own page.
//    Blank means unverified, and the site says so on the row, so this is the size of that debt.
//    Except where the shop prices the CONFIGURATION rather than the page: Ucom shows a build's
//    price only once you pick the memory, the RAM and the colour, so there is no figure on the
//    page to check and never will be. Those rows are checked a different way - that the link
//    opens the product - and counted separately, because lumping them in made the debt look 116
//    rows larger than it is and pointed at work that cannot be done.
const pick = rows.filter(o => !o.seen && o.pickOnSite);
const unseen = rows.filter(o => !o.seen && !o.pickOnSite);
const byShop = {};
for (const o of unseen) byShop[o.shop] = (byShop[o.shop] || 0) + 1;

// A product every shop has stopped selling. Its page is still built and still in sitemap.xml,
// but no list on the site shows it, so this is the only place it is counted.
const dead = PRODUCTS.filter(p => !(P.offers[p.id] || []).length).length;
console.log(`  ${rows.length} offers`);
console.log(`  ${noLink.length} with no link, ${listing.length} pointing at a listing page   (both should be 0)`);
if (pick.length) console.log(`  ${pick.length} priced by configuration - no figure on the page to read; their links are checked instead`);
console.log(`  ${unseen.length} nobody has confirmed` + (unseen.length
  ? ': ' + Object.entries(byShop).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([s, n]) => `${s} ${n}`).join(', ')
  : ''));
if (dead) console.log(`  ${dead} product(s) nothing sells - hidden from the catalogue, page still served`);

const {priceFreshness} = await import('./price-freshness.mjs');
const freshness = priceFreshness(P, new Date().toLocaleDateString('en-CA', {timeZone: 'Asia/Yerevan'}));
console.log('\nPer-shop price freshness (UTC dates; older = before yesterday):');
console.table(freshness);
const stale = freshness.filter(r => r.older);
if (process.env.CI && stale.length) console.log('::warning title=Partial price freshness::' + stale.map(r => r.shop + ': ' + r.older + ' older offers').join('; '));
if (process.env.GITHUB_STEP_SUMMARY) {
  const header = '\n## Price freshness (UTC dates)\n\nShop | Offers | Read today | Before yesterday | Undated | Latest\n--- | ---: | ---: | ---: | ---: | ---\n';
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, header + freshness.map(r => [r.shop,r.total,r.today,r.older,r.undated,r.latest || '—'].join(' | ')).join('\n') + '\n');
}
