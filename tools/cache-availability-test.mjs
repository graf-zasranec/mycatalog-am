import assert from 'node:assert/strict';
import {cacheOfferKey, unavailableCacheKeys, purchasableOffer, magentoCartState, unavailableSourceKeys, checkpointShopRows, unavailableStorageKeys, storageStockKey} from './cache-availability.mjs';
const url = 'https://www.zigzag.am/am/samsung-galaxy-a06-4gb-64gb-black.html';
const rows = [{url, price: 35900, inStock: false}];
const excluded = new Set(unavailableCacheKeys('zigzag', rows));
const oldHand = {shop: 'zigzag', url: url.replace('/am/', '/en/'), price: 35900, inStock: true, seeded: true};
assert.equal(excluded.has(cacheOfferKey(oldHand.shop, oldHand.url)), true, 'a hand price must not resurrect known sold-out stock');
assert.equal(excluded.has(cacheOfferKey('another-shop', url)), false);
assert.equal(excluded.has(cacheOfferKey('zigzag', url.replace('black', 'blue'))), false);
assert.equal(unavailableCacheKeys('zigzag', [{url, price: 35900, inStock: true}]).length, 0);
assert.equal(unavailableCacheKeys('zigzag', [{url, price: 35900, inStock: null}]).length, 0, 'unknown is not explicit sold-out evidence');
assert.equal(unavailableCacheKeys('zigzag', [{url, price: 0, inStock: true}]).length, 1);
assert.equal(unavailableCacheKeys('zigzag', [{url, price: null}]).length, 0);
assert.equal(purchasableOffer({price: 47000, inStock: false, seeded: true}), false);
assert.equal(purchasableOffer({price: 47000, inStock: true}), true);
assert.equal(purchasableOffer({price: 47000}), true, 'unknown stock is not proof of unavailability');
assert.equal(purchasableOffer({price: 0, inStock: true}), false);
console.log('CACHE_AVAILABILITY_PASS: sold-out hand rows, locale aliases, shop/config isolation and unknown states');

assert.equal(magentoCartState('<form id="product_addtocart_form"><h1>Phone</h1></form><aside><button id="product-addtocart-button">Buy recommendation</button></aside>'), false);
assert.equal(magentoCartState('<form id="product_addtocart_form"><button id="product-addtocart-button">Buy</button></form>'), true);
assert.equal(magentoCartState('<html>Access denied</html>'), null);
assert.equal(magentoCartState('<form id="product_addtocart_form"><button id="product-addtocart-button" disabled>Choose variant</button></form>'), null);
assert.equal(unavailableSourceKeys('yerevanmobile',[{url,inStock:false}]).length,1);
assert.equal(unavailableSourceKeys('yerevanmobile',[{url,inStock:false},{url,inStock:true}]).length,0,'one unavailable child cannot hide an available sibling');
const resumed = checkpointShopRows('zigzag',[],[oldHand],[{url,inStock:false}]);
assert.deepEqual(unavailableSourceKeys('zigzag',resumed),[cacheOfferKey('zigzag',url)],'fresh sold-out evidence survives checkpoint and locale aliases');
assert.equal(resumed.filter(purchasableOffer).length,0,'resume cannot restore carried available row for confirmed unavailable URL');
const mixed = [{url,inStock:false},{url,price:47000,inStock:true}];
assert.equal(unavailableSourceKeys('zigzag',checkpointShopRows('zigzag',[mixed[1]],[oldHand],mixed)).length,0,'available sibling still prevents whole-URL exclusion');
assert.equal(checkpointShopRows('another-shop',[],[oldHand],[{url:url.replace('black','blue'),inStock:false}]).filter(purchasableOffer).length,1,'unrelated configuration remains carried');
const conflict={url,price:339000,inStock:true,specConflict:['ram']};
assert.equal(purchasableOffer(conflict),false,'conflicting hardware is withheld without claiming the shop is sold out');
assert.deepEqual(unavailableSourceKeys('allsell',[conflict]),[cacheOfferKey('allsell',url)]);
const held=checkpointShopRows('allsell',[],[{...oldHand,shop:'allsell'}],[conflict]);
assert.equal(held.filter(purchasableOffer).length,0,'resume cannot resurrect an older offer for a conflicting fixed SKU');
assert.deepEqual(unavailableSourceKeys('allsell',held),[cacheOfferKey('allsell',url)],'conflict evidence survives checkpoint');

const {istoreCartState, istoreCachedRows} = await import('./cache-availability.mjs');
const istoreURL = 'https://istore.am/product/example-2827';
const buy = '<a class="product-button-2827 add-to-cart-button add-to-cart-pv" data-product_id="2827">Buy</a>';
const preorder = '<button class="product-button-2827 add-to-cart-button make-preorder" data-product_id="2827">Preorder</button>';
assert.equal(istoreCartState(buy, istoreURL), true);
assert.equal(istoreCartState(preorder + buy.replaceAll('2827', '2828'), istoreURL), false);
assert.equal(istoreCartState(preorder + buy, istoreURL), null, 'conflicting exact controls are inconclusive');
assert.equal(istoreCartState(buy.replaceAll('2827', '2828'), istoreURL), null);
assert.equal(istoreCartState('<html>Just a moment</html>', istoreURL), null);
const snapshot = {fetched:'2026-11-04',rows:[
  {url:istoreURL, price:1000, inStock:false, seen:'2026-11-03'},
  {url:'https://istore.am/product/other-2828',price:1000,seen:'2026-10-28'},
  {url:'https://istore.am/product/legacy-2829',price:1000,inStock:true}
]};
assert.deepEqual(istoreCachedRows(snapshot,'2026-11-04').map(o=>[o.seen,o.inStock]),[
  ['2026-11-03',false],['2026-11-04',true]
], 'fallback keeps the exact row date and preorder status');

const planetUrl = 'https://3dplanet.am/en/store/product/example';
const disabledTier = {url:planetUrl,storage:1024,inStock:false,unavailableStorage:true};
const availableTier = {url:planetUrl,storage:512,inStock:true};
assert.deepEqual(unavailableSourceKeys('planet3d',[disabledTier]),[], 'storage evidence does not block the whole page');
const disabledKeys = new Set(unavailableStorageKeys('planet3d',[disabledTier,availableTier]));
assert(disabledKeys.has(storageStockKey('planet3d',disabledTier)));
assert(!disabledKeys.has(storageStockKey('planet3d',availableTier)));
const resumedPlanet = checkpointShopRows('planet3d',[availableTier],[],[disabledTier,availableTier]);
assert.deepEqual(unavailableStorageKeys('planet3d',resumedPlanet),[storageStockKey('planet3d',disabledTier)]);
// pre-order on the exact product, no enabled buy button: kept and tagged (owner 2026-11-12)
{ const { istorePreorder } = await import('./cache-availability.mjs');
  const u = 'https://istore.am/product/x-2827';
  assert.equal(istorePreorder('<button class="add-to-cart-button make-preorder" data-product_id="2827">Preorder</button>', u), true);
  assert.equal(istorePreorder('<button class="add-to-cart-button make-preorder" data-product_id="2827"></button><button class="add-to-cart-button add-to-cart-pv" data-product_id="2827"></button>', u), false);
  assert.equal(istorePreorder('<button class="add-to-cart-button make-preorder" data-product_id="9999"></button>', u), false); }

const {verifiedHandUnavailableKeys} = await import('./cache-availability.mjs');
const handSoldOut={shop:'vega',url:'https://vega.am/product.html',seen:'2026-12-01',inStock:'false'};
assert.deepEqual(verifiedHandUnavailableKeys([handSoldOut],'2026-12-01'),[cacheOfferKey('vega',handSoldOut.url)],'today verified sold-out hand page suppresses its carried price');
assert.deepEqual(verifiedHandUnavailableKeys([handSoldOut],'2026-12-02'),[],'old hand stock cannot override a new crawl');
assert.deepEqual(verifiedHandUnavailableKeys([handSoldOut,{...handSoldOut,inStock:'true'}],'2026-12-01'),[],'an available sibling prevents whole-page removal');

const {refreshCarriedHandOffer} = await import('./cache-availability.mjs');
const freshHand={...handSoldOut,inStock:'true',price:'14900'};
const stalePrice={shop:'vega',url:handSoldOut.url,price:10500,seen:'2026-11-29'};
assert.equal(refreshCarriedHandOffer(stalePrice,freshHand,'2026-12-01'),true);
assert.equal(stalePrice.price,14900,'a fresh exact-page verification replaces a retained old price');
assert.equal(refreshCarriedHandOffer({...stalePrice,price:15900},freshHand,'2026-12-01'),false,'same-day crawl evidence is retained');
assert.equal(refreshCarriedHandOffer({...stalePrice,seen:'2026-11-29'},{...freshHand,check:'config'},'2026-12-01'),false,'link-only verification cannot reprice a configurable product');
assert.equal(refreshCarriedHandOffer({...stalePrice,shop:'another',seen:'2026-11-29'},freshHand,'2026-12-01'),false,'another shop cannot be repriced');
