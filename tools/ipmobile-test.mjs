import assert from 'node:assert/strict';
import { productUrls, readIpmobile, collectIpmobile } from './ipmobile.mjs';

const ld = o => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
const page = ld({ '@type': 'BreadcrumbList' }) + ld({ '@type': 'Product', name: 'iPhone Duo', offers: { '@type': 'AggregateOffer', offers: [
  { sku: 'a', name: 'iPhone Duo · Night Sky · 256 GB', color: 'Night Sky', price: 1039000, priceCurrency: 'AMD', availability: 'https://schema.org/InStock' },
  { sku: 'b', name: 'iPhone Duo · Star White · 1 TB', color: 'Star White', price: 1399000, priceCurrency: 'AMD', availability: 'https://schema.org/OutOfStock' },
  { sku: 'c', name: 'iPhone Duo · Gold · 2 TB', color: 'Gold', price: 1599000, priceCurrency: 'AMD', availability: 'https://schema.org/PreOrder' },
  { sku: 'd', name: 'No price', price: 0, priceCurrency: 'AMD' },
  { sku: 'e', name: 'Dollars', price: 999, priceCurrency: 'USD' }] } });
const rows = readIpmobile(page, 'https://ipmobile.am/en/product/iphone-duo');
assert.equal(rows.length, 3, 'only priced AMD offers');
assert.deepEqual(rows.map(r => [r.title, r.price, r.inStock, !!r.preorder]), [
  ['iPhone Duo Night Sky 256 GB', 1039000, true, false],
  ['iPhone Duo Star White 1 TB', 1399000, false, false],
  ['iPhone Duo Gold 2 TB', 1599000, true, true]]);
assert.deepEqual(productUrls('<loc>https://ipmobile.am/en/product/x</loc><loc>https://ipmobile.am/hy/product/x</loc><loc>https://www.ipmobile.am/en/product/x</loc><loc>https://ipmobile.am/en/catalog</loc>'),
  ['https://ipmobile.am/en/product/x']);
const got = await collectIpmobile({
  get: async u => u.endsWith('sitemap.xml') ? '<loc>https://ipmobile.am/en/product/iphone-duo</loc>' : page,
  pause: async () => {}, matchPhone: t => /iPhone Duo/.test(t) ? 'apple-iphone-duo' : null,
  colorFor: (id, c) => c === 'Night Sky' ? 'Night Sky' : null, warn: () => {} });
assert.equal(got.length, 3); assert.equal(got[0].id, 'apple-iphone-duo'); assert.equal(got[0].color, 'Night Sky'); assert.equal(got[1].color, undefined);
const guard = await collectIpmobile({
  get: async u => u.endsWith('sitemap.xml') ? '<loc>https://ipmobile.am/en/product/ps5</loc>' : ld({ '@type': 'Product', offers: { offers: [
    { name: 'Sony PlayStation 5 Slim 825GB Digital Edition · White', price: 349000, priceCurrency: 'AMD', availability: 'InStock' },
    { name: 'Sony PlayStation 5 Pro 2TB + GTA VI · White', price: 821000, priceCurrency: 'AMD', availability: 'InStock' },
    { name: 'Sony PlayStation 5 Slim 1TB · White', price: 401000, priceCurrency: 'AMD', availability: 'InStock' }] } }),
  // the real matcher answers a bundle with its own id or null (scrape.mjs consoleBundle); never the bare console
  pause: async () => {}, matchPhone: t => /\+/.test(t) ? null : 'sony-ps5-slim', warn: () => {} });
assert.deepEqual(guard.map(r => r.title), ['Sony PlayStation 5 Slim 1TB White'], 'bundles and Digital Editions never land on the disc console');
await assert.rejects(collectIpmobile({ get: async () => '', pause: async () => {}, matchPhone: () => null }), /no product pages/);
console.log('IP Mobile: sitemap, per-variant offers, stock, pre-order and currency checks passed');
