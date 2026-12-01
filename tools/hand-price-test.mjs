import fs from'node:fs';import {istyleVariants} from './istyle-variants.mjs';import {createHandReader} from './hand-fetch.mjs';import {parseCsv,formatCsvRow,handRowKey,mergeConfirmedHandRows} from './hand-csv.mjs';import vm from'node:vm';import assert from'node:assert/strict';
const src=fs.readFileSync('tools/confirm-hand.mjs','utf8');const ctx={mergeConfirmedHandRows,URL,URLSearchParams,istyleVariants,createHandReader,parseCsv,formatCsvRow,handRowKey,fs,process:{argv:[]},console,Date,Set,Map,Number,JSON,String,RegExp,Math,setTimeout};vm.createContext(ctx);vm.runInContext(src.slice(0,src.indexOf('const CACHE = new Map()')).replace(/^import[^;]+;/gm,'')+';this.p={vegaUnavailable,buildPrice,istylePrice,capOf,namesTheProduct,handConfigurationFits,priceOf,genericConfigurationPage};',ctx);const p=ctx.p;
const pixel=vs=>'<script>var PRODUCT_VARIANTS = '+JSON.stringify(vs)+';</script>';
const v=(memory,color='Black',sim='eSIM',price=320000,stock=1)=>({properties:[memory,color,sim].filter(Boolean).map(valueTitle=>({valueTitle})),wholesalePrice:price,quantity:stock});
const row=(title='Apple iPhone 17 eSIM',capacity=256,color='Black',price=320000,ram='')=>['pixel',title,String(capacity),color,'https://www.pixel.am/am/product/iphone17',String(price),String(ram)];
assert.equal(p.buildPrice(pixel([v('256 GB','Black')]),row(undefined,256,'White')),null,'missing requested color cannot fall back to another');
assert.equal(p.buildPrice(pixel([v('256 GB','Black','Nano-SIM+eSIM')]),row()),null,'explicit eSIM-only cannot fall back to tray');
assert.equal(p.buildPrice(pixel([v('8/256 GB')]),row(undefined,256,'Black',320000,12)),null,'RAM belongs to the priced configuration');
assert.equal(p.capOf('8GB 128GB'),128,'read storage after RAM');
assert.equal(p.buildPrice(pixel([v('8/256 GB')]),row(undefined,256,'Black',320000,8)).price,320000);
assert.equal(p.buildPrice(pixel([v('256 GB','Black','eSIM',320000,0),v('256 GB','White','eSIM',320000,1)]),row(undefined,256,'')).stock,true,'available matching configuration survives sold-out sibling');
assert.equal(p.buildPrice(pixel([v('256 GB','WiFi','Black')]),row('Apple iPad 5G Cellular',256)),null,'cellular cannot inherit WiFi price');
assert.equal(p.buildPrice(pixel([v('256 GB','Black','eSIM',320000)]),row()).price,320000,'exact color/storage/SIM still matches');
const istyle=(attrs,price=300000)=>'"variants":'+JSON.stringify([{is_active:true,price_override:price,stock:1,attribute_values:attrs.map(en=>({value:{en}}))}]);
assert.equal(p.istylePrice(istyle(['256 GB']),['istyle','Apple iPhone 17 512GB','512','','https://istyle.am/en/product/iphone17','300000']),null,'another capacity at old price cannot confirm this row');
assert.equal(p.namesTheProduct('<h1>iPhone 17</h1>','Apple iPhone 17 Pro Max 256GB'),false);
assert.equal(p.namesTheProduct('<h1>iPhone 17 Pro</h1>','Apple iPhone 17 256GB'),false);
assert.equal(p.namesTheProduct('<h1>iPhone 17 Pro Max</h1>','Apple iPhone 17 Pro Max 256GB Burgundy'),true);
assert.equal(p.namesTheProduct('<h1>Yandex Smart Speaker Station Mini</h1>','Yandex Station Mini'),true);
const attr=(name,en,extra={})=>({attribute:{name:{en:name}},value:{en},...extra});
const named='"variants":'+JSON.stringify([{id:42,is_active:true,price_override:320000,stock:1,attribute_values:[attr('Internal memory','256 GB'),attr('RAM','8 GB'),attr('Color','#000',{id:7,color_label:{en:'Black'}}),attr('Sim Card Quantity','1SIM')]}]);
for(const [color,ram,title] of [['White','','Apple iPhone 17'],['Black','12','Apple iPhone 17'],['Black','','Apple iPhone 17 eSIM']])
 assert.equal(p.istylePrice(named,['istyle',title,'256',color,'https://istyle.am/en/product/iphone17','300000',ram]),null,'all named axes must match');
assert.equal(p.istylePrice(named,['istyle','Apple iPhone 17 Nano-SIM','256','Black','https://istyle.am/en/product/iphone17?variant=43&color=7','320000','8']),null,'selected variantID cannot fall back');
assert.equal(p.istylePrice(named,['istyle','Apple iPhone 17 Nano-SIM','256','Black','https://istyle.am/en/product/iphone17?variant=42&color=7','320000','8']).price,320000,'exact named selection still works');
assert.equal(p.buildPrice(pixel([v('12/256 ԳԲ','Սպիտակ','eSIM')]),row(undefined,256,'White',320000,12)).price,320000,'Armenian memory units and finish');
assert.equal(p.buildPrice(pixel([v('256 GB','Black','Dual eSIM')]),row('Apple iPhone 17 Dual eSIM')).price,320000,'dual eSIM stays trayless');
assert.notEqual(p.buildPrice('<div class="cash-price">320000 AMD</div>',row('Sony headphones',0,''))?.stock,true,'cash price alone does not prove stock');
assert.equal(p.namesTheProduct('<h1>Samsung Galaxy Tab S26</h1>','Samsung Galaxy S26 256GB'),false);
assert.equal(p.namesTheProduct('<h1>iPhone 18</h1>','Apple iPhone 17 256GB'),false);
assert.equal(p.namesTheProduct('<h1>HP Notebook</h1>','HP Notebook 15-fd0113dx'),false);
assert.equal(p.handConfigurationFits(row(undefined,256,'Black',320000,12),'Apple iPhone 17 eSIM 8/128 GB Black'),false);
assert.equal(p.handConfigurationFits(row(undefined,256,'Black',320000,12),'Apple iPhone 17 eSIM 8/256 GB Black'),false);
assert.equal(p.handConfigurationFits(row(undefined,256,'Black',320000,12),'Apple iPhone 17 Nano-SIM 12/256 GB Black'),false);
assert.equal(p.namesTheProduct('<h1>Samsung Galaxy S25</h1>','Samsung Galaxy A25'),false);
assert.equal(p.namesTheProduct('<h1>Xiaomi Redmi Note 14 4G</h1>','Xiaomi Redmi Note 13 4G'),false);
assert.equal(p.namesTheProduct('<h1>HP Notebook 15.6 Core i5 15-fd0098dx</h1>','HP Notebook 15.6 Core i5 15-fd0113dx'),false);
assert.equal(p.handConfigurationFits(row(),'Apple iPhone 17 SIM 256GB'),false);
assert.equal(p.priceOf('<script type="application/ld+json">'+JSON.stringify({'@type':'Product',offers:{price:320000}})+'</script>').stock,undefined);
console.log('HAND_PRICE_VARIANTS_PASS: exact color/RAM/storage/SIM/radio, availability and model qualifiers');
assert.equal(p.priceOf('<meta property="product:price:amount" content="120000"><script>{"canDisplayShowOutOfStockStatus":true}</script>')?.stock,undefined,'a price meta and generic Magento property prove no stock state');

assert.equal(p.genericConfigurationPage('<script>{"jsonConfig":{"attributes":{"storage":{}}}}</script>'),true,'generic Magento base price is not a selected capacity price');
assert.equal(p.genericConfigurationPage('<script>{"price":120000}</script>'),false,'simple source price remains readable');

assert.equal(p.namesTheProduct('<h1>GREE GWH18AGD-K6DNA1D/O</h1>','GREE GWH18AGD-K6DNA1D/O Air Conditioner'),true,'Air Conditioner is a category descriptor, not a missing Air model qualifier');
assert.equal(p.namesTheProduct('<h1>MacBook Pro 13 M2</h1>','MacBook Air 13 M2'),false,'real Air/Pro model separation remains strict');

const mtechProduct='<h1>Logitech MK235</h1><span class="prduct_code">Product Code: \u200e920-007897</span>';
assert.equal(p.namesTheProduct(mtechProduct,'Logitech MK235 920-007897','https://www.mtech.am/en_us/products/logitech-mk235'),true,'primary MTech code verifies the exact SKU omitted by its heading');
assert.equal(p.namesTheProduct(mtechProduct,'Logitech MK235 920-999999','https://www.mtech.am/en_us/products/logitech-mk235'),false,'another layout SKU must remain unconfirmed');
assert.equal(p.namesTheProduct(mtechProduct,'Logitech MK235 920-007897','https://other.am/product'),false,'MTech code format is scoped to MTech');

assert.equal(p.namesTheProduct('<h1>Logitech MX Master 4 Black</h1><span class="prduct_code">Product Code: L910-007562</span>','Logitech MX Master 4 Black 910-007562','https://www.mtech.am/en_us/products/logitech-mx-master-4-black'),true,'shop L prefix preserves the exact Logitech SKU');

assert.equal(p.vegaUnavailable('<h1>HP Pro Mini 260 G9 B70TGAT</h1><button id="button-cart" class="btn btn-general" disabled>Buy</button>','https://vega.am/product.html'),true,'disabled primary Vega purchase hides the old offer despite InStock metadata');
assert.equal(p.vegaUnavailable('<button id="button-cart">Buy</button><button disabled>Recommended product</button>','https://vega.am/product.html'),false,'a disabled recommendation cannot hide an enabled product');
assert.equal(p.vegaUnavailable('<button id="button-cart" disabled>Buy</button>','https://other.am/product.html'),false,'Vega control rule stays scoped');

const logiMaster='Logitech MX Master 4 Graphite 910-007562';
assert.equal(p.namesTheProduct('<h1>Mouse LOGITECH MX Master 4 (Graphite) (L910-007562)</h1>',logiMaster,'https://vega.am/product.html'),true,'Vega L-prefixed Logitech SKU is the same explicit model code');
assert.equal(p.namesTheProduct('<h1>Mouse LOGITECH MX Master 4 (Graphite) (L910-007563)</h1>',logiMaster,'https://vega.am/product.html'),false,'different Logitech SKU must remain unresolved');
const logiKeys='Logitech MX Keys S (English International) Pale Gray 920-011588';
assert.equal(p.namesTheProduct('<h1>LOGITECH (CIS) MX Keys S Keyboard, US English</h1><span class="product-sku_value">SKU: L920-011588</span>',logiKeys,'https://ispace.am/en/product/keyboard-logitech-mx-keys-s-l920-011588'),true,'iSpace primary SKU establishes the exact keyboard build');
assert.equal(p.namesTheProduct('<h1>LOGITECH (CIS) MX Keys S Keyboard, US English</h1><aside>Recommended L920-011588</aside>',logiKeys,'https://ispace.am/en/product/keyboard-logitech-mx-keys-s-l920-011588'),false,'recommendation code is not primary SKU evidence');
