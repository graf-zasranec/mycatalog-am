// IP Mobile (ipmobile.am, Gyumri), added 4 Dec 2026 at the owner's request. A Next.js shop whose
// listings render in the browser, but robots.txt allows /en/product/*, the sitemap lists every
// product, and each product page carries one schema.org Offer per colour and capacity with its
// own price and stock. That Offer list is all this reads; /api/ is disallowed and never touched.

const SITE = 'https://ipmobile.am';

export function productUrls(sitemap) {
  return [...new Set([...String(sitemap).matchAll(/<loc>\s*(https:\/\/(?:www\.)?ipmobile\.am\/en\/product\/[^<\s]+)\s*<\/loc>/g)]
    .map(m => m[1].replace('://www.', '://')))];
}

// One row per variant: "iPhone Duo · Night Sky · 256 GB", its colour, price and stock.
export function readIpmobile(html, url) {
  const offers = [];
  for (const m of String(html).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let j; try { j = JSON.parse(m[1]); } catch { continue; }
    if (j?.['@type'] !== 'Product') continue;
    const list = j.offers?.offers || (j.offers?.['@type'] === 'Offer' ? [j.offers] : []);
    for (const o of list) {
      const price = Number(o.price);
      if (!o.name || !(price > 0) || o.priceCurrency !== 'AMD') continue;
      offers.push({
        title: String(o.name).replace(/\s*·\s*/g, ' ').replace(/\s+/g, ' ').trim(),
        url, sku: o.sku, colorRaw: o.color || undefined, price: Math.round(price),
        inStock: /InStock$/.test(o.availability || ''),
        ...(/PreOrder$/.test(o.availability || '') ? { inStock: true, preorder: true } : {}),
      });
    }
  }
  return offers;
}

export async function collectIpmobile({ get, pause, matchPhone, colorFor = () => null, warn = console.warn }) {
  const urls = productUrls(await get(SITE + '/sitemap.xml'));
  if (!urls.length) throw new Error('IP Mobile sitemap has no product pages');
  const rows = [], skipped = [];
  for (const url of urls) {
    const html = await get(url); await pause();
    const page = html ? readIpmobile(html, url) : [];
    // a pre-order page with no price yet has a Product but no Offers: nothing to report
    if (html && !page.length && !/"@type":\s*"Product"/.test(html)) warn(`IP Mobile: no product data on ${url}`);
    for (const o of page) {
      // A console + game bundle is its own product, never the bare console's offer (owner, 4 Dec:
      // bundles are listed separately). "Digital Edition" and "Classic" are separate models too:
      // the matcher filed a Digital Edition under the disc console and a Watch 8 Classic under the
      // Watch 8, so a title naming one must land on a product id that names it as well.
      if (/\s\+\s/.test(o.title)) { skipped.push(o.title); continue; }
      const id = matchPhone(o.title, { price: o.price, url });
      if (!id) continue;
      if (['digital', 'classic'].some(w => new RegExp(`\\b${w}\\b`, 'i').test(o.title) && !id.includes(w))) { skipped.push(o.title); continue; }
      const color = o.colorRaw ? colorFor(id, o.colorRaw) : null;
      rows.push({ ...o, id, ...(color ? { color } : {}) });
    }
  }
  if (skipped.length) warn(`IP Mobile: ${skipped.length} bundle or edition offer(s) left out: ${[...new Set(skipped)].join('; ')}`);
  return rows;
}
