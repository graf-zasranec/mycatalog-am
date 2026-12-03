// Cache exact pages within one pass; stop hammering a host that blocks requests.
export function createHandReader({fetch:read=globalThis.fetch,pause=()=>Promise.resolve(),onPage=()=>{},hardTimeout=45000}={}) {
  // A shop that stalls mid-body ignored the request's AbortSignal and hung a 2565-row run for good (Dec 2026).
  const capped=(p)=>{let t;return Promise.race([p,new Promise((_,no)=>{t=setTimeout(()=>no(Object.assign(new Error('hard timeout'),{name:'TimeoutError'})),hardTimeout)})]).finally(()=>clearTimeout(t));};
  const pages=new Map(),blocked=new Map();
  return async(url,options={})=>{
    if(pages.has(url))return pages.get(url);
    const host=new URL(url).hostname;
    if((blocked.get(host)||0)>=3){const result={status:'host-blocked',html:''};await onPage(url,result);return result;}
    const work=(async()=>{
      let result;
      try{const r=await capped((async()=>{const r=await read(url,options);return {status:r.status,ok:r.ok,html:r.ok?await r.text():''};})());result={status:r.status,html:r.html};
        blocked.set(host,[403,429].includes(r.status)?(blocked.get(host)||0)+1:0);
      }catch(e){result={status:e.name,html:''};}
      await onPage(url,result);await pause(url);return result;
    })();
    pages.set(url,work);return work;
  };
}
