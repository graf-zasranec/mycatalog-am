export function priceFreshness(prices, today) {
  const yesterday = new Date(Date.parse(today + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
  const shops = new Map(Object.keys(prices.shops || {}).map(shop => [shop, {shop,total:0,today:0,older:0,undated:0,latest:''}]));
  for (const offer of Object.values(prices.offers || {}).flat()) {
    if (offer.inStock === false || !(Number(offer.price) > 0) || offer.specConflict?.length) continue;
    if (!shops.has(offer.shop)) shops.set(offer.shop,{shop:offer.shop,total:0,today:0,older:0,undated:0,latest:''});
    const row = shops.get(offer.shop), seen = offer.seen;
    row.total++;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(seen || '') || seen > today) {row.undated++;continue;}
    if (seen > row.latest) row.latest = seen;
    if (seen === today) row.today++;
    if (seen < yesterday) row.older++;
  }
  return [...shops.values()].sort((a,b) => a.shop.localeCompare(b.shop));
}
