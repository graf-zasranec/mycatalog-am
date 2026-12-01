import assert from 'node:assert/strict';
import {priceFreshness} from './price-freshness.mjs';
const report=priceFreshness({shops:{stivo:{},empty:{}},offers:{phone:[
 {shop:'stivo',price:93000,seen:'2026-12-01'},
 {shop:'stivo',price:94000,seen:'2026-11-30'},
 {shop:'stivo',price:95000,seen:'2026-11-29'},
 {shop:'stivo',price:96000},
 {shop:'stivo',price:97000,seen:'2026-12-02'},
 {shop:'stivo',price:98000,seen:'2026-11-01',inStock:false},
 {shop:'stivo',price:0,seen:'2026-11-01'}]}},'2026-12-01');
assert.deepEqual(report.find(r=>r.shop==='stivo'),{shop:'stivo',total:5,today:1,older:1,undated:2,latest:'2026-12-01'});
assert.equal(report.find(r=>r.shop==='empty').total,0,'shops with no offers remain visible in the report');
console.log('PRICE_FRESHNESS_PASS: stale, yesterday, future, missing dates and unavailable offers');
