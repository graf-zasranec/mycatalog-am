import assert from 'node:assert/strict';
import { parseSmartbox } from './smartbox.mjs';
const page = '<h1 class="disp">Apple / iPhone 17 Pro 256GB</h1><div class="tag-price"><div class="price x"><span class="was"><s>650 000 ֏</s></span><span class="now">599 000 ֏</span></div></div><p class="tag-line"><span class="st">In stock</span></p><div class="rec"><span class="st off">Out of stock</span></div>';
assert.deepEqual(parseSmartbox(page), { title: 'Apple iPhone 17 Pro 256GB', price: 599000, inStock: true });
assert.equal(parseSmartbox(page.replace('<span class="st">', '<span class="st off">')).inStock, false);
assert.equal(parseSmartbox('<h1 class="disp">X</h1>').price, 0);
// real page 2026-11-27 (/en/shop/view/1832/): now first, struck was after, recommendation cards below
const live = '<h1 class="disp">Earphones SENNHEISER HD 350BT WIRELESS</h1><div class="tag-price"><div class="price lg has-was"><span class="now">30 000 ֏</span><span class="was"><s>50 000 ֏</s><em class="off">−<!-- -->40<!-- -->%</em></span></div></div><p class="tag-line"><span class="st">In stock</span></p><div><span class="was"><s>99 000 ֏</s></span><span class="st off">Out of stock</span></div>';
assert.deepEqual(parseSmartbox(live), { title: 'Earphones SENNHEISER HD 350BT WIRELESS', price: 30000, inStock: true });
// real page 2026-11-28 (/en/shop/view/3910/): spec table carries colour, RAM and storage
const spec = '<h1 class="disp">Xiaomi 17T Pro 12/256GB</h1><div class="tag-price"><span class="now">294 800 ֏</span></div><span class="st">In stock</span><dl><dt>RAM</dt><dd>12 GB</dd><dt>Storage</dt><dd>256 GB</dd><dt>SIM cards</dt><dd>Dual SIM</dd><dt>Colour</dt><dd>Black</dd></dl>';
assert.deepEqual(parseSmartbox(spec), { title: 'Xiaomi 17T Pro 12 256GB', price: 294800, inStock: true, colorRaw: 'Black', ram: 12, storage: 256 });
// real page 2026-11-28 (/en/shop/view/1915/): the description sits escaped in the RSC payload
assert.equal(parseSmartbox('<h1 class="disp">Marshall Major V</h1>"\\u003cli\\u003e\\u003cstrong\\u003eColor\\u003c/strong\\u003e: Black\\u003c/li\\u003e"').colorRaw, 'Black');
// no table, colour only in the description list
const desc = '<h1 class="disp">Marshall Major V</h1><div class="tag-price"><span class="now">48 000 ֏</span></div><span class="st">In stock</span><p>Weight: Approximately 180g<br>Color: Black</p>';
assert.equal(parseSmartbox(desc).colorRaw, 'Black');
assert.equal(parseSmartbox(desc.replace('Color: Black', 'colors, and brightness')).colorRaw, undefined);
console.log('SMARTBOX_PASS');
