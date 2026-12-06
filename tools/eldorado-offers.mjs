const key = url => String(url || '').replace(/\/+$/, '')
  .replace(/^(https?:\/\/[^/]+)\/(?:am|en|ru)(\/)/i, '$1$2');

// Long-running Mac reads must not overwrite newer browser checks on main.
export function mergeEldoradoEvidence(current, incoming) {
  const rows = new Map(current.map(r => [key(r.url), r]));
  const time = r => Date.parse(r.checkedAt || r.checked || '') || 0;
  for (const row of incoming) {
    const k = key(row.url), old = rows.get(k);
    if (!old || (row.detailVerified && !old.detailVerified)
      || (!!row.detailVerified === !!old.detailVerified && time(row) > time(old))) rows.set(k, row);
  }
  return [...rows.values()];
}

export function eldoradoCheckedDay(row) {
  const time = Date.parse(row.checkedAt);
  return Number.isFinite(time) ? new Date(time).toLocaleDateString('en-CA', {timeZone: 'Asia/Yerevan'}) : row.checked;
}

export function exactEldoradoEvidence(rows) {
  return new Map(rows.map(r => ({...r, checked: eldoradoCheckedDay(r)})).filter(r => r.detailVerified && /^\d{4}-\d{2}-\d{2}$/.test(r.checked || ''))
    .map(r => [key(r.url), r]));
}

export function keepEldoradoOffer(offer, evidence, product) {
  if (offer.shop !== 'eldorado') return true;
  const row = evidence.get(key(offer.url));
  if (!row || (offer.seen && offer.seen > row.checked)) return true;
  if (row.inStock === false || Number(row.price) <= 0) return false;
  if (Number(offer.price) !== Number(row.price)) return false;
  if (['phone', 'tablet', 'laptop', 'desktop'].includes(product?.category)) {
    if (row.ram != null && offer.ram !== row.ram) return false;
    if (row.storage != null && offer.storage !== row.storage) return false;
  }
  return true;
}
