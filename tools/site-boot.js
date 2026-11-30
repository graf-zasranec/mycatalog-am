(() => {
  const urls = document.currentScript.dataset.src.split(' ');
  const seedUrl = document.currentScript.dataset.productSeed;
  const main = document.getElementById('main');
  // Photos work before the catalogue code downloads. A noscript copy keeps the
  // same photos available to visitors and crawlers without JavaScript.
  const pending = new Map([...main.querySelectorAll('template[data-card-photo]')].map(t => [t.parentElement, t]));
  let photos, prune;
  const stop = () => {
    if (pending.size) return;
    photos?.disconnect(); prune?.disconnect();
    main.removeEventListener('focusin', activate);
    main.removeEventListener('click', activate, true);
  };
  const reveal = target => {
    const template = pending.get(target);
    if (!template) return;
    template.replaceWith(template.content);
    target.querySelector('noscript[data-card-photo]')?.remove();
    pending.delete(target); photos?.unobserve(target); stop();
  };
  function activate(event) { reveal(event.target.closest('.pshot')); }
  if (pending.size) {
    if (typeof IntersectionObserver === 'undefined') for (const target of pending.keys()) reveal(target);
    else {
      photos = new IntersectionObserver(entries => {
        for (const entry of entries) if (entry.isIntersecting) reveal(entry.target);
      }, {rootMargin:'200px 0px'});
      for (const target of pending.keys()) photos.observe(target);
      main.addEventListener('focusin', activate);
      main.addEventListener('click', activate, true);
      prune = new MutationObserver(() => {
        for (const target of pending.keys()) if (!target.isConnected) { pending.delete(target); photos.unobserve(target); }
        stop();
      });
      prune.observe(main, {childList:true, subtree:true});
    }
  }
  if (document.documentElement.classList.contains('route-pending')) main.dataset.loading = document.documentElement.dataset.routeLabel;
  const append = url => new Promise((resolve, reject) => {
    const s = document.createElement('script'); s.src = url; s.async = false; s.fetchPriority = 'high';
    s.onload = resolve; s.onerror = reject; document.head.appendChild(s);
  });
  const start = async () => {
    try {
      // Start catalogue downloads after the prerendered heading has painted.
      // Preloading in the deferred boot script competed with first-paint fonts.
      const route = location.hash.match(/^#\/(?:p|offers)\/([a-z0-9-]+)$/) || (!location.hash || !location.hash.startsWith('#/') ? location.pathname.match(/\/p\/([a-z0-9-]+)\/?$/) : null);
      const seeded = seedUrl && route?.[1] === main.dataset.prerenderProduct;
      for (const url of seeded ? [seedUrl,urls[2]] : urls) {
        const link = document.createElement('link'); link.rel = 'preload'; link.as = 'script'; link.href = url;
        link.fetchPriority = 'high';
        document.head.appendChild(link);
      }
      // The prerendered photo loads independently at high priority. A slow image
      // must not delay working colour, configuration and shop controls.
      if(seeded) await append(seedUrl);
      else {
        await Promise.all([append(urls[0]), append(urls[1])]);
        await Promise.all([globalThis.betterProductsReady, globalThis.betterPricesReady]);
      }
      const m = location.hash.match(/^#\/(?:p|offers)\/([a-z0-9-]+)$/) || location.pathname.match(/\/p\/([a-z0-9-]+)\/?$/);
      const p = m && DATA.find(p => p.id === m[1]);
      if (p && DETAIL_CHUNKS[p._detailChunk]) await append(DETAIL_CHUNKS[p._detailChunk]);
      await append(urls[2]);
    } catch {
      // Crawlable pages stay available. Failed deep-route startup offers a real retry.
      document.documentElement.classList.remove('route-pending');
      const notice = document.createElement('p');
      const l = document.documentElement.lang;
      notice.textContent = ({hy:'Կայքը չբեռնվեց։ Խնդրում ենք կրկին փորձել։',ru:'Не удалось загрузить сайт. Повторите попытку.',en:'Could not load the site. Please try again.'})[l] || 'Could not load the site. Please try again.';
      const retry = document.createElement('button'); retry.className = 'btn';
      retry.textContent = ({hy:'Կրկին փորձել',ru:'Повторить',en:'Retry'})[l] || 'Retry';
      retry.onclick = () => location.reload(); notice.appendChild(retry); main.prepend(notice);
    }
  };
  // Waiting for the first paint protects a prerendered page's heading. A deep link (#/c/tv) has
  // nothing prerendered to protect - route-pending hides #main and paints only "Loading..." - so it
  // starts at once: on a slow phone the wait held its first content back by about half a second.
  if (document.documentElement.classList.contains('route-pending')) start();
  else {
    // Give the prerendered mobile home photo the network and a paint before loading
    // the catalogue. An early interaction can start the app without waiting for the image.
    const hero = document.querySelector?.('#masthero .bx-deal img');
    const go = () => requestAnimationFrame(() => setTimeout(start, 0));
    if (!hero || !matchMedia('(max-width:800px)').matches) go();
    else {
      const intentEvents = ['pointerdown', 'keydown', 'focusin', 'scroll'];
      let started = false;
      const once = () => {
        if (started) return;
        started = true;
        clearTimeout(limit);
        for (const event of intentEvents) window.removeEventListener(event, once, true);
        go();
      };
      const limit = setTimeout(once, 2500);
      for (const event of intentEvents) window.addEventListener(event, once, {once:true, capture:true, passive:true});
      const idle = () => requestAnimationFrame(() => {
        if ('requestIdleCallback' in window) requestIdleCallback(once, {timeout:500});
        else setTimeout(once, 0);
      });
      if (typeof hero.decode === 'function') hero.decode().then(idle, idle);
      else if (hero.complete) idle();
      else {
        hero.addEventListener('load', idle, {once:true});
        hero.addEventListener('error', idle, {once:true});
      }
    }
  }
  // Installable app (owner, 2026-10-16): registered after load so it never delays the first paint.
  if ('serviceWorker' in navigator && location.protocol === 'https:')
    addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
})();
