import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pack, unpack, groupCatalogue, restoreCatalogue, unpackCatalogueBundle, restoreCatalogueBundle} from './compact-data.mjs';
for (const f of ['phones', 'prices', 'blog', 'thumbnails']) {
  const data = JSON.parse(fs.readFileSync(`data/${f}.json`));
  assert.deepEqual(unpack(pack(data)), data, `Lossless ${f}`);
}
const edge = JSON.parse('{"__proto__":{"safe":true},"null":null,"false":false,"text":"Հայերեն </script>","list":[[],{},-1,-2,"long repeated string","long repeated string"]}');
assert.deepEqual(unpack(pack(edge)), edge);
assert.equal({}.safe, undefined);
const products = [{id:'phone-one',name:'Phone One'},{id:'__proto__',name:'Safe model'}];
const maps = JSON.parse('{"IMGDATA":{"phone-one":"images/phone-one.webp","orphan":"kept.webp","__proto__":null},"PBOX":{"phone-one":[12,990]},"FLAGS":{"phone-one":false,"__proto__":0}}');
assert.deepEqual(restoreCatalogue(unpack(pack(groupCatalogue(products,maps)))),{DATA:products,...maps},'grouped transport preserves missing/null/false/zero and orphan image metadata');
assert.equal({}.safe,undefined);
assert.deepEqual(restoreCatalogue({paths:1,rows:[[{id:'sample'}, {IMGDATA:'\u0001__main.webp',COLORIMG:{blue:'\u0002__blue-123.webp',literal:'\u0000\u0001keep'}}]],extra:{IMGDATA:{},COLORIMG:{}}}),
 {DATA:[{id:'sample'}],IMGDATA:{sample:'images/cut/sample__main.webp'},COLORIMG:{sample:{blue:'images/thumb/sample__blue-123.webp',literal:'\u0001keep'}}},'image path prefixes decode without changing literal escaped strings');
const pathMaps={IMGDATA:{'phone-one':'images/cut/phone-one__main.webp'},COLORIMG:{'phone-one':{blue:'images/thumb/phone-one__blue-123.webp',literal:'\u0001keep',zero:'\u0000keep',two:'\u0002keep'}},PBOX:{'phone-one':[0,999]}};
assert.deepEqual(restoreCatalogue(unpack(pack(groupCatalogue(products,pathMaps)))),{DATA:products,...pathMaps},'image path transport preserves literal marker characters and numeric boxes');
console.log('COMPACT DATA: lossless catalogue, prices, blog, photos and edge cases');
{ // photos on another host keep the short form and come back absolute
  const host='https://img.better.am/', ps=[{id:'x1'},{id:'x2'}];
  const m={IMGDATA:{x1:host+'images/cut/x1__main.webp',x2:'images/cut/x2__main.webp'},THUMBDATA:{x1:host+'images/thumb/x1__main-abc.webp'},COLORIMG:{x1:{black:host+'images/cut/x1__black.webp'}}};
  const g=groupCatalogue(ps,m);
  assert.equal(g.paths,host,'host prefix detected');
  assert.ok(!JSON.stringify(g.rows).includes('img.better.am'),'host not repeated per photo');
  assert.deepEqual(restoreCatalogue(unpack(pack(g))),{DATA:ps,...m},'absolute photo paths round-trip');
}

// The large boot path yields between batches and must produce identical data.
const largeRows=Array.from({length:512},(_,i)=>({...products[i%products.length],id:`test-${i}`}));
const grouped=groupCatalogue(largeRows,{IMGDATA:Object.fromEntries(largeRows.map(p=>[p.id,`images/cut/${p.id}__main.webp`]))});
const groupedPacked=pack(grouped);
assert.deepEqual(await unpackCatalogueBundle(groupedPacked),unpack(groupedPacked));
assert.deepEqual(await restoreCatalogueBundle(await unpackCatalogueBundle(groupedPacked)),restoreCatalogue(grouped));
const largePrices={offers:Object.fromEntries(largeRows.map(p=>[p.id,[{shop:'example',price:19000,inStock:true}]]))};
assert.deepEqual(await unpackCatalogueBundle(pack(largePrices)),largePrices);
