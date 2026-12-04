(() => {
  if (navigator.globalPrivacyControl || navigator.doNotTrack === '1' || window.doNotTrack === '1') return;
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;
  const consentKey = 'better.analytics-consent.v1';
  const marketingEnabled = document.currentScript?.dataset.metaPixel === 'true';
  const marketingKey = 'better.marketing-consent.v1';
  let marketingChoice;
  try { marketingChoice = localStorage.getItem(marketingKey); } catch {}
  let choice;
  try { choice = localStorage.getItem(consentKey); } catch {}
  let accepted = choice === 'granted';
  // Analytics cookies only after the visitor allows them; advertising stays disabled. Until then (or
  // after Decline) GA gets consent-mode cookieless pings: no cookies, no identifiers (owner, 4 Dec).
  gtag('consent', 'default', {
    analytics_storage: accepted ? 'granted' : 'denied', ad_storage: 'denied',
    ad_user_data: 'denied', ad_personalization: 'denied'
  });
  gtag('js', new Date());
  gtag('set', 'ads_data_redaction', true);
  gtag('config', 'G-VN0T8DTQWX', { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false });
  let lastPath;
  const view = () => {
    const route = location.hash.slice(1).split('?')[0];
    const publicRoute = /^\/(?:p|offers|c|blog)\/[a-z0-9-]+$/.test(route)
      || /^\/(?:compare|search|privacy|terms|contact|blog|catalog)$/.test(route);
    // GA drops everything after '#', so app routes are reported as their real page paths (/ru/p/<id>/).
    const lang = /^\/(ru|en)\//.test(location.pathname) ? location.pathname.slice(0, 3) : '';
    const path = publicRoute ? lang + route + '/' : location.pathname;
    if (path === lastPath) return;
    lastPath = path;
    let referrer = '';
    try { referrer = new URL(document.referrer).origin; } catch {}
    gtag('event', 'page_view', { page_location: location.origin + path, page_title: 'Better.am', page_referrer: referrer });
  };
  // Queue measurements immediately, then load the library after the first render.
  let loaded = false;
  const load = () => {
    if (loaded) return;
    loaded = true;
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=G-VN0T8DTQWX';
    document.head.appendChild(script);
  };
  const schedule = () => requestAnimationFrame(() => requestAnimationFrame(() => {
    if ('requestIdleCallback' in window) requestIdleCallback(load, { timeout: 1500 });
    else setTimeout(load, 0);
  }));
  const afterLoad = () => setTimeout(schedule, 3000);
  if (document.readyState === 'complete') afterLoad();
  else window.addEventListener('load', afterLoad, { once: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') load(); });
  const labels = {
    hy: ['Ընտրովի վիճակագրություն', 'Թույլատրե՞լ Google Analytics-ի վիճակագրական cookie-ները՝ կայքը բարելավելու համար։ Գովազդային հետևում չենք միացնում։', 'Թույլատրել', 'Չթույլատրել'],
    ru: ['Необязательная статистика', 'Разрешить статистические cookie Google Analytics для улучшения сайта? Рекламное отслеживание отключено.', 'Разрешить', 'Отказаться'],
    en: ['Optional analytics', 'Allow Google Analytics cookies to help improve the website? Advertising tracking stays disabled.', 'Allow', 'Decline']
  };
  // One compact bar (owner, 4 Dec): a single sentence and two buttons. Allow covers Google
  // Analytics and, when it is on, the Meta Pixel; Decline refuses both.
  const showChoice = () => {
    document.getElementById('analytics-choice')?.remove();
    const lang = document.documentElement.lang;
    const copy = labels[lang] || labels.hy;
    const box = document.createElement('section');
    box.id = 'analytics-choice'; box.setAttribute('aria-label', copy[0]);
    const phone = innerWidth < 600;
    box.style.cssText = `position:fixed;z-index:1000;bottom:${phone ? 8 : 12}px;left:${phone ? 8 : 12}px;right:${phone ? 8 : 12}px;margin:auto;max-width:640px;padding:${phone ? '10px 12px' : '10px 12px 10px 18px'};display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;border:1px solid var(--line,#ddd);border-radius:14px;background:var(--surface,#fff);color:var(--text,#161c28);box-shadow:0 4px 24px #0002;font:inherit`;
    const text = document.createElement('p');
    text.textContent = marketingEnabled ? ({
      hy:'Թույլատրե՞լ վիճակագրական և գովազդային cookie-ները (Google Analytics, Meta Pixel)։',
      ru:'Разрешить cookie статистики и рекламы (Google Analytics, Meta Pixel)?',
      en:'Allow analytics and advertising cookies (Google Analytics, Meta Pixel)?'
    })[lang] || 'Allow analytics and advertising cookies?' : copy[1];
    text.style.cssText = `flex:1 1 240px;margin:0;font-size:${phone ? 13 : 14}px;line-height:1.4`;
    const actions = document.createElement('div'); actions.style.cssText = 'display:flex;gap:8px;flex:none;margin-left:auto';
    for (const [value, label] of [['granted',copy[2]],['denied',copy[3]]]) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = label;
      button.style.cssText = `min-height:44px;padding:6px 16px;border:1px solid var(--line2,#bbb);border-radius:22px;background:${value === 'granted' ? 'var(--text,#161c28)' : 'var(--surface2,#f1ebe1)'};color:${value === 'granted' ? 'var(--surface,#fff)' : 'inherit'};cursor:pointer;font:inherit;font-size:${phone ? 13 : 14}px;font-weight:600`;
      button.addEventListener('click', () => {
        accepted = value === 'granted';
              try { localStorage.setItem(consentKey, value); } catch {}
        if (marketingEnabled) {
          marketingChoice = value;
          try { localStorage.setItem(marketingKey, marketingChoice); } catch {}
          window.dispatchEvent(new CustomEvent('better:marketing-consent', {detail:marketingChoice}));
        }
        gtag('consent','update',{analytics_storage:value});
        box.remove();
        if (accepted) { view(); schedule(); }
        else {
          // Remove only Google's Analytics cookies when a previous choice is withdrawn.
          for (const cookie of document.cookie.split(';')) {
            const name = cookie.trim().split('=')[0];
            if (!/^_ga(?:_|$)/.test(name)) continue;
            for (const domain of ['',location.hostname,'.'+location.hostname]) {
              document.cookie = name+'=; Max-Age=0; Path=/'+(domain ? '; Domain='+domain : '')+'; SameSite=Lax';
            }
          }
        }
      });
      actions.append(button);
    }
    // New Year cookie and a glass of milk in a Santa hat (owner, 4 Dec); decorative only.
    const icon = document.createElement('span'); icon.setAttribute('aria-hidden', 'true');
    icon.style.cssText = `flex:none;display:flex;width:${phone ? 38 : 44}px;height:${phone ? 38 : 44}px`;
    icon.innerHTML = '<svg viewBox="0 0 48 48" width="100%" height="100%"><path d="M27 13h15l-2.2 29a2 2 0 0 1-2 1.9h-6.6a2 2 0 0 1-2-1.9z" fill="#fff" stroke="currentColor" stroke-opacity=".4" stroke-width="1.4"/><path d="M27.5 19h14" stroke="currentColor" stroke-opacity=".18" stroke-width="1.2"/><path d="M28 11.5C30 4 37 .5 44 4l-2.5 7.5z" fill="#c0283a"/><rect x="25.5" y="10" width="18" height="4.2" rx="2.1" fill="#fff" stroke="currentColor" stroke-opacity=".3" stroke-width="1"/><circle cx="44" cy="4.5" r="2.6" fill="#fff" stroke="currentColor" stroke-opacity=".3" stroke-width="1"/><circle cx="16" cy="32" r="13" fill="#d9a066" stroke="#a96b37" stroke-width="1.4"/><g fill="#5a3722"><ellipse cx="11" cy="34" rx="1.9" ry="1.5"/><ellipse cx="19" cy="38.5" rx="1.7" ry="1.4"/><ellipse cx="21.5" cy="29" rx="1.8" ry="1.5"/><ellipse cx="13.5" cy="40" rx="1.3" ry="1.1"/><ellipse cx="24.5" cy="35" rx="1.3" ry="1.1"/></g><path d="M9.5 24.5c2-3.6 5.8-4 7.6-2.4-1.4.3-2 1.6-1.7 3-1.8-1-3.9-.6-5.9-.6zM17.6 22.6c3.8-1.7 7.3.1 7.8 2.4-1.2-.8-2.6-.3-3.4.9-.7-1.9-2.6-3-4.4-3.3z" fill="#2f8a57"/><circle cx="16.4" cy="23.8" r="1.6" fill="#c0283a"/><circle cx="18.6" cy="25.1" r="1.4" fill="#c0283a"/><g fill="#9cc7e6"><circle cx="4" cy="9" r="1.2"/><circle cx="10" cy="4" r=".9"/><circle cx="20" cy="9" r="1"/></g></svg>';
    box.append(icon, text, actions); document.body.append(box);
  };
  document.addEventListener('click', e => { if (e.target.closest('[data-analytics-settings]')) showChoice(); });
  new MutationObserver(() => { if (document.getElementById('analytics-choice')) showChoice(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  if ((choice !== 'granted' && choice !== 'denied') || (marketingEnabled && marketingChoice !== 'granted' && marketingChoice !== 'denied')) showChoice();
  view();
  window.addEventListener('hashchange', view);
})();
