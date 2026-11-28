// The same modifier groups used by the retailer's storage/RAM/color controls.
export function readPlanetModifiers(data){
 const out={};for(const m of Array.isArray(data)?data:[]){const ts=m.specification?.translations||[];const name=(ts.find(t=>t.locale==='en')||ts[0])?.name||'';const key=/^colou?r$/i.test(name)?'color':/^sim$/i.test(name)?'sim':/^ram$/i.test(name)?'ram':/^diagonal$/i.test(name)?'size':null;if(!key)continue;
 out[key]=(m.values||[]).map(v=>({name:String(v.value?.value||'').trim(),price:Math.round(Number(v.price||0)),active:v.is_active!==0&&v.is_active!=='0'})).filter(x=>x.name&&Number.isFinite(x.price));}return out;
}
export function planetRamOptions(mod){
 if(!mod.ram?.length)return [{ram:null,price:0,active:true}];
 return mod.ram.map(o=>({...o,ram:Number(/^(\d+)\s*GB$/i.exec(o.name)?.[1])||null})).filter(o=>o.ram&&o.ram<=192);
}

// Read the attribute on the storage button itself. Modifiers may still list
// active RAM or colours for a capacity whose purchase button is disabled.
export function readPlanetStorage(html, capacityOf) {
  const tiers = [];
  for (const [, attrs, label] of html.matchAll(/<button\b([^>]*)>\s*([^<]+?)\s*<\/button>/gi)) {
    const attributes = new Map([...attrs.matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)]
      .map(([, name, double, single, bare]) => [name.toLowerCase(), double ?? single ?? bare ?? '']));
    if (!attributes.get('class')?.split(/\s+/).includes('storage-btn')) continue;
    const varId = attributes.get('data-id');
    const storage = capacityOf(label);
    if (!/^\d+$/.test(varId || '') || !storage) continue;
    const price = Math.round(Number(attributes.get('data-price') || 0));
    const disabled = attributes.has('disabled');
    if (disabled || price >= 5000) tiers.push({ varId, storage, price, disabled });
  }
  return tiers;
}
// An iPad Air/Pro page sells both screens: "Diagonal" 11"/13", each value carrying the final price.
export function planetSizeOptions(mod){
 if(!mod.size?.length)return [{size:null,price:0,active:true}];
 return mod.size.map(o=>({...o,size:parseFloat(String(o.name).replace(',','.'))||null})).filter(o=>o.size&&o.size<20);
}

// A page with no storage choice (speakers, earbuds, controllers) still carries ONE hidden
// storage-btn with an empty label; its data-id is the variation whose modifiers hold the colours
// (JBL Charge 6, /variations/128/modifiers -> Color: Black, 28 Nov 2026).
export function readPlanetVariation(html) {
  for (const [, attrs] of String(html).matchAll(/<button\b([^>]*)>/gi)) {
    if (!/\bclass\s*=\s*"[^"]*\bstorage-btn\b/.test(attrs)) continue;
    const id = (/\bdata-id\s*=\s*"(\d+)"/.exec(attrs) || [])[1];
    if (id) return id;
  }
  return null;
}
