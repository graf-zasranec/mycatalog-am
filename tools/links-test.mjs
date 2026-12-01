import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {parseCsv,formatCsvRow} from './hand-csv.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'better-links-test-'));
try {
 fs.mkdirSync(path.join(root,'data'));
 const url='https://shop.test/exact',other='https://shop.test/derived',gone='https://shop.test/gone';
 const header=['id','product','shop','shopTitle','storage','color','esim','price','seen','url'];
 fs.writeFileSync(path.join(root,'data/links.csv'),[
  header,['phone','Phone','shop','Phone, exact SKU','512!','White!','nano!',100,'2026-11-30',url],
  ['phone','Phone','shop','Unverified hint',128,'Red','esim',200,'2026-11-30',other],
  ['phone','Phone','shop','Gone, checked SKU','256!','Black!','esim!',100,'2026-11-30',gone]
 ].map(formatCsvRow).join('\n')+'\n');
 fs.writeFileSync(path.join(root,'data/phones.json'),JSON.stringify([{id:'phone',brand:'Maker',name:'Phone'}]));
 fs.writeFileSync(path.join(root,'data/prices.json'),JSON.stringify({offers:{phone:[
  {id:'phone',shop:'shop',title:'Current offer',storage:256,color:'Black',esim:true,price:90,seen:'2026-12-01',url},
  {id:'phone',shop:'shop',title:'Derived offer',storage:64,color:'Blue',esim:false,price:180,seen:'2026-12-01',url:other}
 ]}}));
 const exporter=fileURLToPath(new URL('./links.mjs',import.meta.url));
 for(let i=0;i<2;i++){
  execFileSync(process.execPath,[exporter],{cwd:root,stdio:'pipe'});
  const rows=parseCsv(fs.readFileSync(path.join(root,'data/links.csv'),'utf8'));
  assert.ok(rows.every(r=>r.length===10));const byUrl=new Map(rows.slice(1).map(r=>[r[9],r]));
  assert.deepEqual(byUrl.get(url).slice(4,7),['512!','White!','nano!'],'verified pins survive every export');
  assert.deepEqual(byUrl.get(other).slice(4,7),['64','Blue','nano'],'unverified hints follow the latest crawl');
  assert.deepEqual(byUrl.get(gone).slice(4,8),['256!','Black!','esim!',''],'missing URL retains pins with no price');
 }
 console.log('LINKS_EXPORT_PASS: verified colour/storage/SIM pins, quoted CSV and repeated exports');
} finally { fs.rmSync(root,{recursive:true,force:true}); }
