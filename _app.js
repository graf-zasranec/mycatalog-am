document.documentElement.classList.add('js');
/* ================= helpers ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAXCMP = 4;
// Real URLs remain crawlable and work when copied or opened in another tab.
// Ordinary clicks still use the existing client router without downloading the page.
function canonicalLinks(root = document) {
  const pre = st.lang === 'hy' ? '/' : '/' + st.lang + '/';
  for (const a of root.querySelectorAll('a[href^="#/"]')) {
    const route = a.getAttribute('href');
    let path = null, m;
    if ((m = route.match(/^#\/p\/([^/]+)$/)) && byId(m[1])) path = 'p/' + m[1] + '/';
    else if ((m = route.match(/^#\/c\/([^/]+)$/)) && DATA.some(p => catOf(p) === m[1])) path = 'c/' + m[1] + '/';
    else if (route === '#/blog') path = 'b/';
    else if ((m = route.match(/^#\/blog\/page\/(\d+)$/))) path = 'b/page/' + m[1] + '/';
    else if ((m = route.match(/^#\/blog\/([^/]+)$/)) && BLOG.some(b => b.id === m[1])) path = 'b/' + m[1] + '/';
    if (path !== null) { a.dataset.route = route; a.setAttribute('href', pre + path); }
  }
}
function routeLinkClick(e) {
  const a = e.target.closest('a[data-route],a[href^="#/"]:not(.logo):not([data-bx-mobile-home])');
  if (!a || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || a.hasAttribute('download') || (a.target && a.target !== '_self')) return;
  e.preventDefault();
  location.hash = a.dataset.route || a.getAttribute('href');
}
document.addEventListener('click',routeLinkClick,true);
const OFFER_PEEK = 5;
// Phone product page v2 (owner 2026-11-20): photo on an arc, options, key specs, then the shops, and
// the cheapest price in a dark bar fixed at the foot under a curved sheet. TO GO BACK to the previous
// phone page set PDP2_DEFAULT to false, build and push (git tag pdp-v1-before-mobile-redesign is the
// code before). Any visitor can also open ?pdp=0 (old) or ?pdp=1 (new); the choice is remembered.
const PDP2_DEFAULT = true;
const PDP2 = (() => { try { const q = new URLSearchParams(location.search).get('pdp');
  if (q === '0' || q === '1') localStorage.setItem('better.pdp', q);
  const v = localStorage.getItem('better.pdp'); return v ? v === '1' : PDP2_DEFAULT; } catch (e) { return PDP2_DEFAULT; } })();   // shops in the product page's price table; the rest are one link away, on the offers page
// An explicit way back. An anchor to the logical parent, not history.back(), so it still
// works when someone opens a product or offers link directly.
const backLink = (href, label) =>
  // the arrow is drawn, not the ← character: iOS fonts set that glyph low in the pill (owner, 5 Dec)
  `<a class="backbtn" href="${esc(href)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg>${esc(label)}</a>`;
// local build reads images/<id>.jpg; the published build injects IMGDATA with inline data URIs
// A product added before its photo has been sourced has no file, and a 404 renders as the
// browser's broken-image icon - which reads as a bug rather than as a missing photo. A
// neutral tile says what is actually true, and works on either theme. It carries width and
// height: an SVG with only a viewBox reports naturalWidth 0, which is exactly what a genuinely
// broken image reports, so every check that looks for one would flag it.
const NOPHOTO = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI2NCIgaGVpZ2h0PSI2NCIgdmlld0JveD0iMCAwIDY0IDY0Ij48cmVjdCB4PSIxNCIgeT0iMTgiIHdpZHRoPSIzNiIgaGVpZ2h0PSIyOCIgcng9IjQiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzhBOTNBNiIgc3Ryb2tlLXdpZHRoPSIyIiBvcGFjaXR5PSIuNSIvPjxjaXJjbGUgY3g9IjMyIiBjeT0iMzIiIHI9IjYiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzhBOTNBNiIgc3Ryb2tlLXdpZHRoPSIyIiBvcGFjaXR5PSIuNSIvPjwvc3ZnPg==';
const IMG = id => (typeof IMGDATA !== 'undefined' && IMGDATA[id]) || NOPHOTO;
// Every place that draws the photo small - cards, the savings strip, compare, the tray, the
// suggestion rows. The two that fill the screen with it (the cover carousel and the product
// page itself) keep IMG. Falls back to the full size when no thumbnail was made, which is what
// happens for a shot already at or under 600 px.
const THUMB = id => (typeof THUMBDATA !== 'undefined' && THUMBDATA[id]) || IMG(id);
const HERO_PREVIEWS = typeof HEROPREVIEWS !== 'undefined' ? HEROPREVIEWS : {};
function productImage(src, alt) {
  const preview = HERO_PREVIEWS[src];
  const candidates = preview
    ? `srcset="${esc(preview.src)} ${preview.width}w, ${esc(src)} ${preview.fullWidth}w" sizes="520px"`
    : '';
  const image = `<img src="${esc(src)}" ${candidates} alt="${esc(alt)}" id="hpShot" fetchpriority="high" loading="eager">`;
  return preview
    ? `<picture class="pdp-photo"><source media="(max-width:760px)" srcset="${esc(preview.src)}">${image}</picture>`
    : image;
}
function thumbSet(id, sizes) {
  const src = THUMB(id);
  return /(?:^|\/)images\/thumb\/.+\.webp$/.test(src)
    ? `srcset="${esc(src.replace(/\.webp$/, '-240.webp'))} 240w, ${esc(src.replace(/\.webp$/, '-320.webp'))} 320w, ${esc(src)} 480w" sizes="${esc(sizes)}"` : '';
}
const CARD_IMAGE_SIZE = '(max-width:520px) 140px, 190px';
// IMG() falls back to a path whether the file exists or not, so it cannot answer "has a photo".
const hasIMG = id => typeof IMGDATA !== 'undefined' && !!IMGDATA[id];

const U = {
  hy: { wh: 'Վտ·ժ', mah: 'մԱժ', w: 'Վտ', g: 'գ', kg: 'կգ', mm: 'մմ', hz: 'Հց', nit: 'նիտ', gb: 'GB', mb: 'ՄԲ' },
  ru: { wh: 'Вт·ч', mah: 'мА·ч', w: 'Вт', g: 'г', kg: 'кг', mm: 'мм', hz: 'Гц', nit: 'нит', gb: 'ГБ', mb: 'МБ' },
  en: { wh: 'Wh', mah: 'mAh', w: 'W', g: 'g', kg: 'kg', mm: 'mm', hz: 'Hz', nit: 'nits', gb: 'GB', mb: 'MB' }
};
const X = {
  hy: {
    tier: { flagship: 'Ֆլագմանային', 'upper-mid': 'Բարձր միջին', mid: 'Միջին', budget: 'Բյուջետային' },
    any: 'Բոլորը', min: 'նվազ.', max: 'մինչև', weightF: 'Քաշ', newBadge: 'Նոր', view: 'Դիտել', allFilters: 'Բոլոր զտիչները',
    dS: 'օ', hS: 'ժ', mS: 'ր',
    unsureMark: 'չհաստատված', unsureTip: 'Այս թիվը հաստատված չէ արտադրողի տվյալներում',
    scrLo: '{x}″-ից փոքր', scrHi: '{x}″ և ավելի',
    cameraF: 'Հիմնական տեսախցիկ', mp: 'ՄՊ', lifeF: 'Աշխատանքի տևողություն', hrs: 'ժ', mins: 'րոպե', days: 'օր',
    cpuF: 'Պրոցեսոր', gpuF: 'Գրաֆիկա', integrated: 'Ներկառուցված',
    ancF: 'Աղմուկի նվազեցում', waterF: 'Ջրակայունություն', chargeF: 'Արագ լիցքավորում', wlessF: 'Անլար լիցքավորում', sdF: 'Հիշողության քարտ', frameF: 'Շրջանակ', lensF: 'Ոսպնյակներ',
    lenses: { clear: 'Թափանցիկ', sun: 'Արևային', transitions: 'Ֆոտոքրոմային (Transitions)' },
    kinds: { console: 'Կոնսոլ', handheld: 'Դյուրակիր կոնսոլ', controller: 'Ջոյստիկ', wheel: 'Ղեկ', vr: 'VR ակնոց', drone: 'Դրոն', camera: 'Տեսախցիկ', gimbal: 'Ստաբիլիզատոր', mic: 'Միկրոֆոն', other: 'Այլ' },
    findL: 'Որոնել', showN: 'Ցույց տալ {n}', filtersT: 'Զտիչներ', closeL: 'Փակել',
    atShop: '{shop}', lessDearest: 'ամենաթանկ խանութից {n} ֏ ցածր',
    histNone: '{c}-ի գնի պատմությունը կսկսվի հաջորդ գիշերային թարմացումից', histLow: 'Ամենացածր գինը {d}-ից ի վեր', histAbove: '{p}%-ով բարձր ամենացածր գնից ({d})', histLowLine: 'Ամենացածրը {d}-ից՝ {n} ֏ ({d2})', histWhat: 'օրվա ամենացածր գինը՝ {c}', histKeys: 'Սլաքներով թերթեք օրերը', histLowest: 'Ամենացածր',
    spotT: 'Օրվա առաջարկը', blogSub: 'Տեխնիկայի նորություններ, գների ուղեցույցներ և խորհուրդներ', faqL: 'Հաճախ տրվող հարցեր', allPosts: 'Բոլոր նորությունները', readL: 'Կարդալ',
    dealUsual: 'սովորական գնից {n} ֏ ցածր', otherColour: 'Լուսանկարում կարող է այլ գույն լինել', sourcesL: 'Աղբյուրներ', dealDrop: '↓ {n} ֏ {d}-ից', prevL: 'Նախորդը', nextL: 'Հաջորդը',
    formF: 'Տեսակ', forms: { tws: 'Անլար (TWS)', 'in-ear': 'Լարով ականջակալներ', full: 'Գլխին՝ ականջների վրա', neckband: 'Պարանոցի շուրջ', open: 'Բաց / սեղմակով' },
    connF: 'Միացում', glassF: 'Էկրանի ապակի', ntY: 'Նանոտեքստուրա', ntN: 'Ստանդարտ', cellY: 'Wi-Fi + բջջային կապ', conns: { wireless: 'Անլար', wired: 'Լարով' },
    plugF: 'Միակցիչ', plugs: { 'usb-c': 'USB-C', lightning: 'Lightning', '3.5': '3.5 մմ' },
    gamingF: 'Խաղային', resF: 'Լուծաչափ',
    atypeF: 'Տեսակ', powerF: 'Հզորություն', volF: 'Ծավալ', loadF: 'Բեռնվածություն', btuF: 'Սառեցման հզորություն', setsF: 'Սպասքի լրակազմեր', setsU: 'լրակազմ',
    spkF: 'Տեսակ', spks: { portable: 'Դյուրակիր', party: 'Խնջույքի', smart: 'Խելացի (Wi-Fi)', home: 'Տնային' },
    waters: { splash: 'Ցայտերից պաշտպանված', dip: 'Ջրի մեջ ընկղմմանը դիմացկուն' },
    heroTag: 'Նոր թողարկում', heroA: 'Համեմատի՛ր և գտի՛ր', heroB: 'լավագույն գինը',
    heroSub: 'Բոլոր գները՝ մեկ տեղում։ Համեմատի՛ր և ընտրի՛ր քոնը։',
    heroCta: 'Որտե՞ղ է ամենաշահավետը', heroCta2: 'Դիտել կատալոգը',
    tbNote: 'Գները դրամով · ցուցադրական տվյալներ', best: 'լավագույնը',
    footNote: 'Ցուցադրական նախագիծ։ Գները ուղղորդիչ են և չեն թարմացվում խանութներից։',
    emptyT: 'Ոչինչ չի գտնվել', seeAll: 'Տեսնել բոլորը', filtersShow: 'Բոլոր զտիչները', filtersHide: 'Թաքցնել զտիչները', handSeen: 'չստուգված', handTip: 'Այս գինը գրանցվել է ձեռքով և այսօր չի ստուգվել խանութի կայքում', stockUnknown: 'առկայությունը հայտնի չէ', seenTip: 'Այս գինը վերջին անգամ ստուգվել է այս օրը', seenOn: 'ստուգված՝ {d}', allOffersN: 'Բոլոր {n} առաջարկները', searchShort: 'Փնտրել ապրանք', navCmpShort: 'Համեմատել', catAll: 'Բոլորը', applyF: 'Կիրառել', clearF: 'Մաքրել', catsMore: 'Այլ բաժիններ', catsFewer: 'Ավելի քիչ', panelF: 'Էկրանի տեսակ', yearF: 'Թողարկման տարի', osF: 'Օպերացիոն համակարգ', cats: { phone: 'Հեռախոսներ', tablet: 'Պլանշետներ', watch: 'Խելացի ժամացույցներ', earbuds: 'Ականջակալներ', headphones: 'Ականջակալներ', speaker: 'Բարձրախոսներ', console: 'Խաղային կոնսոլներ', laptop: 'Նոութբուքեր', desktop: 'Համակարգիչներ', appliance: 'Կենցաղային տեխնիկա', ereader: 'Էլ. ընթերցիչներ', monitor: 'Մոնիտորներ', component: 'Համակարգչի բաղադրիչներ', tv: 'Հեռուստացույցներ', drone: 'Դրոններ և նկարահանում', network: 'Ինտերնետ և ցանց', streamer: 'Մեդիա նվագարկիչներ', smartglasses: 'Խելացի ակնոցներ', vacuum: 'Փոշեկուլներ', coffee: 'Սուրճի սարքեր', haircare: 'Մազերի խնամք', grooming: 'Անձնական խնամք', largeappliance: 'Խոշոր կենցաղային տեխնիկա', kitchen: 'Խոհանոցային տեխնիկա', projector: 'Պրոյեկտորներ', purifier: 'Օդի մաքրիչներ', climate: 'Կլիմայական տեխնիկա', graphicstablet: 'Գրաֆիկական պլանշետներ', accessory: 'Apple աքսեսուարներ', camera: 'Ֆոտոխցիկներ', powerbank: 'Փաուերբանկեր', game: 'Տեսախաղեր' }, emptyS: 'Փորձեք փոխել զտիչները։',
    shops: 'խանութ', offersTitle: 'Գներ Հայաստանի խանութներում', bestPrice: 'Լավագույն գին', bestShort: 'Լավագույն', checkPrices: 'Ստուգել գները', cwTitle: 'Համեմատել՝', cwNewer: 'Նոր մոդել', cwOlder: 'Նախորդ մոդել', cwStronger: 'Ավելի հզոր', cwAlt: 'Այլընտրանք', nfT: 'Ապրանքը չի գտնվել', nfS: 'Հղումը հին է կամ սխալ։ Փորձեք որոնումը կամ նայեք այս ապրանքները։', nfCats: 'Բաժիններ', cmpPrice: 'Գինը', cwCheaper: 'Ավելի ցածր գին', cwStepup: 'Ավելի բարձր դաս', cwBigger: 'Ավելի մեծ էկրան', cwSmaller: 'Ավելի փոքր էկրան',  pgPrev: 'Նախորդ էջ', pgNext: 'Հաջորդ էջ', 
    goShop: 'Դեպի խանութ', noOffers: 'Առցանց առաջարկներ չեն գտնվել', estimated: 'Գնահատված գին', notSold: 'Հասանելի չէ',
    checkColorHint: 'Խանութն այս գույնի համար առանձին էջ չունի. հղումը տանում է նույն մոդելի էջ', updated: 'Թարմացվել է', priceSrc: 'Գները վերցված են խանութների կայքերից', disclaim: 'Մենք միայն ցույց ենք տալիս խանութների էջերը. վաճառող չենք և պատասխանատվություն չենք կրում', from: '-ից',
    sorts: { drop: 'Ամենամեծ զեղչը', brand: 'Ապրանքանիշ (Ա–Ֆ)', battery: 'Մարտկոց', screen: 'Էկրանի չափ', savings: 'Խնայողություն', shops: 'Ամենաշատ առաջարկ', ram: 'Օպերատիվ հիշողություն', storage: 'Հիշողություն' },
    variantUnknown: 'տարբերակը նշված չէ', pickCapacity: 'Ընտրեք ծավալը՝ խնայողությունը տեսնելու համար', inStock: 'Առկա է', outOfStock: 'Առկա չէ', allOffers: 'Բոլոր առաջարկները', shopLbl: 'Խանութ', histT: 'Գնի պատմություն', trackSince: 'Հետևում ենք', noHist: 'Դեռ մեկ չափում կա. գրաֆիկը կհայտնվի մի քանի օրից', savingsT: 'Ամենամեծ խնայողությունը', models: 'մոդել', offersLbl: 'առաջարկ', country: 'Հայաստան', saveUpTo: 'Խնայողությունը՝ մինչև', diffs: 'տարբերություն', same: 'նույնը', pickVariant: 'Ընտրեք տարբերակը', preorder: 'Նախապատվեր', soonT: 'Շուտով'
  },
  ru: {
    tier: { flagship: 'Флагман', 'upper-mid': 'Верхний средний', mid: 'Средний', budget: 'Бюджетный' },
    any: 'Все', min: 'от', max: 'до', weightF: 'Вес', newBadge: 'Новинка', view: 'Смотреть', allFilters: 'Все фильтры',
    dS: 'д', hS: 'ч', mS: 'м',
    unsureMark: 'не подтверждено', unsureTip: 'Эта цифра не подтверждена данными производителя',
    scrLo: 'меньше {x}″', scrHi: 'от {x}″',
    cameraF: 'Основная камера', mp: 'МП', lifeF: 'Время работы', hrs: 'ч', mins: 'мин', days: 'дн.',
    cpuF: 'Процессор', gpuF: 'Графика', integrated: 'Встроенная',
    ancF: 'Шумоподавление', waterF: 'Влагозащита', chargeF: 'Быстрая зарядка', wlessF: 'Беспроводная зарядка', sdF: 'Слот для карты памяти', frameF: 'Оправа', lensF: 'Линзы',
    lenses: { clear: 'Прозрачные', sun: 'Солнцезащитные', transitions: 'Фотохромные (Transitions)' },
    kinds: { console: 'Консоль', handheld: 'Портативная консоль', controller: 'Геймпад', wheel: 'Руль', vr: 'VR-гарнитура', drone: 'Дрон', camera: 'Камера', gimbal: 'Стабилизатор', mic: 'Микрофон', other: 'Другое' },
    findL: 'Найти', showN: 'Показать {n}', filtersT: 'Фильтры', closeL: 'Закрыть',
    atShop: 'в {shop}', lessDearest: 'на {n} ֏ дешевле самого дорогого магазина',
    histNone: 'История цены для {c} начнётся со следующего ночного обновления', histLow: 'Самая низкая с {d}', histAbove: 'На {p}% выше самой низкой цены ({d})', histLowLine: 'Минимум с {d}: {n} ֏ ({d2})', histWhat: 'самая низкая цена дня, {c}', histKeys: 'Стрелки читают каждый день', histLowest: 'Минимум',
    spotT: 'Выгода дня', blogSub: 'Новости техники, гиды по ценам и советы', faqL: 'Частые вопросы', allPosts: 'Все новости', readL: 'Читать',
    dealUsual: 'на {n} ֏ ниже обычной цены', otherColour: 'На фото может быть другой цвет', sourcesL: 'Источники', dealDrop: '↓ {n} ֏ с {d}', prevL: 'Назад', nextL: 'Вперёд',
    formF: 'Тип', forms: { tws: 'Беспроводные (TWS)', 'in-ear': 'Проводные вкладыши', full: 'Накладные и полноразмерные', neckband: 'С шейным ободом', open: 'Открытые / клипсы' },
    connF: 'Подключение', glassF: 'Стекло экрана', ntY: 'Нанотекстура', ntN: 'Стандартное', cellY: 'Wi-Fi + сотовая связь', conns: { wireless: 'Беспроводные', wired: 'Проводные' },
    plugF: 'Разъём', plugs: { 'usb-c': 'USB-C', lightning: 'Lightning', '3.5': '3.5 мм' },
    gamingF: 'Игровые', resF: 'Разрешение',
    atypeF: 'Тип', powerF: 'Мощность', volF: 'Объём', loadF: 'Загрузка', btuF: 'Мощность охлаждения', setsF: 'Комплекты посуды', setsU: 'компл.',
    spkF: 'Тип', spks: { portable: 'Портативные', party: 'Для вечеринок', smart: 'Умные (Wi-Fi)', home: 'Домашние' },
    waters: { splash: 'Защита от брызг', dip: 'Выдерживает погружение' },
    // ru addresses the reader as вы everywhere else - the subhead below, the footer, the whole
    // interface - and only this headline used ты. Raised to вы rather than lowering the rest:
    // it is the smaller change and the register Russian retail copy is written in.
    heroTag: 'Новинка', heroA: 'Сравните и найдите', heroB: 'лучшую цену',
    heroSub: 'Все цены в одном месте. Сравните и выберите своё.',
    heroCta: 'Где выгоднее всего', heroCta2: 'Открыть каталог',
    tbNote: 'Цены в драмах · демо-данные', best: 'лучшее',
    footNote: 'Демо-проект. Цены ориентировочные и не обновляются из магазинов.',
    emptyT: 'Ничего не найдено', seeAll: 'Показать все результаты', filtersShow: 'Все фильтры', filtersHide: 'Скрыть фильтры', handSeen: 'не проверено', handTip: 'Цена записана вручную и сегодня на сайте магазина не проверялась', stockUnknown: 'наличие неизвестно', seenTip: 'Эта цена в последний раз проверялась в этот день', seenOn: 'проверено {d}', allOffersN: 'Все {N}', searchShort: 'Поиск товара', catAll: 'Все', applyF: 'Применить', clearF: 'Сбросить', catsMore: 'Другие разделы', catsFewer: 'Свернуть', panelF: 'Тип экрана', yearF: 'Год выпуска', osF: 'Операционная система', cats: { phone: 'Смартфоны', tablet: 'Планшеты', watch: 'Смарт-часы', earbuds: 'Наушники', headphones: 'Наушники', speaker: 'Колонки', console: 'Игровые консоли', laptop: 'Ноутбуки', desktop: 'Компьютеры', appliance: 'Бытовая техника', ereader: 'Электронные книги', monitor: 'Мониторы', component: 'Комплектующие', tv: 'Телевизоры', drone: 'Дроны и съёмка', network: 'Интернет и сети', streamer: 'Медиаплееры', smartglasses: 'Умные очки', vacuum: 'Пылесосы', coffee: 'Техника для кофе', haircare: 'Уход за волосами', grooming: 'Личный уход', largeappliance: 'Крупная бытовая техника', kitchen: 'Кухонная техника', projector: 'Проекторы', purifier: 'Очистители воздуха', climate: 'Климатическая техника', graphicstablet: 'Графические планшеты', accessory: 'Аксессуары Apple', camera: 'Фотоаппараты', powerbank: 'Пауэрбанки', game: 'Видеоигры' }, emptyS: 'Попробуйте изменить фильтры.',
    shops: 'магазина', offersTitle: 'Цены в магазинах Армении', bestPrice: 'Лучшая цена', bestShort: 'Лучшая', checkPrices: 'Проверить цены', cwTitle: 'Сравнить с', cwNewer: 'Новая модель', cwOlder: 'Предыдущая модель', cwStronger: 'Мощнее', cwAlt: 'Альтернатива', nfT: 'Товар не найден', nfS: 'Ссылка устарела или неверна. Попробуйте поиск или посмотрите эти товары.', nfCats: 'Разделы', cmpPrice: 'Цена', cwCheaper: 'Дешевле', cwStepup: 'Классом выше', cwBigger: 'Экран больше', cwSmaller: 'Экран меньше',  pgPrev: 'Предыдущая страница', pgNext: 'Следующая страница', 
    goShop: 'В магазин', noOffers: 'Онлайн-предложений не найдено', estimated: 'Оценочная цена', notSold: 'Недоступно',
    checkColorHint: 'У магазина нет отдельной страницы для этого цвета: ссылка ведёт на ту же модель', updated: 'Обновлено', priceSrc: 'Цены взяты с сайтов магазинов', disclaim: 'Мы лишь показываем страницы магазинов: не продавец и ответственности не несём', from: 'от ',
    sorts: { drop: 'Наибольшая скидка', brand: 'Бренд (А–Я)', battery: 'Батарея', screen: 'Диагональ', savings: 'Экономия', shops: 'Больше предложений', ram: 'Оперативная память', storage: 'Память' },
    variantUnknown: 'версия не указана', pickCapacity: 'Выберите объём, чтобы увидеть выгоду', inStock: 'В наличии', outOfStock: 'Нет в наличии', allOffers: 'Все предложения', shopLbl: 'Магазин', histT: 'История цены', trackSince: 'Отслеживаем с', noHist: 'Пока одно измерение. График появится через несколько дней', savingsT: 'Наибольшая выгода', models: 'моделей', offersLbl: 'предложений', country: 'Армения', saveUpTo: 'Экономия до', diffs: 'отличий', same: 'одинаково', pickVariant: 'Выберите версию', preorder: 'Предзаказ', soonT: 'Скоро'
  },
  en: {
    tier: { flagship: 'Flagship', 'upper-mid': 'Upper mid', mid: 'Mid-range', budget: 'Budget' },
    any: 'All', min: 'from', max: 'up to', weightF: 'Weight', newBadge: 'New', view: 'View', allFilters: 'All filters',
    dS: 'd', hS: 'h', mS: 'm',
    unsureMark: 'unconfirmed', unsureTip: "Not confirmed against the maker's own spec sheet",
    scrLo: 'under {x}″', scrHi: '{x}″ and up',
    cameraF: 'Main camera', mp: 'MP', lifeF: 'Battery life', hrs: 'h', mins: 'min', days: 'days',
    cpuF: 'Processor', gpuF: 'Graphics', integrated: 'Integrated',
    ancF: 'Noise cancelling', waterF: 'Water resistance', chargeF: 'Fast charging', wlessF: 'Wireless charging', sdF: 'Memory card slot', frameF: 'Frame', lensF: 'Lenses',
    lenses: { clear: 'Clear', sun: 'Sun', transitions: 'Transitions (photochromic)' },
    kinds: { console: 'Console', handheld: 'Handheld', controller: 'Controller', wheel: 'Racing wheel', vr: 'VR headset', drone: 'Drone', camera: 'Camera', gimbal: 'Gimbal', mic: 'Microphone', other: 'Other' },
    findL: 'Find', showN: 'Show {n}', filtersT: 'Filters', closeL: 'Close',
    atShop: 'at {shop}', lessDearest: '{n} ֏ less than the dearest shop',
    histNone: 'Price history for {c} starts with the next nightly update', histLow: 'Lowest since {d}', histAbove: '{p}% above its lowest price ({d})', histLowLine: 'Lowest since {d}: {n} ֏ on {d2}', histWhat: 'cheapest shop each day, {c}', histKeys: 'Arrow keys read each day', histLowest: 'Lowest',
    spotT: 'Deal of the day', blogSub: 'Tech news, price guides and buying tips', faqL: 'Frequently asked questions', allPosts: 'All news', readL: 'Read',
    dealUsual: '{n} ֏ below the usual price', otherColour: 'Photo may show another colour', sourcesL: 'Sources', dealDrop: '↓ {n} ֏ since {d}', prevL: 'Previous', nextL: 'Next',
    formF: 'Type', forms: { tws: 'True wireless (TWS)', 'in-ear': 'Wired earphones', full: 'On-ear & over-ear', neckband: 'Neckband', open: 'Open-ear / clip' },
    connF: 'Connection', glassF: 'Display glass', ntY: 'Nano-texture', ntN: 'Standard', cellY: 'Wi-Fi + Cellular', conns: { wireless: 'Wireless', wired: 'Wired' },
    plugF: 'Connector', plugs: { 'usb-c': 'USB-C', lightning: 'Lightning', '3.5': '3.5 mm' },
    gamingF: 'Gaming', resF: 'Resolution',
    atypeF: 'Type', powerF: 'Power', volF: 'Capacity', loadF: 'Load', btuF: 'Cooling power', setsF: 'Place settings', setsU: 'place settings',
    spkF: 'Type', spks: { portable: 'Portable', party: 'Party', smart: 'Smart (Wi-Fi)', home: 'Home' },
    waters: { splash: 'Splash resistant', dip: 'Survives a dunk' },
    heroTag: 'Just launched', heroA: 'Compare and find', heroB: 'the best price',
    heroSub: 'Every price in one place. Compare and choose yours.',
    heroCta: 'Where you save most', heroCta2: 'Browse the catalogue',
    tbNote: 'Prices in dram · demo data', best: 'best',
    footNote: 'Demo project. Prices are indicative and are not a live shop feed.',
    emptyT: 'No results', seeAll: 'See all results', filtersShow: 'All filters', filtersHide: 'Hide filters', handSeen: 'not checked', handTip: 'Recorded by hand and not verified on the shop’s site today', stockUnknown: 'stock not known', seenTip: 'The day this price was last read from the shop', seenOn: 'checked {d}', allOffersN: 'All {N}', searchShort: 'Search products', catAll: 'All', applyF: 'Apply', clearF: 'Clear', catsMore: 'More sections', catsFewer: 'Fewer', panelF: 'Screen type', yearF: 'Year', osF: 'Operating system', cats: { phone: 'Phones', tablet: 'Tablets', watch: 'Smartwatches', earbuds: 'Earbuds', headphones: 'Headphones', speaker: 'Speakers', console: 'Consoles', laptop: 'Laptops', desktop: 'Desktops', appliance: 'Home appliances', ereader: 'E-readers', monitor: 'Monitors', component: 'Components', tv: 'TVs', drone: 'Drones & filming', network: 'Internet & networking', streamer: 'Streaming players', smartglasses: 'Smart glasses', vacuum: 'Vacuum cleaners', coffee: 'Coffee equipment', haircare: 'Hair care', grooming: 'Personal care', largeappliance: 'Large appliances', kitchen: 'Kitchen', projector: 'Projectors', purifier: 'Air purifiers', climate: 'Climate', graphicstablet: 'Graphics tablets', accessory: 'Apple accessories', camera: 'Cameras', powerbank: 'Power banks', game: 'Video games' }, emptyS: 'Try changing the filters.',
    shops: 'shops', offersTitle: 'Prices in Armenian shops', bestPrice: 'Best price', bestShort: 'Best', checkPrices: 'Check prices', cwTitle: 'Compare with', cwNewer: 'Newer model', cwOlder: 'Previous model', cwStronger: 'More powerful', cwAlt: 'Alternative', nfT: 'Product not found', nfS: 'The link is old or wrong. Try the search, or look at these instead.', nfCats: 'Sections', cmpPrice: 'Price', cwCheaper: 'Cheaper', cwStepup: 'Step up', cwBigger: 'Bigger screen', cwSmaller: 'Smaller screen',  pgPrev: 'Previous page', pgNext: 'Next page', 
    goShop: 'Go to shop', noOffers: 'No online offers found', estimated: 'Estimated price', notSold: 'Not available',
    checkColorHint: 'The shop publishes no page for this colour: the link goes to the same model', updated: 'Updated', priceSrc: 'Prices taken from the shops’ own sites', disclaim: 'We only show the shops’ own pages: not a seller, and no responsibility taken', from: 'from ',
    sorts: { drop: 'Biggest drop', brand: 'Brand (A–Z)', battery: 'Battery', screen: 'Screen size', savings: 'Biggest saving', shops: 'Most offers', ram: 'RAM', storage: 'Storage' },
    variantUnknown: 'variant not stated', pickCapacity: 'Pick a capacity to see the saving', inStock: 'In stock', outOfStock: 'Out of stock', allOffers: 'All offers', shopLbl: 'Shop', histT: 'Price history', trackSince: 'Tracking since', noHist: 'Only one reading so far. The chart appears after a few days', savingsT: 'Where you save most', models: 'models', offersLbl: 'offers', country: 'Armenia', saveUpTo: 'Save up to', diffs: 'differences', same: 'identical', pickVariant: 'Pick a variant', preorder: 'Pre-order', soonT: 'Coming soon'
  }
};

/* ================= state ================= */
// Saved settings - language, theme, filters, the compare list. The key carried the project's
// working name until the site became Better.am; a returning visitor's settings are still under the
// old one, so it is READ when the new key is empty and never written again. Renaming it without
// that would have reset everyone's language and emptied their compare list on the next visit.
const LS = 'better.v2';
const D = { lang: 'hy', theme: 'auto', cat: '', q: '', scrmin: 0, touch: 0, brands: [], forms: [], shops: [], pmin: 0, pmax: 0, bounds: null, ram: 0, stor: 0, weight: 0, scrs: [], batt: 0, hz: 0, cam: 0, life: 0, cpus: [], gpus: [], waters: [], hforms: [], hconns: [], hplugs: [], spks: [], reses: [], atypes: [], apower: 0, avol: 0, aload: 0, abtu: 0, asets: 0, g5: false, nfc: false, chg: 0, wless: false, sd: false, gstyles: [], glenses: [], kinds: [], anc: 0, gaming: false, sort: 'popular', page: 1, cmp: [] };
let st = { ...D };
try { Object.assign(st, JSON.parse(localStorage.getItem(LS) || localStorage.getItem('mycatalog.v2') || '{}')); } catch (e) { }
// The language a page's URL implies (/p/x/ is Armenian, /en/ is English) is that page's language,
// not the visitor's choice: saving it flipped an English reader to Armenian after one static link
// (UI review 28 Nov). Only the language switch changes the saved preference.
let PREF_LANG = null; try { const sv = JSON.parse(localStorage.getItem(LS) || 'null'); if (sv && sv.lang) PREF_LANG = sv.lang; } catch (e) { }
// Saved state is user-editable and outlives releases: a language we dropped, a sort that no longer
// exists, or an array that came back as a string would all render as a broken page.
for (const k of ['forms', 'brands', 'cmp', 'cpus', 'gpus', 'shops', 'hforms', 'hconns', 'hplugs', 'spks', 'reses', 'atypes', 'gstyles', 'glenses', 'kinds']) if (!Array.isArray(st[k])) st[k] = [];
if (!Array.isArray(st.bounds) || st.bounds.length !== 2) st.bounds = null;
if (!st.cmpConfigs || typeof st.cmpConfigs !== 'object' || Array.isArray(st.cmpConfigs)) st.cmpConfigs = {};
// ?lang=ru from the Russian/English static pages opens the app in that language
// A first visit to the Armenian home page from a Russian-language browser opens in Russian: 58% of
// visitors' browsers are Russian (GoatCounter, Nov 2026). A saved choice or ?lang= always wins.
{ let saved = null; try { saved = localStorage.getItem(LS) || localStorage.getItem('mycatalog.v2'); } catch (e) { }
  if (!saved && /^\/?$/.test(location.pathname || '') && !/[?&]lang=/.test(location.search) &&
      /^ru\b/i.test((navigator.languages && navigator.languages[0]) || navigator.language || '')) st.lang = 'ru'; }
{ const q = new URLSearchParams(location.search).get('lang'); if (q) st.lang = q; }
{ const home=(location.pathname||'').match(/^\/(en|ru)\/?$/);if(home)st.lang=home[1]; }
// Direct canonical product links hydrate the same interactive view as catalogue clicks.
{ const direct = (location.pathname || '').match(/^\/(?:(en|ru)\/)?p\/([^/]+)\/?$/);
  if (direct) { st.lang = direct[1] || 'hy';
    // a link's choices may sit in the query (/p/<id>/?storage=512, sent by the Messenger bot): render() reads them from the hash
    if (!location.hash) history.replaceState(null, '', location.pathname + location.search + '#/p/' + direct[2] + location.search);
  }
}
if (!['hy', 'ru', 'en'].includes(st.lang)) st.lang = D.lang;
if (![0, 1, 2].includes(st.anc)) st.anc = st.anc === true ? 1 : 0;   // a saved on/off from the old checkbox
if (!['auto', 'light', 'dark'].includes(st.theme)) st.theme = D.theme;
if (typeof st.q !== 'string') st.q = '';
if (typeof st.fopen !== 'boolean') st.fopen = false;
// The numeric filters are the same kind of hazard: st.ram = "abc" passes every guard above,
// matches() then compares a number against a string and the catalogue renders empty with no
// visible cause. A junk st.scr is worse - it is truthy, so the screen block runs and hides
// every product that has no display at all.
for (const k of Object.keys(D).filter(k => typeof D[k] === 'number' && !['anc', 'touch', 'page'].includes(k))) {
  const v = Number(st[k]);
  st[k] = Number.isFinite(v) && v >= 0 ? v : D[k];
}
if (![0, 1, 2].includes(st.touch)) st.touch = D.touch;
st.page = Number.isFinite(+st.page) && +st.page >= 1 ? Math.floor(+st.page) : 1;
// Stored range keys include their inch boundaries and stay stable across data updates.
st.scrs = Array.isArray(st.scrs) ? st.scrs.filter(v => typeof v === 'string' && /^\d+(?:\.\d+)?~(?:\d+(?:\.\d+)?)?$/.test(v)) : [];
st.waters = Array.isArray(st.waters) ? st.waters.filter(v => ['splash', 'dip'].includes(v)) : [];
// Another open tab that changes theme or language must not be overwritten by this tab's older copy.
window.addEventListener('storage', e => { if (e.key !== LS || !e.newValue) return; try { const n = JSON.parse(e.newValue); if (n.theme && n.theme !== st.theme) { st.theme = n.theme; if (st.theme === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.dataset.theme = st.theme; } if (n.lang) PREF_LANG = n.lang; } catch (er) { } });
const save = () => { try { localStorage.setItem(LS, JSON.stringify({ ...st, lang: PREF_LANG || '' })   /* only a language the visitor chose (audit 2 Dec) */); } catch (e) { } };

// The price filter compares against each phone's CHEAPEST offer, so the slider bounds have to be
// built from those same numbers. Using the priciest variant here left the top of the range inert.
const _cheapest = p => {
  const real = (typeof PRICES !== 'undefined' && PRICES.offers && PRICES.offers[p.id]) || [];
  return real.length ? Math.min(...real.map(o => o.price)) : p.priceAmd;
};
// The slider spans the section being browsed, not the whole catalogue: phones on a scale that
// runs to a 5-million TV left the whole phone range in the first few pixels.
let PMIN = 0, PMAX = 0;
function priceBounds(cat) {
  // One missing or malformed price would make PMIN/PMAX NaN, and every comparison against NaN is
  // false, so the catalogue would silently render empty with no clue why.
  // A RAM, storage or shop filter can select a dearer offer than the model's
  // cheapest one. The default slider must include every purchasable offer.
  const ps = DATA.filter(p => !cat || (p.category || 'phone') === cat)
    .flatMap(p => hasReal(p) ? offersFor(p).map(o => o.price) : [_cheapest(p)])
    .filter(Number.isFinite);
  return {min:ps.length?Math.floor(Math.min(...ps)/5000)*5000:0,max:ps.length?Math.ceil(Math.max(...ps)/5000)*5000:0};
}
const catalogueReady = () => !window.betterCatalogueState || window.betterCatalogueState.ready;
function setBounds() {
  if(!catalogueReady())return;
  const bounds=priceBounds(st.cat);PMIN=bounds.min;PMAX=bounds.max;
  // The saved range was chosen against older bounds (another section, or yesterday's prices).
  // A stale range silently hides products outside it, so reset it whenever the bounds move.
  if (!Number.isFinite(st.pmin) || !Number.isFinite(st.pmax) || st.bounds?.[0] !== PMIN || st.bounds?.[1] !== PMAX) {
    st.pmin = PMIN; st.pmax = PMAX;
  }
  st.bounds = [PMIN, PMAX];
}
st.cmp = st.cmp.filter(id => DATA.some(p => p.id === id)).slice(0, MAXCMP);

const BRANDS = [...new Set(DATA.map(p => p.brand))].sort();
const BRAND_SPELLINGS = new Map(BRANDS.map(brand => [brand.toLowerCase(), brand]));
st.brands = [...new Set(st.brands.filter(brand => typeof brand === 'string').map(brand => BRAND_SPELLINGS.get(brand.trim().toLowerCase())).filter(Boolean))];
if (st.cat && !DATA.some(p => (p.category || 'phone') === st.cat)) st.cat = '';
const BY_ID = new Map(DATA.map(p => [p.id, p]));
const byId = id => BY_ID.get(id);

/* ================= format ================= */
const t = k => (STR[st.lang] && STR[st.lang][k]) || STR.hy[k] || k;
const u = k => U[st.lang][k];
const x = k => X[st.lang][k];
// "11 магазина" is wrong and "1 shops" is wrong. Armenian keeps the singular after any
// numeral, so it needs no table and falls through to the plain label.
const PL = {
  ru: { shops: ['магазин', 'магазина', 'магазинов'],
        models: ['модель', 'модели', 'моделей'],
        offersLbl: ['предложение', 'предложения', 'предложений'] },
  en: { shops: ['shop', 'shops'], models: ['model', 'models'], offersLbl: ['offer', 'offers'] }
};
const plw = (n, k) => {
  const f = (PL[st.lang] || {})[k];
  if (!f) return x(k);
  if (f.length === 2) return f[n === 1 ? 0 : 1];
  const a = n % 10, b = n % 100;
  return f[a === 1 && b !== 11 ? 0 : a > 1 && a < 5 && (b < 12 || b > 14) ? 1 : 2];
};
const nx = (n, k) => n + ' ' + plw(n, k);
// The search hint is cut off on a phone, so phones get the short one.
const PHONE = matchMedia('(max-width:640px)');
const hint = () => (PHONE.matches && x('searchShort')) || t('nav.search_placeholder');
PHONE.addEventListener('change', () => { const q = document.getElementById('q'); if (q) q.placeholder = hint(); });
// Apple and Samsung phone names already say the brand - "iPhone 17 Pro", not "Apple iPhone 17 Pro".
// The brand is still searchable; see the query test below, which adds p.brand back in.
const BARE_BRAND = new Set(['apple', 'samsung']);
// A tag after the name: the launch year for phones, tablets, watches and headphones - which
// generation this is, at a glance - and the screen for TVs and monitors, where the diagonal is the
// first thing anyone asks. Drawn, never written into the name, so search and sharing stay clean.
const YEAR_TAG = new Set(['phone', 'tablet', 'watch', 'headphones', 'laptop']), SIZE_TAG = new Set(['tv', 'monitor']);
function nameTag(p, scr) {
  if (YEAR_TAG.has(p.category)) {
    const y = p.year || +(String(p.released || '').match(/^(\d{4})/) || [])[1];
    // this year's model reads green (owner, 2026-09-24)
    return y ? ` <span class="ny num${y >= new Date().getFullYear() ? ' cur' : ''}" data-nosnippet aria-hidden="true">${y}</span>` : '';
  }
  if (SIZE_TAG.has(p.category)) {
    const ss = [...new Set((p.variants || []).map(v => v.size).filter(v => v != null))].sort((a, b) => a - b);
    const v = scr != null && ss.includes(scr) ? inch(scr)
      : ss.length > 1 ? ss[0] + '–' + inch(ss[ss.length - 1]) : ss.length ? inch(ss[0]) : p.display?.size ? inch(p.display.size) : '';
    return v ? `<span class="ny sz num">${v}</span>` : '';
  }
  return '';
}
// Every name shows its brand except smartphones (owner, 2026-12-03: "Samsung" was missing on a vacuum),
// and reads brand, product type, then code: "VCC5251V3R Vacuum Cleaner" -> "Samsung Vacuum Cleaner VCC5251V3R".
const TYPE_LAST = /^(\S*\d\S*)\s+((?:Cordless |Robot |Canister |Wet and Dry |Smart |Stick |Handheld |Pocket )?(?:Vacuum Cleaner|Vacuum|Coffee Maker|Coffee Machine|Air Fryer|Garment Steamer|Hair ?[Dd]ryer|Earphones|Air Purifier|Hair Straightener|Straightener|Kettle|Blender|Toaster|Steam Iron|Iron|Microwave|Mixer|Juicer|Trimmer|Shaver|Epilator))$/;
const typeFirst = n => { const m = TYPE_LAST.exec(n); return m ? [m[2], m[1]] : [n, '']; };
const nameParts = p => {
  const [body, code] = typeFirst(p.name);
  const bare = p.category === 'phone' && BARE_BRAND.has(p.brand.toLowerCase());
  return [bare || body.toLowerCase().startsWith(p.brand.toLowerCase()) ? body : p.brand + ' ' + body, code];
};
const fullName = p => nameParts(p).filter(Boolean).join(' ');
// A card has two short lines: a long name drops its code there, the product page and search keep it.
const cardName = p => {
  const [b, c] = nameParts(p), full = fullName(p);
  if (full.length <= 28) return full;
  return c ? b : full.replace(/\s*\([A-Z0-9][A-Z0-9\/\-]{5,}\)$/, '');
};
// The card keeps the dropped code in a span that only phone-width cards hide (desktop cards have room).
const cardNameHTML = p => { const full = fullName(p), short = cardName(p);
  return short === full ? esc(full) : esc(short) + `<span class="pcode">${esc(full.slice(short.length))}</span>`; };
const money = n => Math.round(n).toLocaleString('en-US').replace(/,/g, ' ');
const amd = n => `${money(n)}<span class="d"> ֏</span>`;
const relDate = s => s ? s.slice(5) + '.' + s.slice(0, 4) : '—';
// Six months from release, computed, not a date literal that quietly ages into "everything is new".
const isNew = p => {
  const m = /^(\d{4})-(\d{2})/.exec(p.released || '');
  if (!m) return false;
  const now = new Date();
  const age = (now.getFullYear() - +m[1]) * 12 + (now.getMonth() + 1 - +m[2]);
  return age >= 0 && age <= 6;
};
// A variant is "how much storage" for a phone or tablet and "which case size" for a watch.
// Both ride in variant.storage; the item's variantUnit decides how it is printed.
const inch = v => v + '″';
const storageLabel = p => p.variantUnit === 'mm' ? 'f.case_size' : p.variantUnit === 'vram' ? 'f.vram' : 'f.storage';
const gb = (v, unit) => unit === 'mm' ? v + ' ' + u('mm')
  : v > 0 && v < 1 ? +(v * 1024).toFixed(3) + ' ' + u('mb')
  : v >= 1024 ? (v / 1024) + ' TB' : v + ' ' + u('gb');

/* real shop offers scraped by scrape.mjs; empty when prices.json has not been generated */
const P = (typeof PRICES !== 'undefined' && PRICES) || { shops: {}, offers: {} };
const pricedOffers = new WeakMap();
const offersFor = p => {
  const list = P.offers && P.offers[p.id];
  if (!list) return [];
  if (!pricedOffers.has(list)) pricedOffers.set(list,
    list.filter(o => o.inStock !== false && Number.isFinite(+o.price) && +o.price > 0)
      .sort((a, b) => +a.price - +b.price));
  return pricedOffers.get(list); // sort once, including offers appended by reviewed imports
};
const hasReal = p => offersFor(p).length > 0;
setBounds();
const bestOf = p => hasReal(p) ? offersFor(p)[0].price : p.priceAmd;
// Viva's /en/ product pages do not open (owner, 28 Nov); its plain address does.
const safeHref = u => /^https?:\/\//i.test(String(u)) ? String(u).replace(/^(https:\/\/shop\.viva\.am)\/en\/product\//, '$1/product/') : '#';
const shopName = k => (P.shops && P.shops[k] && P.shops[k].name) || k;
// Partner shops with no website (owner 4 Dec): the button opens their WhatsApp with the question
// already typed in the visitor's language; Instagram-only shops open the profile (it can't pre-fill).
const ASK_SHOP = {
  hy: ['Հարցնել առկայությունը', 'Բարև Ձեզ։ Ինձ հետաքրքրում է Better.am-ում գտածս այս ապրանքը՝ {item}, {price} ֏\n{link}\nԱրդյո՞ք առկա է։'],
  ru: ['Узнать наличие', 'Здравствуйте! Меня интересует этот товар с Better.am: {item}, {price} ֏\n{link}\nЕсть ли он в наличии?'],
  en: ['Ask availability', "Hello! I'm interested in this product I found on Better.am: {item}, {price} ֏\n{link}\nI'm checking the availability."],
};
function askHref(o, p) {
  const s = (P.shops && P.shops[o.shop]) || {}, wa = String(s.whatsapp || '').replace(/\D/g, '');
  if (!wa) return s.instagram ? 'https://www.instagram.com/' + encodeURIComponent(String(s.instagram).replace(/^@/, '')) + '/' : null;
  const item = p ? [fullName(p), o.storage && gb(o.storage), o.ram && gb(o.ram), o.color].filter(Boolean).join(' ') : o.title || '';
  const link = location.origin + (st.lang === 'hy' ? '/' : '/' + st.lang + '/') + (p ? 'p/' + p.id + '/' : '');
  return 'https://wa.me/' + wa + '?text=' + encodeURIComponent((ASK_SHOP[st.lang] || ASK_SHOP.en)[1].replace('{item}', item).replace('{price}', money(o.price)).replace('{link}', link));
}
// Where an offer's button goes and what it says: the shop's page, else the partner's chat, else nothing.
function offerLink(o, p) {
  if (/^https?:\/\//i.test(String(o.url || ''))) return { href: safeHref(o.url), lbl: x('goShop') };
  const h = askHref(o, p);
  return h ? { href: h, lbl: (ASK_SHOP[st.lang] || ASK_SHOP.en)[0] } : null;
}
// one phone can have many offers per shop (storage x colour), so never count rows as shops
const shopCount = list => new Set(list.map(o => o.shop)).size;
const shopSite = k => (P.shops && P.shops[k] && P.shops[k].site) || '#';
const realFor = (p, storage) => { const o = offersFor(p).find(o => o.storage === storage); return o ? o.price : null; };
// A missing RAM value is inferred only when this capacity/screen has one known RAM build.
// It must never borrow the cheapest 8 GB offer for a selected 16 GB configuration.
const offerConfigCache = new WeakMap();
function offerConfig(p, o) {
  let cache = offerConfigCache.get(p);
  if (!cache || cache.variants !== p.variants || cache.cpu !== p.chipset?.name) {
    cache = { variants: p.variants, cpu: p.chipset?.name, offers: new WeakMap() };
    offerConfigCache.set(p, cache);
  }
  const prior = cache.offers.get(o);
  if (prior && prior.ram === o.ram && prior.storage === o.storage && prior.size === o.size && prior.cpu === o.cpu) return prior.config;
  const variants = (p.variants || []).filter(v =>
    (o.storage == null || v.storage === o.storage) &&
    (o.size == null || v.size == null || v.size === o.size));
  const one = key => { const values = [...new Set(variants.map(v => v[key]).filter(v => v != null))];
    return values.length === 1 ? values[0] : null; };
  const fixedCPU = p.category === 'laptop' && !/\//.test(p.chipset?.name || '') ? p.chipset?.name : null;
  const config = { ...o, ram: o.ram ?? one('ram'), storage: o.storage ?? one('storage'), size: o.size ?? one('size'), cpu: o.cpu ?? one('cpu') ?? fixedCPU ?? null };
  cache.offers.set(o, { ram: o.ram, storage: o.storage, size: o.size, cpu: o.cpu, config });
  return config;
}
function configPool(p) {
  const hasRAM = (p.variants || []).some(v => v.ram != null);
  const real = offersFor(p).map(o => offerConfig(p, o)).filter(o => o.storage != null && (!hasRAM || o.ram != null));
  const pool = p.variantUnit === 'mm' || !real.length ? (p.variants || []) : real;
  const seen = new Set();
  return pool.filter(v => { const k = [v.cpu ?? '', v.ram ?? '', v.storage ?? '', v.size ?? '', v.band ?? ''].join('|');
    return seen.has(k) ? false : (seen.add(k), true); });
}
function chooseConfig(p, current, axis, value) {
  if (value == null) return {...current, [axis]: value}; // Clearing SIM relaxes the current selection.
  const presentationAxis = ['color', 'band', 'cell', 'esim'].includes(axis);
  // Switching SIM, colour, band or cellular must not move the other choices when the current
  // pick exists that way too; an offer with no colour listed counts as a match (owner bug 11-21).
  if (presentationAxis && selectionOffers(p, { ...current, [axis]: value }).length) return { ...current, [axis]: value };
  const hasRAM = (p.variants || []).some(v => v.ram != null);
  const real = (presentationAxis ? selectionOffers(p, {[axis]: value}) : offersFor(p))
    .map(o => offerConfig(p, o)).filter(o => presentationAxis || (o.storage != null && (!hasRAM || o.ram != null)));
  // Keep colour and connectivity siblings: configPool intentionally deduplicates them for dropdown values.
  const pool = real.length ? real.filter(v => presentationAxis || v[axis] === value)
    : configPool(p).filter(v => v[axis] === value);
  const preference = ['size', 'cpu', 'cell', 'esim', 'color', 'band', 'ram', 'storage'];
  const next = pool.slice().sort((a,b) => {
    for (const k of preference) {
      if (k === axis || current[k] == null) continue;
      const difference = Number(b[k] === current[k]) - Number(a[k] === current[k]);
      if (difference) return difference;
    }
    return (a.price || a.priceAmd || 0) - (b.price || b.priceAmd || 0)
      || (a.storage || 0) - (b.storage || 0) || (a.ram || 0) - (b.ram || 0);
  })[0];
  const chosen = next ? { ...current, ...Object.fromEntries(['cpu', 'ram', 'storage', 'size'].map(k => [k, next[k] ?? null])),
    band: next.band ?? current.band, color: next.color ?? current.color,
    cell: next.cell ?? null, nt: next.nt ?? null, esim: simPicker(p) ? next.esim ?? null : null, configSpecs: next.configSpecs || null, [axis]: value }
    : { ...current, [axis]: value };
  if (chosen.color && !selectionOffers(p, chosen).length) {
    const available = selectionOffers(p, { ...chosen, color: null });
    const match = available.find(o => o.color && (p.colors || []).includes(o.color));
    if (match) chosen.color = match.color;
  }
  return chosen;
}
function selectionOffers(p, sel) {
  const capacities = (p.variants || []).map(v => v.storage).filter(v => v != null);
  const screens = new Set((p.variants || []).map(v => v.size).filter(v => v != null));
  return offersFor(p).filter(o => {
    const c = offerConfig(p, o);
    return (sel.storage == null || c.storage === sel.storage
        || (p.variantUnit !== 'mm' && c.storage == null && sel.storage === Math.min(...capacities)))
      && (sel.ram == null || c.ram === sel.ram)
      && (sel.cpu == null || c.cpu === sel.cpu)
      && (sel.size == null || c.size === sel.size || (screens.size < 2 && c.size == null))
      && (!sel.band || !o.band || o.band === sel.band)
      && (!sel.color || !o.color || o.color === sel.color)
      && (sel.esim == null || !simPicker(p) || o.esim === sel.esim)
      && (sel.cell == null || o.cell === sel.cell)
      && (sel.nt == null || !!o.nt === sel.nt);
  });
}
const catalogOffers = (p, s = st) => offersFor(p).filter(o => {
  if (s.shops?.length && !s.shops.includes(o.shop)) return false;
  if (s.panels?.length && !s.panels.includes(panelOf(p, o))) return false;
  if (!s.ram && !s.stor) return true;
  const c = offerConfig(p, o);
  return (!s.ram || c.ram >= s.ram) && (!s.stor || c.storage >= s.stor);
});
const catalogVariants = (p, s = st) => (p.variants || []).filter(v => (!s.ram || v.ram >= s.ram) && (!s.stor || v.storage >= s.stor));
// Filter options must describe purchasable configurations, rather than every spec
// build listed for the model. Unknown shop configurations supply no invented value.
const filterValues = (p, key) => (hasReal(p) ? offersFor(p).map(o => offerConfig(p, o)) : p.variants || [])
  .map(v => v[key]).filter(v => Number.isFinite(v) && v > 0);
const catalogPrice = (p, s = st) => catalogOffers(p, s)[0]?.price
  ?? (!hasReal(p) ? catalogVariants(p, s)[0]?.priceAmd ?? p.priceAmd : null);
// The SIM axis exists only where the page shows a SIM picker: the phone takes both builds and
// shops sell both. Elsewhere a SIM label on some offers must not filter the others away.
function simPicker(p) {
  const sim = ((p.connectivity || {}).sim || '').toLowerCase(), all = offersFor(p);
  return /nano/.test(sim) && /esim/.test(sim) && all.some(o => o.esim === true) && all.some(o => o.esim === false);
}
// Data uses a few tier synonyms; show them through the four translated tiers, or not at all.
const TIER_ALIAS = { midrange: 'mid', premium: 'flagship', upper: 'upper-mid' };
const tierLabel = p => (X[st.lang] || X.en).tier[TIER_ALIAS[p.tier] || p.tier] || '';
function initialConfig(p, slug) {
  // A new product visit starts at its real lowest price, independently of listing
  // filters. For equal prices prefer the smaller purchasable memory combination.
  // slug: the colour the card showed when it was clicked - the page opens on it, at that
  // colour's lowest price, when a shop sells it (or no shop names colours at all).
  const all0=offersFor(p),pick=slug?all0.filter(o=>o.color&&slugOf(o.color)===slug):[];
  const want=slug&&(pick.length||!all0.some(o=>o.color))?(p.colors||[]).find(c=>slugOf(c)===slug):null;
  const all=pick.length?pick:all0,minimum=all[0]?.price;
  const smaller=(a,b)=>['storage','ram'].reduce((n,k)=>n||((a[k]??Number.MAX_SAFE_INTEGER)-(b[k]??Number.MAX_SAFE_INTEGER)),0);
  const o=all.filter(o=>+o.price===+minimum).slice().sort((a,b)=>smaller(offerConfig(p,a),offerConfig(p,b)))[0];
  const v = o ? offerConfig(p, o) : (p.variants||[]).slice().sort(smaller)[0] || {};
  const capacities=(p.variants||[]).map(v=>v.storage).filter(v=>v!=null);
  return { id: p.id, color: want || o?.color || p.colors?.[0] || null, ram: v.ram ?? null,
    storage: v.storage ?? (p.variantUnit!=='mm'&&capacities.length?Math.min(...capacities):null), size: v.size ?? null,
    band: v.band ?? null, cpu: v.cpu ?? null, configSpecs: v.configSpecs || null, esim: simPicker(p) && typeof o?.esim === 'boolean' ? o.esim : null,
    cell: typeof o?.cell === 'boolean' ? o.cell : null, nt: typeof o?.nt === 'boolean' ? o.nt : null };
}
function selectedProduct(p, sel) {
  const changedCPU = sel.cpu && sel.cpu !== p.chipset?.name;
  const changedScreen = sel.size != null && p.display?.size != null && Math.abs(sel.size - p.display.size) >= 1;
  const facts = sel.configSpecs || {};
  const size = facts.display?.size ?? (changedScreen ? sel.size : p.display?.size ?? sel.size);
  return { ...p, variants: [{ ...sel }],
    graphics: facts.graphics || (changedCPU ? undefined : p.graphics),
    chipset: { ...(changedCPU ? {} : p.chipset), ...facts.chipset, ...(sel.cpu ? { name: sel.cpu } : {}) },
    display: { ...(changedScreen || changedCPU ? {} : p.display), ...facts.display, ...(size != null ? { size } : {}) },
    body: { ...(changedScreen || changedCPU ? {} : p.body), ...facts.body },
    battery: { ...(changedScreen || changedCPU ? {} : p.battery), ...facts.battery },
    connectivity: { ...p.connectivity, ...facts.connectivity }, os: facts.os || p.os };
}
// A configuration the maker sells is not automatically a configuration Armenia sells. The
// catalogue lists what the manufacturer offers; the offers say what is actually on a shelf here.
// Anything with no offer behind it is shown struck through and grey rather than hidden, so the
// reader can see the choice exists and that nobody stocks it. Colours are compared through tr()'s
// own canonical form, since one shop writes "Jet Black" where another writes "Jetblack".
const soldKey = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const sold = (p, field, value) => {
  const list = offersFor(p);
  if (!list.length) return true;                      // nothing known - do not cross out the world
  if (field === 'color') {
    const want = soldKey(value);
    // A shop writes the last word of a finish: "Gray" for Space Gray, "Blue" for Sky Blue.
    // An offer that names no colour stands in for every colour on the page (visibleOffers), so it
    // keeps every swatch live; crossing them out claimed "sold out" when the shop just didn't say.
    // ...unless the product has that last word as a finish of its own: Beats Solo 3 sells Gold AND
    // Rose Gold, so a "Gold" offer is the Gold one and must not keep Rose Gold live (owner audit 11-22).
    const own = new Set((p.colors || []).map(soldKey));
    // owner 28 Nov: once any shop names its colour, an unnamed offer no longer keeps every swatch live
    const named = list.some(o => o.color);
    return list.some(o => { const k = o.color && soldKey(o.color);
      return (!k && !named) || (k && (k === want || (k.length >= 4 && want.endsWith(k) && !own.has(k)))); });
  }
  // A watch's variants are case sizes in mm, but an offer's `storage` is gigabytes, and comparing
  // them crossed out both of the Apple Watch's sizes because no shop "stocks 42 GB". Nothing to
  // compare, so nothing is claimed.
  // Every answer below has to match visibleOffers exactly. They are two readings of one question -
  // "does picking this leave anything on the page" - and when they disagreed the button contradicted
  // the page behind it: 256 GB was crossed out on a MacBook Air M4 and clicking it showed pixel at
  // 469 000, because that offer states no capacity and visibleOffers lets such an offer stand in for
  // the smallest tier while this did not.
  if (field === 'storage') {
    if (p.variantUnit === 'mm') return true;          // a watch's variants are mm, an offer's are GB
    if (list.some(o => o.storage === value)) return true;
    const caps = (p.variants || []).map(v => v.storage).filter(v => v != null);
    return caps.length > 0 && value === Math.min(...caps) && list.some(o => o.storage == null);
  }
  // Strict where the product really is sold in more than one screen, soft otherwise - the same
  // split visibleOffers makes, for the same reason.
  if (field === 'size') {
    const screens = new Set((p.variants || []).map(v => v.size).filter(v => v != null));
    return screens.size > 1 ? list.some(o => o.size === value)
                            : list.some(o => o.size == null || o.size === value);
  }
  if (field === 'band') return list.some(o => !o.band || o.band === value);
  // RAM is rarely printed by a shop, so an offer that never states it shows under every choice.
  return list.some(o => o.ram == null || o.ram === value);
};
// Read through a function, not captured once: on the served build HISTORY starts empty and is
// filled by loadLazy() the first time a product page is opened, and a value copied out at
// startup would stay empty for the life of the tab.
const HIST = () => (typeof HISTORY !== 'undefined' && HISTORY.points) || {};
const dmy = d => d ? d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(0, 4) : '';
// Plot only days we actually recorded. One point is not a trend, so it says so instead.
// The price history, for the configuration the reader has picked. It used to draw one band from
// the cheapest offer of any size to the dearest, so the iPhone 17 band ran from a 256 GB to a
// 512 GB price and jumped whenever a shop listed a bigger model, and picking 512 GB changed the
// price above the chart but not the chart. Each day now keeps its cheapest price per size (t);
// the days recorded before that only knew the cheapest of anything, which for the smallest size
// is the same number, so that size keeps its full history and the others start from the change.
let HCUR = null;
function histSeries(p, stor, scr, ram = null, cpu = null) {
  // Old history records storage/screen, not RAM/CPU. An ambiguous build must
  // not display another configuration's cheaper historical price.
  const builds = configPool(p).filter(v => (stor == null || v.storage === stor) && (scr == null || v.size === scr));
  if ((ram != null && new Set(builds.map(v => v.ram)).size > 1) ||
      (cpu != null && new Set(builds.map(v => v.cpu)).size > 1)) return [];
  const known = [...(p.variants || []), ...configPool(p)];
  const sizes = [...new Set(known.map(v => v.storage).filter(v => v != null))];
  const base = stor != null ? String(stor) : 'base';
  const smallest = stor == null || sizes.length < 2 || stor === Math.min(...sizes);
  // A product in several screens records "256@13" per screen. Days recorded before that carry one
  // price per storage for all screens together - in practice the smallest screen's - so they
  // stand in for the smallest screen only.
  const screens = [...new Set(known.map(v => v.size).filter(v => v != null))];
  const multi = screens.length > 1;
  const key = multi && scr != null ? base + '@' + scr : base;
  const smallScr = !multi || scr == null || scr === Math.min(...screens);
  const bySize = t => Object.keys(t).some(k => k.includes('@'));
  // A fixed hardware build has one model-level price, even when some shops
  // omit its capacity. Recover that coverage only if the historical tier keys
  // cannot refer to another capacity or screen. Never rewrite recorded history.
  const fixed = stor != null && sizes.length === 1 && sizes[0] === stor && !multi
    && ['ram', 'cpu'].every(k => new Set(known.map(v => v[k]).filter(v => v != null)).size <= 1);
  const caseKeys = p.category === 'watch' && p.variantUnit !== 'mm'
    ? new Set(['38','40','41','42','43','44','45','46','47','49']) : new Set();
  const fullCoverage = pt => fixed && pt.lo != null && Object.keys(pt.t || {}).every(k =>
    k === base || k === 'base' || caseKeys.has(k));
  return (HIST()[p.id] || []).map(pt => ({ d: pt.d, t: Date.parse(pt.d + 'T12:00:00Z'), s: pt.shops,
    v: fullCoverage(pt) ? pt.lo : pt.t && pt.t[key] != null ? pt.t[key]
      : pt.t && multi && !bySize(pt.t) && smallScr && pt.t[base] != null ? pt.t[base]
      : (!pt.t && smallest && smallScr ? pt.lo : null) })).filter(pt => pt.v != null);
}
let HPID = null;
function historyHTML(p) {
  if (HPID !== p.id) { HPID = p.id; HRANGE = 0; }   // a range picked on one product must not cut another's chart
  if (!(HIST()[p.id] || []).length) { HCUR = null; return ''; }
  const stor = SEL.id === p.id ? SEL.storage : null, scr = SEL.id === p.id ? SEL.size : null;
  const multiScr = new Set((p.variants || []).map(v => v.size).filter(v => v != null)).size > 1;
  const cfg = [multiScr && scr != null ? inch(scr) : '', stor != null ? gb(stor, p.variantUnit) : ''].filter(Boolean).join(' · ') || fullName(p);
  const S = histSeries(p, stor, scr, SEL.id === p.id ? SEL.ram : null, SEL.id === p.id ? SEL.cpu : null);
  HCUR = S.length > 1 ? { S, cfg } : null;
  const head = `<h2 class="sh">${esc(x('histT'))}</h2>`;
  if (!S.length) return head + `<p class="note">${esc(x('histNone').replace('{c}', cfg))}</p>`;
  if (S.length < 2) return head + `<p class="note">${esc(x('noHist'))} · ${esc(x('trackSince'))} ${esc(dmy(S[0].d))}</p>`;
  const now = S[S.length - 1], low = S.reduce((a, b) => b.v < a.v ? b : a);
  const pct = (now.v - low.v) / low.v * 100;
  const pill = now.v <= low.v
    ? `<span class="hp good">${esc(x('histLow').replace('{d}', dmy(S[0].d).slice(0, 5)))}</span>`
    : `<span class="hp warn">${esc(x('histAbove').replace('{p}', pct < 10 ? pct.toFixed(1) : Math.round(pct)).replace('{d}', dmy(low.d).slice(0, 5)))}</span>`;
  return head + `<div class="hist">
      <div class="hist-top"><b class="num">${amd(now.v)}</b>${pill}${S[S.length - 1].t - S[0].t > 864e5 * 35 ? `<span class="hrange" role="group">${[[30, ({hy:'1 ամիս',ru:'1 мес',en:'1 mo'})[st.lang]], [90, ({hy:'3 ամիս',ru:'3 мес',en:'3 mo'})[st.lang]], [0, ({hy:'Բոլորը',ru:'Всё',en:'All'})[st.lang]]].map(([d, l]) => `<button type="button" data-hrange="${d}" aria-pressed="${HRANGE === d}">${esc(l)}</button>`).join('')}</span>` : ''}</div>
      <p class="hist-sub">${esc(x('histLowLine').replace('{d}', dmy(S[0].d).slice(0, 5)).replace('{n}', money(low.v)).replace('{d2}', dmy(low.d).slice(0, 5)))}
        · ${esc(x('histWhat').replace('{c}', cfg))}</p>
      <div class="hist-c"><svg id="hsvg" role="img" tabindex="0"
        aria-label="${esc(x('histT'))}, ${esc(cfg)}: ${esc(money(S[0].v))} → ${esc(money(now.v))} ֏. ${esc(x('histKeys'))}"></svg>
        <div class="hist-tip" id="htip" hidden></div></div>
    </div>`;
}
// Drawn after the page is in place, at the width it actually has, so a dot is a circle and the
// text is the size it says - the old chart stretched one fixed drawing to fit and squashed both.
let HX = null, hIdx = -1, HRANGE = 0;   // owner 29 Nov: 1 / 3 months / all
function paintHist() {
  const svg = $('#hsvg'); HX = null;
  if (!svg || !HCUR) return;
  const S0 = HCUR.S, cut = HRANGE ? S0[S0.length - 1].t - HRANGE * 864e5 : -Infinity, S1 = S0.filter(v => v.t >= cut), S = S1.length > 1 ? S1 : S0, W = Math.max(280, svg.clientWidth), H = 210, m = { l: 62, r: 14, t: 22, b: 26 };
  const vals = S.map(v => v.v);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.18, lo * 0.02);
  lo -= pad; hi += pad;
  const raw = (hi - lo) / 3, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= raw);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const t0 = S[0].t, t1 = S[S.length - 1].t;
  const X = t => m.l + (t - t0) / ((t1 - t0) || 1) * (W - m.l - m.r);
  const Y = v => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
  let g = '';
  for (let v = lo; v <= hi + 1; v += step)
    g += `<line class="hg" x1="${m.l}" x2="${W - m.r}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>`
      + `<text class="ht" x="${m.l - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${money(v)}</text>`;
  const nT = W < 480 ? 3 : 5;
  for (let i = 0; i < nT; i++) {
    const t = t0 + (t1 - t0) * i / (nT - 1), d = new Date(t).toISOString().slice(0, 10);
    g += `<text class="ht" x="${X(t).toFixed(1)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === nT - 1 ? 'end' : 'middle'}">${dmy(d).slice(0, 5)}</text>`;
  }
  // A day with no reading is drawn dashed: a solid line across it would claim a price nobody read.
  const segs = [[S[0]]];
  for (let i = 1; i < S.length; i++) {
    if (S[i].t - S[i - 1].t > 864e5 * 1.5) { g += `<path class="hgap" d="M${X(S[i - 1].t).toFixed(1)} ${Y(S[i - 1].v).toFixed(1)} L${X(S[i].t).toFixed(1)} ${Y(S[i].v).toFixed(1)}"/>`; segs.push([]); }
    segs[segs.length - 1].push(S[i]);
  }
  const line = pts => pts.map((v, i) => (i ? 'L' : 'M') + X(v.t).toFixed(1) + ' ' + Y(v.v).toFixed(1)).join(' ');
  g = `<path class="harea" d="${line(S)} L${X(t1).toFixed(1)} ${Y(lo)} L${X(t0).toFixed(1)} ${Y(lo)} Z"/>` + g;
  for (const sg of segs) if (sg.length > 1) g += `<path class="hl" d="${line(sg)}"/>`;
  const low = S.reduce((a, b) => b.v < a.v ? b : a), now = S[S.length - 1];
  if (low !== now) g += `<circle class="hlow" cx="${X(low.t).toFixed(1)}" cy="${Y(low.v).toFixed(1)}" r="5"/>`
    + `<text class="hlab good" x="${X(low.t).toFixed(1)}" y="${(Y(low.v) + 19).toFixed(1)}" text-anchor="middle">${esc(x('histLowest'))} ${money(low.v)}</text>`;
  const high = S.reduce((a, b) => b.v > a.v ? b : a);
  if (high !== now && high !== low) g += `<circle class="hhigh" cx="${X(high.t).toFixed(1)}" cy="${Y(high.v).toFixed(1)}" r="5"/>`
    + `<text class="hlab bad" x="${X(high.t).toFixed(1)}" y="${(Y(high.v) - 10).toFixed(1)}" text-anchor="middle">${esc(({hy:'ամենաթանկը',ru:'дороже всего',en:'highest'})[st.lang] || '')} ${money(high.v)}</text>`;
  g += `<circle class="hnow" cx="${X(now.t).toFixed(1)}" cy="${Y(now.v).toFixed(1)}" r="5.5"/>`
    + `<line class="hx" id="hx" y1="${m.t - 8}" y2="${H - m.b}" visibility="hidden"/>`
    + `<circle class="hd" id="hd" r="4.5" visibility="hidden"/>`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = g;
  HX = { S, X, Y, W };
  if (hIdx >= S.length) hIdx = -1;
}
function histShow(i) {
  if (!HX) return;
  const { S, X, Y, W } = HX; hIdx = Math.max(0, Math.min(S.length - 1, i));
  const p = S[hIdx], px = X(p.t), py = Y(p.v), cr = $('#hx'), dt = $('#hd'), tip = $('#htip');
  cr.setAttribute('x1', px); cr.setAttribute('x2', px); cr.setAttribute('visibility', 'visible');
  dt.setAttribute('cx', px); dt.setAttribute('cy', py); dt.setAttribute('visibility', 'visible');
  const prev = hIdx ? S[hIdx - 1].v : p.v, dv = p.v - prev;
  tip.innerHTML = `<span>${esc(dmy(p.d))}</span><b class="num">${amd(p.v)}</b>`
    + (dv ? `<span class="${dv < 0 ? 'dn' : 'up'}">${dv < 0 ? '↓' : '↑'} ${money(Math.abs(dv))}</span>` : '');
  tip.hidden = false;
  tip.style.left = Math.max(64, Math.min(W - 64, px)) + 'px';
  tip.style.top = py + 'px';
  tip.classList.toggle('below', py < 90);   // near the top it would cover the text above the chart
}
function histHide() {
  const cr = $('#hx'), dt = $('#hd'), tip = $('#htip');
  if (cr) cr.setAttribute('visibility', 'hidden');
  if (dt) dt.setAttribute('visibility', 'hidden');
  if (tip) tip.hidden = true;
}
const histAt = e => {
  if (!HX) return -1;
  const r = e.target.closest('svg').getBoundingClientRect(), k = (e.clientX - r.left) * HX.W / r.width;
  let bi = 0, bd = Infinity;
  HX.S.forEach((p, i) => { const d = Math.abs(HX.X(p.t) - k); if (d < bd) { bd = d; bi = i; } });
  return bi;
};
document.addEventListener('pointermove', e => { if (e.target.closest && e.target.closest('#hsvg')) histShow(histAt(e)); });
document.addEventListener('pointerdown', e => { if (e.target.closest && e.target.closest('#hsvg')) histShow(histAt(e)); });
document.addEventListener('pointerout', e => { if (e.target.closest && e.target.closest('#hsvg') && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('#hsvg'))) histHide(); });
document.addEventListener('focusin', e => { if (e.target.id === 'hsvg' && HX) histShow(hIdx < 0 ? HX.S.length - 1 : hIdx); });
document.addEventListener('focusout', e => { if (e.target.id === 'hsvg') histHide(); });
document.addEventListener('keydown', e => {
  if (e.target.id !== 'hsvg' || !HX) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); histShow((hIdx < 0 ? HX.S.length - 1 : hIdx) + (e.key === 'ArrowLeft' ? -1 : 1)); }
  if (e.key === 'Home') { e.preventDefault(); histShow(0); }
  if (e.key === 'End') { e.preventDefault(); histShow(HX.S.length - 1); }
});
let hRz;
window.addEventListener('resize', () => { clearTimeout(hRz); hRz = setTimeout(paintHist, 120); });
const updatedOn = () => P.generated ? P.generated.slice(8, 10) + '.' + P.generated.slice(5, 7) + '.' + P.generated.slice(0, 4) : '';

// The price history the served build leaves out, fetched the first time somebody asks for a
// product page and never on the front page. Once is enough per tab; a failure is silent on
// purpose - the page reads correctly without it, the price chart simply does not appear.
// Detail chunks share requests across products; failed requests remain retryable.
const detailRequests = new Map();
const detailReady = p => typeof DETAIL_CHUNKS === 'undefined' || (window.betterDetailChunks || []).includes(p._detailChunk);
function ensureDetail(p) {
  if (detailReady(p)) return Promise.resolve();
  const n = p._detailChunk;
  if (detailRequests.has(n)) return detailRequests.get(n);
  const promise = new Promise((resolve,reject) => {
    const script = document.createElement('script');script.src=DETAIL_CHUNKS[n];
    script.onload=resolve;script.onerror=()=>{script.remove();reject(new Error('Detail unavailable'))};
    document.head.appendChild(script);
  }).finally(()=>detailRequests.delete(n));
  detailRequests.set(n,promise);return promise;
}
// A product's details (specs, price history) come in a separate download the first time it opens,
// and the page waited on it with the list frozen. Start it when the finger lands on the card - by
// the time the tap ends it is usually there.
// A search suggestion the same (owner 5 Dec: its photo flies into the page, which must not change colour on landing).
document.addEventListener('pointerdown', e => { const c = e.target.closest?.('.pcard, #sugg a.sg-i');
  const p = c && byId(c.dataset.id || /\/p\/([^/?#]+)/.exec(c.dataset.route || c.getAttribute('href') || '')?.[1]); if (p) ensureDetail(p).catch(() => {}); }, { capture: true, passive: true });
function hydrateCardPhotos() {
  if (typeof DETAIL_CHUNKS === 'undefined') return;
  // Mobile cards have no colour dots; loading whole detail chunks for hidden
  // swatches competed with the controls and the images people can actually see.
  if (window.matchMedia('(max-width: 800px)').matches) return;
  const cards = [...document.querySelectorAll('.pcard[data-id]')];
  const needed = cards.map(el=>byId(el.dataset.id)).filter(p=>p && p.colors?.length>1 && !CIMG[p.id]);
  if (!needed.length) return;
  Promise.all(needed.map(ensureDetail)).then(()=>{
    for (const el of cards) {
      if (!el.isConnected || el.querySelector('.cdots')) continue;
      const p=byId(el.dataset.id), shot=el.querySelector('.pshot');
      if(p && shot) shot.insertAdjacentHTML('beforeend',cdotsHTML(p));
    }
  }).catch(()=>{});
}
window.matchMedia('(min-width: 801px)').addEventListener('change', e => {
  if (e.matches) {
    if (document.documentElement.classList.contains('fs-open')) {
      closeSheet(); bxCloseFilterFocus();
      document.querySelector('.bx-filter-quick')?.focus({preventScroll:true});
    }
    hydrateCardPhotos();
  }
});
let lazyDone = false;
function loadLazy() {
  if (typeof DETAIL_CHUNKS !== 'undefined') return;
  if (lazyDone || typeof LAZYDATA === 'undefined' || !LAZYDATA) return;
  lazyDone = true;
  const read = url => fetch(url).then(r => r.ok ? r.json() : null).catch(() => null);
  Promise.all([read('data/history.json'), read(DETAIL_DATA_URL)]).then(([history, extras]) => {
    if (history) HISTORY = history;
    if (extras) COMPARE_WITH = extras.compareWith || {};
    if ((history || extras) && location.hash.startsWith('#/p/')) render(true);
  });
}

/* ================= filtering ================= */
// The words someone types are rarely in the shop's order: "samsung fold" is how a person asks
// for the Galaxy Z Fold 8, and a contiguous-substring test answers "no results" to it. Every
// word has to appear somewhere, order free.
// Every keystroke and every filter count asks this of all 1304 products; the text never changes.
let HAY = new WeakMap();
// owner 2 Dec: "xiaomi 65" found nothing - a TV sold in several screens only had the size in its variants.
// Every screen size the product comes in (and the word TV in three languages) is searchable now.
const screensWords = p => { const z = !SCREEN_CATS.has(p.category) ? [] : [...new Set([p.display?.size, ...(p.variants || []).map(v => v.size)].filter(v => v != null))];
  return (z.length ? ' ' + z.map(v => `${v} ${v}"`).join(' ') : '') + (p.category === 'tv' ? ' tv телевизор հեռուստացույց' : p.category === 'monitor' ? ' monitor монитор մոնիտոր' : ''); };
const SCREEN_CATS = new Set(['tv', 'monitor', 'tablet', 'laptop']);
const screenNums = p => !SCREEN_CATS.has(p.category) ? '' : ' ' + [...new Set([p.display?.size, ...(p.variants || []).map(v => v.size)].filter(v => v != null))].join(' ');   // a number typed may be a screen size the product comes in
// Games are asked for by short names and plain numbers: "gta 6" for Grand Theft Auto VI, cod, rdr 2,
// tlou, pokemon, spiderman (owner 5 Dec: "why games are unsearchable - gta"). A game gets the initials
// of its title, its Roman numerals as digits, and its name without accents or punctuation; a console
// bundle ("PS5 Pro + GTA VI") gets the digits.
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
const gameWords = p => {
  const game = p.category === 'game'; if (!game && p.category !== 'console') return '';
  const n = String(p.name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), ws = n.match(/[\p{L}\d]+/gu) || [];
  const nums = ws.filter(w => ROMAN[w] && (game || w.length > 1)).map(w => ROMAN[w]);
  if (!game) return nums.length ? ' ' + nums.join(' ') : '';
  const lead = []; for (const w of n.split(':')[0].replace(/'s\b/g, '').match(/[\p{L}\d]+/gu) || []) { if (lead.length && (/^\d/.test(w) || ROMAN[w] || w === 'part')) break; lead.push(w[0]); }
  return ' ' + [lead.length > 1 ? lead.join('') : '', ...nums, ws.join(''), ws.join(' ')].join(' ');
};
const hay = p => { let h = HAY.get(p);
  // The brand also goes in squashed ("De'Longhi" -> delonghi: nobody types the apostrophe) and the
  // product type in words, so "air fryer" or "nespresso" find the machines (owner, 2026-11-11).
  // only home appliances: a graphics tablet's "pen tablet" type must not answer a search for tablets
  const type = p.appliance?.type && /^(coffee|kitchen|vacuum|largeappliance|climate|haircare|grooming|appliance|purifier)$/.test(p.category) ? ' ' + p.appliance.type.replace(/_/g, ' ') + (p.appliance.type === 'capsule_coffee' ? ' nespresso' : '') : '';
  if (h === undefined) HAY.set(p, h = (p.brand + ' ' + String(p.brand).replace(/[^\p{L}\d]+/gu, '') + ' ' + fullName(p) + ' ' + (p.chipset?.name || '') + (p.category === 'laptop' ? ' laptop' : p.category === 'tablet' ? ' tablet' : '') + type + screensWords(p) + gameWords(p) + (/[\w)]\+(?=\s|$)|\s\+$/.test(p.name) ? ' plus' : '')).toLowerCase());
  return h; };
const SEARCH_CACHE = new Map();
// Local brand names are aliases of the same query, never of a model number.
// Prefixes of at least three letters work only when every matching alias agrees.
const SEARCH_ALIASES = new Map([
  ['սամսունգ','samsung'],['самсунг','samsung'],['այֆոն','iphone'],['айфон','iphone'],
  ['նոութբուք','laptop'],['նոթբուք','laptop'],['ноутбук','laptop'],
  ['էյսեր','acer'],['эйсер','acer'],['ռեդմի','redmi'],['редми','redmi'],
  ['հուավեյ','huawei'],['хуавей','huawei'],['хуавэй','huawei'],
  ['պլանշետ','tablet'],['планшет','tablet'],['էփլ','apple'],['էպլ','apple'],['эпл','apple'],['эппл','apple'],
  ['դելոնգի','delonghi'],['делонги','delonghi'],['նեսպրեսո','nespresso'],['неспрессо','nespresso'],['миле','miele'],['միլե','miele'],
  // model words people type in their own alphabet (bug hunt 22 Nov: 'айфон 17 про' found nothing)
  ['про','pro'],['պրո','pro'],['макс','max'],['մաքս','max'],['мини','mini'],['մինի','mini'],['эйр','air'],['էյր','air'],['ультра','ultra'],['ուլտրա','ultra'],
  ['айпад','ipad'],['այպադ','ipad'],['макбук','macbook'],['մակբուք','macbook'],['эйрподс','airpods'],['էյրփոդս','airpods'],['эирподс','airpods'],
  ['сяоми','xiaomi'],['ксиоми','xiaomi'],['ксяоми','xiaomi'],['շաոմի','xiaomi'],['քսիաոմի','xiaomi'],['пиксель','pixel'],['պիքսել','pixel'],
  ['галакси','galaxy'],['գալաքսի','galaxy'],['плейстейшн','playstation'],['փլեյսթեյշն','playstation'],['дайсон','dyson'],['դայսոն','dyson'],
  ['сони','sony'],['fifa','fc'],['плюс','plus'],['պլյուս','plus'],['սոնի','sony'],['леново','lenovo'],['լենովո','lenovo'],['асус','asus'],['ասուս','asus']
]);
const canonicalSearch = q => String(q || '').normalize('NFKC').toLowerCase().slice(0,120).replace(/[\p{L}]+/gu, word => {
  if (SEARCH_ALIASES.has(word)) return SEARCH_ALIASES.get(word);
  if (word.length < 3 || !/[^\x00-\x7f]/.test(word)) return word;
  const choices = new Set([...SEARCH_ALIASES].filter(([alias]) => alias.startsWith(word)).map(([,name]) => name));
  return choices.size === 1 ? [...choices][0] : word;
});
const searchWords = q => String(q || '').normalize('NFKC').toLowerCase().match(/[\p{L}]+|\d+/gu) || [];
function typoDistance(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({length:b.length + 1}, (_, i) => i), before;
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(row[j-1] + 1, prev[j] + 1, prev[j-1] + (a[i-1] !== b[j-1]));
      if (i > 1 && j > 1 && a[i-1] === b[j-2] && a[i-2] === b[j-1]) row[j] = Math.min(row[j], before[j-2] + 1);
    }
    if (Math.min(...row) > limit) return limit + 1;
    before = prev; prev = row;
  }
  return prev[b.length];
}
// People type a brand stuck to its model and the memory as a shop writes it: "SamsungA57/8/256G"
// (owner 6 Dec). The brand is split off ("samsung a57"), and 8/256, 256GB or 1TB become a filter on
// the variants instead of words that no product name contains. 4G/5G stay words: they are networks.
let GLUE_WORDS;
const unglue = w => {
  GLUE_WORDS ||= [...new Set([...BRANDS.map(b => String(b).toLowerCase().replace(/[^\p{L}\d]+/gu, '')), 'galaxy', 'iphone', 'redmi', 'pixel', 'macbook', 'ipad'])].filter(b => b.length > 2 && !/\d/.test(b)).sort((a, b) => b.length - a.length);
  const b = GLUE_WORDS.find(b => w.length > b.length && w.startsWith(b));
  return b ? b + ' ' + unglue(w.slice(b.length)) : w;
};
const capOf = (n, unit) => /^[tтտ]/.test(unit || '') ? n * 1024 : n;
function takeSpecs(q) {
  const specs = [];
  q = q.replace(/[\p{L}]+(?=\d)/gu, unglue)
    .replace(/(?<![\p{L}\d])(\d+)\s*(?:gb|g|гб|գբ)?\s*\/\s*(\d+)\s*(gb|g|tb|t|гб|тб|գբ|տբ)?(?![\p{L}\d])/gu, (_, ram, storage, unit) => { specs.push([+ram, capOf(+storage, unit)]); return ' '; })
    .replace(/(?<![\p{L}\d])(\d+)\s*(gb|g|tb|t|гб|тб|գբ|տբ)(?![\p{L}\d])/gu, (all, n, unit) => {
      if (/^g$/.test(unit) && +n < 8) return all;
      specs.push([capOf(+n, unit)]); return ' '; })
    // a bare 128/256/512... after a model ("iphone 17 512") is storage: no model is called that
    .replace(/(?<=[\p{L}\d]\s+)(64|128|256|512|1024|2048)(?![\p{L}\d])/gu, n => { specs.push([+n]); return ' '; });
  return { q: q.replace(/\s+/g, ' ').trim(), specs };
}
// A product without variant data cannot be checked, so it is not dropped for it.
const fitsSpecs = (p, specs) => specs.every(([a, b]) => { const vs = (p.variants || []).filter(v => v.storage || v.ram);
  return !vs.length || vs.some(v => b === undefined ? v.storage === a || v.ram === a : v.ram === a && v.storage === b); });
function searchMatches(q) {
  const { q: key, specs } = takeSpecs(canonicalSearch(q).trim()), cacheKey = key + '|' + JSON.stringify(specs);
  if (SEARCH_CACHE.has(cacheKey)) return SEARCH_CACHE.get(cacheKey);
  const words = searchWords(key), pool = DATA.filter(p => hasReal(p) && fitsSpecs(p, specs)), hits = new Map();
  // Keep typed model codes together: the c in Qualcomm is not the c in X8c.
  // Word/number spacing remains flexible (iphone18 still finds iPhone 18).
  const codes = [...key.matchAll(/[\p{L}]+\d+[\p{L}\d]*|\d+[\p{L}]+[\p{L}\d]*/gu)]
    .map(match => new RegExp(searchWords(match[0]).join('[\\s._-]*'), 'u'));
  const exactWord = (w, text, tokens) => /^\d+$/.test(w) ? tokens.includes(w) : text.includes(w);
  for (const p of pool) {
    const text = hay(p), modelTokens = searchWords(fullName(p) + screenNums(p) + gameWords(p));
    if (!codes.every(pattern => pattern.test(text))) continue;
    if (words.every(w => exactWord(w, text, modelTokens))) hits.set(p.id, 0);
  }
  let fuzzy = false;
  if (!hits.size && words.length && words.length <= 8) {
    fuzzy = true;
    for (const p of pool) {
      const text = hay(p), tokens = searchWords(text), modelTokens = searchWords(fullName(p) + screenNums(p) + gameWords(p)); let score = 0;
      if (!codes.every(pattern => pattern.test(text))) continue;
      for (const w of words) {
        if (exactWord(w, text, modelTokens)) continue;
        // Model numbers and short words must match; only names earn typo correction.
        if (/^\d+$/.test(w) || w.length < 4) { score = Infinity; break; }
        const limit = w.length >= 7 ? 2 : 1;
        const distance = Math.min(...tokens.filter(v => !/\d/.test(v)).map(v => typoDistance(w, v, limit)));
        if (distance > limit) { score = Infinity; break; }
        score += distance;
      }
      if (Number.isFinite(score)) hits.set(p.id, score);
    }
  }
  const answer = {hits, fuzzy};
  if (SEARCH_CACHE.size >= 8) SEARCH_CACHE.delete(SEARCH_CACHE.keys().next().value);
  SEARCH_CACHE.set(cacheKey, answer);
  return answer;
}
const didYouMean = () => ({hy:'Գուցե նկատի ունեիք՝',ru:'Возможно, вы имели в виду:',en:'Did you mean:'})[st.lang] || 'Did you mean:';
function searchHint(q) {
  if (!String(q || '').trim()) return '';
  const match = searchMatches(q);
  if (!match.fuzzy || !match.hits.size) return '';
  return `<p class="search-hint">${esc(didYouMean())} ${suggestFor(q).slice(0,3).map(p =>
    `<button type="button" class="chip" data-correct="${esc(fullName(p))}">${esc(fullName(p))}</button>`).join(' ')}</p>`;
}
function hayMatch(p, q) {
  // Nothing in Armenia sells it today, so it has no business in a price-comparison list: no card
  // in the grid, no row in the search box, no entry in a category count. Its PAGE stays, and so
  // does its line in sitemap.xml - the product is real, the url has been indexed, and somebody
  // arriving from a search engine should land on what they looked for rather than a 404. It comes
  // back on its own the day any shop stocks it again, because this asks the offers, not a list.
  if (!hasReal(p)) return false;
  if (!String(q || '').trim()) return true;
  return searchMatches(q).hits.has(p.id);
}
/* --- what a product can be asked ---------------------------------------------------- */
// Every one of these reads a fact the catalogue already carries. Nothing is invented: a phone
// with no camera block has no megapixel count and drops out of a camera filter rather than
// being given a plausible one.
const mpOf = p => { const m = /(\d+(?:\.\d+)?)\s*MP/i.exec(p.camera?.main || ''); return m ? +m[1] : null; };
// "8.5 hours (30 with the case)" -> 8.5. The buds' own figure, not the case total, because that
// is the number every maker prints first and the only one all of them print.
// "14 days" is how every watch maker quotes it; read as hours so one scale serves both
const hoursOf = p => { const m = /(\d+(?:\.\d+)?)\+?\s*(h|day|min)/i.exec(p.battery?.life || ''); return m ? +m[1] * (/^d/i.test(m[2]) ? 24 : /^m/i.test(m[2]) ? 1 / 60 : 1) : null; };
// IP68 is dust 6 / water 8, IPX4 is water only, and ATM or metre figures are dive ratings.
// Three answers a buyer actually has: nothing, survives splashes, survives being dunked.
const waterOf = p => {
  const v = p.body?.ip || '';
  if (/ATM|\d+\s*m\s*water|dive/i.test(v)) return 'dip';
  const m = /IP(?:\d|X)(\d)/i.exec(v);
  const d = m ? +m[1] : null;
  return d == null ? null : d >= 7 ? 'dip' : d >= 4 ? 'splash' : null;
};
// M5 Pro and M5 Max are different purchases; an i5 and an i7 of one generation are the same
// aisle. So Apple keeps its suffix and Intel/AMD are cut at the tier.
const cpuOf = p => {
  const n = p.chipset?.name || '';
  const a = /^Apple (M\d+(?: (?:Pro|Max|Ultra))?|A\d+(?: Pro)?)/.exec(n);
  if (a) return 'Apple ' + a[1];
  const i = /^Intel Core (Ultra )?(\w+)/i.exec(n);
  if (i) return 'Intel Core ' + (i[1] ? 'Ultra ' : '') + i[2].toLowerCase();
  const m = /^AMD Ryzen (\d+)/i.exec(n) || /^Snapdragon( \w+)?/i.exec(n);
  return m ? (/^AMD/i.test(m[0]) ? 'AMD Ryzen ' + m[1] : 'Snapdragon' + (m[1] || '')) : (n.replace(/^mediatek/i, 'MediaTek') || null);
};
const gpuOf = p => {
  const g = p.graphics;
  if (!g || !g.name) return null;
  if (g.type !== 'discrete') return 'integrated';
  // shops write "Geforce" / "GEFORCE"; one card must be one filter row
  const n = /\b(RTX|GTX|MX)\s*(\d{3,4})\b/i.exec(g.name);
  if (n) return n[1].toUpperCase() === 'MX' ? `GeForce MX${n[2]}` : `GeForce ${n[1].toUpperCase()} ${n[2]}`;
  const r = /\bRX\s*(\d{3,4}[A-Z]*)\b/i.exec(g.name);
  return r ? `Radeon RX ${r[1].toUpperCase()}` : g.name;
};
// Each upper boundary belongs to the next range. Keep popular buying sizes as
// stable boundaries instead of moving them whenever the catalogue is refreshed.
const SCREEN_CUTS = {
  phone: [6, 6.3, 6.5, 6.7, 7, 7.6],
  tablet: [8, 10, 11, 12, 13, 14],
  laptop: [13, 14, 15, 16, 17, 18],
  desktop: [21, 24, 27, 32],
  ereader: [6, 7, 8, 10, 11],
  watch: [1.3, 1.5, 1.7, 1.9, 2.1],
  monitor: [22, 24, 27, 30, 32, 34, 40, 45],
  tv: [32, 43, 50, 55, 65, 75, 85, 98]
};
const bandCuts = cat => SCREEN_CUTS[cat] || [];
const bandKey = (cuts, i) => (cuts[i - 1] || 0) + '~' + (cuts[i] || '');
function screenBands(p, s = st) {
  const cuts = bandCuts(s.cat);
  if (!cuts.length) return [];
  const variantSizes = new Set((p.variants || []).map(v => v.size).filter(Number.isFinite));
  const offered = variantSizes.size > 1 ? filterValues(p, 'size') : [];
  const sizes = offered.length ? offered : [p.display?.size];
  return [...new Set(sizes.filter(n => Number.isFinite(n) && n > 0)
    .map(n => bandKey(cuts, cuts.filter(cut => n >= cut).length)))];
}
function bandLabel(v) {
  const [lo, hi] = v.split('~');
  const format = n => Number(n).toLocaleString(st.lang === 'ru' ? 'ru' : 'en', { maximumFractionDigits: 2 });
  if (lo === '0') return x('scrLo').replace('{x}', format(hi));
  if (!hi) return x('scrHi').replace('{x}', format(lo));
  return format(lo) + '–<' + format(hi) + '″';
}

// One table for every filter. 'min' is a "this much or more" radio, 'set' is a tick list where
// any chosen value qualifies, 'flag' is a yes/no button. The bar, the option counts, the chips,
// the reset and the pruning all read this, so a new filter is one entry and not six edits.
// owner 28 Nov: foldables (Fold, Flip, iPhone Duo, Razr, Magic V...) get their own tag and filter
const isFold = p => (p.category || 'phone') === 'phone' && /\b(fold\d*|flip\d*|duo|razr|magic ?v\d|find n\d|mix (fold|flip))\b/i.test(`${p.id} ${p.name}`);
const FOLD_L = { hy: ['Ծալովի', 'Սովորական', 'Տեսակ'], ru: ['Складной', 'Обычный', 'Тип'], en: ['Foldable', 'Regular', 'Type'] };
const foldL = i => (FOLD_L[st.lang] || FOLD_L.en)[i];
const FILT = {
  brand: { kind: 'set', arr: 'brands', label: () => t('filter.brand'), of: p => p.brand, fmt: v => v },
  form:  { kind: 'set', arr: 'forms', label: () => foldL(2), of: p => (p.category || 'phone') === 'phone' ? (isFold(p) ? 'foldable' : 'bar') : null, fmt: v => foldL(v === 'foldable' ? 0 : 1), vals: () => ['foldable', 'bar'] },
  shop:  { kind: 'set', arr: 'shops', label: () => x('shopLbl'), of: null, fmt: v => shopName(v) },
  // 'of' answers "does this product qualify" (its biggest variant), 'all' supplies the options
  // (every variant), so 256 GB can be offered even where no product stops there.
  ram:   { kind: 'min', label: () => t('filter.ram'), of: p => Math.max(0, ...filterValues(p, 'ram')) || null,
           all: p => filterValues(p, 'ram'), fmt: v => gb(v) },
  stor:  { kind: 'min', label: () => viewUnit() === 'mm' ? t('f.case_size') : t('filter.storage'),
           of: p => Math.max(0, ...filterValues(p, 'storage')) || null, all: p => filterValues(p, 'storage'),
           fmt: v => gb(v, viewUnit()) },
  batt:  { kind: 'min', nice: true, label: () => t('filter.battery'), of: p => p.battery?.capacity, fmt: v => money(v) + ' ' + u(st.cat === 'laptop' ? 'wh' : 'mah') },
  hz:    { kind: 'min', label: () => t('filter.refresh_rate'), of: p => p.display?.refresh, fmt: v => v + ' ' + u('hz') },
  cam:   { kind: 'min', label: () => x('cameraF'), of: mpOf, fmt: v => v + ' ' + x('mp') },
  // a watch lasts days, earbuds hours: kept in hours underneath, shown in days from two up
  life:  { kind: 'min', label: () => x('lifeF'), of: hoursOf, fmt: v => v >= 48 && v % 24 === 0 ? v / 24 + ' ' + x('days') : v < 2 && v % 1 ? Math.round(v * 60) + ' ' + x('mins') : v + ' ' + x('hrs') },
  scr:   { kind: 'set', arr: 'scrs', label: () => t('filter.screen_size'), all: screenBands,
           fmt: bandLabel, vals: () => { const cuts = bandCuts(st.cat); return [...cuts, Infinity].map((_, i) => bandKey(cuts, i)); } },
  cpu:   { kind: 'set', arr: 'cpus', label: () => x('cpuF'), of: cpuOf, fmt: v => v },
  gpu:   { kind: 'set', arr: 'gpus', label: () => x('gpuF'), of: gpuOf, fmt: v => v === 'integrated' ? x('integrated') : v },
  water: { kind: 'set', arr: 'waters', label: () => x('waterF'), of: waterOf, fmt: v => x('waters')[v], vals: () => ['splash', 'dip'] },
  g5:    { kind: 'flag', label: () => '5G', of: p => /5G/i.test(p.connectivity?.network || '') },
  nfc:   { kind: 'flag', label: () => 'NFC', of: p => !!p.connectivity?.nfc },
  // e-catalog's charging questions (2026-10-24): the wired watts the maker quotes, whether it
  // charges on a pad at all, and whether a microSD card fits. Unstated counts as no only while
  // the filter is on, as everywhere else.
  chg:   { kind: 'min', label: () => x('chargeF'), of: p => p.battery?.wired || null, fmt: v => v + ' ' + u('w') },
  wless: { kind: 'flag', label: () => x('wlessF'), of: p => p.battery?.wireless > 0 },
  sd:    { kind: 'flag', label: () => x('sdF'), of: p => p.cardSlot === true },
  // Smart glasses are chosen like glasses: the frame, then the lenses (2026-10-24).
  gstyle: { kind: 'set', arr: 'gstyles', label: () => x('frameF'), of: p => p.glasses?.style || null, fmt: v => v },
  glens:  { kind: 'set', arr: 'glenses', label: () => x('lensF'), of: p => lensOf(p), fmt: v => x('lenses')[v] || v, vals: () => ['clear', 'sun', 'transitions'] },
  // Two sections hold more than their name says: 'consoles' is also controllers, wheels and VR,
  // and 'drones' is mostly DJI's microphones, action cameras and gimbals. Read off the model name.
  kind:   { kind: 'set', arr: 'kinds', label: () => x('atypeF'), of: p => kindOf(p), fmt: v => x('kinds')[v] || v },
  // Any / Yes / No (owner, 2026-10-04). A model nothing marks as noise-cancelling counts as No -
  // tools/audio.mjs reads ANC/NC off every name and shop title, and the rest were set by hand.
  anc:   { kind: 'yn', label: () => x('ancF'), of: p => p.audio?.anc === true },
  // The columns e-catalog asks headphones about. Filled in by tools/audio.mjs from the product's
  // name and the shops' titles; a product it could not place has no value and drops out only
  // while that filter is on.
  hform: { kind: 'set', arr: 'hforms', label: () => x('formF'), of: p => p.audio?.form, fmt: v => x('forms')[v] || v,
           vals: () => ['tws', 'in-ear', 'full', 'neckband', 'open'] },
  hconn: { kind: 'set', arr: 'hconns', label: () => x('connF'), of: p => p.audio?.conn, fmt: v => x('conns')[v] || v,
           vals: () => ['wireless', 'wired'] },
  hplug: { kind: 'set', arr: 'hplugs', label: () => x('plugF'), of: p => p.audio?.plug, fmt: v => x('plugs')[v] || v,
           vals: () => ['usb-c', 'lightning', '3.5'] },
  gaming: { kind: 'flag', label: () => x('gamingF'), of: p => !!p.audio?.gaming },
  spk:   { kind: 'set', arr: 'spks', label: () => x('spkF'), of: p => spkOf(p), fmt: v => x('spks')[v] || v,
           vals: () => ['portable', 'party', 'smart', 'home'] },
  atype: { kind: 'set', arr: 'atypes', label: () => x('atypeF'), of: p => p.appliance?.type, fmt: v => t('appliance.' + v) },
  apower: { kind: 'min', nice: true, label: () => x('powerF'), of: p => p.appliance?.power || null, fmt: v => money(v) + ' ' + u('w') },
  aload: { kind: 'min', scope: p => ['washing_machine', 'dryer'].includes(p.appliance?.type), label: () => x('loadF'), of: p => p.appliance?.load || null, fmt: v => v + ' ' + u('kg') },
  abtu:  { kind: 'min', nice: true, scope: p => p.appliance?.type === 'air_conditioner', label: () => x('btuF'), of: p => p.appliance?.btu || null, fmt: v => money(v) + ' BTU' },
  asets: { kind: 'min', scope: p => p.appliance?.type === 'dishwasher', label: () => x('setsF'), of: p => p.appliance?.settings || null, fmt: v => v + ' ' + x('setsU') },
  // In Climate only a water heater has a tank to measure; an air conditioner or a convector has none.
  avol:  { kind: 'min', scope: p => p.category === 'climate' ? p.appliance?.type === 'water_heater'
                                  : p.category !== 'largeappliance' || ['fridge', 'freezer'].includes(p.appliance?.type), label: () => x('volF'), of: p => p.appliance?.volume || null, fmt: v => v + ' ' + t('appliance.litre') },
  res:   { kind: 'set', arr: 'reses', label: () => x('resF'), of: p => resOf(p), fmt: v => v,
           vals: () => ['HD', 'Full HD', 'QHD', '4K', '8K'] },
  // Ninety-six televisions and thirty-eight monitors all differ on the one thing a buyer of
  // either actually chooses between, and nothing here could ask about it until now.
  panel: { kind: 'set', arr: 'panels', label: () => x('panelF'), of: p => panelOf(p),
    all: p => offersFor(p).map(o => panelOf(p, o)), fmt: v => v },
  // A shop sells last year's laptop next to this year's at the same price, and the model number
  // is the only thing that says which - except here, where the catalogue already knows.
  year:  { kind: 'min', label: () => x('yearF'), of: p => yearOf(p), fmt: v => String(v) },
  // 'yn' is Any / Yes / No (1 = yes, 2 = no); 'max' is "this much or less" - nobody wants a
  // heavier laptop, so weight is asked from the light end. Earbuds are weighed per bud.
  touch:  { kind: 'yn', label: () => t('f.touch'), of: p => p.display?.touch },
  weight: { kind: 'max', label: () => x('weightF'), of: p => p.body?.weight || null,
            fmt: v => v >= 1000 ? (v / 1000).toLocaleString(st.lang) + ' ' + u('kg') : v + ' ' + u('g') },
  os:    { kind: 'set', arr: 'oses', label: () => x('osF'), of: p => osOf(p), fmt: v => v },
};
// The panel is written in a dozen ways across the makers - "Liquid Retina IPS LCD", "QNED
// Mini-LED", "Neo QLED" - and the buyer is choosing between about five things. The most specific
// word in the string is the one that decides, so OLED beats LED in "NanoCell LED".
const PANELS = ['Mini-LED', 'QNED', 'Neo QLED', 'QLED', 'AMOLED', 'OLED', 'NanoCell', 'IPS', 'VA', 'TN', 'LCD', 'LED', 'E Ink'];
function panelOf(p, offer) {
  const t = String(offer?.configSpecs?.display?.type || p.display?.type || '');
  if (!t) return null;
  if (/\bAMOLED\b/i.test(t)) return 'OLED';
  return PANELS.find(k => new RegExp('\\b' + k.replace(/[-\s]/g, '[-\\s]?') + '\\b', 'i').test(t)) || null;
}
// Named the way a shop names it, from the long side of the panel: "2560 x 1600" is QHD.
function resOf(p) {
  const m = String(p.display?.resolution || '').match(/(\d{3,5})\s*[x×]\s*(\d{3,5})/);
  if (!m) return null;
  const w = Math.max(+m[1], +m[2]);
  return w >= 7680 ? '8K' : w >= 3840 ? '4K' : w >= 2560 ? 'QHD' : w >= 1920 ? 'Full HD' : 'HD';
}
// e-catalog splits speakers by what they are for. The model line says it: a PartyBox is for a
// party whatever its size, a HomePod or a Yandex Station is a Wi-Fi speaker you talk to, an
// Acton or a Stanmore plugs into the wall, and the rest go in a bag. Not placed -> no value.
const SPK = [
  ['party', /\bpartybox\b|\bboombox\b/i],
  ['smart', /\bhomepod\b|\bstation\b|\bsonos\b|\bauthentics\b|\bsoundtouch\b|\bgoogle\b|\bbeosound (balance|level|edge)\b|\bzeppelin\b|\bformation\b/i],
  ['home',  /\bacton\b|\bstanmore\b|\bwoburn\b|\baura studio\b|\bstudio \d\b/i],
  ['portable', /\bflip\b|\bcharge\b|\bclip\b|\bgo \d\b|\bxtreme\b|\bsoundlink\b|\bemberton\b|\bwillen\b|\bkilburn\b|\bstockwell\b|\bmiddleton\b|\buxbridge\b|\bluna\b|\bonyx\b|\bbeosound (a1|a5|explore)\b/i],
];
const lensOf = p => { const l = String(p.glasses?.lens || ''); return !l ? null : /transitions/i.test(l) ? 'transitions' : /^clear\b/i.test(l) ? 'clear' : 'sun'; };
const KINDS = {
  console: [['wheel', /\bwheel\b|driving force|\bg9\d\d\b|\bg29\b/i], ['vr', /\bvr\d?\b|vision pro/i], ['handheld', /\bally\b|legion go|\bportal\b/i],
            ['controller', /dualsense|controller|backbone|joy-con|gamepad/i], ['console', /playstation 5|\bps5 (pro|slim)\b|xbox series|\bswitch\b/i], ['other', /./]],
  drone:   [['mic', /\bmic\b/i], ['drone', /mavic|\bmini \d|\bair \d|avata|\bneo\b/i], ['gimbal', /osmo mobile|\brs ?\d/i], ['camera', /osmo|pocket|action|360/i], ['other', /./]],
};
const kindOf = p => { const k = KINDS[p.category]; return k ? (k.find(([, re]) => re.test(p.name)) || [])[0] || null : null; };
const spkOf = p => p.category !== 'speaker' ? null : (SPK.find(([, re]) => re.test(p.name)) || [])[0] || null;
// The year it was released, which is a fact the catalogue records, not one read off a title.
const yearOf = p => { const m = String(p.released || '').match(/^(\d{4})/); return m ? +m[1] : null; };
// "macOS 26", "Android 15, One UI 7" - the family is what anybody filters on, not the point release.
// Google TV and Wear OS are Android underneath but are what a buyer knows them as, so they come
// before Android in the list - the first match wins.
const OSES = ['iOS', 'iPadOS', 'macOS', 'watchOS', 'Google TV', 'Wear OS', 'Android', 'Windows', 'HarmonyOS',
  'Chrome OS', 'Tizen', 'webOS', 'VIDAA', 'Garmin', 'DOS'];
const osOf = p => { const v = String(p.os || '').replace(/\bwin ?1[01]\b/i, 'Windows');
  return OSES.find(o => new RegExp('\\b' + o + '\\b', 'i').test(v)) || null; };
// Which questions each category can be asked. The bar used to decide this purely on whether the
// numbers varied, so AirPods were filtered by RAM and screen size and a watch by refresh rate:
// varying is not the same as meaning something. A filter listed here still has to prove the
// items in view differ on it before it is drawn.
const ASK = {
  phone:      ['form', 'ram', 'stor', 'batt', 'chg', 'hz', 'scr', 'weight', 'cam', 'water', 'g5', 'nfc', 'wless', 'sd', 'panel', 'os', 'year'],
  tablet:     ['ram', 'stor', 'batt', 'hz', 'scr', 'weight', 'g5', 'touch', 'panel', 'os', 'year'],
  laptop:     ['ram', 'stor', 'cpu', 'gpu', 'scr', 'res', 'hz', 'touch', 'weight', 'panel', 'os', 'year'],
  desktop:    ['ram', 'stor', 'cpu', 'gpu', 'scr', 'touch', 'panel', 'os', 'year'],
  console:    ['kind', 'stor', 'year'],
  ereader:    ['stor', 'scr', 'weight', 'water', 'panel', 'year'],
  watch:      ['stor', 'scr', 'life', 'weight', 'water', 'os', 'year'],
  headphones: ['hform', 'hconn', 'hplug', 'anc', 'gaming', 'life', 'weight', 'water', 'year'],
  speaker:    ['spk', 'life', 'weight', 'water', 'year'],
  appliance:  ['atype', 'apower', 'year'],
  vacuum:     ['atype', 'apower', 'batt', 'weight', 'year'],
  coffee:     ['atype', 'apower', 'avol', 'year'],
  haircare:   ['atype', 'apower', 'year'],
  grooming:   ['atype', 'life', 'year'],
  largeappliance: ['atype', 'avol', 'aload', 'abtu', 'asets', 'year'],
  kitchen:    ['atype', 'avol', 'apower', 'year'],
  monitor:    ['scr', 'res', 'hz', 'touch', 'panel', 'year'],
  component:  ['year'],
  // A television is asked the same two questions a monitor is: how big, and how fast.
  tv:         ['scr', 'res', 'hz', 'panel', 'os', 'year'],
  drone:      ['kind', 'year'],
  network:    ['year'],
  streamer:   ['stor', 'year'],
  smartglasses: ['gstyle', 'glens', 'year'],
  projector:  ['res', 'year'],
  purifier:   ['apower', 'year'],
  // Air conditioners, heaters, water heaters and humidifiers: the type first, then how strong.
  climate:    ['atype', 'abtu', 'avol', 'apower', 'year'],
  graphicstablet: ['atype', 'year'],
  accessory:  ['year'],
  // Mirrorless, DSLR, compact or instant first: that choice decides everything else.
  camera:     ['atype', 'year'],
  powerbank:  ['batt', 'chg'],
  // A game is chosen by platform (its brand: PS5, Xbox, Nintendo Switch) and how new it is.
  game:       ['year'],
};
// Brand, price and shop are questions about the purchase, not about the hardware, so they are
// asked everywhere. A spec question needs a category: with none chosen the page is showing
// phones beside fridges, and "16 GB or more" there is a question about some of them only.
// With a category chosen, that category's own list decides. With none, the bar used to offer
// nothing but brand, price and shop - which is why "All" looked like it had lost its filters.
// A question some category in view would be asked is a fair question to ask of the whole view;
// whether it is DRAWN still depends on the items in view actually differing on it, which is the
// check that kept RAM off the AirPods in the first place.
const ANY_ASK = new Set(Object.values(ASK).flat());
const askable = (k, cat = st.cat) => k === 'brand' || k === 'shop'
  || (cat ? (ASK[cat] || []).includes(k) : ANY_ASK.has(k));

const NOTSHOP = {"hy": "Խանութ չենք, միայն համեմատում ենք գները", "ru": "Мы не магазин, только сравниваем цены", "en": "Not a shop, we only compare prices"};
const DEALS_L = { hy: 'Զեղչեր', ru: 'Скидки', en: 'Deals' };
// matches() asks this once per product, and a facet count runs matches() over the whole
// catalogue: reading location.hash thousands of times was a full second of a phone's INP.
// Remembered until the route changes (render() and hashchange both forget it).
let ON_DEALS = null;
const onDeals = () => ON_DEALS ?? (ON_DEALS = location.hash.replace(/^#/, '') === '/deals');
const forgetRoute = () => { ON_DEALS = null; };
if (typeof addEventListener === 'function') { addEventListener('hashchange', forgetRoute); addEventListener('popstate', forgetRoute); }
let DEAL_IDS = null;
const dealIds = () => DEAL_IDS || (DEAL_IDS = new Set((typeof DROPS !== 'undefined' ? DROPS : []).map(d => d.id)));
function matches(p, s) {
  if (onDeals() && !dealIds().has(p.id)) return false;
  if (s.cat && (p.category || 'phone') !== s.cat) return false;   // same default inView()/catTabs() use
  if (!hayMatch(p, s.q)) return false;
  const pr = catalogPrice(p, s);
  if ((s.ram || s.stor || s.shops?.length || s.panels?.length) &&
      (hasReal(p) ? !catalogOffers(p, s).length : !catalogVariants(p, s).length)) return false;
  if (pr < s.pmin || pr > s.pmax) return false;
  for (const k in FILT) {
    if (k === 'ram' || k === 'stor' || k === 'panel') continue; // checked jointly against actual offers above
    const f = FILT[k];
    // an ACTIVE spec filter excludes anything without that spec: earbuds have no screen, so
    // they must not slip through a "120 Hz or more" filter merely by lacking the field
    if (f.kind === 'flag') { if (s[k] && !f.of(p, s)) return false; continue; }
    if (f.kind === 'min') { if (s[k] && !(f.of(p, s) >= s[k])) return false; continue; }
    if (f.kind === 'max') { if (s[k] && !(f.of(p, s) <= s[k])) return false; continue; }
    if (f.kind === 'yn') { if (s[k] && f.of(p, s) !== (s[k] === 1)) return false; continue; }
    const sel = s[f.arr] || [];
    if (!sel.length) continue;
    if (k === 'shop') { if (!offersFor(p).some(o => sel.includes(o.shop))) return false; continue; }
    const values = f.all ? f.all(p, s) : [f.of(p, s)];
    if (!values.some(v => v != null && sel.includes(v))) return false;
  }
  if (s.scrmin && !(p.display?.size >= s.scrmin)) return false;
  return true;
}
// A saving is only real when it is the SAME product in the SAME configuration: cheapest shop
// against dearest. Measured across tiers it is just the price of more storage - the Z Fold 8
// showed a 470 000 ֏ "saving" that was a 256 GB offer against a 1 TB one.
// "Save up to X" is a promise that the same thing costs less somewhere else, so the two prices
// have to be the same thing. Two ways they were not:
//
// The eSIM build and the tray build are different hardware at different prices - the tray always
// costs more - so a tier that mixed them reported the SIM difference as a saving. The iPhone 17
// Pro Max 1TB read "save 234 000" by comparing a 715 000 eSIM against a 949 000 tray.
//
// And an offer whose capacity the shop never stated could be any configuration. Where a product
// sells in one size only that is harmless, but the MacBook Pro 14 M4 Pro sells at 512 GB and
// 1 TB and all three of its offers state no capacity - so the front page promised 274 000 off
// by putting one shop's base model beside the same shop's higher one.
// Every configuration a product is sold in (same capacity, RAM and SIM build), with one price per
// shop - its cheapest. Two colours at one shop are not a saving between shops, and the front page
// names the shops, so each end has to be one.
const tiersOf = p => {
  const sizes = new Set((p.variants || []).map(v => v.storage).filter(v => v != null));
  const byTier = new Map();
  for (const o of offersFor(p)) {
    if (o.storage == null && sizes.size > 1) continue;   // which configuration is unknowable
    // screen size too: a 13-inch and a 15-inch MacBook with the same memory are not one product
    const k = (o.storage ?? 'base') + '|' + (o.ram ?? '') + '|' + (o.esim === true ? 'e' : o.esim === false ? 'n' : '?') + '|' + (o.size ?? '') + (o.cell ? '|c' : '') + (o.nt ? '|t' : '');
    (byTier.get(k) || byTier.set(k, []).get(k)).push(o);
  }
  const out = [];
  for (const [tier, offs] of byTier) {
    const perShop = new Map();
    offs.forEach((o, i) => { const k = o.shop ?? i; if (!perShop.has(k) || o.price < perShop.get(k).price) perShop.set(k, o); });
    if (perShop.size < 2) continue;
    const list = [...perShop.values()].sort((a, b) => a.price - b.price);
    const loO = list[0], hiO = list[list.length - 1], lo = loO.price, hi = hiO.price;
    // the usual price: what the middle shop asks - a real price somebody charges, and one that a
    // single mislabelled listing at either end cannot move
    const mid = list[list.length >> 1].price;
    const [stor, ram, sim, size] = tier.split('|');
    out.push({ p, lo, hi, mid, gap: hi - lo, below: mid - lo, storage: stor === 'base' ? null : +stor, ram: ram ? +ram : null,
               size: size && new Set((p.variants || []).map(v => v.size).filter(v => v != null)).size > 1 ? +size : null,
               esim: sim === 'e' ? true : sim === 'n' ? false : null, loShop: loO.shop, hiShop: hiO.shop, shops: list.length });
  }
  return out;
};
// the widest spread between two shops for one configuration
const bestTier = p => tiersOf(p).reduce((a, r) => r.hi > r.lo && (!a || r.gap > a.gap) ? r : a, null);
// The front page's saving is measured against the usual price, not the dearest shop: one shop
// listing a bigger model as the 512 GB made a "saving" of 294 000 on a phone nobody overcharges
// for. Three shops at least, or there is no middle to speak of.
const typTier = p => tiersOf(p).filter(r => r.shops >= 3 && r.below > 0)
  .reduce((a, r) => !a || r.below / r.mid > a.below / a.mid ? r : a, null);
const spreadOf = p => bestTier(p)?.gap || 0;
const SORTS = {
  popular: (a, b) => b.popularity - a.popularity,
  price_asc: (a, b) => catalogPrice(a) - catalogPrice(b),
  price_desc: (a, b) => catalogPrice(b) - catalogPrice(a),
  newest: (a, b) => (b.released || '').localeCompare(a.released || ''),
  brand: (a, b) => a.brand.localeCompare(b.brand) || fullName(a).localeCompare(fullName(b)),
  battery: (a, b) => (b.battery?.capacity || 0) - (a.battery?.capacity || 0),
  screen: (a, b) => (b.display?.size || 0) - (a.display?.size || 0),
  savings: (a, b) => spreadOf(b) - spreadOf(a),
  drop: (a, b) => dropPct(b) - dropPct(a) || b.popularity - a.popularity,
  shops: (a, b) => shopCount(offersFor(b)) - shopCount(offersFor(a)),
  ram: (a, b) => topOf(b, 'ram') - topOf(a, 'ram'),
  storage: (a, b) => topOf(b, 'storage') - topOf(a, 'storage')
};
// Deals: biggest real drop first (owner 29 Nov); same % as the card badge
const dropPct = p => { const d = typeof DROPS !== 'undefined' && DROPS.find(x => x.id === p.id); return d ? d.fall / (d.lo + d.fall) : 0; };
const topOf = (p, k) => Math.max(0, ...(p.variants || []).map(v => v[k] || 0));
// A sort is only worth offering when the items on screen actually carry the number: "Battery"
// on a page of desktops sorts nothing, it just puts a dead option in the menu.
const SORT_NEEDS = { battery: p => p.battery?.capacity, screen: p => p.display?.size,
  ram: p => topOf(p, 'ram'), storage: p => topOf(p, 'storage'), savings: p => spreadOf(p), drop: () => onDeals() };   // the menu is built before DROPS loads; every Deals item is a drop
const SORT_ALL = ['popular', 'drop', 'price_asc', 'price_desc', 'savings', 'shops', 'newest', 'brand', 'ram', 'storage', 'battery', 'screen'];
if (!SORT_ALL.includes(st.sort)) st.sort = D.sort;   // a sort key we removed must not survive in saved state
const sortKeys = () => { const v = inView(); return SORT_ALL.filter(k => !SORT_NEEDS[k] || v.some(SORT_NEEDS[k])); };
const sortLabel = k => (X[st.lang].sorts && X[st.lang].sorts[k]) || t('sort.' + k);
// Popularity alone put iPhones, MacBooks and AirPods in almost every early card (owner 4 Dec: "why all
// apple, no samsung"). The default order keeps popularity but lets no brand hold more than 2 of
// any 5 cards in a row; a search, a brand filter or any other sort keeps the plain order.
const mixBrands = (list, win = 5, cap = 2) => {
  const out = [], rest = list.slice();
  while (rest.length) {
    const recent = out.slice(-(win - 1)), seen = b => recent.filter(p => p.brand === b).length;
    let i = 0;
    for (let k = 0; k < Math.min(40, rest.length); k++) if (seen(rest[k].brand) < cap) { i = k; break; }
    out.push(rest.splice(i, 1)[0]);
  }
  return out;
};
const results = () => { const w = String(st.q || '').trim().toLowerCase(), by = SORTS[st.sort] || SORTS.popular;
  const list = DATA.filter(p => matches(p, st)).sort(w && st.sort === 'popular' ? (a, b) => (exactName(b, w) - exactName(a, w)) || by(a, b) : by);
  return !w && (st.sort || 'popular') === 'popular' && !(st.brands || []).length ? mixBrands(list) : list; };
// One merged state per count, not one per product: the spread used to run 1304 times for every
// option in every filter panel, on every repaint.
const cnt = extra => { const s = { ...st, ...extra }; let n = 0; for (const p of DATA) if (matches(p, s)) n++; return n; };

/* ================= spec table ================= */
// A getter that formats a missing field yields "null GB" / "NaN mAh" / "undefined x undefined".
// Both the product page and the comparison read every getter through this, so neither can print
// one - the comparison used to show "undefined × undefined × undefined mm" for 296 products.
const specVal = (get, p) => {
  let v; try { v = get(p); } catch (e) { return null; }
  if (v === true || v === false) return t(v ? 'common.yes' : 'common.no');   // a bare yes/no, e.g. Bluetooth on five Galaxy Tabs
  return v == null || v === '' || /undefined|null|NaN/.test(String(v)) ? null : v;
};
// Legacy importers filled phone-shaped fields for every category. Applicability is
// separate from whether a value happens to exist in that old record.
function specAllowed(key, p) {
  const cat = catOf(p), mobile = ['phone', 'tablet'].includes(cat);
  if (cat === 'smartglasses' && ['f.main_cam', 'f.video', 'f.storage'].includes(key)) return true;
  if (cat === 'camera' && ['f.main_cam', 'f.video', 'f.screen_size', 'f.touch', 'f.chipset'].includes(key)) return true;
  if (cat === 'powerbank' && ['f.capacity', 'f.charging', 'f.wireless'].includes(key)) return true;
  if (['f.main_cam', 'f.ultrawide', 'f.telephoto', 'f.front_cam', 'f.video'].includes(key)) return mobile;
  if (['f.sim', 'f.network', 'f.nfc', 'f.wireless'].includes(key)) return mobile || cat === 'watch';
  if (key === 'f.card_slot') return mobile || cat === 'laptop' || cat === 'camera';
  if (['f.capacity', 'f.charging'].includes(key)) return ['phone', 'tablet', 'laptop', 'watch', 'headphones', 'speaker', 'ereader', 'drone', 'appliance', 'vacuum'].includes(cat);
  if (['f.screen_size', 'f.screen_type', 'f.resolution', 'f.refresh_rate', 'f.ppi', 'f.brightness', 'f.protection', 'f.touch'].includes(key))
    return ['phone', 'tablet', 'laptop', 'watch', 'tv', 'monitor', 'ereader'].includes(cat);
  if (['f.chipset', 'f.process', 'f.cpu', 'f.gpu', 'f.ram', 'f.storage', 'f.os', 'f.updates'].includes(key))
    return ['phone', 'tablet', 'laptop', 'desktop', 'watch', 'console', 'component', 'ereader', 'streamer'].includes(cat);
  return true;
}
const GROUPS = [
  ['sec.glasses', [
    ['f.frame_style', p => p.glasses?.style],
    ['f.lens_type', p => p.glasses?.lens],
    ['f.lens_width', p => p.glasses?.lensWidth && p.glasses.lensWidth + ' ' + u('mm')],
    ['f.glasses_runtime', p => p.glasses?.runtime && p.glasses.runtime + ' ' + x('hS')],
  ]],
  ['sec.appliance', [
    ['f.appliance_type', p => p.appliance?.type && t('appliance.' + p.appliance.type)],
    ['f.appliance_volume', p => p.appliance?.volume ? new Intl.NumberFormat(st.lang).format(p.appliance.volume) + ' ' + t('appliance.litre') : Object.entries(p.appliance?.volumeByVariant || {}).map(([model,volume]) => model + ': ' + new Intl.NumberFormat(st.lang).format(volume) + ' ' + t('appliance.litre')).join(' / ')],
    ['f.appliance_power', p => p.appliance?.power && money(p.appliance.power) + ' ' + u('w')],
    ['f.appliance_power_range', p => p.appliance?.powerRange],
    ['f.appliance_power_source', p => p.appliance?.powerSource && t('appliance.power_source.' + p.appliance.powerSource)],
    ['f.appliance_wet_dry', p => p.appliance?.wetDry == null ? null : p.appliance.wetDry ? t('common.yes') : t('common.no')],
    ['f.appliance_batteries', p => p.appliance?.batteries],
    ['f.appliance_speeds', p => p.appliance?.speeds],
    ['f.appliance_load', p => p.appliance?.load && new Intl.NumberFormat(st.lang).format(p.appliance.load) + ' ' + u('kg')],
    ['f.appliance_btu', p => p.appliance?.btu && money(p.appliance.btu) + ' BTU'],
    ['f.appliance_settings', p => p.appliance?.settings && p.appliance.settings + ' ' + x('setsU')],
    ['f.appliance_temperature', p => p.appliance?.temperature],
    ['f.appliance_programs', p => p.appliance?.programs],
    ['f.appliance_control', p => p.appliance?.control && t('appliance.control.' + p.appliance.control)],
    ['f.appliance_area', p => p.appliance?.area],
    ['f.appliance_airflow', p => p.appliance?.airflow],
    ['f.appliance_filter', p => p.appliance?.filter],
    ['f.appliance_noise', p => p.appliance?.noise],
    ['f.appliance_suction', p => p.appliance?.suction],
    ['f.appliance_dust', p => p.appliance?.dust],
    ['f.appliance_water', p => p.appliance?.water],
    ['f.appliance_pressure', p => p.appliance?.pressure],
    ['f.appliance_compatibility', p => p.appliance?.compatibility],
  ]],
  ['sec.audio', [
    ['f.audio_form', p => p.audio?.form && x('forms')[p.audio.form]],
    ['f.audio_connection', p => p.audio?.conn && x('conns')[p.audio.conn]],
    ['f.audio_anc', p => p.audio?.anc == null ? null : t(p.audio.anc ? 'common.yes' : 'common.no')],
    ['f.audio_frequency', p => p.audio?.frequency],
    ['f.audio_driver', p => p.audio?.driver],
    ['f.audio_impedance', p => p.audio?.impedance],
    ['f.audio_microphone', p => p.audio?.microphone],
  ]],
  ['sec.display', [
    ['f.screen_size', p => p.display.size + '″', p => p.display.size],
    ['f.screen_type', p => p.display.type],
    // 43 entries write the long side first and 10 write it last, which side by side in a
    // comparison reads as two unrelated numbers. Normalised here rather than in the data, so a
    // future scrape cannot reintroduce it: always short x long, the way every spec sheet lists it.
    ['f.resolution', p => { const r = p.display?.resolution; if (!r) return null;
      // ...short x long for what you hold upright (a phone, a watch); a TV, monitor, laptop or
      // tablet sheet writes the long side first - 3840×2160 - and "2160×3840" reads as a typo.
      const m = /^(\d+)\s*[x×]\s*(\d+)$/.exec(String(r).trim());
      if (!m) return r;
      const [a, b] = [Math.min(+m[1], +m[2]), Math.max(+m[1], +m[2])];
      return /^(phone|watch)$/.test(p.category) ? a + '×' + b : b + '×' + a; }],
    ['f.refresh_rate', p => p.display.refresh + ' ' + u('hz'), p => p.display.refresh, 1],
    ['f.ppi', p => p.display.ppi && p.display.ppi + ' ppi', p => p.display.ppi, 1],
    ['f.brightness', p => p.display.brightness && money(p.display.brightness) + ' ' + u('nit'), p => p.display.brightness, 1],
    ['f.dimming_zones', p => p.display?.localDimmingZones && money(p.display.localDimmingZones)],
    ['f.protection', p => p.display?.protection],
    ['f.touch', p => p.display?.touch == null ? null : p.display.touch ? t('common.yes') : t('common.no')]
  ]],
  ['sec.performance', [
    ['f.chipset', p => p.chipset.name],
    ['f.process', p => p.chipset.process],
    ['f.cpu', p => p.chipset.cpu],
    ['f.gpu', p => p.graphics?.name || p.chipset?.gpu],
  ]],
  ['sec.memory', [
    // an item with nothing to choose (earbuds) or no RAM figure (a watch) shows no row at all
    ['f.ram', p => { const v = [...new Set((p.variants || []).map(x => x.ram))].filter(x => x != null && x > 0);
      return v.length ? v.some(x => x < 1) ? v.map(x => gb(x)).join(' / ') : v.join(' / ') + ' ' + u('gb') : null; }, p => topOf(p, 'ram'), 1],
    ['f.storage', p => { const v = [...new Set((p.variants || []).map(x => x.storage))].filter(x => x != null);
      return v.length ? v.map(x => gb(x, p.variantUnit)).join(' / ') : null; }, p => topOf(p, 'storage'), 1],
    ['f.card_slot', p => p.cardSlot == null ? null : p.cardSlot ? t('common.yes') : t('common.no')]
  ]],
  ['sec.camera', [
    ['f.main_cam', p => p.camera.main],
    ['f.ultrawide', p => p.camera.ultrawide],
    ['f.telephoto', p => p.camera.telephoto],
    ['f.front_cam', p => p.camera.front],
    ['f.video', p => p.camera.video]
  ]],
  ['sec.battery', [
    ['f.runtime', p => p.battery?.life],
    ['f.charge_time', p => p.battery?.chargeTime],
    // a laptop's battery is rated in watt-hours (70 Wh), not milliamp-hours - "70 mAh" read as a typo
    ['f.capacity', p => p.battery.capacity > 0 ? (p.category === 'laptop' ? new Intl.NumberFormat(st.lang, { maximumFractionDigits: 1 }).format(p.battery.capacity) : money(p.battery.capacity)) + ' ' + u(p.category === 'laptop' ? 'wh' : 'mah') : null, p => p.battery.capacity, 1],
    ['f.charging', p => p.battery.wired && p.battery.wired + ' ' + u('w'), p => p.battery.wired, 1],
    ['f.wireless', p => p.battery?.capacity == null ? null : p.battery.wireless ? p.battery.wireless + ' ' + u('w') : t('common.no'), p => p.battery?.wireless, 1]
  ]],
  ['sec.body', [
    ['f.dimensions', p => `${p.body.height} × ${p.body.width} × ${p.body.thickness} ${u('mm')}`, p => p.body.thickness, -1],
    ['f.weight', p => p.body.weight + ' ' + u('g'), p => p.body.weight, -1],
    ['f.materials', p => p.body.materials],
    ['f.ip_rating', p => p.body.ip]
  ]],
  ['sec.connectivity', [
    ['f.network', p => p.connectivity.network],
    ['f.wifi', p => p.connectivity.wifi],
    ['f.bluetooth', p => p.connectivity.bluetooth],
    ['f.nfc', p => p.connectivity?.nfc == null ? null : p.connectivity.nfc ? t('common.yes') : t('common.no')],
    ['f.sim', p => p.connectivity.sim],
    ['f.ports', p => p.connectivity.ports]
  ]],
  ['sec.software', [
    ['f.os', p => p.os],
    ['f.updates', p => p.updates],
    ['f.released', p => relDate(p.released)]
  ]]
];

// Every product carries `unsure`: the list of fields whose value was not confirmed from the
// maker's own sheet. The data has recorded that from the start and the page has been printing
// those figures as fact. This says which field each spec row reads, so the ones that are not
// certain are marked as not certain. A row with no entry here has nothing to be unsure about.
const FIELD_OF = {
  'f.appliance_type': 'appliance.type', 'f.appliance_volume': 'appliance.volume',
  'f.appliance_wet_dry': 'appliance.wetDry',
  'f.appliance_power_range': 'appliance.powerRange',
  'f.appliance_power_source': 'appliance.powerSource', 'f.appliance_batteries': 'appliance.batteries', 'f.appliance_speeds': 'appliance.speeds',
  'f.appliance_load': 'appliance.load', 'f.appliance_btu': 'appliance.btu', 'f.appliance_settings': 'appliance.settings',
  'f.appliance_power': 'appliance.power', 'f.appliance_temperature': 'appliance.temperature',
  'f.appliance_programs': 'appliance.programs', 'f.appliance_control': 'appliance.control',
  'f.screen_size': 'display.size', 'f.screen_type': 'display.type', 'f.resolution': 'display.resolution',
  'f.refresh_rate': 'display.refresh', 'f.ppi': 'display.ppi', 'f.brightness': 'display.brightness',
  'f.protection': 'display.protection', 'f.touch': 'display.touch',
  'f.chipset': 'chipset.name', 'f.process': 'chipset.process', 'f.cpu': 'chipset.cpu',
  'f.gpu': 'graphics.name', 'f.card_slot': 'cardSlot',
  'f.main_cam': 'camera.main', 'f.ultrawide': 'camera.ultrawide', 'f.telephoto': 'camera.telephoto',
  'f.front_cam': 'camera.front', 'f.video': 'camera.video',
  'f.capacity': 'battery.capacity', 'f.charging': 'battery.wired', 'f.wireless': 'battery.wireless',
  'f.weight': 'body.weight', 'f.materials': 'body.materials', 'f.ip_rating': 'body.ip',
  'f.network': 'connectivity.network', 'f.wifi': 'connectivity.wifi', 'f.bluetooth': 'connectivity.bluetooth',
  'f.nfc': 'connectivity.nfc', 'f.sim': 'connectivity.sim', 'f.ports': 'connectivity.ports',
  'f.os': 'os', 'f.updates': 'updates', 'f.released': 'released',
};
// A whole block can be flagged ('connectivity', 'battery'), which covers every row inside it.
const unsureRow = (p, key) => {
  const f = FIELD_OF[key];
  if (!f) return false;
  const u = p.unsure || [];
  return u.includes(f) || u.includes(f.split('.')[0]);
};


/* ================= chrome ================= */
const ICON_CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
function languageHref(lang) {
  const pre = lang === 'hy' ? '/' : '/' + lang + '/';
  const route = location.hash || '#/';
  const product = route.match(/^#\/p\/([a-z0-9-]+)$/);
  const category = route.match(/^#\/c\/([a-z0-9-]+)(?:\/([a-z_]+))?$/);
  const article = route.match(/^#\/blog(?:\/([a-z0-9-]+))?$/);
  return pre + (product ? 'p/' + product[1] + '/' : category ? 'c/' + category[1] + '/' + (category[2] ? category[2].replace(/_/g, '-') + '/' : '') : article ? 'b/' + (article[1] ? article[1] + '/' : '') : '');
}
function paintChrome() {
  document.documentElement.lang = st.lang;
  if (st.theme === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = st.theme;
  const LANG_LBL = { hy: 'ՀԱՅ', ru: 'РУС', en: 'ENG' };
  $('#langs').classList.remove('open');
  $('#langs').innerHTML = `<button type="button" class="lang-btn" aria-haspopup="true" aria-expanded="false" aria-label="${esc(t('common.language') || 'Language')}: ${LANG_LBL[st.lang]}">${LANG_LBL[st.lang]}<i aria-hidden="true"></i></button><span class="lang-list">`
    + ['hy', 'ru', 'en'].map(l =>
    `<a href="${languageHref(l)}" data-lang="${l}" lang="${l}" hreflang="${l}"${st.lang === l ? ' aria-current="page"' : ''}>${LANG_LBL[l]}</a>`).join('') + '</span>';
  const ms = $('#msrchBtn'); if (ms) ms.setAttribute('aria-label', t('nav.search_placeholder'));
  $('#mDeal')?.setAttribute('aria-label', DEALS_L[st.lang] || DEALS_L.en); $('#mCat')?.setAttribute('aria-label', t('nav.catalog')); $('#mCmp')?.setAttribute('aria-label', t('nav.compare'));
  const cur = (el, on) => { if (!el) return; if (on) el.setAttribute('aria-current', 'page'); else el.removeAttribute?.('aria-current'); };
  cur($('#mDeal'), location.hash === '#/deals'); cur($('#mCat'), /^#\/(c\/|catalog|construct)/.test(location.hash)); cur($('#mCmp'), location.hash === '#/compare');
  const tb = $('#themeBtn');
  tb.setAttribute('aria-label', t('common.theme') + ': ' + st.theme);
  tb.setAttribute('title', t('common.theme'));
  $('#skipLink').textContent = t('common.skip');
  $('#srchLbl').textContent = t('nav.search_placeholder');
  $('#q').setAttribute('aria-label', t('nav.search_placeholder'));
  $('#q').placeholder = hint();
  const go = $('#qgo'); if (go) go.setAttribute('aria-label', t('nav.search_placeholder'));
  if ($('#q').value !== st.q) $('#q').value = st.q;
  const h = location.hash.replace(/^#/, '') || '/';
  // The logo is home and always has been, so a second link to it in the nav said nothing. What
  // the nav is for is the two places you cannot otherwise reach: the chooser, which is where
  // "Catalog" now goes, and the comparison.
  $('#nav').innerHTML =
    `<a class="nav-deal" href="#/deals" ${h === '/deals' ? 'aria-current="page"' : ''}><span>${esc(DEALS_L[st.lang] || DEALS_L.en)}</span><i aria-hidden="true"></i><i aria-hidden="true"></i></a>` +
    `<a href="#/catalog" ${['/catalog', '/construct'].includes(h) ? 'aria-current="page"' : ''}>${esc(t('nav.catalog'))}</a>` +
    `<a href="#/compare" ${h === '/compare' ? 'aria-current="page"' : ''}>${x('navCmpShort') ? `<span class="nl">${esc(t('nav.compare'))}</span><span class="ns">${esc(x('navCmpShort'))}</span>` : esc(t('nav.compare'))}`
    + `<span class="c" id="cmpN">${st.cmp.length || ''}</span></a>`
    + (typeof BLOG !== 'undefined' && BLOG.length ? `<a href="#/blog" ${h.startsWith('/blog') ? 'aria-current="page"' : ''}>${esc(t('nav.blog'))}</a>` : '')
    + `<a href="#/contact" ${h === '/contact' ? 'aria-current="page"' : ''}>${esc(t('nav.coop'))}</a>`;
  paintCmpCount();
  $('#foot').innerHTML = `<b>Better.am</b>${updatedOn() ? `<span>${esc(x('updated'))} ${esc(updatedOn())}</span>` : ''}<span class="ft-note">${esc(NOTSHOP[st.lang] || NOTSHOP.en)}</span>`
    + `<span class="ft-links"><a href="/${st.lang === 'hy' ? '' : st.lang + '/'}about/">${({hy:'Մեր մասին',ru:'О нас',en:'About'})[st.lang]}</a><a href="/${st.lang === 'hy' ? '' : st.lang + '/'}contact/">${esc(t('nav.contact'))}</a><a href="/${st.lang === 'hy' ? '' : st.lang + '/'}privacy/">${esc(t('nav.privacy'))}</a><a href="/${st.lang === 'hy' ? '' : st.lang + '/'}terms/">${esc(t('nav.terms'))}</a>${typeof window.gtag === 'function' ? `<button type="button" class="analytics-settings" data-analytics-settings>${({hy:'Վիճակագրության կարգավորումներ',ru:'Настройки статистики',en:'Analytics settings'})[st.lang]}</button>` : ''}</span><span class="ft-soc"><a href="https://www.facebook.com/profile.php?id=61595532145841" target="_blank" rel="noopener" aria-label="Facebook"><svg viewBox="0 0 256 256" aria-hidden="true"><path fill="currentColor" d="M256 128C256 57.3 198.7 0 128 0S0 57.3 0 128c0 63.9 46.8 116.8 108 126.4V165H75.5v-37H108V99.8c0-32.1 19.1-49.8 48.3-49.8 14 0 28.7 2.5 28.7 2.5V84h-16.1c-15.9 0-20.9 9.9-20.9 20V128h35.5l-5.7 37H148v89.4c61.2-9.6 108-62.5 108-126.4"/></svg></a><a href="https://www.instagram.com/better__am/" target="_blank" rel="noopener" aria-label="Instagram"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1.1" fill="currentColor" stroke="none"/></svg></a></span>`;
}
// The compare bar is gone: picking a product goes straight to the comparison, so a second copy
// of the same list pinned over the page was doing nothing but covering the last row. The header
// button that duplicated it is gone too - one way in, the nav link, which now carries the count.
// What is kept is the dimming of cards that cannot join, and the one message that has to be
// said out loud when a pick is refused.
// The badge is the thing being watched when a product is added, and it was changing silently -
// the toast said what happened somewhere else on the page. It pops only when the count GOES UP,
// so removing one, or a plain re-render, stays quiet.
let lastCmpN = 0;
function paintCmpCount() {
  const el = $('#cmpN');
  if (!el) return;
  // The badge lives in the nav now, which render() rewrites, so the previous count cannot be
  // read back off the element - a re-render would always look like no change. Keep it here.
  const was = lastCmpN;
  lastCmpN = st.cmp.length;
  el.textContent = st.cmp.length || '';
  for (const b of document.querySelectorAll('.p2-cmp b')) b.textContent = st.cmp.length || '';
  if (st.cmp.length <= was) return;
  el.classList.remove('pop');
  void el.offsetWidth;          // restart the animation rather than let it be ignored
  el.classList.add('pop');
  // drop the class once it has played, so the element does not carry a spent state around
  el.addEventListener('animationend', () => el.classList.remove('pop'), { once: true });
}
function paintTray() {
  paintCmpCount();
  const mn = $('#mCmpN'); if (mn) { mn.textContent = st.cmp.length || ''; mn.hidden = !st.cmp.length; }
  const selection = $('#compareSelection');
  if (selection) {
    const show = st.cmp.length > 0 && location.hash !== '#/compare';
    selection.hidden = !show;
    selection.innerHTML = `<span class="cs-thumbs">${st.cmp.slice(0, 4).map(id => byId(id) ? `<img src="${esc(THUMB(id))}" alt="${esc(byId(id).name)}">` : '').join('')}</span><a class="btn primary" href="#/compare">${esc(t('nav.compare'))} <span>${st.cmp.length}</span> →</a><button type="button" class="cs-clear" data-cs-clear="1" aria-label="${esc(t('common.reset'))}">×</button>`;
    document.body.classList.toggle('has-compare-selection', show);
  }
  const lock = st.cmp.length ? catOf(byId(st.cmp[0])) : '';
  $$('[data-cat][data-cmp]').forEach(b =>
    b.classList.toggle('off', !!lock && b.dataset.cat !== lock));
}
// the compare limit used to fire a browser alert(); say it in the tray instead
// BOTH timers have to be cancelled when a second message arrives: the inner one belongs to the
// previous message and, left running, hides the new message about a second after it appears.
let trayMsgT, trayHideT;
function trayMsg(text) {
  const el = $('#traymsg'); if (!el) return;
  clearTimeout(trayMsgT); clearTimeout(trayHideT);
  el.textContent = text; el.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
  trayMsgT = setTimeout(() => {
    el.classList.remove('on');
    trayHideT = setTimeout(() => { el.hidden = true; }, 250);   // hide after the fade, not during
  }, 3000);
}
const catOf = p => (p.category || 'phone');
function toggleCmp(id) {
  const i = st.cmp.indexOf(id);
  if (i >= 0) st.cmp.splice(i, 1);
  else if (st.cmp.length >= MAXCMP) { trayMsg(t('compare.max_reached')); return false; }
  // A laptop beside a pair of earbuds compares nothing - every row of the table is blank on one
  // side. The first pick sets the type and the rest of the grid dims to match.
  else if (st.cmp.length && catOf(byId(st.cmp[0])) !== catOf(byId(id))) {
    trayMsg(t('compare.same_category')); return false;
  }
  else {
    st.cmp.push(id);
    st.cmpConfigs[id] = SEL.id === id ? { ...SEL } : initialConfig(byId(id));
    // the plus reads as "compare this", so it goes there - the compare page carries its own
    // add slot, which is where the second and third picks come from
  }
  save(); paintTray();
  const on = st.cmp.includes(id), nm = fullName(byId(id));
  $$(`[data-cmp="${id}"]`).forEach(b => {
    b.setAttribute('aria-pressed', on);
    // aria-pressed alone leaves a screen reader saying "Add to compare, pressed"
    b.setAttribute('aria-label', `${on ? t('detail.in_compare') : t('detail.add_compare')}: ${nm}`);
  });
  return true;
}

/* ================= filter bar ================= */
// Filter steps are read off the items on screen. The old fixed lists ([4,6,8,12,16] RAM,
// [64,128,256,512] storage) could not offer the 24 GB and 2 TB the laptops brought in, and
// offered 64 GB to a category whose smallest phone is 128.
// A threshold a person would say: '4 000 mAh or more', not '4 288 mAh or more'. Rounding DOWN keeps
// every product the exact value matched, so the counts beside the options stay true.
const niceDown = v => v >= 1000 ? Math.floor(v / 500) * 500 : v >= 100 ? Math.floor(v / 50) * 50 : v >= 20 ? Math.floor(v / 5) * 5 : Math.floor(v);
const steps = (get, nice) => {
  // the smallest value matches everything that has the spec, so it only repeats "All"
  const all = inView().flatMap(get).filter(n => typeof n === 'number' && n > 0).map(n => nice ? niceDown(n) : n).sort((a, b) => a - b);
  const v = [...new Set(all)].slice(1);
  if (v.length <= 6) return v;
  // Discrete specs (RAM, storage, Hz, megapixels) are few named steps: keep them evenly sampled
  // so 32 and 64 GB are still offered on laptops where most have 16.
  if (!nice) return [...new Set(Array.from({ length: 6 }, (_, i) => v[Math.round(i * (v.length - 1) / 5)]))];
  // Sampled where the PRODUCTS are, not evenly across distinct values: phone batteries crowd
  // around 5 000 mAh, and even spacing over 1 000-9 000 skipped the one figure most people
  // compare (2026-10-24). Six cut points at product quantiles, always above the smallest value.
  const cuts = [...new Set(Array.from({ length: 6 }, (_, i) => all[Math.min(all.length - 1, Math.round((i + 1) * all.length / 7))]))];
  return cuts.filter(c => c > all[0]);
};
// every product in view is a watch -> the variant number is a case size, not a capacity
const viewUnit = () => {
  // only the items that actually supply a number get a say: a band with no variants at all
  // was dragging the whole watch category back to gigabytes.
  const p = inView().filter(q => (q.variants || []).some(v => v.storage != null));
  return p.length && p.every(q => q.variantUnit === 'mm') ? 'mm' : undefined;
};
// Ticking a box used to filter the page under you, so choosing three brands meant three reloads
// of the grid and two of them were views nobody asked for. The ticks are now just ticks until
// Apply, which is what a multi-select has always meant everywhere else.
const APPLY = key => `<div class="fapply"><button type="button" class="fclear" data-clear="${key}">${
  esc(x('clearF'))}</button><button type="button" class="fgo" data-apply="${key}">${esc(x('applyF'))}</button></div>`;
// Keep unopened controls out of the HTML parser as well as the active DOM.
// The prerendered homepage carries only the summaries; options are made on demand.
const filterBodies = new Map();
const drop = (key, label, body, right) => {
  filterBodies.set(key, body + (right ? '' : APPLY(key)));
  return `<details class="fdrop${right ? ' r' : ''}" data-drop="${key}"><summary>${esc(label)}${ICON_CHEV}</summary><div class="panel"><template data-filter-options></template></div></details>`;
};
const radios = (key, vals, fmt) =>
  `<label class="opt"><input type="radio" name="r-${key}" data-f="${key}" value="0"><span>${esc(x('any'))}</span></label>` +
  vals.map(v => `<label class="opt"><input type="radio" name="r-${key}" data-f="${key}" value="${v}"><span>${esc(fmt(v))}</span><span class="n num" data-cnt="${key}:${v}"></span></label>`).join('');
// A list longer than a panel is tall gets a search box: forty brands is a scroll to find one.
const FIND_AT = 8;
const boxes = (key, vals, fmt) => (vals.length >= FIND_AT
  ? `<input type="search" class="fsearch" data-fs="1" placeholder="${esc(x('findL'))}" aria-label="${esc(x('findL'))}" autocomplete="off">` : '') + vals.map(v =>
  `<label class="opt"><input type="checkbox" data-f="${key}" value="${esc(String(v))}"><span>${esc(fmt(v))}</span><span class="n num" data-cnt="${key}:${esc(String(v))}"></span></label>`).join('');

// A filter earns its place only if the items in view actually differ on it. Deriving that
// from the data means a new category never needs a hand-written filter list. Only what a shop
// sells today counts: the grid hides the rest (hayMatch), so a brand or CPU taken from them was
// an option that emptied the page - Meta, Starlink and Karcher all did (2026-10-24).
// Asked once per filter while a bar is built (varies() and the max steps call it too): kept for
// the rest of the current task only, so nothing can read a stale list after the data changes.
let IN_VIEW = null;
function inView() {
  if (IN_VIEW && IN_VIEW.cat === st.cat && IN_VIEW.data === DATA) return IN_VIEW.list;
  const list = DATA.filter(p => (!st.cat || (p.category || 'phone') === st.cat) && hasReal(p));
  if (!IN_VIEW) queueMicrotask(() => { IN_VIEW = null; });
  IN_VIEW = { cat: st.cat, data: DATA, list };
  return list;
}
function varies(get) { return new Set(inView().map(get).filter(v => v != null && v !== '')).size > 1; }
// The values a tick-list offers: only the ones something in view actually has, so "Submersible"
// is not offered on a page where nothing is waterproof.
function setVals(k, f, pool) {
  if (k === 'shop') return [...new Set(pool.flatMap(p => offersFor(p).map(o => o.shop)))]
    .sort((a, b) => shopName(a).localeCompare(shopName(b)));
  const have = new Set(pool.flatMap(p => f.all ? f.all(p, st) : [f.of(p, st)]).filter(v => v != null && v !== ''));
  return (f.vals ? f.vals() : [...have].sort()).filter(v => have.has(v));
}
// One filter's control - or nothing at all, when the category is never asked this question or
// every item in view answers it the same way.
// A filter most of the section has no value for is a trap: an item with no figure drops out the
// moment the filter is on, so "battery life 5 h+" hid 166 of 178 headphones for lack of data, not
// because they last less (tools/filter-check.mjs, 2026-10-09). Offered only when half the section
// can answer. Flags and yes/no read a missing value as "no", and only wired models have a plug.
function covered(k, pool) {
  const f = FILT[k];
  if (k === 'brand' || k === 'shop' || k === 'hplug' || f.kind === 'flag' || f.kind === 'yn') return true;
  const has = v => v != null && v !== '' && !(typeof v === 'number' && !v);
  // A filter that only one kind of item can answer (a washer's load, an air conditioner's BTU) is
  // measured against that kind, not the whole section: fridges have no load to state.
  const live = pool.filter(hasReal).filter(p => !f.scope || f.scope(p));
  // Two in five, not half (2026-10-24): 45% of laptops state a refresh rate and 45% of vacuums a
  // wattage - the gaming laptops and the corded vacuums, exactly the buyers who ask.
  return !live.length || live.filter(p => f.all ? f.all(p, st).some(has) : has(f.of(p, st))).length * 5 >= live.length * 2;
}
function fdrop(k, pool) {
  const f = FILT[k];
  if (!askable(k) || !covered(k, pool)) return '';
  if (f.kind === 'flag') return varies(p => f.of(p, st))
    ? `<button class="toggle" data-f="${k}" aria-pressed="false">${esc(f.label())}</button>` : '';
  if (f.kind === 'min') {
    const vals = steps(p => f.all ? f.all(p) : [f.of(p, st)], f.nice);
    return vals.length && varies(p => f.of(p, st)) ? drop(k, f.label(), radios(k, vals, f.fmt)) : '';
  }
  if (f.kind === 'yn') return varies(p => f.of(p, st))
    ? drop(k, f.label(), radios(k, [1, 2], v => v === 1 ? t('common.yes') : t('common.no'))) : '';
  if (f.kind === 'max') {
    // rounded up to a step a person would say - "up to 1.6 kg", not "up to 1 587 g" - and the
    // heaviest dropped, since "up to the heaviest" is just All again
    const r = v => { const s = v >= 1000 ? 100 : v >= 100 ? 10 : 1; return Math.ceil(v / s) * s; };
    const all = [...new Set(inView().map(p => f.of(p, st)).filter(v => v > 0).map(r))].sort((a, b) => a - b).slice(0, -1);
    const vals = all.length <= 6 ? all : [...new Set(Array.from({ length: 6 }, (_, i) => all[Math.round(i * (all.length - 1) / 5)]))];
    return vals.length && varies(p => f.of(p, st)) ? drop(k, f.label(), radios(k, vals, v => x('max') + ' ' + f.fmt(v))) : '';
  }
  const vals = setVals(k, f, pool);
  return vals.length > 1 ? drop(k, f.label(), boxes(k, vals, f.fmt)) : '';
}
// The catalogue builds the bar and the filter form builds it again a moment later for the same
// state; on a phone each build was ~40 ms of a tap. The same state gives the same bar, so the
// second one is the first one. filterBodies is filled by a build, so an emptied map rebuilds.
let FBAR_MEMO = null;
function filterBar() {
  const key = JSON.stringify([bxFilterSignature(), st.q, st.sort, st.fopen, PMIN, PMAX, onDeals(), DATA.length]);
  if (FBAR_MEMO && FBAR_MEMO.key === key && FBAR_MEMO.data === DATA && filterBodies.size) return FBAR_MEMO.html;
  const html = filterBarBuild();
  FBAR_MEMO = { key, data: DATA, html };
  return html;
}
function filterBarBuild() {
  const pool = inView();
  // On a phone the same bar is a sheet from the bottom: a head to close it, and at the foot one
  // button that applies every panel at once and says how many results that will be.
  let h = `<div class="fbar${st.fopen ? '' : ' folded'}" id="fbar"><div class="fsheet-hd"><b>${esc(x('filtersT'))}</b>`
    + `<button type="button" data-fsclose="1" aria-label="${esc(x('closeL'))}">×</button></div>`;
  h += fdrop('brand', pool);
  h += drop('price', t('filter.price'), `<div class="rngbox"><div class="rng"><span class="track"></span><span class="fill"></span>
      <input type="range" data-f="pmin" min="${PMIN}" max="${PMAX}" step="5000" aria-label="${esc(t('common.from'))}">
      <input type="range" data-f="pmax" min="${PMIN}" max="${PMAX}" step="5000" aria-label="${esc(t('common.to'))}"></div>
      <div class="rngv"><span class="num" data-rng="min"></span><span class="num" data-rng="max"></span></div></div>`);
  // In the order the section asks them, so a headphone's Type comes before its battery life and a
  // folded bar still shows the question that matters most. Shop and anything else askable follow.
  const order = [...new Set([...(ASK[st.cat] || []), ...Object.keys(FILT)])].filter(k => k !== 'brand');
  for (const k of order) if (FILT[k]) h += fdrop(k, pool);
  // "All filters" sits in the row it opens, styled like "More sections" above it. Folding hides
  // the extra filters, never this button (see .fbar.folded > .fmore).
  const nf = activeFilterCount();
  h += `<button class="fmore cmore" data-fmore="1" aria-expanded="${st.fopen ? 'true' : 'false'}">
    ${esc(st.fopen ? x('filtersHide') : x('filtersShow'))}${nf ? ` <b>${nf}</b>` : ''}
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>`;
  h += `<span class="spacer"></span>`;
  h += drop('sort', `${t('sort.label')}: ${sortLabel(st.sort)}`, sortKeys().map(s =>
    `<label class="opt"><input type="radio" name="r-sort" data-f="sort" value="${s}"><span>${esc(sortLabel(s))}</span></label>`).join(''), true);
  return h + `<div class="fsheet-ft"><button type="button" class="fsclr" data-rm="all">${esc(t('common.reset'))}</button><button type="button" class="fsgo" id="fsgo" data-fsgo="1">${esc(x('showN').replace('{n}', results().length))}</button></div>`
    + `</div>`;
}
// how many filters are actually narrowing the list right now - shown on the button so a folded
// bar can never hide the fact that something is filtering
function activeFilterCount() {
  let n = (st.pmin > PMIN || st.pmax < PMAX) ? 1 : 0;
  for (const k in FILT) n += FILT[k].kind === 'set' ? (st[FILT[k].arr] || []).length : (st[k] ? 1 : 0);
  return n;
}
// Read what the panel is showing into the state, close it, and redraw once.
// Things that slide or pop open used to snap shut (owner, 4 Dec 2026: "very bad return
// animation"). outro() plays the way out - the entrance backwards, a little faster, easing in -
// and only then runs done(), which hides the thing. Reduced motion keeps just the fade.
function outro(el, frames, ms, done, easing = 'cubic-bezier(.4,0,1,1)') {
  if (!el || !el.animate || !el.getClientRects().length) { done(); return null; }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) frames = [{ opacity: 1 }, { opacity: 0 }];
  const a = el.animate(frames, { duration: ms, easing, fill: 'forwards' });
  a.onfinish = () => { done(); a.cancel(); };   // hide first, then drop the held last frame
  return a;
}
let sheetOut = [];
const stopSheetOut = () => { sheetOut.forEach(a => a?.cancel()); sheetOut = []; };
// <details> open and shut the same way: a floating panel pops in and fades back out, an
// accordion grows to its height and folds back to its summary.
function foldDetails(d, open) {
  if (d._out) { d._out.cancel(); d._out = null; if (open) return; }   // tapped again mid-close: stay open
  const pn = d.querySelector(':scope > .panel');
  const floating = pn && /^(absolute|fixed)$/.test(getComputedStyle(pn).position);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const from = d.offsetHeight;
  d._in?.cancel(); d._in = null;
  if (open) {
    if (d.open) return;
    d.open = true;
    if (floating || calm || !d.animate) return;   // the panel's own CSS pop plays
    const to = d.offsetHeight;
    d.style.overflow = 'hidden';
    d._in = d.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' });
    d._in.onfinish = d._in.oncancel = () => { d.style.overflow = ''; d._in = null; };
    return;
  }
  if (!d.open) return;
  const shut = () => { d._out = null; d.style.overflow = ''; d.open = false; };
  if (floating) { d._out = outro(pn, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-4px) scale(.985)' }], 120, shut); return; }
  const sm = d.querySelector(':scope > summary'), cs = getComputedStyle(d);
  if (calm || !sm) { shut(); return; }
  const to = sm.offsetHeight + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
  d.style.overflow = 'hidden';
  d._out = d.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration: 180, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
  d._out.onfinish = () => { const a = d._out; shut(); a?.cancel(); };
  d._out.oncancel = () => { d.style.overflow = ''; };
}
document.addEventListener('click', e => {
  const sm = e.target.closest?.('details > summary');
  if (!sm || e.defaultPrevented || e.button) return;
  e.preventDefault();
  const d = sm.parentNode;
  foldDetails(d, !d.open || !!d._out);
});
function openSheet() {
  stopSheetOut();
  document.documentElement.classList.add('fs-open');
  if(document.querySelector('.bx-filter-sidebar'))return; // The visible form owns its draft controls.
  // Groups start closed (owner, 2026-10-02): opened all at once, Brand alone was a screen of
  // ticks before Price. A group with a filter already set opens, so what is applied is seen.
  $$('#fbar .fdrop:not(.r)').forEach(d => {
    const k = d.dataset.drop, f = FILT[k];
    d.open = k === 'price' ? st.pmin > PMIN || st.pmax < PMAX
      : f?.kind === 'set' ? !!st[f.arr]?.length : !!st[k];
  });
  paintDraftCount(null);
  $('#fbar')?.focus?.();
}
// Closing without "Show" throws the drafts away: the boxes go back to what is applied.
function closeSheet(fromY = 0, fromA = 1, ms = 200) {
  const html = document.documentElement;
  if (!html.classList.contains('fs-open') || sheetOut.length) return;
  $$('#fbar .fdrop').forEach(d => { d.open = false; d.classList.remove('dirty'); });
  syncFilters();
  // the sheet slides back down and the scrim fades; the class goes only once they are out
  const sheet = $$('.bx-filter-sidebar, #fbar').find(el => el.getClientRects().length && getComputedStyle(el).position === 'fixed');
  if (!sheet) { html.classList.remove('fs-open'); return; }
  const ez = fromY ? 'linear' : undefined;   // a let-go sheet keeps the finger's speed
  sheetOut = [outro($('.fscrim'), [{ opacity: fromA }, { opacity: 0 }], ms, () => {}, ez),
    outro(sheet, [{ transform: fromY ? `translateY(${fromY}px)` : 'none' }, { transform: 'translateY(100%)' }], ms, () => { sheetOut = []; html.classList.remove('fs-open'); }, ez)];
  sheet.style.transform = ''; const sc = $('.fscrim'); if (sc) sc.style.opacity = '';
}
// Phones: the filter sheet follows a finger pulling it down - from its header, or anywhere once its list
// is scrolled to the top - and a long or quick pull closes it, like the product page (owner 5 Dec).
(() => {
  const touch = matchMedia('(hover:none) and (pointer:coarse)');
  let el = null, on = false, y0 = 0, x0 = 0, dy = 0, py = 0, pt = 0, v = 0;
  const sheet = () => $$('.bx-filter-sidebar, #fbar').find(x => x.getClientRects().length && getComputedStyle(x).position === 'fixed');
  document.addEventListener('touchstart', e => {
    on = false; el = null;
    if (!touch.matches || e.touches.length !== 1 || sheetOut.length || !document.documentElement.classList.contains('fs-open')) return;
    const sh = sheet(); if (!sh || !sh.contains(e.target) || e.target.closest('input,textarea,select')) return;
    el = sh; on = null; y0 = py = e.touches[0].clientY; x0 = e.touches[0].clientX; pt = e.timeStamp; dy = v = 0;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!el || on === false) return;
    const t = e.touches[0];
    if (on === null) {   // decide once: down, mostly vertical, with nothing above to scroll back to
      const ddy = t.clientY - y0, ddx = t.clientX - x0;
      if (Math.abs(ddy) < 8 && Math.abs(ddx) < 8) return;
      on = ddy > 0 && ddy > Math.abs(ddx) * 1.2 && el.scrollTop <= 0; if (!on) return;
      y0 = t.clientY; el.style.willChange = 'transform';
    }
    e.preventDefault();
    dy = Math.max(0, t.clientY - y0);
    if (e.timeStamp > pt) { v = (t.clientY - py) / (e.timeStamp - pt); py = t.clientY; pt = e.timeStamp; }
    el.style.transform = dy ? `translateY(${dy}px)` : '';
    const sc = $('.fscrim'); if (sc) sc.style.opacity = 1 - Math.min(1, dy / el.offsetHeight);
  }, { passive: false });
  const end = () => {
    const sh = el; el = null; if (!on || !sh) { on = false; return; } on = false;
    sh.style.willChange = '';
    const h = sh.offsetHeight, sc = $('.fscrim');
    if (dy > Math.min(140, h * .25) || (dy > 40 && v > .45)) {
      // carry on at the finger's speed, so the sheet never stops where it was let go
      closeSheet(dy, sc ? +sc.style.opacity || 0 : 1, Math.min(260, Math.max(120, (h - dy) / Math.max(1.6, v))));
      bxCloseFilterFocus(); return;
    }
    sh.style.transform = ''; if (sc) sc.style.opacity = '';
    if (dy) { sh.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
      sc?.animate([{ opacity: 1 - Math.min(1, dy / h) }, { opacity: 1 }], { duration: 260 }); }
  };
  document.addEventListener('touchend', end); document.addEventListener('touchcancel', end);
})();
// What a panel is showing, as the state it would produce - read without committing anything,
// so the Apply button can say how many results it leads to before it is pressed.
function panelDraft(panel, key) {
  if (key === 'price') {
    const lo = +panel.querySelector('input[data-f="pmin"]')?.value;
    const hi = +panel.querySelector('input[data-f="pmax"]')?.value;
    return { pmin: Math.min(lo, hi), pmax: Math.max(lo, hi) };
  }
  const f = FILT[key];
  if (f && f.kind === 'set') return { [f.arr]: [...panel.querySelectorAll('input[type="checkbox"]:checked')].map(i => i.value) };
  if (f) { const r = panel.querySelector('input[type="radio"]:checked'); return { [key]: r ? +r.value : 0 }; }
  return {};
}
const draftAll = () => Object.assign({}, ...$$('.fdrop.dirty:not(.r)').map(pn => panelDraft(pn, pn.dataset.drop)));
// e-catalog puts the count next to the box you just ticked; here it is on the button you press.
function paintDraftCount(panel) {
  const one = panel ? panelDraft(panel, panel.dataset.drop) : {};
  const all = { ...draftAll(), ...one };
  const label = n => x('showN').replace('{n}', n);
  if (panel) { const b = panel.querySelector('.fgo'); if (b) b.textContent = label(cnt(one)); }
  const g = $('#fsgo'); if (g) g.textContent = label(cnt(all));
}
function commitPanel(panel, key) {
  if (!panel) return;
  Object.assign(st, panelDraft(panel, key));
  panel.classList.remove('dirty');
  panel.open = false;
  st.page = 1;
  refresh();
}
// The number under a price slider, painted from the handles rather than from the state, so it
// still follows the drag while the drag is only a draft.
function paintRange(panel) {
  const lo = +panel.querySelector('input[data-f="pmin"]')?.value;
  const hi = +panel.querySelector('input[data-f="pmax"]')?.value;
  const a = Math.min(lo, hi), b = Math.max(lo, hi), sp = PMAX - PMIN;
  const mn = panel.querySelector('[data-rng="min"]'), mx = panel.querySelector('[data-rng="max"]');
  if (mn) mn.textContent = money(a) + ' ֏';
  if (mx) mx.textContent = money(b) + ' ֏';
  const fill = panel.querySelector('.rng .fill');
  if (fill) { fill.style.left = ((a - PMIN) / sp * 100) + '%'; fill.style.right = ((PMAX - b) / sp * 100) + '%'; }
}

function syncFilters() {
  $$('[data-f]').forEach(el => {
    const k = el.dataset.f;
    if (el.tagName === 'BUTTON') { el.setAttribute('aria-pressed', !!st[k]); return; }
    if (FILT[k] && FILT[k].kind === 'set') el.checked = (st[FILT[k].arr] || []).includes(el.value);
    else if (k === 'pmin' || k === 'pmax') el.value = st[k];
    else if (el.type === 'radio') el.checked = String(st[k] ?? '') === el.value;
  });
  // Counts are expensive: each choice scans the catalogue. Closed panels do not need
  // hundreds of scans during startup or a filter change; refresh them when opened.
  $$('.fdrop[open] [data-cnt]').forEach(el => {
    // split on the FIRST colon only: a shop id or a brand is the rest of the string
    const d = el.dataset.cnt, i = d.indexOf(':'), k = d.slice(0, i), v = d.slice(i + 1);
    const f = FILT[k];
    el.textContent = f && f.kind === 'set' ? cnt({ [f.arr]: [v] }) : cnt({ [k]: +v });
    // a choice that leaves nothing is not offered (owner, 2026-10-02: a search for "samsung"
    // listed every brand in the catalogue at 0) - unless it is the one already ticked
    const box = el.closest('label'); if (box) box.hidden = el.textContent === '0' && !box.querySelector('input:checked');
  });
  $$('[data-rng="min"]').forEach(e => e.textContent = money(st.pmin) + ' ֏');
  $$('[data-rng="max"]').forEach(e => e.textContent = money(st.pmax) + ' ֏');
  $$('.rng .fill').forEach(f => {
    const sp = PMAX - PMIN;
    f.style.left = ((st.pmin - PMIN) / sp * 100) + '%';
    f.style.right = ((PMAX - st.pmax) / sp * 100) + '%';
  });
  const sd = document.querySelector('[data-drop="sort"] > summary');
  if (sd) sd.childNodes[0].nodeValue = t('sort.label') + ': ' + sortLabel(st.sort);
  $$('[data-drop]').forEach(d => {
    const k = d.dataset.drop;
    const on = k === 'price' ? (st.pmin > PMIN || st.pmax < PMAX) : k === 'sort' ? st.sort !== 'popular'
      : FILT[k] && FILT[k].kind === 'set' ? (st[FILT[k].arr] || []).length : !!st[k];
    d.classList.toggle('on', !!on);
  });
}
// A filter set in one category follows you into the next one, where the filter bar no longer
// shows a control for it - the touchscreen question from Construct survives onto a page of
// desktops and empties it for a reason nothing on screen explains. So on every category change,
// drop the filters the new category cannot satisfy at all.
function pruneFilters() {
  const pool = inView();
  const base = { ...D, cat: st.cat, pmin: PMIN, pmax: PMAX };
  for (const k in FILT) {
    const f = FILT[k];
    // a question this category is never asked has no control to turn it off with again
    if (!askable(k) || !covered(k, pool)) { if (f.kind === 'set') st[f.arr] = []; else st[k] = D[k]; continue; }
    if (f.kind === 'set') st[f.arr] = (st[f.arr] || []).filter(v => pool.some(p => matches(p, { ...base, [f.arr]: [v] })));
    else if (st[k] && !pool.some(p => matches(p, { ...base, [k]: st[k] }))) st[k] = D[k];
  }
  for (const k of ['scrmin'])
    if (st[k] && !pool.some(p => matches(p, { ...base, [k]: st[k] }))) st[k] = D[k];
}

const activeChips = () => {
  const o = [];
  for (const v of st.brands) o.push(['brand:' + v, v]);
  if (st.pmin > PMIN || st.pmax < PMAX) o.push(['price', `${money(st.pmin)}–${money(st.pmax)} ֏`]);
  for (const k in FILT) {
    const f = FILT[k];
    if (k === 'brand') continue;                                   // already first, above the price
    if (f.kind === 'set') { for (const v of st[f.arr] || []) o.push([k + ':' + v, f.fmt(v)]); continue; }
    if (st[k]) o.push([k, f.kind === 'flag' ? f.label()
      : f.kind === 'yn' ? `${f.label()}: ${st[k] === 1 ? t('common.yes') : t('common.no')}`
      : `${x(f.kind === 'max' ? 'max' : 'min')} ${f.fmt(st[k])}`]);
  }
  if (st.scrmin) o.push(['scrmin', `${x('min')} ${st.scrmin}″`]);
  return o;
};

/* ================= catalog ================= */
// One price per shop, cheapest first. offersFor() is already sorted, so the first time a shop
// appears is its own best price.
const shopRows = (p, n) => {
  const seen = new Map();
  for (const o of catalogOffers(p)) if (!seen.has(o.shop)) seen.set(o.shop, o.price);
  return [...seen].slice(0, n);
};
// "Good deal" on a card: the cheapest shop is at least 10% under the median of at least three shops
// selling the SAME configuration (owner, 2026-11-11). Different storage never counts as a saving.
function dealPct(p) {
  const all = catalogOffers(p), c = all[0]; if (!c) return 0;
  const same = new Map(); for (const o of all) if (o.storage === c.storage && o.ram === c.ram && !same.has(o.shop)) same.set(o.shop, o.price);
  const v = [...same.values()].sort((a, b) => a - b); if (v.length < 3) return 0;
  const med = v.length % 2 ? v[v.length >> 1] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
  const pct = Math.round((1 - c.price / med) * 100); return pct >= 10 && pct < 60 ? pct : 0;
}
// Card badge: only price moves of 5% or more either way (owner 23 Nov); smaller ones are noise.
function card(p, giftGuide, eager) {
  // A card used to say "3 shops" and stop there, which is the one thing a price-comparison
  // card must not do: it names a spread without showing it. Now the big number carries the shop
  // it belongs to and the next two shops sit under it with their own prices.
  const giftOffer = giftGuide === true ? offersFor(p).find(o => !o.preorder && o.inStock !== false) : null;
  const rows = giftOffer ? [[giftOffer.shop, giftOffer.price]] : shopRows(p, 3);
  const rest = rows.slice(1);
  // show the configuration the displayed price actually belongs to, not simply the first variant
  const cheapest = giftOffer || catalogOffers(p)[0];
  const v = cheapest ? offerConfig(p, cheapest) : catalogVariants(p)[0] || {};
  return `<article class="pcard" data-id="${esc(p.id)}">
    <div class="pshot">
      ${!rows.length ? `<span class="badge na">${esc(x('notSold'))}</span>`
        : (onDeals() && dropPct(p) ? `<span class="badge dchg dn">↓${Math.round(dropPct(p) * 100)}%</span>`
          : Math.abs(p.dchg || 0) >= 1 ? `<span class="badge dchg ${p.dchg < 0 ? 'dn' : 'up'}">${p.dchg < 0 ? '↓' : '▲ '}${Math.round(Math.abs(p.dchg))}%</span>` : '')
          + (isNew(p) || isGift(p) ? `<span class="tagr">${isGift(p) ? `<span class="badge gift" title="${esc(({hy:'Նվեր',ru:'Подарок',en:'Gift'})[st.lang]||'Gift')}">${GIFT_SVG}</span>` : ''}${isNew(p) ? `<span class="badge new">${esc(x('newBadge'))}</span>` : ''}</span>` : '')}   <!-- owner 2 Dec: discount top-left, New top-right -->
      <button class="fav" data-cmp="${esc(p.id)}" data-cat="${esc(catOf(p))}" aria-pressed="${st.cmp.includes(p.id)}"
        aria-label="${esc(t('detail.add_compare'))}: ${esc(fullName(p))}">
        <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>
      <img class="pimg" src="${THUMB(p.id)}" ${thumbSet(p.id, CARD_IMAGE_SIZE)} alt="${esc(fullName(p))}" width="480" height="480" ${eager ? `loading="eager"${eager === 1 ? ' fetchpriority="high"' : ''}` : 'loading="lazy"'} decoding="async">
      ${cdotsHTML(p)}${rows.length && !giftOffer && suspicious(p, cheapest) ? `<span class="suspi${isGift(p) ? ' wg' : ''}" role="img" title="${esc(SUSP_L[st.lang] || SUSP_L.en)}" aria-label="${esc(SUSP_L[st.lang] || SUSP_L.en)}">!</span>` : ''}
    </div>
    <div class="pbody">
      <h2><a href="#/p/${esc(p.id)}">${cardNameHTML(p)}</a>${nameTag(p)}</h2>
      ${fullName(p).toLowerCase().startsWith(p.brand.toLowerCase()) ? '' : `<span class="product-brand">${esc(p.brand)}</span>`}
      <ul class="sc">${cardFacts(p, v).map(fx => `<li>${fx}</li>`).join('')}</ul>
      <div class="pfoot"><span class="pprice num">${amd(giftOffer?.price ?? catalogPrice(p))}
        <span class="price-shop">${rows.length ? esc(shopName(rows[0][0])) : esc(x('estimated'))}</span></span>
        <span class="go" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg></span></div>
      ${rest.length ? `<ul class="poffers">${rest.map(([sh, pr]) =>
        `<li><span>${esc(shopName(sh))}</span><b class="num">${money(pr)} ֏</b></li>`).join('')}</ul>` : ''}
    </div>
  </article>`;
}
// the hero belongs to the dark masthead so nav and hero share one surface (no seam)
// The cover and the savings strip both live in the masthead surface, so nav -> cover ->
// catalogue read as one field. Savings are computed from the REAL spread between shops.
// A card shows three quick facts, but a phone, a watch and a pair of earbuds do not have
// the same three. Take whatever the item actually carries and stop at three.
// The class a screen is sold by, from its pixels: 3840x2160 is "4K", 1920x1080 "Full HD".
function resClass(r) {
  const m = /(\d{3,5})\s*[x×]\s*(\d{3,5})/.exec(String(r || ''));
  if (!m) return '';
  const L = Math.max(+m[1], +m[2]), S = Math.min(+m[1], +m[2]);
  return L >= 7680 ? '8K' : L >= 6144 ? '6K' : L >= 5120 ? '5K' : L >= 3840 ? '4K'
    : S >= 1440 && L >= 3440 ? 'UWQHD' : S >= 1440 ? '2K' : L >= 1920 ? 'Full HD' : 'HD';
}
const JUNK_FACT = /^(none|null|undefined|n\/a|-|—)?$/i; // a literal "none" chip showed on Harman Kardon cards
function cardFacts(p, v) { return cardFacts0(p, v).filter(x => !JUNK_FACT.test(String(x).replace(/<[^>]+>/g, '').trim())); }
function cardFacts0(p, v) {
  // A TV or monitor is chosen by its screen: the size is on the name already, so the chips are
  // what kind of picture - resolution class, panel, and for monitors the refresh rate.
  if (SIZE_TAG.has(p.category)) {
    return [resClass(p.display?.resolution), p.display?.type,
      p.category === 'monitor' && p.display?.refresh ? p.display.refresh + ' ' + u('hz') : ''].filter(Boolean).map(esc);
  }
  const f = [];
  if (p.display?.size) f.push(esc(p.display.size + String.fromCharCode(8243)));
  if (v.storage != null) f.push(esc((v.ram ? v.ram < 1 ? gb(v.ram) + ' / ' : v.ram + '/' : '') + gb(v.storage, p.variantUnit)));
  if (p.battery?.capacity) f.push(`<span class="num">${money(p.battery.capacity)} ${esc(u(p.category === 'laptop' ? 'wh' : 'mah'))}</span>`);
  if (p.chipset?.name) f.push(esc(p.chipset.name));
  // "In-ear, active noise cancellation" is two facts; as one chip it ran to two lines on a card
  if (p.audio?.type) {
    f.push(esc(tr(p.audio.type, st.lang).split(/,|՝| с | без /)[0].trim()));
    if (/active|adaptive/i.test(p.audio.type)) f.push('ANC');
  }
  if (p.body?.ip) f.push(esc(p.body.ip));
  return f.slice(0, 3);
}
// The front page used to open on one big product photo that changed every two seconds and said
// nothing about price. It opens on the reason to be here instead: the same product in the same
// configuration, the cheapest shop against what shops usually ask, today. Nothing moves unless the
// reader moves it.
//
// A saving is only offered where it is real: one price per shop, the same capacity, RAM and SIM
// type throughout (typTier), three shops at least, and 5% or more under the usual price.
// Popular products first, and no more than three from one section or one brand, so the row is not
// ten iPhones.
const DEALS_MAX = 30;
// The prices do not change while the page is open, so the row is worked out once.
let DEALS_CACHE = null;
function deals() {
  if (DEALS_CACHE) return DEALS_CACHE;
  const out = DEALS_CACHE = [], perCat = {}, perBrand = {};
  const pool = DATA.map(typTier).filter(r => r && r.below / r.mid >= 0.05)
    .sort((a, b) => b.p.popularity - a.p.popularity || b.below / b.mid - a.below / a.mid);
  for (const d of [...drops(), ...pool]) {
    if (out.some(o => o.p === d.p)) continue;
    const c = catOf(d.p), b = d.p.brand;
    if ((perCat[c] || 0) >= 3 || (perBrand[b] || 0) >= 3) continue;
    perCat[c] = (perCat[c] || 0) + 1; perBrand[b] = (perBrand[b] || 0) + 1; out.push(d);
    if (out.length === DEALS_MAX) break;
  }
  return out;
}
// Real price falls, worked out by build.mjs from the full history (the served page does not
// carry the history until a product page asks for it). See DROPS there for what counts.
function drops() {
  const src = typeof DROPS !== 'undefined' ? DROPS : [];
  return src.map(d => ({ ...d, p: byId(d.id), drop: true }))
    .filter(d => d.p && offersFor(d.p).length && offersFor(d.p)[0].price === d.lo).slice(0, 3);
}
const simLbl = e => e === true ? 'eSIM' : e === false ? 'Nano-SIM' : '';
const cellLbl = c => c === true ? x('cellY') : c === false ? 'Wi-Fi' : '';
const ntLbl = c => c === true ? x('ntY') : c === false ? x('ntN') : '';
function spark(vals) {
  const lo = Math.min(...vals), hi = Math.max(...vals), n = vals.length - 1;
  const X = i => 2 + i * 116 / n, Y = v => 3 + (1 - (v - lo) / ((hi - lo) || 1)) * 22;
  return `<svg class="dl-sp" viewBox="0 0 120 28" aria-hidden="true"><path d="${vals.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join(' ')}"/>`
    + `<circle cx="${X(n).toFixed(1)}" cy="${Y(vals[n]).toFixed(1)}" r="2.6"/></svg>`;
}
function dealCard(d, isSpot) {
  const p = d.p;
  const cfg = [p.brand, d.size ? inch(d.size) : '', d.storage ? gb(d.storage, p.variantUnit) : '', d.ram ? gb(d.ram) : '', simLbl(d.esim)]
    .filter(Boolean).join(' · ');
  const tail = d.drop
    ? `<span class="dl-save dn num">${esc(x('dealDrop').replace('{n}', money(d.fall)).replace('{d}', dmy(d.since).slice(0, 5)))}</span>${spark(d.run)}`
    : `<span class="dl-save num">${esc(x('dealUsual').replace('{n}', money(d.below)))}</span>`;
  return `<a class="dl${isSpot ? ' is-spot' : ''}" href="#/p/${esc(p.id)}">
    <span class="dl-im"><img src="${THUMB(p.id)}" ${thumbSet(p.id, '(max-width:640px) 30vw, 150px')} alt="" width="480" height="480" loading="lazy" decoding="async"></span>
    <small>${esc(cfg)}</small>
    <span class="dl-n">${cardNameHTML(p)}${nameTag(p)}</span>
    <span class="dl-p num">${amd(d.lo)}</span>
    <span class="dl-at">${esc(shopName(d.loShop))}</span>
    ${tail}</a>`;
}
// The right half of the hero was empty once the carousel went. It holds the one saving worth
// leading with: among the most popular deals, the biggest share under the usual price. It changes
// when the prices do, once a night, never while you read. On a phone it is not drawn: the deals
// row is right below.
function spotDeal(dl) {
  // Rotates daily through the popular deals; picking the biggest % every day kept showing one phone.
  const pool = dl.filter(d => !d.drop).slice(0, 30);
  return pool.length ? pool[Math.floor(Date.now() / 864e5) % pool.length] : null;
}
function spotHTML(d) {
  if (!d) return '';
  const p = d.p, pct = Math.round(d.below / d.mid * 100);
  const cfg = [d.size ? inch(d.size) : '', d.storage ? gb(d.storage, p.variantUnit) : '', d.ram ? gb(d.ram) : '', simLbl(d.esim)].filter(Boolean).join(' · ');
  const eb = `<span class="spot-e">${esc(x('spotT'))} · ${esc(updatedOn().slice(0, 5))}</span>`;
  return `<a class="spot spot-c" href="#/p/${esc(p.id)}" aria-labelledby="spotT">
      ${eb}
      <img src="${THUMB(p.id)}" ${thumbSet(p.id, '(max-width:999px) 104px, 170px')} alt="" width="480" height="480" fetchpriority="high" loading="eager" decoding="async">
      <span class="spot-pct num">−${pct}%<small>${esc(x('dealUsual').replace('{n}', money(d.below)))}</small></span>
      <span class="spot-bot" data-nosnippet><b class="spot-n" id="spotT">${esc(fullName(p))}${nameTag(p)}</b>${cfg ? `<small>${esc(cfg)}</small>` : ''}
        <b class="spot-p num">${amd(d.lo)}</b>
        <span class="spot-at">${esc(shopName(d.loShop))}</span></span>
    </a>`;
}
// The front page opens on things, not a slogan (owner, 2026-10-25: the headline "is obvious that it's
// AI generated"). A bento: the deal of the day, the search with what the catalogue holds, and the
// biggest sections with their cheapest price. The h1 stays for search engines and screen readers.
function bnDeal(d) {
  if (!d) return '';
  const p = d.p;
  const cfg = [d.size ? inch(d.size) : '', d.storage ? gb(d.storage, p.variantUnit) : '', d.ram ? gb(d.ram) : '', simLbl(d.esim)].filter(Boolean).join(' · ');
  const save = d.drop ? d.fall : d.below;
  return `<a class="bn-t bn-d" href="#/p/${esc(p.id)}">
    <span class="bn-e">${esc(x('spotT'))}${updatedOn() ? ' · ' + esc(updatedOn().slice(0, 5)) : ''}</span>
    ${save ? `<span class="bn-sv num">−${money(save)} ֏</span>` : ''}
    <img src="${THUMB(p.id)}" ${thumbSet(p.id, '(max-width:640px) 60vw, 460px')} alt="" width="480" height="480" fetchpriority="high" loading="eager" decoding="async">
    <span class="bn-db" data-nosnippet>
      <b class="bn-dn">${esc(fullName(p))}${nameTag(p)}</b>${cfg ? `<small>${esc(cfg)}</small>` : ''}
      <b class="bn-dp num">${amd(d.lo)}</b>
      <span class="bn-da">${esc(shopName(d.loShop))}${!d.drop && d.below ? ' · ' + esc(x('dealUsual').replace('{n}', money(d.below))) : ''}</span>
    </span>
  </a>`;
}
// The seven sections with the most models on sale, each shown by its most popular model with a photo.
function bnCats() {
  const by = {};
  for (const p of DATA) {
    if (!hasReal(p)) continue;
    const c = catOf(p), o = by[c] || (by[c] = { cat: c, n: 0, lo: Infinity, p: null });
    o.n++; o.lo = Math.min(o.lo, offersFor(p)[0].price);
    if (IMG(p.id) !== NOPHOTO && (!o.p || p.popularity > o.p.popularity)) o.p = p;
  }
  return Object.values(by).filter(c => c.p).sort((a, b) => b.n - a.n).slice(0, 7);
}
const bnPopular = () => DATA.filter(hasReal).sort((a, b) => b.popularity - a.popularity).slice(0, 4);
function mastHero(){return bxMastHero();}

// owner 3 Dec: a funnel (coffee-filter shape), the icon people know for filters
const ICON_FILT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18l-7 8.5V19l-4 2v-8.5z" stroke-linejoin="round"/></svg>';
const ICON_ARR_L = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
const ICON_ARR_R = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
// The arrows are a convenience for a mouse; the row itself scrolls by swipe, wheel and keyboard.
// Each arrow is disabled at its end so it never offers a move that does nothing.
function dealEdges() {
  const r = $('#dlrow'); if (!r) return;
  const a = $$('[data-dl]');
  if (a[0]) a[0].disabled = r.scrollLeft < 4;
  if (a[1]) a[1].disabled = r.scrollLeft + r.clientWidth > r.scrollWidth - 4;
}
document.addEventListener('scroll', e => { if (e.target && e.target.id === 'dlrow') dealEdges(); }, true);
window.addEventListener('resize', dealEdges);

// Announced but not on sale. These are NOT in DATA: no spec sheet, no offer you can buy today,
// so they get a strip of their own rather than a product page full of blanks. The price is the
// shop's own pre-order price and the card links straight to it, so the claim is theirs to make.
// "from" is a PREFIX in Russian and English ("from 799 000") and a SUFFIX in Armenian
// ("799 000 D-ic"), which is why the string itself starts with a hyphen there.
const fromPrice = v => {
  const f = x('from');
  return f.startsWith('-') ? `${money(v)} ֏${f}` : `${f}${money(v)} ֏`;
};
// Ten o'clock Yerevan time on the day of sale - shops open, not midnight. A date that has
// already passed returns nothing, so the strip quietly loses its clock instead of counting up.
function cdText(iso) {
  const ms = Date.parse(iso + 'T10:00:00+04:00') - Date.now();
  if (!(ms > 0)) return '';
  const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60;
  return `${d}${x('dS')} ${h}${x('hS')} ${m}${x('mS')}`;
}
function soonHTML() {
  const C = (typeof COMING !== 'undefined' && COMING) || { items: [] };
  const items = C.items || [];
  if (!items.length) return '';
  const when = (C.when || {})[st.lang] || (C.when || {}).en || '';
  const cd = C.date ? cdText(C.date) : '';
  return `<section class="soon-sec">
    <div class="soon-hd"><span class="soon-tag">${esc(x('soonT'))}</span><h2>${esc(when)}</h2>${
      cd ? `<span class="soon-cd num" id="soon-cd" data-cd="${esc(C.date)}">${esc(cd)}</span>` : ''}</div>
    <div class="soon-grid">${items.map(c => `<a class="soon" href="${esc(safeHref(c.url))}" target="_blank" rel="noopener noreferrer">
      <span class="t"><img src="${esc(THUMB(c.id))}" alt="${esc(c.brand + ' ' + c.name)}" loading="lazy"></span>
      <span>
        <span class="nm">${esc(c.brand)} ${esc(c.name)}</span>
        <span class="pr num">${esc(fromPrice(c.from))}</span>
        <span class="po">${esc(x('preorder'))} · ${esc(shopName(c.shop))}</span>
      </span>
    </a>`).join('')}</div>
  </section>`;
}

// Minutes are the smallest unit shown, so half a minute is close enough and nothing here
// animates. Route changes replace the element; this finds whatever is on screen now.
setInterval(() => {
  const e = document.getElementById('soon-cd');
  if (!e) return;
  const v = cdText(e.dataset.cd);
  if (v) e.textContent = v; else e.remove();
}, 30000);

// A counter, if one is configured, sees the first load and nothing after it: every page on this
// site is a hash change. Both calls are optional chains, so with no counter this is three
// property reads that find nothing.
const counterPath = () => {
  const h = location.hash.slice(1).split('?')[0];
  const m = h.match(/^\/(p|offers)\/([^/]+)$/);
  const path = m && byId(m[2]) ? h : /^\/(catalog|compare|search|privacy|terms|contact|blog)$/.test(h) ? h
    : /^\/c\/[a-z]+$/.test(h) ? h : '/';
  return location.pathname + (path === '/' ? '' : '#' + path);
};
// Cookie-free event in GoatCounter: counts every visitor (GA and Meta only see those who allowed
// cookies, about 1 in 10), skipped when the browser asks not to be tracked.
function gcEvent(path, title) {
  try { if (navigator.globalPrivacyControl || navigator.doNotTrack === '1' || window.doNotTrack === '1') return;
    window.goatcounter?.count?.({ path, title: title || path, event: true }); } catch (e) { }
}
// Every click through to a shop's page: which shop, which product, at what price. GA sends it only
// with the visitor's consent; GoatCounter is cookie-free and records it as an event path.
document.addEventListener('click', e => {
  const a = e.target.closest?.('a[data-shop]');
  if (!a) return;
  const { shop, pid, price } = a.dataset;
  try {
    window.gtag?.('event', 'shop_click', { shop, product_id: pid, value: +price || undefined, currency: 'AMD', link_url: a.href, transport_type: 'beacon' });
    // Meta gets the same click as a Lead, so ads can optimise for people who reach a shop (owner,
    // 2026-11-11). fbq exists only when the visitor allowed advertising cookies.
    window.fbq?.('track', 'Lead', { content_ids: [pid], content_name: shop, value: +price || undefined, currency: 'AMD' });
    gcEvent(`shop-click/${shop}/${pid}/${st.lang}`, `${shop} · ${pid}`);
  } catch (err) { }
}, true);
const countView = () => {
  try {
    if (navigator.globalPrivacyControl || navigator.doNotTrack === '1' || window.doNotTrack === '1') return;
    // Analytics receives public routes only, never search text, arbitrary hashes or titles.
    window.umami?.track?.();
    if (window.betterGoatCount) window.betterGoatCount(counterPath());
    else window.goatcounter?.count?.({ path: counterPath(), title: 'Better.am', event: false });
  } catch (e) { }
};

// Categories are navigation, not a filter: one always-visible row, current item marked.
// Counts come from the data, so a category appears the moment its first item lands.
// Sections live in families (owner 5 Dec: "gaming will be console and video games, kitchen will be
// coffee, washing etc, accessories power bank, smart watch etc"). The catalogue page lists them
// under these headings and a section page shows its family as tabs. Every category is in one.
const CAT_GROUPS = [
  { id: 'mobile',  hy: 'Հեռախոսներ և պլանշետներ', ru: 'Смартфоны и планшеты', en: 'Phones & tablets', cats: ['phone', 'tablet', 'ereader'] },
  { id: 'computer', hy: 'Համակարգիչներ', ru: 'Компьютеры', en: 'Computers', cats: ['laptop', 'desktop', 'monitor', 'component', 'graphicstablet', 'network'] },
  { id: 'tvaudio', hy: 'Հեռուստացույց և աուդիո', ru: 'ТВ и аудио', en: 'TV & audio', cats: ['tv', 'projector', 'streamer', 'headphones', 'speaker'] },
  { id: 'gaming',  hy: 'Խաղեր և կոնսոլներ', ru: 'Игры и консоли', en: 'Gaming', cats: ['console', 'game'] },
  { id: 'gadgets', hy: 'Աքսեսուարներ և գաջեթներ', ru: 'Аксессуары и гаджеты', en: 'Accessories & wearables', cats: ['watch', 'powerbank', 'accessory', 'smartglasses'] },
  { id: 'kitchen', hy: 'Խոհանոց և կենցաղային տեխնիկա', ru: 'Кухня и бытовая техника', en: 'Kitchen & appliances', cats: ['kitchen', 'coffee', 'largeappliance', 'appliance'] },
  { id: 'home',    hy: 'Տուն և կլիմա', ru: 'Дом и климат', en: 'Home & climate', cats: ['vacuum', 'climate', 'purifier'] },
  { id: 'care',    hy: 'Գեղեցկություն և խնամք', ru: 'Красота и уход', en: 'Beauty & care', cats: ['haircare', 'grooming'] },
  { id: 'photo',   hy: 'Ֆոտո և դրոններ', ru: 'Фото и дроны', en: 'Photo & drones', cats: ['camera', 'drone'] },
];
const groupOf = c => CAT_GROUPS.find(g => g.cats.includes(c));
// Sub-sections drawn as tabs over a section's grid: each tab is one value of one filter, so a tab
// and the matching filter chip are the same choice. Coffee by machine type; games by platform
// (their brand); consoles by kind.
const SECTION_TABS = {
  coffee:  { arr: 'atypes', of: p => p.appliance?.type, order: ['capsule_coffee', 'automatic_coffee', 'coffee_grinder'], label: v => t('section.' + v) },
  game:    { arr: 'brands', of: p => p.brand, order: ['PS5', 'Nintendo Switch', 'Xbox'], label: v => v },
  console: { arr: 'kinds', of: p => kindOf(p), order: ['console', 'handheld', 'controller', 'wheel', 'vr'], label: v => x('kinds')[v] || v },
};
function catTabs() {
  if (!st.cat) return '';
  const g = groupOf(st.cat), stocked = new Set(DATA.filter(hasReal).map(catOf));
  const sibs = g ? g.cats.filter(c => stocked.has(c)) : [];
  // phones: the family in even rows, two across - section names are long single words in Armenian
  const fam = sibs.length > 1 ? `<nav class="ctabs grp-tabs" style="--c:${Math.min(sibs.length, 2)}" aria-label="${esc(g[st.lang] || g.en)}">${sibs.map(c =>
    `<a class="ctab${c === st.cat ? ' on' : ''}" href="#/c/${esc(c)}"${c === st.cat ? ' aria-current="page"' : ''}>${esc(catName(c))}</a>`).join('')}</nav>` : '';
  const sec = SECTION_TABS[st.cat];
  let sub = '';
  if (sec) {
    // what the section stocks, not what the current filters leave - a picked tab must not hide the others
    const available = new Set(DATA.filter(p => catOf(p) === st.cat && hasReal(p)).map(sec.of));
    const types = ['', ...sec.order.filter(type => available.has(type))];
    if (types.length >= 3) sub = `<div class="ctabs sub-tabs" role="group" aria-label="${esc(catName(st.cat))}">${types.map(type =>
      `<button class="ctab" type="button" data-sec-type="${esc(type)}" aria-pressed="false">${esc(type ? sec.label(type) : x('catAll'))}</button>`
    ).join('')}</div>`;
  }
  return fam || sub ? `<div class="sec-tabs">${fam}${sub}</div>` : '';
}

// One stroke icon per section, drawn on a 24px grid (stroke, no fill - see .ctab svg)
const CAT_ICON = {
  powerbank: 'M7 4h10v17H7zM10 4V2h4v2M13 8l-3 5h4l-3 5',
  game: 'M5 2.5h14v19H5zM8 2.5v19M13.5 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  phone: 'M8 2.5h8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5zM11 18.5h2',
  tablet: 'M5.5 3h13A1.5 1.5 0 0 1 20 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.5v-15A1.5 1.5 0 0 1 5.5 3zM11 18h2',
  laptop: 'M5 5.5h14a1 1 0 0 1 1 1V16H4V6.5a1 1 0 0 1 1-1zM2 16h20l-1.2 2.5H3.2z',
  desktop: 'M3.5 4h17a1 1 0 0 1 1 1v10.5a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM9 20.5h6M12 16.5v4',
  monitor: 'M3 4.5h18a1 1 0 0 1 1 1V15a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1zM8 20h8M12 16v4',
  tv: 'M2.5 6h19a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-19a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM8 3l4 3 4-3M7 21h10',
  headphones: 'M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v6H5.5A1.5 1.5 0 0 1 4 19.5zM20 15h-3v6h1.5a1.5 1.5 0 0 0 1.5-1.5z',
  speaker: 'M7 2.5h10A1.5 1.5 0 0 1 18.5 4v16a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 20V4A1.5 1.5 0 0 1 7 2.5zM12 10.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 5.5v.5',
  watch: 'M8.5 6.5h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM9 6.5 9.5 2.5h5l.5 4M9 17.5l.5 4h5l.5-4',
  console: 'M7 7h10a5 5 0 0 1 4.9 6l-.8 4a2.5 2.5 0 0 1-4.3 1.2L14.5 16h-5l-2.3 2.2A2.5 2.5 0 0 1 2.9 17l-.8-4A5 5 0 0 1 7 7zM7 10v4M5 12h4M15.5 11h.01M17.5 13h.01',
  drone: 'M9 10h6v4H9zM9 10 5 6M15 10l4-4M9 14l-4 4M15 14l4 4M2.5 6h5M16.5 6h5M2.5 18h5M16.5 18h5',
  ereader: 'M6 2.5h12a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 20V4A1.5 1.5 0 0 1 6 2.5zM8 7h8M8 10h8M8 13h5',
  appliance: 'M7 3h10l1.5 18h-13zM6.2 8h11.6M12 12v5',
  vacuum: 'M14 3v12M14 15l-5 4H5a1.5 1.5 0 0 1 0-3h4l5-1M11 5.5h6v3.5h-6z',
  coffee: 'M5 9h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 11h1.5a2.5 2.5 0 0 1 0 5H16M8.5 3c0 1.5 1 1.5 1 3M12.5 3c0 1.5 1 1.5 1 3',
  haircare: 'M4 8a5 5 0 1 0 10 0 5 5 0 0 0-10 0zM14 6h6v4h-6M10 13v8h3',
  grooming: 'M8 3h8v5H8zM9 8h6l-1 13h-4zM8 5H6M18 5h-2',
  largeappliance: 'M6 2h12v20H6zM6 9h12M9 5v2M9 12v4',
  kitchen: 'M5 8h14v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM3 8h18M9 4.5h6M12 4.5V8',
  component: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  network: 'M3 14h18v5H3zM7 16.5h.01M10 16.5h.01M8 14l-2-8M16 14l2-8',
  smartglasses: 'M2 9h7l2 2h2l2-2h7v6h-7l-2-2h-2l-2 2H2zM2 9V6M22 9V6',
  streamer: 'M3 11h14v9H3zM20 4v16M19 5h2M19 9h2M7 15l4 2-4 2z',
  projector: 'M2.5 8h19a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-19a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM15.5 12.5m-2.5 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M5 11h5M6 17v2M18 17v2',
  purifier: 'M7.5 2.5h9a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20V4a1.5 1.5 0 0 1 1.5-1.5zM9 6.5h6M9 9.5h6M9 12.5h6M10.5 17.5h3',
  climate: 'M2.5 4.5h19a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-19a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1zM5 9.5h14M7 15.5c0 1.5-1 2-1 3.5M12 15.5c0 1.5-1 2-1 3.5M17 15.5c0 1.5-1 2-1 3.5',
  camera: 'M3.5 7h4l1.5-2.5h6L16.5 7h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7zM18 9.5h1',
  graphicstablet: 'M2.5 6h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-14a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM5 9h9v6H5zM21.5 3.5 20 15l-1 2-.5-2 1.5-11.5z',
  accessory: 'M3 14h11a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM5 17h1M8 17h1M11 17h1M18 4a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V7a3 3 0 0 1 3-3zM18 4v4',
};
const catName = c => (X[st.lang].cats && X[st.lang].cats[c]) || c;
function catalogView() {
  // The hero carries the h1 on the front page. Every other catalogue screen - a category, a
  // search - had no h1 at all, and the one heading it did have said "Catalog" while the browser
  // tab said "Phones". Name the thing you are standing in, at the level it deserves.
  const raw = location.hash.replace(/^#/, '') || '/';
  const hd = raw === '/' ? 'h2' : 'h1';
  const title = raw === '/search' && st.q.trim() ? st.q.trim()
    : raw === '/deals' ? (DEALS_L[st.lang] || DEALS_L.en)
    : st.cat ? catName(st.cat)
    : t('catalog.title');
  return `<div class="shell">
    ${catTabs()}
    <div class="mbar"><button type="button" class="mbar-f" data-fsheet="1">${ICON_FILT}${esc(x('filtersT'))}${activeFilterCount() ? ` <b>${activeFilterCount()}</b>` : ''}</button>
      <label class="mbar-s"><span class="vh">${esc(t('sort.label'))}</span><select data-f="sort" aria-label="${esc(t('sort.label'))}">${
        sortKeys().map(s => `<option value="${s}"${s === st.sort ? ' selected' : ''}>${esc(sortLabel(s))}</option>`).join('')}</select></label>
      <span class="mbar-n" id="mbarn"></span></div>
    <div class="fscrim" data-fsclose="1"></div>
    ${filterBar()}
    <div class="chips" id="chips"></div>
    <div class="resbar" id="results"><${hd}>${esc(title)}</${hd}><span class="cnt" id="rescnt"></span></div>
    <div id="searchhint" aria-live="polite">${searchHint(st.q)}</div>
    <div class="grid" id="gridbox" data-nosnippet></div>
    <div id="pager"></div>
  </div>`;
}
// 192 products is 192 cards of DOM, 192 price lookups and 192 <img> the browser has to keep
// track of, every time a filter moves. Lazy loading already spares the bytes; this spares the
// work. 36 a page, which fills four rows on a desktop and still beats the fold on a phone.
const PAGE = 36;
const pageCount = n => Math.max(1, Math.ceil(n / PAGE));

function pager(total) {
  const last = pageCount(total);
  if (last < 2) return '';
  // first, last and the neighbours of the current page; an ellipsis stands in for the rest, so
  // the row stays one line at 192 products and at 1920.
  const want = new Set([1, last, st.page, st.page - 1, st.page + 1]);
  if (st.page <= 3) { want.add(2); want.add(3); }
  if (st.page >= last - 2) { want.add(last - 1); want.add(last - 2); }
  // Three versions of the row, and CSS shows the one that fits (see .pager in _shell.html). Built
  // separately rather than by hiding some numbers of one row, because each needs its own
  // ellipses: hiding the 2 out of "1 2 3" leaves "1 3", which reads as consecutive pages.
  //   pf  full    <- 1 ... 4 5 6 ... 11 ->   wide screens
  //   ps  slim    <- 1 ... 5 ... 11 ->       phones: a middle page of the full row is ~376 px of
  //                                          44 px touch targets, wider than a 375 px phone
  //   now         <- 5 / 11 ->               the 280 px cover screen of a folding phone
  const row = (set, cls) => {
    const nums = [...set].filter(n => n >= 1 && n <= last).sort((a, b) => a - b);
    let html = '', prev = 0;
    for (const n of nums) {
      if (prev && n - prev > 1) html += `<span class="gap ${cls}" aria-hidden="true">…</span>`;
      html += `<button class="pg ${cls}${n === st.page ? ' on' : ''}" data-page="${n}"${n === st.page ? ' aria-current="page"' : ''}>${n}</button>`;
      prev = n;
    }
    return html;
  };
  const out = row(want, 'pf') + row(new Set([1, st.page, last]), 'ps')
    + `<span class="pgnow">${st.page} / ${last}</span>`;
  // "step", not "nav": .nav is the site navigation, and on a phone it is told to take a whole row
  // of its own (flex 1 1 100%, order 4). The arrows shared the class, so each one was blown up
  // into a full-width empty pill and shoved below the page numbers.
  return `<nav class="pager" aria-label="${esc(t('catalog.title'))}">
    <button class="pg step" data-page="${st.page - 1}"${st.page === 1 ? ' disabled' : ''} aria-label="${esc(x('pgPrev'))}"><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M13 8H3M7 4 3 8l4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    ${out}
    <button class="pg step" data-page="${st.page + 1}"${st.page === last ? ' disabled' : ''} aria-label="${esc(x('pgNext'))}"><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button></nav>`;
}

// Every path that changes what is being listed must send you back to page 1 - otherwise a
// filter applied on page 4 shows an empty grid for a reason nothing on screen explains. One
// signature here instead of a reset in each of the nine handlers that can change it.
let qT;
let lastSig = null;
// owner 29 Nov: the filter's budget chips, also above the list; same price filter, tap again to clear
const budgetChips = () => [100000, 300000, 1000000].map(n => `<button type="button" class="chip${st.pmax === n && st.pmin === PMIN ? ' on' : ''}" data-budget="${n}" aria-pressed="${st.pmax === n && st.pmin === PMIN}">≤ ${money(n)} ֏</button>`).join('');
function refresh() {
  { const br = $('#budgetrow'); if (br) br.innerHTML = budgetChips(); }
  setTimeout(hydrateCardPhotos,0);
  const all = results(), box = $('#gridbox');
  const hint = $('#searchhint'); if (hint) hint.innerHTML = searchHint(st.q);
  if (!box) return;
  const sig = JSON.stringify([st.cat, st.q, st.pmin, st.pmax, st.scrmin, st.touch, st.sort,
    ...Object.keys(FILT).map(k => FILT[k].arr ? st[FILT[k].arr] : st[k])]);
  if (sig !== lastSig) { if (lastSig !== null) st.page = 1; lastSig = sig; }
  const last = pageCount(all.length);
  if (st.page > last) st.page = last;          // a filter that shrinks the set must not strand you
  const r = all.slice((st.page - 1) * PAGE, st.page * PAGE);
  // "Try changing the filters" was printed at a reader with no filters on - somebody who had
  // typed a word, or landed on a section that is empty. Say it only when there are filters, and
  // offer the button only when it has something to undo.
  const ch = activeChips();
  const lost = !all.length && !!st.q.trim() && !ch.length;   // a word nothing matches, no filter to undo
  // the first row is the phone's largest paint: fetch it at once, not after layout says it is in view (Lighthouse, 5 Dec)
  const html = all.length ? r.map((p, i) => card(p, false, i < 4 && i + 1)).join('')
    : `<div class="empty"><b>${esc(x('emptyT'))}</b>${ch.length ? esc(x('emptyS')) : ''}${
        ch.length || st.q ? `<button class="btn ghost" data-rm="all" style="margin-top:14px">${esc(t('common.reset'))}</button>` : ''}${
        lost ? `<div class="nfcats"><span>${esc(x('nfCats'))}</span>${bigCats().map(c => `<a class="chip" href="#/c/${esc(c)}">${esc(catName(c))}</a>`).join('')}</div>` : ''}<h3 class="empty-pop-h">${esc(({hy:'Հանրաճանաչ',ru:'Популярное',en:'Popular'})[st.lang] || 'Popular')}</h3></div>${
        DATA.filter(p => hasReal(p) && (!st.cat || catOf(p) === st.cat)).sort(SORTS.popular).slice(0, 4).map(card).join('')}`;
  placeGrid(box, html, new Set(r.map(p => p.id)));
  // filters over an empty result have nothing to narrow
  const fb = $('.fbar'), fm = $('[data-fmore]'); if (fb) fb.hidden = lost; if (fm) fm.hidden = lost;
  const pg = $('#pager'); if (pg) pg.innerHTML = pager(all.length);
  tickCount($('#rescnt'), all.length);
  const mf = $('.mbar-f'), nf = activeFilterCount();
  if (mf) mf.innerHTML = ICON_FILT + esc(x('filtersT')) + (nf ? ` <b>${nf}</b>` : '');
  if ($('#mbarn')) $('#mbarn').textContent = t('common.results_count').replace('{n}', all.length);
  if (document.documentElement.classList.contains('fs-open')) paintDraftCount(null);
  $('#chips').innerHTML = ch.map(([k, l]) =>
    `<button class="chip" data-rm="${esc(k)}">${esc(l)}<span aria-hidden="true">×</span></button>`).join('') +
    (ch.length ? `<button class="chip clear" data-rm="all">${esc(t('common.reset'))}</button>` : '');
  for (const button of $$('[data-sec-type]')) {
    const type = button.dataset.secType, cur = st[SECTION_TABS[st.cat]?.arr] || [];
    const active = type ? cur.length === 1 && cur[0] === type : !cur.length;
    button.classList.toggle('on', active);
    button.setAttribute('aria-pressed', String(active));
  }
  syncFilters(); save();
  canonicalLinks();
  moneyFx();     // the grid is rebuilt here on every filter change, not only on a route change
}

// A filter that keeps some of the cards on screen used to throw them all away and slide the whole
// grid in again, so the cards you were looking at vanished and came back somewhere else. Now only
// what changed moves: cards that leave fade out, the ones that stay glide to their new places
// (FLIP: measure, swap, play the difference back), and new ones fade in. A new page or a result
// set with nothing in common is a different list, and keeps the short staggered entrance.
let gridT = null;
function placeGrid(box, html, ids) {
  clearTimeout(gridT);
  const old = [...box.querySelectorAll(':scope > .pcard')];
  const stay = old.filter(c => ids.has(c.dataset.id));
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (calm || !stay.length) { box.innerHTML = html; gridIn(box); return; }
  const first = new Map(stay.map(c => [c.dataset.id, c.getBoundingClientRect()]));
  const leaving = old.filter(c => !ids.has(c.dataset.id));
  const swap = () => {
    box.classList.remove('gridin');
    box.innerHTML = html;
    const cards = [...box.querySelectorAll(':scope > .pcard')];
    for (const c of cards) {
      const a = first.get(c.dataset.id), b = c.getBoundingClientRect();
      c.style.transition = 'none';
      if (a) c.style.transform = `translate(${a.left - b.left}px,${a.top - b.top}px)`;
      else { c.style.opacity = '0'; c.style.transform = 'scale(.96)'; }
    }
    void box.offsetWidth;
    for (const c of cards) {
      c.style.transition = 'transform .32s cubic-bezier(.2,.8,.2,1), opacity .25s ease';
      c.style.transform = ''; c.style.opacity = '';
    }
    // hand the card back to its stylesheet (hover lift) once the move is done
    setTimeout(() => cards.forEach(c => { c.style.transition = ''; }), 360);
  };
  if (!leaving.length) { swap(); return; }
  leaving.forEach(c => c.classList.add('leave'));
  gridT = setTimeout(swap, 150);
}
// The result count runs to its new value instead of jumping, so the number reads as the effect
// of what was just clicked.
function tickCount(el, to) {
  if (!el) return;
  const fmt = n => t('common.results_count').replace('{n}', n);
  const from = el._n, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el._n = to;
  if (from == null || from === to || calm) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = now => {
    if (el._n !== to) return;                  // a newer count took over
    const k = Math.min(1, (now - t0) / 320);
    el.textContent = fmt(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// The grid is replaced wholesale on every filter change, so without this the result set
// teleports. One class on the container and the cards arrive in a short stagger; capped at 14
// so a 90-product reset does not turn into a two-second wave.
//
// Reduced motion gets the fade WITHOUT the rise. The vestibular problem is movement, not
// opacity, so removing the animation entirely would take away the cue that the grid changed
// while giving nothing back.
function gridIn(box) {
  const cards = box.children;
  if (!cards.length || box.firstElementChild.classList.contains('empty')) return;
  box.classList.remove('gridin');
  // a list rebuilt under a product that is dropping away is already there - no entrance behind it
  if (document.documentElement.classList.contains('navfx')) return;
  void box.offsetWidth;
  for (let i = 0; i < cards.length; i++) {
    cards[i].style.setProperty('--d', (Math.min(i, 14) * 22) + 'ms');
  }
  box.classList.add('gridin');
}

/* ================= product page — bold panel + price-spread rail ================= */

/* ---- spec text in the reader language -------------------------------------
   Spec VALUES live in phones.json in English. Rather than keep 22 x 2 translated
   copies, the descriptive vocabulary is translated once in data/terms.json and
   substituted here. Product names (Cortex, Adreno, Gorilla Glass, One UI, IP68)
   are deliberately left alone - they are names, not English words.
   TR_BEGIN (build.mjs extracts everything down to TR_END and self-tests it) */
const TERMKEYS = Object.keys(TERMS).filter(k => k !== '_note').sort((a, b) => b.length - a.length);
const TERMLOW = TERMKEYS.map(k => k.toLowerCase());
// no regex here: escaping kept breaking, and a letter test works for any alphabet
const wordChar = ch => (ch >= '0' && ch <= '9') || ch.toLowerCase() !== ch.toUpperCase();
function tr(v, lang) {
  if (!v || lang === 'en') return v;
  const col = lang === 'hy' ? 0 : 1;
  const src = String(v), low = src.toLowerCase();
  let out = '', pos = 0;
  scan: while (pos < src.length) {
    for (let n = 0; n < TERMKEYS.length; n++) {
      if (!low.startsWith(TERMLOW[n], pos)) continue;
      const k = TERMKEYS[n];
      const before = pos ? src[pos - 1] : ' ', after = src[pos + k.length] || ' ';
      if (wordChar(before) || wordChar(after)) continue;      // inside a longer word
      out += TERMS[k][col]; pos += k.length; continue scan;
    }
    out += src[pos++];
  }
  return out.split('  ').join(' ').trim();
}
/* TR_END */


/* ---- colour swatches ----------------------------------------------------
   Shops name colours freely ("Awesome Lime", "Titanium Jetblack", "Icy Blue"), so a lookup
   table goes stale the moment a new phone lands. HUE resolves the colour WORDS in the name and
   SWATCH overrides the brand-signature finishes that must be exact. */
const SWATCH = {
  'Cosmic Orange': '#C8622A', 'Deep Blue': '#24405F', 'Silver': '#D9DADE', 'Space Black': '#26262A',
  'Burgundy': '#5C2233', 'Glacier': '#C7D6E2', 'Natural Titanium': '#C6BFB4', 'Jade': '#4E8F72',
  'Titanium Silverblue': '#8CA3B8', 'Lavender': '#C3B2DA', 'Mint': '#B9DCC7', 'Icy Blue': '#BBD3E6',
};
const HUE = { black:'#1D1D1F', white:'#F1F1F3', silver:'#D9DADE', grey:'#9AA0A6', gray:'#9AA0A6',
  // makers' own names that fell to the grey fallback, so two of them drew identical dots (Dyson's
  // Ceramic and Strawberry, 2026-09-27)
  raspberry:'#B8325A', natural:'#C9B79C', transparent:'#E6E8EB', sandstone:'#D8C3A5', anthracite:'#3B3D42',
  timber:'#8A6A4F', nordic:'#B9B0A2', oak:'#C8A77E', fuchsia:'#C2378B', nickel:'#A8A9AD', ceramic:'#EAD9CF',
  patina:'#6F9C94', strawberry:'#C94F6D', lemongrass:'#D9E27A', peony:'#E7A1B0', hazel:'#8C8A73',
  iris:'#8E8FD8', champagne:'#E4D3B4', camo:'#5E6450', ghost:'#E9EAEC', volt:'#D7F24A',
  graphite:'#3A3D42', blue:'#2F5C9E', navy:'#22345C', green:'#3E7D5A', mint:'#B9DCC7',
  red:'#B3242C', pink:'#E4A0B7', purple:'#6E4E9E', lilac:'#B9A7D6', lavender:'#C3B2DA',
  violet:'#5B3E8E', orange:'#D2743A', gold:'#D3B182', yellow:'#E6C64A', cream:'#EDE3D1',
  beige:'#DCCFBA', brown:'#6B4B37', bronze:'#9A6B4A', copper:'#B87333',
  titanium:'#C6BFB4', charcoal:'#36393E', sand:'#D8C9AE', teal:'#2F7D80', cyan:'#4AB3C8',
  plum:'#6B3050', burgundy:'#5C2233', ivory:'#F0EADD', jade:'#4E8F72', glacier:'#C7D6E2',
  lime:'#9CCB3B', coral:'#E0735E', rose:'#D98A9A', sky:'#8FC2E8', aqua:'#5FBFC4',
  olive:'#6E7248', khaki:'#BCAE87', indigo:'#3B3F8F', turquoise:'#3FB8AF', peach:'#F0B38A',
  apricot:'#E8A96A', amber:'#D9A441', emerald:'#2F8F62', sage:'#A8B79A', steel:'#7E858C',
  midnight:'#1B2333', starlight:'#EDE7DA', graphene:'#2E3136', obsidian:'#1A1A1C',
  ultramarine:'#2B3FA8', blush:'#E7B9BC', citrus:'#E8B93C', pistachio:'#BFD6A0', fog:'#C2C6CB',
  canyon:'#B5714E', lemon:'#E9DC6A', porcelain:'#EDEBE6', chestnut:'#7A4A34', moonstone:'#AFBCC8',
  dawn:'#D9CBD6', slate:'#4C555F', frost:'#DCE6EE', onyx:'#141416' };
const MATERIAL = new Set(['titanium','aluminium','aluminum','ceramic','steel','glass','leather','shadow','matte']);
const _hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const _mix = (h, amt) => {
  const t = amt > 0 ? 255 : 0, k = Math.abs(amt);
  return '#' + _hex(h).map(v => Math.round(v + (t - v) * k).toString(16).padStart(2, '0')).join('');
};
function swatch(name) {
  if (SWATCH[name]) return SWATCH[name];
  const words = String(name || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim().split(' ').filter(Boolean);
  let base = null, material = null;
  for (let i = words.length - 1; i >= 0 && !base; i--) {       // colour names put the head noun last
    const w = words[i];
    if (MATERIAL.has(w)) { material = material || HUE[w] || null; continue; }
    if (HUE[w]) { base = HUE[w]; break; }
    let bestLen = 0;                                          // shops write compounds as one word
    for (const k in HUE) if (w.endsWith(k) && k.length > bestLen) { base = HUE[k]; bestLen = k.length; }
  }
  base = base || material;
  if (!base) return '#9AA0A6';
  if (words.some(w => ['light', 'icy', 'ice', 'pale'].includes(w))) base = _mix(base, .34);
  if (words.some(w => ['deep', 'dark', 'midnight', 'jet', 'obsidian', 'storm'].includes(w))) base = _mix(base, -.3);
  return base;
}

const CIMG = (typeof COLORIMG !== 'undefined' && COLORIMG) || {};
const slugOf = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const colorPhoto = (p, c, storage = null) => {
  const photos = CIMG[p.id], key = c && slugOf(c);
  const exact = photos && key && ((storage != null && photos[key + '-' + storage]) || photos[key]);
  if (exact) return exact;
  // A one-finish product may legitimately have only a main photograph. Do not
  // imply that its colour is wrong, but never borrow this fallback for another
  // selected finish or when a named photo contradicts the declared palette.
  const palette = [...new Set((p.colors || []).map(slugOf))];
  return photos?.main && palette.length === 1 && palette[0] === key
    && Object.keys(photos).every(k => k === 'main' || k === key || k.startsWith(key + '-') && /^\d+$/.test(k.slice(key.length + 1)))
    ? photos.main : null;
};
// A label every row carries tells the buyer nothing. The SIM build is worth stating only
// where there is one to choose - where this product is actually sold here in both builds,
// which in practice is Apple, Pixel and the occasional Samsung. Everything else is a tray
// phone from every shop that stocks it, and a "Nano-SIM" on all of its rows is noise.
const simChoice = p => { const a = offersFor(p);
  return a.some(o => o.esim === true) && a.some(o => o.esim === false); };
// 'main' is a copy of one of the colours under a different filename, so it would show twice
// A card crossfades a product's colour photos, which only reads as one product turning around
// if every frame is the same shape. A photo shot in the other orientation keeps its place on
// the product page and loses only its turn here. See tools/pageonly.py.
const SKIPCYC = (typeof PAGEONLY !== 'undefined' && PAGEONLY) || {};
// The cycle runs inside a card, so it takes the 600 px copies. The product page keeps CIMG.
const CTHUMB = (typeof COLORTHUMB !== 'undefined' && COLORTHUMB) || {};
const cycList = id => {
  const seen = new Set();
  const palette = new Set((byId(id)?.colors || []).map(slugOf));
  return Object.entries(CIMG[id] || {})
    .filter(([k]) => palette.has(k) && !(SKIPCYC[id] || []).includes(k))
    .map(([k, v]) => [k, (CTHUMB[id] && CTHUMB[id][k]) || v])
    .filter(([, u]) => seen.has(u) ? false : (seen.add(u), true));
};
// A card's colour photos used to swap on their own - eight swaps in ten seconds across a grid -
// and crossfade two transparent cutouts, so for a moment both phones showed at once. Now the
// photo changes only when asked, from a row of colour dots, and the old one fades out before
// the new one fades in.
const CDOTS_MAX = 5;
function cdotsHTML(p) {
  const list = cycList(p.id);
  if (list.length < 2) return '';
  const names = new Map((p.colors || []).map(c => [slugOf(c), c]));
  const nm = k => names.get(k) || k.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  return `<div class="cdots" role="group" aria-label="${esc(t('sec.colors'))}">${list.slice(0, CDOTS_MAX).map(([k, u]) =>
    `<button type="button" class="cdot" data-cdot="${esc(u)}" data-cname="${esc(nm(k))}" style="--c:${swatch(nm(k))}" aria-label="${esc(nm(k))}" aria-pressed="false"></button>`).join('')}${
    list.length > CDOTS_MAX ? `<span class="cmore">+${list.length - CDOTS_MAX}</span>` : ''}</div>`;
}
function cardShow(btn) {
  const shot = btn.closest('.pshot'), img = shot && shot.querySelector('.pimg');
  if (!img || img.dataset.cur === btn.dataset.cdot) return;
  img.dataset.cur = btn.dataset.cdot;
  shot.querySelectorAll('.cdot').forEach(b => b.setAttribute('aria-pressed', b === btn));
  const card = btn.closest('.pcard'), name = card && card.querySelector('h2 a');
  const want = btn.dataset.cdot, pre = new Image();
  if (/(?:^|\/)images\/thumb\/.+\.webp$/.test(want)) {
    pre.srcset = `${want.replace(/\.webp$/, '-240.webp')} 240w, ${want} 480w`;
    pre.sizes = CARD_IMAGE_SIZE;
  }
  pre.src = want;
  img.classList.add('out');
  const swap = () => { if (img.dataset.cur !== want) return;
    // Change responsive candidates together with the colour, otherwise the browser
    // can keep displaying the previous colour from its old srcset.
    if (/(?:^|\/)images\/thumb\/.+\.webp$/.test(want)) {
      img.srcset = `${want.replace(/\.webp$/, '-240.webp')} 240w, ${want} 480w`;
      img.sizes = CARD_IMAGE_SIZE;
    } else { img.removeAttribute('srcset'); img.removeAttribute('sizes'); }
    img.src = want; img.alt = (name ? name.textContent + ', ' : '') + btn.dataset.cname; img.classList.remove('out'); };
  const ready = pre.decode ? pre.decode() : new Promise((resolve, reject) => {
    pre.onload = resolve; pre.onerror = reject;
    if (pre.complete) pre.naturalWidth ? resolve() : reject(new Error('Image unavailable'));
  });
  Promise.all([ready, new Promise(r => setTimeout(r, 110))]).then(swap).catch(() => {
    if (img.dataset.cur !== want) return;
    delete img.dataset.cur; img.classList.remove('out');
    shot.querySelectorAll('.cdot').forEach(b => b.setAttribute('aria-pressed', false));
  });
}
document.addEventListener('pointerover', e => { const b = e.target.closest && e.target.closest('.cdot'); if (b) cardShow(b); });
document.addEventListener('focusin', e => { if (e.target.classList && e.target.classList.contains('cdot')) cardShow(e.target); });

let SEL = { id: null, color: null, storage: null, ram: null, esim: null, size: null, band: null, cell: null };
// the colour a clicked card was showing: { id, slug }, used once by the next initSel
let openColor = null;
// A product link carries its choice: #/p/<id>?color=black&storage=256&esim=1 opens that exact
// configuration, and the address bar follows every pick, so copying it shares what you chose
// (owner 5 Dec: "i choose iphone, black, esim, 256gb, copy link, it opens that").
const SEL_KEYS = ['color', 'size', 'cpu', 'storage', 'ram', 'band', 'esim', 'cell'];
// eSIM "either" is a choice too: written as any, or the link would reopen on the eSIM default
const selQuery = sel => { const sim = byId(sel.id) && simPicker(byId(sel.id));
  return SEL_KEYS.filter(k => (sel[k] != null && sel[k] !== '') || (k === 'esim' && sim)).map(k => k + '=' +
    encodeURIComponent(k === 'esim' && sel[k] == null ? 'any' : k === 'color' ? slugOf(sel[k]) : typeof sel[k] === 'boolean' ? (sel[k] ? 1 : 0) : sel[k])).join('&'); };
let linkSel = null;   // { id, q }: read from the address by render(), applied once by initSel
function selFromLink(p, q) {
  const v = new URLSearchParams(q), col = v.get('color');
  let s = initialConfig(p, col || null);
  for (const k of SEL_KEYS.slice(1)) {
    if (!v.has(k)) continue;
    const raw = v.get(k), val = k === 'cpu' || k === 'band' ? raw : k === 'esim' && raw === 'any' ? null : k === 'esim' || k === 'cell' ? raw === '1' : +raw;
    if (typeof val === 'number' && !(val > 0)) continue;   // a mangled number is ignored, not obeyed
    s = chooseConfig(p, s, k, val);
  }
  const name = col && (p.colors || []).find(c => slugOf(c) === col);
  if (name && name !== s.color) s = chooseConfig(p, s, 'color', name);
  return s;
}
function initSel(p) {
  if (linkSel && linkSel.id === p.id) { SEL = selFromLink(p, linkSel.q); linkSel = null; openColor = null; return; }
  if (SEL.id !== p.id) { SEL = initialConfig(p, openColor && openColor.id === p.id ? openColor.slug : null); }
  openColor = null;
}
// Narrow the offer list to the chosen options.
// A named colour must match alongside RAM and storage. A shop that omits its
// colour remains unspecified; a differently coloured SKU is never a substitute.
function visibleOffers(p) {
  const o = selectionOffers(p, SEL);
  // One shop listing the same phone in four colours at one price is one offer to a reader, not
  // four. The row shows shop, capacity, SIM build and price - never the colour, because there is
  // deliberately no colour picker here - so four identical-looking rows were four ways of saying
  // the same sentence. Collapse on what the row actually displays. This also fixes the shop count
  // and the price rail, which were counting colours as competing offers.
  // The url was in this key, and the url is the one thing the row does NOT display: Notebook
  // Centre gives each colour its own page, so three colours at one price were three different
  // keys and all three survived a filter written to remove exactly them. Key on what a reader
  // can see. The survivor is the colour picked above when the shop lists it - istyle gives every
  // colour its own link, and the button has to open the colour the reader chose, not the shop's
  // first one - and otherwise the shop's own first colour.
  const key = v => [v.shop, v.price, v.storage ?? '', v.ram ?? '', v.esim === true ? 'e' : v.esim === false ? 'n' : '?', v.cell ? 'c' : '', v.nt ? 't' : ''].join('|');
  const pick = new Map();
  for (const v of o) {
    const had = pick.get(key(v));
    if (!had || (SEL.color && had.color !== SEL.color && v.color === SEL.color)) pick.set(key(v), v);
  }
  return o.filter(v => pick.get(key(v)) === v);
}
// One row per shop: its cheapest offer for the configuration picked. The same shop listing a
// build twice (a colour with its own page, a SIM build the row does not show) used to take two of
// the five places at the top of the list, and two "Best price" labels.
const perShop = offs => { const seen = new Set(); return offs.filter(o => seen.has(o.shop) ? false : (seen.add(o.shop), true)); };
// The spread between shops, drawn to scale. Shops whose prices sit closer than a dot can be told
// apart merge into one marker with a count; hover or focus it to read which shops and what price.
// The two ends are named, because "354 000 - 439 000" alone does not say where to go.
// No marketing sentence under the title: the owner wants the page to be the product, its
// configurations and its prices.
function detailView(p) {
  initSel(p);
  loadLazy();
  const L = st.lang;
  const offs = visibleOffers(p);
  const lo = offs.length ? offs[0].price : null;
  // ...and within the chosen screen: an M5 Max's two variants differ ONLY by size, so ignoring it
  // here always found the 14-inch and quoted its list price on the 16-inch page.
  const variant = p.variants.find(v => v.storage === SEL.storage && v.ram === SEL.ram
      && (SEL.size == null || v.size == null || v.size === SEL.size))
    || p.variants.find(v => v.storage === SEL.storage && v.ram === SEL.ram) || p.variants[0] || {};
  const shownPrice = lo ?? variant.priceAmd ?? p.priceAmd;
  const hasShownPrice = Number.isFinite(shownPrice) && shownPrice > 0;
  const noOffersLabel = x(hasShownPrice ? 'estimated' : 'notSold');
  const rows = perShop(offs);
  // what "best price" is the best price OF, said next to it: the size, and the SIM build when chosen
  const multi = new Set((p.variants || []).map(v => v.storage).filter(v => v != null)).size > 1;
  const multiScr = new Set((p.variants || []).map(v => v.size).filter(v => v != null)).size > 1;
  const cfgLbl = [multiScr && SEL.size != null ? inch(SEL.size) : '', multi && SEL.storage != null ? gb(SEL.storage, p.variantUnit) : '', simLbl(SEL.esim),
    SEL.cell != null ? cellLbl(SEL.cell) : '', SEL.nt != null ? ntLbl(SEL.nt) : ''].filter(Boolean).join(' · ');
  // The chart's verdict, repeated where the decision is made. Only once the history has loaded
  // and only for the size picked - the chart's own series, so the two never disagree.
  const hs = histSeries(p, SEL.storage, SEL.size, SEL.ram, SEL.cpu);
  let verdict = '';
  if (hs.length > 1 && lo != null && hs[hs.length - 1].v === lo) {
    const lowPt = hs.reduce((a, b) => b.v < a.v ? b : a), low = lowPt.v, pct = (lo - low) / low * 100;
    verdict = lo <= low ? `<span class="hp good">${esc(x('histLow').replace('{d}', dmy(hs[0].d).slice(0, 5)))}</span>`
      : `<span class="hp warn">${esc(x('histAbove').replace('{p}', pct < 10 ? pct.toFixed(1) : Math.round(pct)).replace('{d}', dmy(lowPt.d).slice(0, 5)))}</span>`;
  }
  // Every finish the maker lists. The picture follows the choice where a colour has its own
  // photo; where it does not, the main shot stays and the swatch still answers the real
  // question - whether anyone in Armenia sells it. Crossed through when nobody does.
  const cols = p.colors || [];
  const shot = colorPhoto(p, SEL.color, SEL.storage) || IMG(p.id);
  const box = PBOX[p.id] || [0, 1000];   // the product inside its square photo, top and bottom in thousandths
  // A colour picked that has no photo of its own keeps the main shot, which is another colour -
  // said on the picture, or the swatch reads as broken ("I clicked Blue and it is still black").
  const otherShot = cols.length > 0 && SEL.color && !colorPhoto(p, SEL.color, SEL.storage);
  // earbuds have one SKU and no capacity to pick, so both lists come back empty and the
  // option blocks below simply do not render
  // SIM is a fact, not a choice - no shop prices a phone by its SIM tray - so these are spans,
  // not buttons. It still belongs beside the capacity: an Armenian carrier hands you a physical
  // SIM over the counter, and a phone with no tray for it is a wasted trip. Struck through here
  // means "this phone does not have it", the same thing it means one row down.
  // Negated clauses are cut first, or "no eSIM in most markets" reads as eSIM support.
  // SIM appears ONLY when a shop sells both builds and charges differently for them - the
  // iPhone 17 and 18 Pro families, where the tray costs 80,000 more. A phone that comes one way
  // has nothing to choose, and a row of chips you cannot act on is noise; the spec table below
  // already says which SIMs it takes.
  const simAll = offersFor(p);
  const simPick = simPicker(p);
  const simOpts = simPick ? [['Nano-SIM', false], ['eSIM', true]] : [];
  const cellPick = simAll.some(o => o.cell === true) && simAll.some(o => o.cell === false);
  const ntPick = simAll.some(o => o.nt === true) && simAll.some(o => o.nt === false);
  const sizes = [...new Set(p.variants.map(v => v.size))].filter(v => v != null).sort((a, b) => a - b);
  const bands = [...new Set(p.variants.map(v => v.band))].filter(Boolean);
  const configs = configPool(p);
  const cpus = [...new Set(configs.map(v => v.cpu).filter(Boolean))];
  const vPool = configs.filter(v => (SEL.size == null || v.size == null || v.size === SEL.size) && (!SEL.cpu || v.cpu === SEL.cpu));
  const rams = [...new Set(vPool.map(v => v.ram))].filter(v => v != null).sort((a, b) => a - b);
  const stors = [...new Set(vPool.filter(v => SEL.ram == null || v.ram === SEL.ram).map(v => v.storage))].filter(v => v != null).sort((a, b) => a - b);
  const inC = st.cmp.includes(p.id);

  const specs = GROUPS.map(([g, rows]) => {
    const body = rows.filter(([k]) => specAllowed(k, p)).map(([k, get]) => {
      const v = specVal(get, selectedProduct(p, SEL)), bad = v == null;
      const key = k === 'f.storage' ? storageLabel(p) : k;
      const q = unsureRow(p, k) ? ` <abbr class="unsure" title="${esc(x('unsureTip'))}">${esc(x('unsureMark'))}</abbr>` : '';
      return bad ? '' : `<div class="kv"><dt>${esc(t(key))}</dt><dd>${esc(tr(v, st.lang))}${q}</dd></div>`;
    }).join('');
    return body ? `<section class="panel-c"><h3><i></i>${esc(t(g))}</h3><dl>${body}</dl></section>` : '';
  }).join('');

  // v2 phone pieces (hidden on wider screens by CSS): the first four specs as a short list
  // one from each spec group (screen, chip, camera, battery...), not four lines about the screen
  const keys = PDP2 ? GROUPS.map(([, rs]) => rs.filter(([k]) => specAllowed(k, p))
    .map(([k, get]) => [k, specVal(get, selectedProduct(p, SEL))]).find(([, v]) => v != null && String(v).length < 40)).filter(Boolean).slice(0, 4) : [];
  const nSpecs = PDP2 ? GROUPS.reduce((n, [, rs]) => n + rs.filter(([k, get]) => specAllowed(k, p) && specVal(get, selectedProduct(p, SEL)) != null).length, 0) : 0;
  const top = rows[0];
  return `<div class="shell product-page${PDP2 ? ' pdp2' : ''}">
    <div class="navrow">${backLink('#/', t('nav.catalog'))}<span class="pbrand">${esc(p.brand)}${isNew(p) ? ' / ' + esc(x('newBadge')) : ''}</span>
      ${PDP2 ? `<a class="p2-cmp" href="#/compare" aria-label="${esc(t('nav.compare') || 'Compare')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M4 12h16M4 17h7"/></svg><b>${st.cmp.length || ''}</b></a>` : ''}</div>

    <div class="pstage">
      <h1 class="pname"><span class="pn">${esc(fullName(p))}</span>${nameTag(p, SEL.size)}</h1>
      <div class="pgrid">
        <div class="pshotwrap" style="--t:${box[0] / 1000};--h:${(box[1] - box[0]) / 1000}">${productImage(shot, fullName(p))}${PDP2 ? `<span class="p2-arc" aria-hidden="true"><i style="--c:${swatch(SEL.color || cols[0] || '')}"></i></span>` : ''}${otherShot ? `<span class="shot-note">${esc(x('otherColour'))}</span>` : ''}</div>
        <div class="pside">
          <!-- colours first, then RAM, then storage (owner, 2026-09-26) -->
          ${cols.length > 1 ? `<div class="og"><label>${esc(t('sec.colors'))}<b id="colName">${esc(tr(SEL.color || cols[0], st.lang))}</b></label>
            <div class="cs">${cols.map(c => `<button data-color="${esc(c)}" style="--c:${swatch(c)}" title="${esc(tr(c, st.lang))}${sold(p, 'color', c) ? '' : ', ' + esc(x('notSold'))}"
              class="${c === SEL.color ? 'on' : ''}${sold(p, 'color', c) ? '' : ' na" disabled="'}" aria-pressed="${c === SEL.color}" aria-label="${esc(tr(c, st.lang))}"></button>`).join('')}</div></div>` : ''}
          ${bands.length > 1 ? `<div class="og"><label>${esc(t('f.band'))}</label>
            <div class="bs">${bands.map(bv => `<button data-band="${esc(bv)}" class="${bv === SEL.band ? 'on' : ''}${sold(p, 'band', bv) ? '' : ' na'}"${sold(p, 'band', bv) ? '' : ` title="${esc(x('notSold'))}"`} aria-pressed="${bv === SEL.band}">${esc(bv)}</button>`).join('')}</div></div>` : ''}
          ${sizes.length > 1 ? `<div class="og"><label>${esc(t('f.screen'))}</label>
            <div class="bs">${sizes.map(sv => `<button data-size="${sv}" class="${sv === SEL.size ? 'on' : ''}${sold(p, 'size', sv) ? '' : ' na'}"${sold(p, 'size', sv) ? '' : ` title="${esc(x('notSold'))}"`} aria-pressed="${sv === SEL.size}">${esc(inch(sv))}</button>`).join('')}</div></div>` : ''}
          ${cpus.length > 1 ? `<div class="og"><label>${esc(t('f.chipset'))}</label><div class="bs">${cpus.map(cpu => `<button data-cpu="${esc(cpu)}" class="${cpu === SEL.cpu ? 'on' : ''}" aria-pressed="${cpu === SEL.cpu}">${esc(cpu)}</button>`).join('')}</div></div>` : ''}
          ${rams.length > 1 ? `<div class="og"><label>${esc(t('f.ram'))}</label>
            <div class="bs">${rams.map(r => `<button data-ram="${r}" class="${r === SEL.ram ? 'on' : ''}${sold(p, 'ram', r) ? '' : ' na'}"${sold(p, 'ram', r) ? '' : ` title="${esc(x('notSold'))}"`} aria-pressed="${r === SEL.ram}">${esc(gb(r))}</button>`).join('')}</div></div>` : ''}
          ${stors.length ? `<div class="og"><label>${esc(t(storageLabel(p)))}</label>
            <div class="bs">${stors.map(sv => `<button data-storage="${sv}" class="${sv === SEL.storage ? 'on' : ''}${sold(p, 'storage', sv) ? '' : ' na'}"${sold(p, 'storage', sv) ? '' : ` title="${esc(x('notSold'))}"`} aria-pressed="${sv === SEL.storage}">${esc(gb(sv, p.variantUnit))}</button>`).join('')}</div></div>` : ''}
          ${simOpts.length ? `<div class="og"><label>${esc(t('f.sim'))}</label>
            <div class="bs">${simOpts.map(([n, want]) =>
              `<button data-esim="${want ? 1 : 0}" class="${SEL.esim === want ? 'on' : ''}${SEL.esim === want || selectionOffers(p, { ...SEL, esim: want }).length ? '' : ' na'}"${SEL.esim === want || selectionOffers(p, { ...SEL, esim: want }).length ? '' : ` title="${esc(x('notSold'))}"`} aria-pressed="${SEL.esim === want}">${n}</button>`).join('')}</div></div>` : ''}
          ${cellPick ? `<div class="og"><label>${esc(x('connF'))}</label>
            <div class="bs">${[false, true].map(want =>
              `<button data-cell="${want ? 1 : 0}" class="${SEL.cell === want ? 'on' : ''}" aria-pressed="${SEL.cell === want}">${esc(cellLbl(want))}</button>`).join('')}</div></div>` : ''}
          ${ntPick ? `<div class="og"><label>${esc(x('glassF'))}</label>
            <div class="bs">${[false, true].map(want =>
              `<button data-nt="${want ? 1 : 0}" class="${SEL.nt === want ? 'on' : ''}" aria-pressed="${SEL.nt === want}">${esc(ntLbl(want))}</button>`).join('')}</div></div>` : ''}
          ${PDP2 && keys.length ? `<ul class="p2-keys">${keys.map(([k, v]) => `<li><span>${esc(t(k === 'f.storage' ? storageLabel(p) : k))}</span> ${esc(tr(v, st.lang))}</li>`).join('')}</ul>
          <button type="button" class="p2-more" data-p2-specs>${esc(t('detail.full_specs'))}<span>${nSpecs}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>` : ''}
          <div class="pprice2">
            ${offs.length ? '' : `<span class="lb">${esc(noOffersLabel)}</span>`}
            <div class="pp-row"><b class="num">${hasShownPrice ? money(shownPrice) + ' ֏' : '—'}</b>${rows.length && offerLink(rows[0], p) ? `<a class="pp-at" href="${esc(offerLink(rows[0], p).href)}" target="_blank" rel="noopener noreferrer" data-shop="${esc(rows[0].shop)}" data-pid="${esc(p.id)}" data-price="${rows[0].price || ''}">${esc(x('atShop').replace('{shop}', shopName(rows[0].shop)))}</a>` : ''}</div>
            ${rows.length > 1 || verdict ? `<div class="pp-pills">${rows.length > 1 && rows[rows.length - 1].price > lo
              ? `<span class="hp good">${esc(x('lessDearest').replace('{n}', money(rows[rows.length - 1].price - lo)))}</span>` : ''}${verdict}</div>` : ''}
          </div>
          <div class="pcta">
            ${offs.length ? `<a class="btn" href="#/offers/${esc(p.id)}">${esc(x('checkPrices'))}</a>` : ''}
            <button class="btn${offs.length ? ' ghost' : ''}" data-cmp-btn="${esc(p.id)}">${esc(inC ? t('detail.in_compare') : t('detail.add_compare'))}</button>
          </div>
        </div>
      </div>
    </div>

    <div class="pdp-shoplist">${!rows.length ? '' : `<h2 class="sh" id="buy">${esc(x('offersTitle'))} <em>${rows.length}</em></h2>`}
    ${rows.length ? `<ol class="olist" id="offList">
      ${rows.slice(0, OFFER_PEEK).map((o, i) => offerRow(o, lo, i, p.variantUnit, '', p)).join('')}
    </ol>
    `
      : ''}
    </div>${PDP2 && rows.length ? `<a class="p2-more p2-shops" href="#/offers/${esc(p.id)}">${esc(x('allOffers'))}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>` : ''}
    ${offs.length ? `<p class="note pmeta">${rows.length > OFFER_PEEK || offersFor(p).length > rows.length ? `<a class="allofflink" href="#/offers/${esc(p.id)}">${esc(x('allOffersN')
      .replace('{n}', offersFor(p).length).replace('{N}', nx(offersFor(p).length, 'offersLbl')))} →</a>` : ''}<span>${esc(x('priceSrc'))} · <span style="white-space:nowrap">${esc(x('updated'))} ${esc(updatedOn())}</span></span><span class="how-links"><a href="#/how">${esc((HOW_T[st.lang] || HOW_T.en)[0])}</a> · <a href="${esc(reportHref(fullName(p)))}">${esc((HOW_T[st.lang] || HOW_T.en)[5])}</a></span></p>` : ''}


    ${historyHTML(p)}

    <h2 class="sh" id="specs">${esc(t('detail.full_specs'))}</h2>
    <div class="secgrid">${specs}</div>

    ${similarHTML(p)}
    ${PDP2 && top ? `<div class="p2-bar"><div><small>${esc(x('bestPrice'))}</small><strong class="num">${money(lo)} ֏</strong><span>${esc([shopName(top.shop), cfgLbl].filter(Boolean).join(' · '))}</span></div>
      ${(L => L ? `<a class="p2-go" href="${esc(L.href)}" target="_blank" rel="noopener noreferrer" data-shop="${esc(top.shop)}" data-pid="${esc(p.id)}" data-price="${top.price || ''}">${esc(L.lbl)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg></a>` : '')(offerLink(top, p))}</div>` : ''}
  </div>`;
}
// Similar models (owner, 2026-10-16): the four on sale in the same section nearest in price. It
// links every product page to its neighbours, which is how a crawler finds pages beyond the home.
function similarHTML(p) {
  const base = catalogPrice(p) || 0, cat = catOf(p);
  // owner 29 Nov: same section, same tier (a flagship suggests flagships), same form (a regular phone
  // never suggests a foldable and back), price within ±30%; widen step by step only if too few
  const tier = p => TIER_ALIAS[p.tier] || p.tier || '', fold = isFold(p);
  const pool = DATA.filter(q => q.id !== p.id && catOf(q) === cat && hasReal(q) && isFold(q) === fold);
  const inRange = q => base && Math.abs(catalogPrice(q) - base) / base <= 0.3;
  const steps = [q => tier(q) === tier(p) && inRange(q), q => tier(q) === tier(p), inRange, () => true];
  const near = [];
  for (const f of steps) { for (const q of pool.filter(f).sort((a, b) => Math.abs(catalogPrice(a) - base) - Math.abs(catalogPrice(b) - base))) if (near.length < 4 && !near.includes(q)) near.push(q); if (near.length >= 4) break; }
  return near.length ? `<h2 class="sh">${esc(({ hy: 'Նմանատիպ մոդելներ', ru: 'Похожие модели', en: 'Similar models' })[st.lang] || 'Similar models')}</h2>
    <div class="grid">${near.map(card).join('')}</div>` : '';
}


// Privacy and contact are the same shape: a heading and a few paragraphs from strings.json.
/* ================= blog ================= */
// Articles live in data/blog.json in all three languages; build.mjs inlines them as BLOG and also
// writes each one as a static page under b/ for search engines. "## " starts a heading, "- " a
// list item (consecutive ones make one list), anything else is a paragraph.
const postText = a => a[st.lang] || a.en;
// An article can quote today's price: {{price:<id>}} is the product's lowest price now, and
// {{diff:<a>|<b>}} how far apart two products are - so a post never goes stale when prices move.
const livePrice = id => { const p = byId(id); return p && hasReal(p) ? bestOf(p) : null; };
const LIVE = s => s.replace(/\{\{price:([\w-]+)\}\}/g, (m, id) => livePrice(id) != null ? amd(livePrice(id)) : '—')
  .replace(/\{\{diff:([\w-]+)\|([\w-]+)\}\}/g, (m, a, b) =>
    livePrice(a) != null && livePrice(b) != null ? amd(Math.abs(livePrice(b) - livePrice(a))) : '—');
function postBody(list, giftGuide) {
  let html = '', inList = false;
  for (const s of list) {
    const li = s.startsWith('- ');
    if (li && !inList) html += '<ul>';
    if (!li && inList) html += '</ul>';
    inList = li;
    // "!items:<id>,..." is a live price list build.mjs resolved from the article's "!list:" query
    if (s.startsWith('!items:')) { const ps = s.slice(7).split(',').map(byId).filter(p => p && hasReal(p)); if (ps.length) html += `<div class="grid post-grid">${ps.map(p => card(p, giftGuide)).join('')}</div>`; continue; }
    if (s.startsWith('### ')) { html += `<h3>${esc(s.slice(4))}</h3>`; continue; }
    // "!fig:<path>|<caption>" is a picture from images/blog with its caption
    const fig = /^!fig:(images\/blog\/[\w.-]+)\|(.*)$/.exec(s);
    html += fig ? `<figure class="post-fig"><img src="${esc(fig[1])}" alt="${esc(fig[2])}" loading="lazy" decoding="async"><figcaption>${esc(fig[2])}</figcaption></figure>`
      : s.startsWith('## ') ? `<h2>${esc(s.slice(3))}</h2>` : li ? `<li>${LIVE(esc(s.slice(2)))}</li>` : `<p>${LIVE(esc(s))}</p>`;
  }
  return html + (inList ? '</ul>' : '');
}
// owner 3 Dec: a professional news index - the newest story big with its picture beside the title,
// the rest as rows (picture left, title right), and numbered pages; static b/ and b/page/N/ match it
const BL_PER = 13;
const blKick = a => `${a.news ? esc(({hy:'Նորություն',ru:'Новости',en:'News'})[st.lang]||'News') + ' · ' : ''}${esc(dmy(a.date))}`;
function blogView(page = 1) {
  const pages = Math.max(1, Math.ceil((BLOG.length - 1) / BL_PER)); page = Math.min(Math.max(1, page), pages);
  const top = page === 1 ? BLOG[0] : null, rows = BLOG.slice(1 + (page - 1) * BL_PER, 1 + page * BL_PER);
  const card = a => a.cover ? a.cover.replace(/\.webp$/, '-card.webp') : '';
  const T0 = top && postText(top);
  const pg = n => n === 1 ? '#/blog' : '#/blog/page/' + n;
  return `<div class="shell"><div class="nl-wrap"><div class="navrow">${backLink('#/', t('nav.catalog'))}</div>
    <header class="nl-hd"><h1>${esc(t('nav.blog'))}${page > 1 ? ` <span class="nl-pn">· ${page}</span>` : ''}</h1><p>${esc(x('blogSub'))}</p></header>
    ${top ? `<a class="nl-top" href="#/blog/${esc(top.id)}">${top.cover ? `<span class="nl-im"><img src="${esc(top.cover)}" alt="${esc(T0.title)}" width="1600" height="900" decoding="async" fetchpriority="high"></span>` : ''}
      <span class="nl-tx"><time class="nl-k num" datetime="${esc(top.date)}">${blKick(top)}</time><h2>${esc(T0.title)}</h2><p>${LIVE(esc(T0.lead))}</p><span class="nl-go">${esc(x('readL'))} →</span></span></a>` : ''}
    <ul class="nl-list">${rows.map(a => { const T = postText(a); return `<li><a class="nl-row" href="#/blog/${esc(a.id)}">${a.cover ? `<span class="nl-im"><img src="${esc(card(a))}" alt="${esc(T.title)}" width="800" height="450" loading="lazy" decoding="async"></span>` : '<span class="nl-im"></span>'}
      <span class="nl-tx"><time class="nl-k num" datetime="${esc(a.date)}">${blKick(a)}</time><h2>${esc(T.title)}</h2><p>${LIVE(esc(T.lead))}</p></span></a></li>`; }).join('')}</ul>
    ${pages > 1 ? `<nav class="nl-pg" aria-label="Pages">${page > 1 ? `<a href="${pg(page - 1)}" aria-label="←">←</a>` : ''}${Array.from({ length: pages }, (_, i) => i + 1).map(n => n === page ? `<span aria-current="page">${n}</span>` : `<a href="${pg(n)}">${n}</a>`).join('')}${page < pages ? `<a href="${pg(page + 1)}" aria-label="→">→</a>` : ''}</nav>` : ''}
  </div></div>`;
}
function postView(a) {
  const T = postText(a), cta = a.cta && /^#\//.test(a.cta.href) ? a.cta : null;
  return `<div class="shell"><div class="navrow">${backLink('#/blog', x('allPosts'))}</div>
    <article class="post">
      <time class="bl-d num" datetime="${esc(a.date)}">${a.news ? esc(({hy:'Նորություն',ru:'Новости',en:'News'})[st.lang]||'News') + ' · ' : ''}${esc(dmy(a.date))}</time>
      <h1>${esc(T.title)}</h1>
      <p class="post-lead">${LIVE(esc(T.lead))}</p>
      ${a.cover ? `<img class="post-cover" src="${esc(a.cover)}" alt="${esc(T.title)}" decoding="async" fetchpriority="high">` : ''}
      ${postBody(T.body, a.giftGuide)}
      ${(T.faq || []).length ? `<h2>${esc(x('faqL'))}</h2>${T.faq.map(f => `<h3>${esc(f.q)}</h3><p>${LIVE(esc(f.a))}</p>`).join('')}` : ''}
      ${(a.tags || []).length ? `<p class="post-tags">${a.tags.map(g => { const h = g.href ? '#/' + g.href.replace(/^b\//, 'blog/').replace(/\/$/, '') : ''; const l = '#' + esc(g.tag.replace(/\s+/g, '')); return h ? `<a href="${esc(h)}">${l}</a>` : `<span>${l}</span>`; }).join('')}</p>` : ''}
      ${(a.sources || []).length ? `<p class="post-src">${esc(x('sourcesL'))}: ${a.sources.filter(s => /^https:\/\//.test(s.url)).map(s =>
        `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer nofollow">${esc(s.name)}</a>`).join(' · ')}</p>` : ''}
      ${cta ? `<p class="post-cta"><a class="btn" href="${esc(cta.href)}">${esc(cta[st.lang] || cta.en)} →</a></p>` : ''}
    </article>
    <aside class="post-more"><h2 class="sh">${esc(x('allPosts'))}</h2><div class="bl-list">${BLOG.filter(b => b !== a).map(b =>
      `<a href="#/blog/${esc(b.id)}"><time class="num">${esc(dmy(b.date))}</time><span>${esc(postText(b).title)}</span></a>`).join('')}</div></aside>
  </div>`;
}
const HOW_T = {"hy": ["Ինչպես ենք ստուգում գները", "Ամեն գիշեր մենք կարդում ենք Հայաստանի խանութների կայքերը և պահում ենք միայն առկա ապրանքների գները։", "Համեմատում ենք նույն մոդելը նույն տարբերակով՝ հիշողություն, գույն և SIM։", "Գների պատմությունը ցույց է տալիս, թե ինչպես է փոխվել ամենամատչելի գինը ամեն օր։", "Մենք խանութ չենք և ոչինչ չենք վաճառում։ Գինը կարող է փոխվել, ուստի գնելուց առաջ ստուգեք այն խանութի կայքում։", "Սխալ գի՞ն եք տեսել", "Գրեք մեզ, և մենք կուղղենք։"], "ru": ["Как мы проверяем цены", "Каждую ночь мы читаем сайты магазинов Армении и сохраняем цены только на товары в наличии.", "Сравниваем одну и ту же модель в одной комплектации: память, цвет и SIM.", "История цен показывает, как каждый день менялась самая низкая цена.", "Мы не магазин и ничего не продаём. Цена может измениться, поэтому перед покупкой проверьте её на сайте магазина.", "Видите неверную цену?", "Напишите нам, и мы исправим."], "en": ["How we check prices", "Every night we read the websites of shops in Armenia and keep prices only for products in stock.", "We compare the same model in the same configuration: storage, colour and SIM.", "Price history shows how the lowest price changed each day.", "We are not a shop and sell nothing. Prices can change, so check the shop's website before you buy.", "Seen a wrong price?", "Write to us and we'll fix it."]};
const reportHref = name => { const c = t('contact.email'); return /_HERE$/.test(c) || /^https?:/i.test(c) ? '#/contact' : 'mailto:' + c + '?subject=' + encodeURIComponent((HOW_T[st.lang] || HOW_T.en)[5] + ' ' + (name || '')); };
function howView() { const L = HOW_T[st.lang] || HOW_T.en;
  return `<div class="shell"><div class="navrow">${backLink('#/', t('nav.catalog'))}</div><article class="doc"><h1>${esc(L[0])}</h1>${L.slice(1, 5).map(p => `<p>${esc(p)}</p>`).join('')}<h2>${esc(L[5])}</h2><p>${esc(L[6])} <a href="${esc(reportHref(''))}">${esc(t('contact.email'))}</a></p></article></div>`; }
// Cooperate page (owner 4 Dec, after a reel): three quick taps instead of a bare address. It ends
// in the visitor's mail app with everything pre-typed, so there is no form backend to run.
const CQ_T = {
  hy: { q1: 'Ինչո՞վ կարող ենք օգնել', q3: 'Ինչպե՞ս կապվենք Ձեզ հետ', ph3: 'Հեռախոս կամ էլ. փոստ', next: 'Հաջորդը', back: 'Հետ', send: 'Ուղարկել', alt: 'կամ գրեք՝', done: 'Ձեր փոստի հավելվածը բացվեց։ Չբացվե՞ց՝ գրեք', step: 'Քայլ',
    k: { shop: ['Ավելացնել իմ խանութը', 'Խանութի անունը և կայքը կամ Instagram-ը'], ads: ['Գովազդ', 'Ընկերությունը կամ ապրանքանիշը'], price: ['Սխալ գին կամ տվյալ', 'Ո՞ր ապրանքը և ի՞նչն է սխալ'], model: ['Բացակայող մոդել', 'Ո՞ր մոդելը'], other: ['Այլ', 'Ձեր հաղորդագրությունը'] } },
  ru: { q1: 'Чем можем помочь?', q3: 'Как с вами связаться?', ph3: 'Телефон или e-mail', next: 'Далее', back: 'Назад', send: 'Отправить', alt: 'или напишите:', done: 'Открылось почтовое приложение. Если нет, напишите на', step: 'Шаг',
    k: { shop: ['Добавить мой магазин', 'Название магазина и сайт или Instagram'], ads: ['Реклама', 'Компания или бренд'], price: ['Неверная цена или данные', 'Какой товар и что не так?'], model: ['Нет модели', 'Какая модель?'], other: ['Другое', 'Ваше сообщение'] } },
  en: { q1: 'What do you need?', q3: 'How can we reach you?', ph3: 'Phone or email', next: 'Next', back: 'Back', send: 'Send', alt: 'or write to', done: 'Your mail app should have opened. If not, write to', step: 'Step',
    k: { shop: ['Add my shop', 'Shop name and website or Instagram'], ads: ['Advertise', 'Company or brand'], price: ['Wrong price or info', "Which product, and what's wrong?"], model: ['Missing model', 'Which model?'], other: ['Other', 'Your message'] } },
};
const cqT = () => CQ_T[st.lang] || CQ_T.en;
function contactQuick(mail) {
  const T = cqT();
  return `<div class="kq" data-kq data-mail="${esc(mail)}">
      <p class="kq-n" aria-live="polite">${esc(T.step)} <b>1</b> / 3</p>
      <div class="kq-s" data-s="1"><h2>${esc(T.q1)}</h2><div class="kq-chips">${Object.entries(T.k).map(([k, [l]]) => `<button type="button" data-kq-pick="${k}">${esc(l)}</button>`).join('')}</div></div>
      <form class="kq-s" data-s="2" hidden><h2><label for="kq2"></label></h2><textarea id="kq2" rows="3" required></textarea>
        <div class="kq-row"><button type="button" class="btn ghost" data-kq-back>${esc(T.back)}</button><button class="btn">${esc(T.next)}</button></div></form>
      <form class="kq-s" data-s="3" hidden><h2><label for="kq3">${esc(T.q3)}</label></h2><input id="kq3" placeholder="${esc(T.ph3)}" autocomplete="tel">
        <div class="kq-row"><button type="button" class="btn ghost" data-kq-back>${esc(T.back)}</button><button class="btn">${esc(T.send)}</button></div></form>
      <p class="kq-s kq-done" data-s="4" hidden>${esc(T.done)} <a href="mailto:${esc(mail)}">${esc(mail)}</a></p>
    </div>
    <p class="kq-alt">${esc(T.alt)} <a href="mailto:${esc(mail)}">${esc(mail)}</a></p>`;
}
function cqGo(box, n) {
  for (const el of box.querySelectorAll('.kq-s')) el.hidden = +el.dataset.s !== n;
  box.querySelector('.kq-n').hidden = n > 3;
  box.querySelector('.kq-n b').textContent = n;
  const f = box.querySelector(`[data-s="${n}"] textarea, [data-s="${n}"] input`); if (f) f.focus();
}
document.addEventListener('click', e => {
  const box = e.target.closest('[data-kq]'); if (!box) return;
  const pick = e.target.closest('[data-kq-pick]');
  if (pick) { box.dataset.kind = pick.dataset.kqPick; box.querySelector('label[for="kq2"]').textContent = cqT().k[pick.dataset.kqPick][1]; cqGo(box, 2); }
  else if (e.target.closest('[data-kq-back]')) cqGo(box, +e.target.closest('.kq-s').dataset.s - 1);
});
document.addEventListener('submit', e => {
  const box = e.target.closest('[data-kq]'); if (!box) return;
  e.preventDefault();
  const n = +e.target.dataset.s;
  if (n === 2) return cqGo(box, 3);
  const T = cqT(), kind = T.k[box.dataset.kind] || T.k.other, reach = box.querySelector('#kq3').value.trim();
  const body = `${kind[1]}\n${box.querySelector('#kq2').value.trim()}\n\n${T.q3}\n${reach || '-'}\n\n${location.href}`;
  location.href = `mailto:${box.dataset.mail}?subject=${encodeURIComponent('Better.am: ' + kind[0])}&body=${encodeURIComponent(body)}`;
  cqGo(box, 4);
});
function docView(key, paras) {
  return `<div class="shell"><div class="navrow">${backLink('#/', t('nav.catalog'))}</div>
    <article class="doc"><h1>${esc(t(key + '.title'))}</h1>
    ${paras.map(p => { const s = t(key + '.' + p); return s.startsWith('## ') ? `<h2>${esc(s.slice(3))}</h2>` : `<p>${esc(s)}</p>`; }).join('')}
    ${key === 'contact' && !/_HERE$/.test(t('contact.email')) && !/^https?:/i.test(t('contact.email')) ? contactQuick(t('contact.email')) : ''}
    </article></div>`;
}

/* ================= construct: the same filters, asked as questions =================
   Every question is derived from the items in the chosen category, so a new category needs
   no code here. A question with only one possible answer is not asked - it is reported as a
   fact instead, because a question you cannot answer two ways is not a choice. */
const CQ = [
  ['ram',  'filter.ram',          p => filterValues(p, 'ram'),     v => gb(v)],
  ['stor', 'filter.storage',      p => filterValues(p, 'storage'), v => gb(v, viewUnit())],
  ['hz',   'filter.refresh_rate', p => [p.display && p.display.refresh],       v => v + ' ' + u('hz')],
  ['batt', 'filter.battery',      p => [p.battery && p.battery.capacity],      v => money(v) + ' ' + u(st.cat === 'laptop' ? 'wh' : 'mah')]
];

function constructView() {
  const catOf = p => p.category || 'phone';
  const cats = [...new Set(DATA.map(catOf))];
  const label = c => (X[st.lang].cats || {})[c] || c;
  const pool = DATA.filter(p => st.cat && catOf(p) === st.cat);

  const catCard = c => `<button class="ccard${st.cat === c ? ' on' : ''}" data-ccat="${esc(c)}"
      aria-pressed="${st.cat === c}"><b>${esc(label(c))}</b><span class="num">${DATA.filter(p => catOf(p) === c).length}</span></button>`;

  const chip = (key, val, text, on) =>
    `<button class="cchip${on ? ' on' : ''}" data-cq="${esc(key)}" data-cqv="${esc(String(val))}" aria-pressed="${on}">${esc(text)}</button>`;

  let questions = '';
  const fixed = [];
  if (st.cat) {
    for (const [key, lbl, get, fmt] of CQ) {
      // the same rule the filter bar follows: a category is only asked what it can answer
      if (!askable(key)) continue;
      const vals = [...new Set(pool.flatMap(get).filter(v => v != null && v > 0))].sort((a, b) => a - b);
      if (vals.length < 2) continue;
      questions += `<section class="cq"><h3>${esc(t(key === 'stor' && viewUnit() === 'mm' ? 'f.case_size' : lbl))}</h3><div class="cqrow">`
        + chip(key, 0, x('any'), !st[key])
        + vals.map(v => chip(key, v, x('min') + ' ' + fmt(v), String(st[key]) === String(v))).join('')
        + `</div></section>`;
    }
    const sizes = askable('scr') ? [...new Set(pool.map(p => p.display && p.display.size).filter(v => v != null))].sort((a, b) => a - b) : [];
    if (sizes.length > 1) {
      questions += `<section class="cq"><h3>${esc(t('filter.screen_size'))}</h3><div class="cqrow">`
        + chip('scrmin', 0, x('any'), !st.scrmin)
        + sizes.map(v => chip('scrmin', v, x('min') + ' ' + v + String.fromCharCode(8243), String(st.scrmin) === String(v))).join('')
        + `</div></section>`;
    }
    const touches = askable('touch') ? [...new Set(pool.map(p => p.display && p.display.touch).filter(v => v != null))] : [];
    if (touches.length > 1) {
      questions += `<section class="cq"><h3>${esc(t('f.touch'))}</h3><div class="cqrow">`
        + chip('touch', 0, x('any'), !st.touch)
        + chip('touch', 1, t('common.yes'), st.touch === 1)
        + chip('touch', 2, t('common.no'), st.touch === 2)
        + `</div></section>`;
    }
    const brands = [...new Set(pool.map(p => p.brand))].sort();
    if (brands.length > 1) {
      questions += `<section class="cq"><h3>${esc(t('filter.brand'))}</h3><div class="cqrow">`
        + brands.map(b => `<button class="cchip${st.brands.includes(b) ? ' on' : ''}" data-cqb="${esc(b)}"
            aria-pressed="${st.brands.includes(b)}">${esc(b)}</button>`).join('')
        + `</div></section>`;
    }
    // what does not vary is stated once rather than asked
    // "Same across this category" is a claim about EVERY product in it, so every one has to state
    // the value. Counting only the products that said something announced "Touchscreen: Yes" over
    // 78 monitors on the strength of the 3 that are touchscreens - the 75 silent ones were dropped
    // from the count, and the only value left standing was the rare one.
    const one = (get, lbl, fmt) => {
      const all = pool.map(get), known = all.filter(x => x != null && x !== '');
      const v = [...new Set(known)];
      if (v.length === 1 && known.length === all.length) fixed.push(t(lbl) + ': ' + fmt(v[0]));
    };
    one(p => p.display && p.display.touch, 'f.touch', v => v ? t('common.yes') : t('common.no'));
    one(p => p.graphics && p.graphics.type, 'f.graphics', v => tr(v, st.lang));
    one(p => p.connectivity && p.connectivity.network, 'f.network', v => tr(v, st.lang));
    one(p => p.os, 'f.os', v => tr(v, st.lang));
  }

  const hits = st.cat ? results().length : 0;
  return `<div class="shell">
    <div class="navrow">${backLink('#/', t('nav.catalog'))}
      <nav class="crumb"><span>${esc(t('construct.title'))}</span></nav></div>
    <h1 class="cnh">${esc(t('construct.title'))}</h1>
    <p class="clead">${esc(t('construct.lead'))}</p>

    <h2 class="sh" style="margin-top:24px">${esc(t('construct.pick_cat'))}</h2>
    ${CAT_GROUPS.map(g => [g, g.cats.filter(c => cats.includes(c))]).concat([[{ id: 'other', hy: 'Այլ', ru: 'Другое', en: 'Other' }, cats.filter(c => !groupOf(c))]])
      .filter(([, cs]) => cs.length).map(([g, cs]) => `<h3 class="cgh" id="g-${g.id}">${esc(g[st.lang] || g.en)}</h3><div class="cgrid">${cs.map(catCard).join('')}</div>`).join('')}

    ${st.cat ? `${questions}
      ${fixed.length ? `<p class="cfixed"><b>${esc(t('construct.fixed'))}:</b> ${fixed.map(esc).join('  ·  ')}</p>` : ''}
      <div class="cgo">
        ${hits
          ? `<a class="btn" href="#/c/${esc(st.cat)}">${esc(t('construct.show'))} <b class="num">${hits}</b></a>`
          : `<span class="cnone">${esc(t('construct.none'))}</span>
             <button class="btn ghost" data-rm="all">${esc(t('common.reset'))}</button>`}
      </div>` : ''}
  </div>`;
}

// When this price was last read off the shop's own page. The file carries one timestamp, which
// said every price was checked today - including the ones typed in by hand, which no crawl ever
// revisits, and which is how 23 of them rotted into 404s without anyone noticing. A row that was
// not read today says so, and one nobody can date says that instead of borrowing today's.
const seenTag = o => {
  // "not checked" is the wrong thing to say about a price a person read off the shelf at a shop
  // that will not print one. Ucom shows a build's price only after you have chosen the memory,
  // the RAM and the colour, so there is nothing on that page for a checker to read - and what CAN
  // be checked, that the link opens the product, tools/confirm-hand.mjs checks. A row that passes
  // gets no tag at all: the price is a person's, the link is verified, there is nothing to warn
  // about, and a badge saying "by hand" only invites the reader to distrust a good figure.
  if (!o.seen && o.pickOnSite) return '';
  if (!o.seen) return ` <i class="stale" title="${esc(x('handTip'))}">${esc(x('handSeen'))}</i>`;
  // today's rows carry their date too: a row with no date read as "unknown", not as fresh (owner, 2026-10-02)
  const d = o.seen.slice(8, 10) + '.' + o.seen.slice(5, 7);
  // more than 3 days since the shop's page was read: the row fades, so a fresh price leads
  const old = Date.now() - Date.parse(o.seen.slice(0, 10)) > 3 * 864e5 ? ' old' : '';
  return ` <i class="stale${old}" title="${esc(x('seenTip'))}">${esc(x('seenOn').replace('{d}', d))}</i>`;
};

/* ================= all offers for one model ================= */
// The product page shows offers for the CHOSEN colour/capacity. This page shows every offer
// the shops list for the model, and lets you slice it by shop, capacity and colour.
let OSEL = { id: null, storage: '', ram: '', size: '', esim: '', cell: '', color: '' };
// Arriving here from a product page you have already answered these questions - the capacity,
// the memory, the SIM build, the colour. Asking them again, with every chip back on "any", is
// the site forgetting what it was just told. So the first visit for a product inherits whatever
// the product page had selected; changing a chip here is still yours to change.
// ...but only for an axis this page actually shows a chip for. The product page filters softly
// on memory - an offer that never states its RAM is not evidence against the 12GB you picked -
// while this page filters strictly, and it only draws a group when there are two values to
// choose between. Inheriting SEL.ram = 12 onto a page with no memory chips left every offer
// filtered out by a control the reader could not see, let alone clear: the iPhone 17 Pro Max
// opened with nothing on it at all.
function initOSel(id, avail) {
  if (OSEL.id === id) return;
  const from = SEL.id === id ? SEL : null;
  const has = (k, v) => v !== '' && (avail[k] || []).some(a => String(a) === String(v));
  const take = (k, v) => has(k, v) ? String(v) : '';
  OSEL = { id,
    storage: take('storage', from && from.storage != null ? from.storage : ''),
    ram: take('ram', from && from.ram != null ? from.ram : ''),
    size: take('size', from && from.size != null ? from.size : ''),
    esim: take('esim', from && from.esim != null ? (from.esim ? 'e' : 'n') : ''),
    cell: take('cell', from && from.cell != null ? (from.cell ? 'c' : 'w') : ''),
    nt: take('nt', from && from.nt != null ? (from.nt ? 't' : 's') : ''),
    color: take('color', (from && from.color) || '') };
}

// AirPods Pro 3 ship in one configuration and one colour: there is no variant to state, so
// saying "variant not stated" reads as missing data rather than as the truth. Only ask the
// question of a product that actually has choices.
const hasChoices = p => {
  const v = (p && p.variants) || [];
  return new Set(v.map(z => z.storage)).size > 1 || new Set(v.map(z => z.ram)).size > 1
    || ((p && p.colors) || []).length > 1;
};
// One value across the whole product is not a choice, and writing it on every row just repeats
// the title: a MacBook Pro M5 Max is sold in one build, so all seven rows read "2 TB . 36 GB"
// and the column says nothing at all. An axis earns its place on the row only where the product
// really offers more than one of it. Counted over the variants AND the offers, because a shop
// sometimes lists a build the variant table never described - and one shop stating the RAM while
// the others stay silent is not a difference between them either.
const offerAxisVaries = (p, key) => {
  if (!p) return false;
  const vals = [...((p.variants || []).map(v => v[key])), ...(offersFor(p) || []).map(o => o[key])];
  return new Set(vals.filter(v => v != null)).size > 1;
};
// owner 30 Nov: a price far under what the other shops ask (Eldorado PS5 Pro 449 000 vs 699 000+) gets a
// yellow "suspicious price, check it's in stock" tag. Same capacity only; needs 2+ other shops; 30% under their median.
const SUSP_L = { hy: 'Կասկածելի՝ ստուգեք առկայությունը', ru: 'Подозрительная цена — проверьте наличие', en: 'Suspicious price — check availability' };
function suspicious(p, o) {
  if (!p || !o || !(o.price > 0)) return false;
  const best = new Map();
  for (const q of offersFor(p)) if (q.shop !== o.shop && (o.storage == null || q.storage == null || q.storage === o.storage)) best.set(q.shop, Math.min(best.get(q.shop) ?? Infinity, +q.price));
  const v = [...best.values()].sort((a, b) => a - b);
  if (v.length < 2) return false;
  const med = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
  if (!(o.price < med * 0.8)) return false; // owner 3 Dec: 20% under the other shops' median, was 30%
  // owner 3 Dec: a price the product has already sold for (at or above its lowest before today) is not suspicious
  const before = histSeries(p, o.storage ?? null, null).slice(0, -1);
  return !(before.length && o.price >= Math.min(...before.map(h => h.v)));
}
// owner 3 Dec: one word beside the shop name keeps the rows even; the full warning is the tooltip
const SUSP_S = { hy: 'Կասկածելի', ru: 'Подозрительно', en: 'Suspicious' };
const suspTag = () => ` <i class="susp" title="${esc(SUSP_L[st.lang] || SUSP_L.en)}" aria-label="${esc(SUSP_L[st.lang] || SUSP_L.en)}">${esc(SUSP_S[st.lang] || SUSP_S.en)}</i>`;
function offerRow(o, lo, i, unit, cls, of, withColor) {
  // A row with no link was still an <a>, and safeHref turns a missing url into "#" - so it looked
  // clickable and clicking it threw you back to the front page. A price somebody read off a shelf
  // is worth showing; pretending it leads somewhere is not. No url, no link, and no arrow.
  const L = offerLink(o, of), live = !!L;
  const best = o.price === lo ? ' best' : '';
  return `<li${cls ? ` class="${cls}"` : ''}>${live
      ? `<a class="orow${best}" href="${esc(L.href)}" target="_blank" rel="noopener noreferrer" data-shop="${esc(o.shop)}" data-pid="${esc(of?.id || '')}" data-price="${o.price || ''}">`
      : `<div class="orow nolink${best}">`}
    <span class="rk num">${String(i + 1).padStart(2, '0')}</span>
    <span class="sh">${esc(shopName(o.shop))}${suspicious(of, o) ? suspTag() : ''}</span>
    <!-- Every axis the buyer is choosing between, in one order on every row: screen, capacity,
         memory, SIM build. A row that states only some of them is not tidier, it is ambiguous -
         two rows at different prices with nothing on them to say why. Anything the shop did not
         state is simply absent rather than guessed at. -->
    <span class="vr">${[
        o.size != null && offerAxisVaries(of, 'size') ? esc(inch(o.size)) : '',
        offerAxisVaries(of, 'storage') ? (o.storage ? esc(gb(o.storage, unit)) : (hasChoices(of) ? esc(x('variantUnknown')) : '')) : '',
        o.ram && offerAxisVaries(of, 'ram') ? esc(gb(o.ram)) : '',
        o.cell != null && offerAxisVaries(of, 'cell') ? esc(cellLbl(o.cell)) : '',
        o.nt != null && offerAxisVaries(of, 'nt') ? esc(ntLbl(o.nt)) : '',
        // The product page shows one row per build and collapses the colours behind it; this
        // page shows every one of them, and without the colour written down two rows from the
        // same shop at the same price are indistinguishable - they read as the listing being
        // duplicated rather than as the two different phones they are.
        withColor && o.color && offerAxisVaries(of, 'color') ? `<i class="ocol"><b style="--c:${swatch(o.color)}"></b>${esc(o.color)}</i>` : '',
      ].filter(Boolean).join(' · ')}${!(of && simChoice(of)) ? ''
        : o.esim === true ? ' <i class="esim">eSIM</i>'
        : o.esim === false ? ' <i class="esim nano">Nano-SIM</i>' : ''}${o.checkColor || (!o.color && ((of && of.colors) || []).length > 1)
        ? ` <i class="chk" title="${esc(x('checkColorHint'))}">${esc(t('offer.check_color'))}</i>` : ''}${o.preorder ? ` <i class="esim po">${esc(x('preorder'))}</i>` : ''}${seenTag(o)}</span>
    <span class="pr num">${money(o.price)} ֏</span>
    <!-- No stock line. "In stock" was the shop's word for it on the day we read the page and
         "stock not known" said nothing at all, so the column was two thirds noise. What a reader
         is here for is the cheapest price and how much every other shop adds to it. -->
    <span class="oa"><span class="od num">${o.price === lo ? esc(x('bestShort')) : '+' + money(o.price - lo) + ' ֏'}</span>
    ${live ? `<span class="ar">${esc(L.lbl)}<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 8.5 8.5 3.5M4.5 3.5h4v4"/></svg></span>` : '<span class="ar"></span>'}</span>${live ? '</a>' : '</div>'}</li>`;
}

function offersView(p) {
  const all = offersFor(p);
  const stors = [...new Set(all.map(o => o.storage).filter(v => v != null))].sort((a, b) => a - b);
  const rams = [...new Set(all.map(o => o.ram).filter(v => v != null))].sort((a, b) => a - b);
  const sizes = [...new Set(all.map(o => o.size).filter(v => v != null))].sort((a, b) => a - b);
  // Three states, not two: a shop that never said which SIM build it sells is not evidence for
  // either, so '?' is its own choice rather than being folded into Nano-SIM.
  const sims = [...new Set(all.map(o => o.esim === true ? 'e' : o.esim === false ? 'n' : '?'))]
    .sort((a, b) => 'ne?'.indexOf(a) - 'ne?'.indexOf(b));
  // This page is where every colour a shop lists is visible, unlike the product page which shows
  // one row per build - so here the colour is worth choosing by. The list comes from the
  // CATALOGUE, not from the offers: the iPhone 17 Pro Max is sold in Cosmic Orange, Deep Blue and
  // Silver, and reading the offers instead also offered "Black" and "Blue" - one row each, both
  // pixel's own words for a phone Apple does not make in either. A filter is a promise that the
  // thing exists.
  const cols = (p.colors || []).filter(c => all.some(o => o.color === c));
  // a group is only drawn when there are two values to pick between, so that is also the test
  // for whether a choice carried over from the product page can be shown - and un-shown.
  const two = a => a.length > 1 ? a : [];
  const simVals = simChoice(p) ? sims : [];
  const cells = [...new Set(all.map(o => o.cell === true ? 'c' : o.cell === false ? 'w' : null).filter(Boolean))].sort().reverse();
  const nts = [...new Set(all.map(o => o.nt === true ? 't' : o.nt === false ? 's' : null).filter(Boolean))].sort();
  initOSel(p.id, { storage: two(stors), ram: two(rams), size: two(sizes), esim: two(simVals), cell: two(cells), nt: two(nts), color: two(cols) });
  // filtering is by what you are buying - capacity, memory, screen, SIM build - not by which shop
  const list = all.filter(o =>
    (!OSEL.storage || String(o.storage) === OSEL.storage) &&
    (!OSEL.ram || String(o.ram) === OSEL.ram) &&
    (!OSEL.size || String(o.size) === OSEL.size) &&
    (!OSEL.esim || (o.esim === true ? 'e' : o.esim === false ? 'n' : '?') === OSEL.esim) &&
    (!OSEL.cell || (o.cell ? 'c' : 'w') === OSEL.cell) &&
    (!OSEL.nt || (o.nt ? 't' : 's') === OSEL.nt) &&
    // an offer naming no colour is sold in every colour - pixel lists one row per build, any colour
    (!OSEL.color || !o.color || o.color === OSEL.color))
    // one row per thing a reader can tell apart: istyle's two Flip 7 pages, pixel's am/en copies
    .filter((o, i, a) => { const k = v => [v.shop, v.price, v.storage, v.ram, v.esim, v.cell, v.nt, v.color || (OSEL.color || '')].join('|');
      return a.findIndex(v => k(v) === k(o) || (!o.color && v.color && k({ ...v, color: '' }) === k(o))) === i; });
  const lo = list.length ? Math.min(...list.map(o => o.price)) : null;
  const hi = list.length ? Math.max(...list.map(o => o.price)) : null;

  const chips = (key, vals, label, fmt = v => v) => vals.length < 2 ? '' :
    `<div class="ofg"><span class="ofl">${esc(label)}</span>
      <button class="ofc${OSEL[key] === '' ? ' on' : ''}" data-of="${key}" data-ofv="">${esc(x('any'))}</button>
      ${vals.map(v => `<button class="ofc${String(OSEL[key]) === String(v) ? ' on' : ''}" data-of="${key}" data-ofv="${esc(String(v))}">${esc(fmt(v))}</button>`).join('')}</div>`;

  return `<div class="shell offers-page">
    <div class="navrow">${backLink('#/p/' + p.id, fullName(p))}
      <nav class="crumb"><span>${esc(x('allOffers'))}</span></nav></div>
    <div class="ofhead">
      <span class="t"><img src="${esc(colorPhoto(p, OSEL.color, OSEL.storage || null) || THUMB(p.id))}" alt="" loading="lazy"></span>
      <div>
        <h1>${esc(fullName(p))}${nameTag(p)}</h1>
        <p class="ofsub">${esc(nx(all.length, 'offersLbl'))}</p>
      </div>
    </div>
    <div class="offilters">
      ${chips('storage', stors, t('f.storage'), gb)}
      ${chips('ram', rams, t('f.ram'), v => gb(v))}
      ${chips('size', sizes, t('f.screen'), inch)}
      ${chips('esim', simVals, t('f.sim'), v => v === 'e' ? 'eSIM' : v === 'n' ? 'Nano-SIM' : x('variantUnknown'))}
      ${chips('cell', two(cells), x('connF'), v => cellLbl(v === 'c'))}
      ${chips('nt', two(nts), x('glassF'), v => ntLbl(v === 't'))}
      ${cols.length < 2 ? '' : `<div class="ofg"><span class="ofl">${esc(t('f.color'))}</span>
        <button class="ofc${OSEL.color === '' ? ' on' : ''}" data-of="color" data-ofv="">${esc(x('any'))}</button>
        <span class="cs ofcs">${cols.map(c => `<button data-of="color" data-ofv="${esc(c)}" style="--c:${swatch(c)}"
          title="${esc(c)}" aria-label="${esc(c)}" aria-pressed="${OSEL.color === c}"
          class="${OSEL.color === c ? 'on' : ''}"></button>`).join('')}</span></div>`}
      <!-- the chip label is the shop's English word; the page is not -->
    </div>
    <div class="resbar"><h2>${esc(t('common.results_count').replace('{n}', list.length))}</h2>
      ${(() => {
        // A saving is only real between rows you could actually swap: same capacity.
        // Unfiltered, this list spans 256 GB to 2 TB and the spread would be meaningless.
        const tiers = new Set(list.map(o => o.storage ?? 'base'));
        return list.length > 1 && hi > lo && tiers.size === 1
          ? `<span class="cnt">${esc(x('saveUpTo'))} <b class="num">${money(hi - lo)} ֏</b></span>`
          : (tiers.size > 1 ? `<span class="cnt">${esc(x('pickCapacity'))}</span>` : '');
      })()}</div>
    ${list.length ? `<ol class="olist">${list.map((o, i) => offerRow(o, lo, i, p.variantUnit, '', p, true)).join('')}</ol>`
      : `<p class="empty" style="padding:30px 0"><b>${esc(x('noOffers'))}</b></p>`}
    <p class="note">${esc(x('priceSrc'))} · ${esc(x('updated'))} ${esc(updatedOn())}</p>
  </div>`;
}

/* ================= compare ================= */
// A mistyped or outdated product link used to fall through to the catalogue without a word.
function notFoundView() {
  const top = DATA.filter(hasReal).sort((a, b) => b.popularity - a.popularity).slice(0, 4);
  return `<div class="shell"><div class="empty nf">
    <h1 class="emptyh">${esc(x('nfT'))}</h1><p>${esc(x('nfS'))}</p>
    <a class="btn" href="#/">${esc(t('nav.catalog'))}</a></div>
    <div class="grid">${top.map(card).join('')}</div></div>`;
}
// the biggest sections, for a search that found nothing
const bigCats = () => {
  const n = {};
  for (const p of DATA) n[catOf(p)] = (n[catOf(p)] || 0) + 1;
  return Object.keys(n).sort((a, b) => n[b] - n[a]).slice(0, 6);
};
function compareConfig(p) {
  const saved = st.cmpConfigs[p.id];
  const pool = configPool(p);
  const match = saved && pool.find(v => ['cpu', 'ram', 'storage', 'size'].every(k => saved[k] == null || v[k] === saved[k]));
  const restored = match ? { ...initialConfig(p), ...saved, configSpecs: match.configSpecs || null, id: p.id } : initialConfig(p);
  if (saved && hasReal(p) && !selectionOffers(p, restored).length) {
    const repaired = restored.color ? chooseConfig(p, restored, 'color', restored.color) : restored;
    st.cmpConfigs[p.id] = selectionOffers(p, repaired).length ? repaired : initialConfig(p);
    save();
    return st.cmpConfigs[p.id];
  }
  return restored;
}
function compareOptions(p, sel) {
  const pool = configPool(p).filter(v => (sel.size == null || v.size == null || v.size === sel.size) && (!sel.cpu || v.cpu === sel.cpu));
  const fields = [['cpu', 'f.chipset', configPool(p), v => v], ['ram', 'f.ram', pool, v => gb(v)],
    ['storage', storageLabel(p), pool.filter(v => sel.ram == null || v.ram === sel.ram), v => gb(v, p.variantUnit)],
    ['size', 'f.screen', configPool(p), inch]];
  return `<div class="cmp-options">${fields.map(([axis, label, source, fmt]) => {
    const values = [...new Set(source.map(v => v[axis]).filter(v => v != null))].sort((a, b) => axis === 'cpu' ? a.localeCompare(b) : a - b);
    if (!values.length || (['size', 'ram'].includes(axis) && values.length < 2)) return '';
    return `<label><span class="cmp-option-label">${esc(t(label))}</span><select data-cmp-axis="${axis}" data-cmp-id="${esc(p.id)}" aria-label="${esc(fullName(p) + ': ' + t(label))}">
      ${values.map(v => `<option value="${esc(v)}"${v === sel[axis] ? ' selected' : ''}>${esc(fmt(v))}</option>`).join('')}</select></label>`;
  }).join('')}</div>`;
}
function cmpModalHTML(ps = st.cmp.map(byId).filter(Boolean)) {
  return `    <div class="cmodal" id="cmodal" hidden>
      <div class="cmbox" role="dialog" aria-modal="true" aria-label="${esc(t('detail.add_compare'))}">
        <button class="cmx" data-act="closeadd" aria-label="${esc(t('compare.clear'))}">×</button>
        <h2>${esc(t('detail.add_compare'))}</h2>
        <div class="cmqwrap"><span id="cmchip"></span><input id="cmq" type="search" autocomplete="off" placeholder="${esc(t('nav.search_placeholder'))}"
          aria-label="${esc(t('nav.search_placeholder'))}"></div>
        <div id="cmres" class="cmres"></div>
        <div class="cmnow"><span class="cmlbl">${esc(t('compare.in_list'))}</span>
          ${ps.map(p => `<div class="cmrow">
            <img src="${esc(THUMB(p.id))}" alt="" loading="lazy">
            <span><b>${esc(fullName(p))}</b><i>${amd(bestOf(p))}</i></span>
            <button class="x" data-cmp="${esc(p.id)}" aria-label="${esc(t('compare.clear'))}: ${esc(fullName(p))}">×</button>
          </div>`).join('')}
        </div>
      </div>
    </div>`;
}
function compareView() {
  const ps = st.cmp.map(byId).filter(Boolean);
  const selections = ps.map(compareConfig), shown = ps.map((p, i) => selectedProduct(p, selections[i]));
  const chosenOffers = ps.map((p, i) => selectionOffers(p, selections[i]));
  // It borrowed the catalogue's "try changing the filters" - a screen with no filters on it.
  // The button below already says what to do, so the wrong sentence just goes.
  const n = ps.length, canAdd = n < MAXCMP, slot = canAdd && n <= 1 ? 1 : 0; // owner 28 Nov: the + column only while it is the obvious next step
  const cols = n ? `200px repeat(${n + slot},minmax(0,1fr))` : 'minmax(0,1fr)';

  let rows = '', nDiff = 0, nSame = 0;
  // Price first: it is what people compare before anything else, and the table never had it.
  // The cheapest shop and how many shops carry it, with the cheapest of the products marked.
  if (n) {
    const best = chosenOffers.map(list => list[0]?.price ?? null);
    const ok = best.filter(v => v != null), lo = ok.length > 1 ? Math.min(...ok) : null;
    rows += `<div class="grp" data-cmp-row="group:price">${esc(t('filter.price'))}</div><div class="k row-diff" data-cmp-row="label:price">${esc(x('bestPrice'))}</div>`
      + ps.map((p, i) => {
        const o = chosenOffers[i][0];
        return `<div data-cmp-value="${esc(p.id)}:price" class="c cprice${best[i] != null && best[i] === lo && new Set(ok).size > 1 ? ' best' : ''}">${o
          ? `<b class="num">${amd(o.price)}</b><span>${esc(shopName(o.shop))}</span>
            <a class="cpgo" data-cmp-open="${esc(p.id)}" href="#/offers/${esc(p.id)}">${esc(x('checkPrices'))}</a>`
          : '—'}</div>`;
      }).join('') + (slot ? '<div class="c" data-cmp-row="empty:price"></div>' : '');
  }
  for (const [g, defs] of GROUPS) {
    const applicable = defs.filter(([k, get]) => shown.some(p => specAllowed(k, p) && specVal(get, p) != null));
    if (!applicable.length) continue;
    rows += `<div class="grp" data-cmp-row="${esc('group:' + g)}">${esc(t(g))}</div>`;
    for (const [k, get, num, dir] of applicable) {
      // tr(): the product page shows these in the reader's language, and the same row here was English
      const vals = shown.map(p => { const v = specAllowed(k, p) ? specVal(get, p) : null; return v == null ? '—' : tr(String(v), st.lang); });
      if (vals.every(v => v === '—')) continue;
      const same = vals.every(v => v === vals[0]);
      same ? nSame++ : nDiff++;
      const cls = same ? 'row-same' : '';
      let bi = -1;
      if (num && dir && n > 1) {
        const nv = shown.map(p => { try { return num(p); } catch (e) { return null; } });
        const ok = nv.filter(v => typeof v === 'number' && isFinite(v));
        if (ok.length > 1 && new Set(ok).size > 1) bi = nv.indexOf(dir > 0 ? Math.max(...ok) : Math.min(...ok));
      }
      // Only weakness is marked - fewer mAh, fewer pixels, less memory. Everything else keeps the
      // default colour, including a difference with no better side (iOS against Android) and a
      // value that is simply missing.
      // The owner asked for exactly that: a green "best" beside every red one was noise.
      const mark = i => !same && bi >= 0 && vals[i] !== '—' && vals[i] !== vals[bi] ? ' worse' : '';
      rows += `<div class="k ${same ? 'row-same' : 'row-diff'}" data-cmp-row="${esc('label:' + k)}">${esc(t(k))}</div>` +
        vals.map((v, i) => `<div data-cmp-value="${esc(ps[i].id + ':' + k)}" class="c ${cls}${mark(i)}">${esc(v)}</div>`).join('') +
        (slot ? `<div class="c ${cls}" data-cmp-row="${esc('empty:' + k)}"></div>` : '');
    }
  }
  if (!n) {
    // owner 28 Nov (review 3.3): an empty table with counters and toggles said nothing; one line, one button, a few starting pairs
    const L = ({hy:['Ավելացրեք 2 կամ ավելի ապրանք՝ համեմատելու համար','Հայտնի համեմատություններ'],ru:['Добавьте 2 или больше товаров для сравнения','Популярные сравнения'],en:['Add 2 or more products to compare','Popular comparisons']})[st.lang] || [];
    const pairs = [['apple-iphone-18-pro','apple-iphone-17-pro'],['apple-iphone-17','samsung-galaxy-s26'],['apple-airpods-pro-3','sony-wf-1000xm5-wireless-headphones'],['apple-macbook-air-13-m5','apple-macbook-air-13-m4']].filter(pr => pr.every(id => byId(id) && hasReal(byId(id))));
    return `<div class="shell"><div class="navrow">${backLink('#/', t('nav.catalog'))}</div>
      <div class="cmp-empty-st"><h1 class="sh">${esc(t('compare.title'))}</h1><p>${esc(L[0])}</p>
      <div class="cmp-slots">${[0, 1].map(() => `<button class="cmp-slot" data-act="openadd"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>${esc(addLabel())}</button>`).join('')}</div>
      ${pairs.length ? `<h2>${esc(L[1])}</h2><div class="cmp-pairs">${pairs.map(pr => { const pa = catalogPrice(byId(pr[0])), pb = catalogPrice(byId(pr[1])); return `<button class="cmp-pair" data-pair="${esc(pr.join(','))}"><span class="cmp-pi">${pr.map(id => `<img src="${esc(THUMB(id))}" alt="" loading="lazy">`).join('')}</span><span class="cmp-pt">${pr.map(id => esc(byId(id).name)).join(' <i>vs</i> ')}</span><span class="cmp-pp num">${pa ? money(pa) + ' ֏' : '—'} · ${pb ? money(pb) + ' ֏' : '—'}${pa && pb ? ` <b>${esc(({hy:'տարբերություն',ru:'разница',en:'difference'})[st.lang] || '')} ${money(Math.abs(pa - pb))} ֏</b>` : ''}</span></button>`; }).join('')}</div>` : ''}</div>
      ${cmpModalHTML([])}</div>`;
  }
  return `<div class="shell">
    <div class="navrow">${backLink('#/', t('nav.catalog'))}</div>
    <div class="cbar">
      <div class="cbar-l"><h1 class="sh" style="margin:0">${esc(t('compare.title'))}</h1>
        <span class="dcount"><i></i>${nDiff} ${esc(x('diffs'))}</span>
        <span class="scount">${nSame} ${esc(x('same'))}</span></div>
      <div class="cbar-r">
        <label class="sw"><input type="checkbox" id="diffonly"><span class="tr"></span>${esc(t('compare.diff_only'))}</label>
        ${canAdd ? `<button class="btn ghost sm addbtn" data-act="openadd">
          <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>${esc(addLabel(ps[0]))}</button>` : ''}
        <button class="btn ghost sm" data-act="clearcmp">${esc(t('compare.clear'))}</button></div>
    </div>
    <div class="cwrap${n ? '' : ' cmp-empty'}" id="cwrap" style="--cols:${cols};--n:${n + slot}">
      <div class="cphotos"><div class="pad"></div>
        ${ps.map((p, i) => `<div class="c"><a href="#/p/${esc(p.id)}" tabindex="-1" aria-hidden="true"><img src="${esc((CTHUMB[p.id] || {})[slugOf(selections[i].color) + '-' + selections[i].storage] || (CTHUMB[p.id] || {})[slugOf(selections[i].color)] || colorPhoto(p, selections[i].color, selections[i].storage) || THUMB(p.id))}" alt="" decoding="async"></a>
          <button class="x" data-cmp="${esc(p.id)}" aria-label="${esc(t('compare.clear'))}: ${esc(fullName(p))}">×</button></div>`).join('')}
        ${slot ? `<div class="c"><button class="addslot" data-act="openadd" aria-label="${esc(addLabel(ps[0]))}">
          <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button></div>` : ''}
      </div>
      <div class="chead"><div class="pad"></div>
        ${ps.map((p, i) => `<div class="ccol"><a class="cname" data-cmp-open="${esc(p.id)}" href="#/p/${esc(p.id)}">${esc(fullName(p))}${nameTag(p, selections[i].size)}</a>${compareOptions(p, selections[i])}</div>`).join('')}
        ${slot ? `<div class="ccol"><b class="addlbl">${esc(addLabel(ps[0]))}</b></div>` : ''}
      </div>
      <div class="ctable">${rows}</div>
    </div>
    ${cmpModalHTML(ps)}</div>`;
}

function updateComparison(p, axis, value) {
  st.cmpConfigs[p.id] = chooseConfig(p, compareConfig(p), axis, value);
  save();
  const template = document.createElement('template');
  template.innerHTML = compareView();
  const fresh = template.content;
  // Keep the native select itself: replacing it loses focus and visibly redraws
  // the header. Only its valid choices and selected value need updating.
  const controls = $$('[data-cmp-axis]').filter(control => control.dataset.cmpId === p.id);
  const options = controls[0]?.closest('.cmp-options');
  const freshControls = [...fresh.querySelectorAll('[data-cmp-axis]')].filter(control => control.dataset.cmpId === p.id);
  for (const next of freshControls) {
    const current = controls.find(control => control.dataset.cmpAxis === next.dataset.cmpAxis);
    if (current) {
      if (current.innerHTML !== next.innerHTML) current.innerHTML = next.innerHTML;
      current.value = next.value;
    } else if (options) options.appendChild(next.closest('label'));
  }
  for (const current of controls) if (!freshControls.some(next => next.dataset.cmpAxis === current.dataset.cmpAxis)) current.closest('label').remove();
  const currentName = controls[0]?.closest('.ccol')?.querySelector('.cname');
  const nextName = freshControls[0]?.closest('.ccol')?.querySelector('.cname');
  if (currentName && nextName && currentName.innerHTML !== nextName.innerHTML) currentName.innerHTML = nextName.innerHTML;
  const table = $('.ctable'), nextTable = fresh.querySelector('.ctable');
  if (typeof table.getAnimations === 'function') table.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
  const key = cell => cell.dataset.cmpValue || cell.dataset.cmpRow;
  const existing = new Map([...table.children].map(cell => [key(cell), cell]));
  const changed = [], rows = [...nextTable.children].map(next => {
    const current = existing.get(key(next));
    if (!current) { if (next.dataset.cmpValue) changed.push(next); return next; }
    if (current.innerHTML !== next.innerHTML) {
      current.innerHTML = next.innerHTML;
      if (current.dataset.cmpValue) changed.push(current);
    }
    current.className = next.className;
    return current;
  });
  if (rows.length !== table.children.length || rows.some((cell, i) => cell !== table.children[i])) table.replaceChildren(...rows);
  for (const selector of ['.dcount', '.scount']) {
    const current = $(selector), next = fresh.querySelector(selector);
    if (current.innerHTML !== next.innerHTML) current.innerHTML = next.innerHTML;
  }
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) for (const cell of changed)
    if (typeof cell.animate === 'function') cell.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)' });
}

// The button says what it will add, because "Add phone" on a headphone comparison is wrong.
const addLabel = p => t('compare.add_phone');

// The picker only offers what can actually join this table: same product type, not already in
// it. A query is optional - with the field empty it shows the most popular candidates.
function cmpCandidates(q, all = false) {
  const cur = st.cmp.map(byId).filter(Boolean);
  const cat = cur.length ? catOf(cur[0]) : null;
  // same haystack the catalogue search uses, so typing here behaves like typing up there
  const n = (q || '').trim().toLowerCase();
  const l = DATA
    .filter(p => hasReal(p) && !st.cmp.includes(p.id) && (!cat || catOf(p) === cat))
    .filter(p => !n || (p.brand + ' ' + fullName(p)).toLowerCase().includes(n))
    .sort((a, b) => b.popularity - a.popularity);
  return all ? l : l.slice(0, 8);
}
// owner 28 Nov: each row says what kind of product it is and which shop has it cheapest;
// with no query, the 4 most popular come first, then a line, then every section in turn.
function cmpRow(p) {
  const o = offersFor(p)[0];
  return `<button class="cmrow" data-add="${esc(p.id)}">
      <img src="${esc(THUMB(p.id))}" alt="" loading="lazy">
      <span><b>${esc(fullName(p))}${CMP_BRAND ? '' : `<small class="cmcat">${esc(CMP_TAG ? p.brand : catName(catOf(p)))}</small>`}</b><i>${amd(bestOf(p))}${o ? ` <em>· ${esc(({hy:'ամենամատչելին՝',ru:'дешевле всего:',en:'cheapest at'})[st.lang] || 'cheapest at')} ${esc(shopName(o.shop))}</em>` : ''}</i></span>
    </button>`;
}
let CMP_TAG = '', CMP_BRAND = '';
// owner 28 Nov: a chosen category moves into the search bar with an x; the other categories go,
// brand tags take their place, and typing searches inside that category (asus + Laptops = Asus laptops).
function paintCmpRes() {
  const box = $('#cmres'); if (!box) return;
  const q = $('#cmq') ? $('#cmq').value.trim() : '';
  const all = cmpCandidates('', true);
  const cats = [...new Set(all.map(catOf))];
  if (CMP_TAG && !cats.includes(CMP_TAG)) CMP_TAG = '';
  const chip = $('#cmchip');
  if (chip) chip.innerHTML = CMP_TAG ? `<button class="cmchip" data-cmtag-clear="1" aria-label="${esc(catName(CMP_TAG))} ×">${esc(catName(CMP_TAG))}<i aria-hidden="true">×</i></button>${CMP_BRAND ? `<button class="cmchip" data-cmbrand-clear="1" aria-label="${esc(CMP_BRAND)} ×">${esc(CMP_BRAND)}<i aria-hidden="true">×</i></button>` : ''}` : '';
  { const inp = $('#cmq'), cw = chip && chip.firstElementChild ? chip.getBoundingClientRect().width : 0; if (inp) { inp.style.paddingLeft = cw ? (cw + 20) + 'px' : ''; inp.placeholder = cw ? (({hy:'Որոնել',ru:'Поиск',en:'Search'})[st.lang] || 'Search') : t('nav.search_placeholder'); } }
  if (!CMP_TAG) {
    if (q) { const list = cmpCandidates(q); box.innerHTML = list.length ? list.map(cmpRow).join('') : `<p class="cmnone">${esc(x('emptyT'))}</p>`; return; }
    const tags = cats.length > 1 ? `<hr class="cmsep"><div class="cmtags">${cats.map(c => `<button class="cmtag" data-cmtag="${esc(c)}">${esc(catName(c))}</button>`).join('')}</div>` : '';
    box.innerHTML = all.slice(0, 4).map(cmpRow).join('') + tags;
    return;
  }
  const n = q.toLowerCase();
  const inCat = all.filter(p => catOf(p) === CMP_TAG);
  const brands = [...new Set(inCat.map(p => p.brand))];
  if (CMP_BRAND && !brands.includes(CMP_BRAND)) CMP_BRAND = '';
  const list = inCat.filter(p => (!CMP_BRAND || p.brand === CMP_BRAND) && (!n || (p.brand + ' ' + fullName(p)).toLowerCase().includes(n))).slice(0, 40);
  const btags = brands.length > 1 && !CMP_BRAND ? `<div class="cmtags">${brands.map(b => `<button class="cmtag${b === CMP_BRAND ? ' on' : ''}" data-cmbrand="${esc(b)}" aria-pressed="${b === CMP_BRAND}">${esc(b)}</button>`).join('')}</div><hr class="cmsep">` : '';
  box.innerHTML = btags + (list.length ? list.map(cmpRow).join('') : `<p class="cmnone">${esc(x('emptyT'))}</p>`);
}

// A partial product startup keeps every identity, but global views/search must
// wait for complete listing specifications and offers. Reconcile caches once.
let catalogueReconciled = catalogueReady();
function ensureCatalogue() {
  const state=window.betterCatalogueState;
  if(!state)return Promise.resolve();
  return state.load().then(()=>{
    if(!catalogueReconciled){HAY=new WeakMap();SEARCH_CACHE.clear();filterBodies.clear();catalogueReconciled=true;}
  });
}
function catalogueFailure(main) {
  document.documentElement.classList.remove('route-pending');
  main.innerHTML=`<div class="shell empty"><h1>${esc(({hy:'Տվյալները չբեռնվեցին',ru:'Не удалось загрузить данные',en:'Could not load product data'})[st.lang])}</h1><button class="btn" data-detail-retry>${esc(({hy:'Կրկին փորձել',ru:'Повторить',en:'Retry'})[st.lang])}</button></div>`;
}
let catalogueRenderTicket=0;
/* ================= router ================= */
// The query belongs to the results page. Coming home - the wordmark, a category, or the back
// button - left the word sitting in the box AND still filtering the grid underneath it, so the
// front page silently showed a search you thought you had left. A product page keeps it, so
// going back from a product to the results still has the results. Typing is unaffected: it
// repaints the grid through refresh() and never reaches render().
const keepsQuery = route => !(route === '' || route === '/' || route.startsWith('/c/'));
let painted = false;
function render(keepScroll) {
  forgetRoute();
  stopSheetOut(); document.documentElement.classList.remove('fs-open');   // a route change never leaves the sheet up
  // A trailing slash (a canonical /p/<id>/ path pasted into the hash) or a tracker's ?fbclid tail
  // made a real product read as "not found" (owner 5 Dec). Clean the route and keep it in the bar.
  const raw0 = location.hash.replace(/^#/, ''), raw = raw0.replace(/^(\/(?:p|offers|c|blog)\/[^?]*?)\/?(?:\?.*)?$/, '$1');
  // ...but a product link's own choices (selQuery) are read before the tail goes
  const lq = !keepScroll && raw0.match(/^\/p\/([^/?]+)\/?\?(.*)$/);
  if (lq) { const v = new URLSearchParams(lq[2]); for (const k of [...v.keys()]) if (!SEL_KEYS.includes(k)) v.delete(k);
    if ([...v.keys()].length) linkSel = { id: lq[1], q: v.toString() }; }
  if (raw !== raw0) history.replaceState(history.state, '', location.pathname + location.search + '#' + raw);
  const initialId=document.getElementById('main')?.dataset.prerenderProduct;
  const localProduct=initialId && (raw==='/p/'+initialId||raw==='/offers/'+initialId||(raw&&raw[0]!=='/'&&document.getElementById(raw)));
  const ticket=++catalogueRenderTicket;
  if(!catalogueReady()&&!localProduct){
    const main=$('#main');document.documentElement.classList.add('route-pending');
    main.dataset.loading=({hy:'Բեռնվում է…',ru:'Загрузка…',en:'Loading…'})[st.lang];
    ensureCatalogue().then(()=>{if(ticket===catalogueRenderTicket)render(keepScroll)}).catch(()=>{if(ticket===catalogueRenderTicket)catalogueFailure(main)});
    return;
  }

  // #buy / #results / #main are in-page anchors, not routes. They used to fall through to
  // the catalogue, throwing you off the product page you were reading.
  if (raw && raw[0] !== '/') {
    const el = document.getElementById(raw);
    // Focus first: a skip link that only scrolls leaves the keyboard where it was, which is the
    // one thing the link exists to fix.
    if (el && $('#main').innerHTML) { document.documentElement.classList.remove('route-pending'); el.focus({ preventScroll: true }); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  }
  // Tapping a suggestion opened the product underneath and left the list of suggestions sitting
  // on top of it. The outside-click rule cannot close it: a suggestion is a link INSIDE .srch, and
  // that rule exists precisely to leave the search box alone while it is being used. Arriving
  // somewhere is what ends a search, so the list closes on any route change - which covers the
  // back button too. Typing never reaches here; it repaints through refresh().
  closeSuggest();
  if (!keepsQuery(raw) && st.q) { st.q = ''; save(); }
  paintChrome(); paintTray();
  // not on a re-render (keepScroll): one visit per route, not one per filter change
  if (!keepScroll) countView();
  const h = raw || '/';
  // #/c/phones (the tab links say #/c/phone) used to leave you on "0 results - try changing the
  // filters", with no tab marked current and no filter to change. A section nobody stocks is not
  // a section; show the whole catalogue instead of a dead end.
  // #/c/<cat>/<type> is a sub-section (fridges, capsule machines): the category with that type picked
  const [mc0, mt0] = h.startsWith('/c/') ? h.slice(3).split('/') : [null];
  const mc = mc0 && DATA.some(p => catOf(p) === mc0) ? mc0 : (mc0 ? '' : null);
  // a category lives in the URL so it can be shared and the back button works
  const wasCat = st.cat;
  st.cat = mc !== null ? mc : (h === '/' ? '' : st.cat);
  if (st.cat !== wasCat) { pruneFilters(); if (!sortKeys().includes(st.sort)) st.sort = 'popular'; }
  if (mt0 && st.cat === mc0 && DATA.some(p => catOf(p) === mc0 && p.appliance?.type === mt0)) { st.atypes = [mt0]; save(); }
  setBounds();
  // A product folded into another by tools/merge.mjs: an old link lands on the survivor.
  const was = h.match(/^\/(p|offers)\/(.+)$/);
  const into = was && !byId(was[2]) && typeof MERGED !== 'undefined' && MERGED[was[2]];
  if (into && byId(into)) { location.replace('#/' + was[1] + '/' + into); return; }
  const m = h.match(/^\/p\/(.+)$/);
  let mo, restoreY = null;
  const main = $('#main');
  const routeMatch = m || h.match(/^\/offers\/(.+)$/);
  const routeProduct = routeMatch && byId(routeMatch[1]);
  const routeDetails = h === '/compare' ? st.cmp.map(byId).filter(Boolean) : routeProduct ? [routeProduct] : [];
  const pendingDetails = routeDetails.filter(p => !detailReady(p));
  main.classList.remove('pdp-wait');
  if(pendingDetails.length) {
    // Opening a product from inside the site: its page slides up at once with the name and photo
    // while the details download, and the rest fades in when they land (owner 5 Dec: the open
    // "lugged" - a frozen list, then a Loading page, then the slide). A deep link still says Loading.
    const oc=openColor, oldShot=()=>$('#hpShot');
    let quick=!!(m&&routeProduct&&painted&&pendingDetails.length===1);
    if(quick)try{main.innerHTML=detailView(routeProduct);main.classList.add('pdp-wait');$('#masthero').hidden=true;
      document.documentElement.classList.remove('route-pending');document.title=fullName(routeProduct)+' | Better.am';window.scrollTo(0,0);}catch(e){quick=false;}
    if(!quick){document.documentElement.classList.add('route-pending');
      main.dataset.loading=({hy:'Բեռնվում է…',ru:'Загрузка…',en:'Loading…'})[st.lang];}
    // Safari dropped frames when the full page was rebuilt mid-slide: it waits for the sheet to land
    // (at most 0.7 s). The search flight is left alone - it waits for this page to pick its colour.
    const landed=f=>{const t0=performance.now(),w=()=>{if(document.querySelector('.navfly'))f();else if(!document.querySelector('.navghost')||performance.now()-t0>700)requestAnimationFrame(()=>f());else requestAnimationFrame(w);};w();};   // a frame of its own, not the one the copy is cleared in
    Promise.all(pendingDetails.map(ensureDetail)).then(()=>new Promise(landed)).then(()=>{if(location.hash.replace(/^#/,'')!==h)return;
      if(!quick){render(keepScroll);return;}
      const bg=oldShot()?.style.background;SEL={id:null};openColor=oc;render(true);
      // the first page's photo may still be the card's stand-in; the new copy keeps it until the big one loads
      const hi=oldShot();if(bg&&hi&&!(hi.complete&&hi.naturalWidth)){hi.style.background=bg;hi.addEventListener('load',()=>{hi.style.background='';},{once:true});}
      for(const el of main.querySelectorAll('.product-page .pside,.product-page>.pstage~*'))el.animate([{opacity:0},{opacity:1}],{duration:240,easing:'cubic-bezier(.2,0,0,1)'});
    }).catch(()=>{
      if(location.hash.replace(/^#/,'')!==h)return;main.classList.remove('pdp-wait');
      document.documentElement.classList.remove('route-pending');
      main.innerHTML=`<div class="shell empty"><h1>${esc(({hy:'Տվյալները չբեռնվեցին',ru:'Не удалось загрузить данные',en:'Could not load product data'})[st.lang])}</h1><button class="btn" data-detail-retry>${esc(({hy:'Կրկին փորձել',ru:'Повторить',en:'Retry'})[st.lang])}</button></div>`;
    });
    return;
  }
  const initialHome = !painted && h === '/' && main.dataset.prerender === st.lang &&
    !st.q && !activeFilterCount() && !st.cmp.length && st.sort === 'popular' && st.page === 1;
  if (m && byId(m[1])) {
    const y = window.scrollY, p = byId(m[1]);
    const initialProduct = !painted && main.dataset.prerenderProduct === p.id &&
      main.dataset.prerenderLang === st.lang && !st.cmp.includes(p.id);
    if (initialProduct) {
      initSel(p);
      // The retained server markup contains an empty SVG. Seed its history
      // context just as detailView does, so paintHist can draw it without
      // replacing the page or reloading the product photo.
      historyHTML(p);
    }
    else main.innerHTML = detailView(p);
    document.title = fullName(p) + ' | Better.am'; window.scrollTo(0, keepScroll ? y : 0);
    const q = SEL.id === p.id ? selQuery(SEL) : '', want = '#/p/' + p.id + (q ? '?' + q : '');
    if (location.hash !== want) history.replaceState(history.state, '', location.pathname + location.search + want);
  }
  else if ((mo = h.match(/^\/offers\/(.+)$/)) && byId(mo[1])) {
    const y = window.scrollY;
    main.innerHTML = offersView(byId(mo[1]));
    document.title = x('allOffers') + ' | ' + fullName(byId(mo[1]));
    window.scrollTo(0, keepScroll ? y : 0);   // filter chips must not throw you to the top
  }
  else if (m || h.startsWith('/offers/')) { main.innerHTML = notFoundView(); document.title = x('nfT') + ' | Better.am'; window.scrollTo(0, 0); }
  else if (h === '/privacy') { main.innerHTML = docView('privacy', ['p1', 'p2', 'p15', 'p16', 'p3', 'p4', 'p5', 'p6', 'p13', 'p14', 'p7', 'p8', 'p9', 'p10', 'p17', 'p18', 'p19', 'p20', 'p21', 'p22', 'p23', 'p24', 'p11', 'p12', 'p25', 'p26']); document.title = t('privacy.title') + ' | Better.am'; window.scrollTo(0, 0); }
  else if (h === '/terms') { main.innerHTML = docView('terms', Array.from({ length: 25 }, (_, i) => 'p' + (i + 1))); document.title = t('terms.title') + ' | Better.am'; window.scrollTo(0, 0); }
  else if (h === '/how') { main.innerHTML = howView(); document.title = (HOW_T[st.lang] || HOW_T.en)[0] + ' | Better.am'; window.scrollTo(0, 0); }
  else if (h === '/contact') { main.innerHTML = docView('contact', ['p1', 'p2']); document.title = t('contact.title') + ' | Better.am'; window.scrollTo(0, 0); }
  else if (h === '/blog' || h.startsWith('/blog/')) {
    const a = h.startsWith('/blog/') && BLOG.find(b => b.id === h.slice(6)), bp = +(h.match(/^\/blog\/page\/(\d+)$/) || [])[1] || 1;
    main.innerHTML = a ? postView(a) : blogView(bp);
    document.title = (a ? (a[st.lang] || a.en).title : t('nav.blog') + (bp > 1 ? ' · ' + bp : '')) + ' | Better.am';
    window.scrollTo(0, 0);
  }
  // owner 3 Dec: a Secret Santa budget opens the whole catalogue under that price - the home grid without the top tiles
  else if (h.startsWith('/gifts')) {
    const v = +h.split('/')[2]; if (!keepScroll && v > 0) { st.q = ''; st.cat = ''; st.pmin = PMIN; st.pmax = Math.min(PMAX, v); save(); }
    main.innerHTML = catalogView(); refresh();
    document.title = (({hy:'Գաղտնի Ձմեռ պապի նվերներ',ru:'Подарки для Тайного Санты',en:'Secret Santa gifts'})[st.lang]||'Secret Santa gifts') + ' | Better.am';
    window.scrollTo(0, keepScroll ? window.scrollY : 0);
  }
  else if (h === '/catalog' || h === '/construct') { main.innerHTML = constructView(); document.title = t('construct.title') + ' | Better.am'; window.scrollTo(0, keepScroll ? window.scrollY : 0); }
  else if (h === '/compare') { main.innerHTML = compareView(); document.title = t('compare.title') + ' | Better.am'; window.scrollTo(0, 0); }
  else if (h === '/search') {
    main.innerHTML = catalogView(); refresh();
    document.title = (st.q.trim() ? st.q.trim() + ' | ' : '') + t('nav.search_placeholder') + ' | Better.am';
    window.scrollTo(0, keepScroll ? window.scrollY : 0);
  }
  else {
    // Back from a product: the catalogue it was opened from is put back as it was, not rebuilt -
    // rebuilding froze the page ~80 ms before the product could start dropping (owner 5 Dec).
    const k = navKeep; navKeep = null;
    if (k && k.hash === h && k.sig === navSig()) { navUntrim(k.off); main.replaceChildren(...k.nodes); }
    else if (!initialHome) { main.innerHTML = catalogView(); refresh(); }
    // the section row scrolls sideways; the one you are in may sit past the edge or under "More"
    const on = $('.ctabs .on'); if (on) on.parentNode.scrollLeft = on.offsetLeft - on.parentNode.offsetLeft - 14;
    document.title = (h === '/deals' ? (DEALS_L[st.lang] || DEALS_L.en) : st.cat ? ((X[st.lang].cats || {})[st.cat] || st.cat) :
      ({hy:'Սարքերի գների համեմատություն Հայաստանում',ru:'Сравнение цен на технику в Армении',en:'Compare product prices in Armenia'})[st.lang]) + ' | Better.am';
    // Applied at the END of render, not here: the masthead hero is rebuilt below, and inserting
    // it after a scrollTo pushed the grid down by the hero's height - which is why coming back
    // to the front page landed ~1480px past where you left, while a category page was exact.
    restoreY = keepScroll ? window.scrollY : (remembers(h) ? (scrollMem.get(h) || 0) : 0);
  }
  // Only on a route CHANGE. On the first paint the browser has not moved anyone yet, and taking
  // focus into the grid put the first Tab on a card - past the skip link, the menu and the search.
  if (!keepScroll && painted) {
    const head = $('#main h1') || $('#main h2');
    if (head) { head.tabIndex = -1; head.focus({ preventScroll: true }); }
  }
  painted = true;
  document.documentElement.classList.remove('route-pending');
  const mh = $('#masthero');
  // the hero belongs to the front page only, not to a single category
  const home = !m && !mc && !['/catalog', '/construct', '/compare', '/privacy', '/terms', '/contact', '/how', '/search', '/blog', '/deals'].includes(h) && !h.startsWith('/gifts') && !h.startsWith('/offers/') && !h.startsWith('/blog/');
  mh.hidden = !home;
  if (!initialHome) mh.innerHTML = home ? mastHero() : '';
  if (home) requestAnimationFrame(dealEdges);
  bxScheduleRotation(home);
  // the header is shorter once scrolled; give it that height first, or the list landed ~10 px off where
  // it was left and moved again when the scroll event caught up (owner 5 Dec: "it still bumps")
  if (restoreY !== null) { document.body.classList.toggle('scrolled', restoreY > 90); window.scrollTo(0, restoreY); }
  paintHist();
  canonicalLinks();
  moneyFx();
  hydrateCardPhotos();
  document.documentElement.dataset.appReady = 'true';
}

/* ================= money animations ================= */
// Five of them, all pointed at the number people came here for. Each is gated on reduced motion
// by hand: the global CSS rule strips transforms and transitions, but these change text content
// or run on a timer, and no media query can undo that.
// Set when a capacity, RAM or colour button is clicked on a product page.
let fxFlashAll = false;

// Product page only. The animation answers "this number just changed because you changed the
// configuration", which is a question only this page asks - on a catalogue grid the same effect
// is 146 numbers twitching for no reason, and on first load it reads as the page still loading.
const PRICE_SEL = '.pprice2 .pp-row > b.num, .olist .orow .pr';

// Fires only after a capacity, RAM or colour button was pressed on a product page. Arriving at a
// page is not a change, so nothing animates on load; a grid of 146 cards twitching at once was
// noise, and a count-up on first paint just read as "still loading".
function moneyFx() {
  if (!fxFlashAll) return;
  fxFlashAll = false;
  for (const el of $$(PRICE_SEL)) {
    el.classList.remove('fx-flash'); void el.offsetWidth; el.classList.add('fx-flash');
    el.addEventListener('animationend', () => el.classList.remove('fx-flash'), { once: true });
  }
}

/* ================= events ================= */
document.addEventListener('toggle', e => {
  const panel = e.target;
  if (panel.matches?.('.fdrop') && panel.open) {
    const options = panel.querySelector('template[data-filter-options]');
    if (options) {
      if (!filterBodies.has(panel.dataset.drop)) filterBar();
      options.innerHTML = filterBodies.get(panel.dataset.drop) || '';
      options.replaceWith(options.content.cloneNode(true));
    }
    syncFilters();
    if (!panel.classList.contains('r')) paintDraftCount(panel);
  }
}, true);
document.addEventListener('click', e => {
  const compared = e.target.closest('[data-cmp-open]');
  if (compared) {
    const p = byId(compared.dataset.cmpOpen);
    if (p) SEL = { ...compareConfig(p) };
  }
  // The wordmark is the way home. Its href is already #/, but a hash that does not change fires
  // no hashchange, so from the front page - scrolled down, a search typed, a filter on - clicking
  // it did nothing at all. Home means the top of a clean catalogue, every time.
  if (e.target.closest('.logo')) {
    e.preventDefault();
    st.q = ''; st.cat = '';
    for (const k in FILT) { const f = FILT[k]; if (f.kind === 'set') st[f.arr] = []; else st[k] = D[k]; }
    Object.assign(st, { scrmin: 0, pmin: 0, pmax: 0, bounds: null, page: 1, sort: D.sort });
    save();
    if (location.hash && location.hash !== '#/') location.hash = '#/'; else render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  const anchor = e.target.closest('a[href^="#"]:not([href^="#/"])');
  if (anchor) {
    e.preventDefault();
    const target = document.getElementById(anchor.getAttribute('href').slice(1));
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // A skip link that only scrolls leaves the keyboard where it was, which is the one thing the
    // link exists to fix. #main carries tabindex="-1"; on #results and #savings this is a no-op.
    target?.focus({ preventScroll: true });
    return;
  }
  // The whole card opens the product. The chevron in its corner had always been decoration
  // (aria-hidden), so it looked like a button and did nothing when clicked.
  const cd = e.target.closest('.cdot');
  if (cd) { cardShow(cd); return; }
  const card = e.target.closest('.pcard');
  if (card && !e.target.closest('a,button')) {
    const link = card.querySelector('h2 a[href^="#/p/"], h2 a[data-route^="#/p/"]');
    // its href is the canonical /p/<id>/ path once canonicalLinks ran; the route is in data-route
    if (link) { location.hash = link.dataset.route || link.getAttribute('href'); return; }
  }
  const act = e.target.closest('[data-act]');
  const tag = e.target.closest('[data-cmtag]');
  if (tag) { CMP_TAG = tag.dataset.cmtag; CMP_BRAND = ''; paintCmpRes(); $('#cmq')?.focus(); return; }
  if (e.target.closest('[data-cmtag-clear]')) { CMP_TAG = ''; CMP_BRAND = ''; if ($('#cmq')) $('#cmq').value = ''; paintCmpRes(); $('#cmq')?.focus(); return; }
  if (e.target.closest('[data-cmbrand-clear]')) { CMP_BRAND = ''; paintCmpRes(); $('#cmq')?.focus(); return; }
  const br = e.target.closest('[data-cmbrand]');
  if (br) { CMP_BRAND = CMP_BRAND === br.dataset.cmbrand ? '' : br.dataset.cmbrand; paintCmpRes(); return; }
  const pair = e.target.closest('[data-pair]');
  if (pair) { st.cmp = pair.dataset.pair.split(','); save(); render(); return; }
  if (act && act.dataset.act === 'openadd') {
    const m = $('#cmodal');
    if (m) {
      addOpener = document.activeElement;
      m.hidden = false; paintCmpRes();
      // TWO frames between leaving display:none and adding the class - one is not enough for
      // the browser to have computed the starting style, and the fade is skipped.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        m.classList.add('on'); $('#cmq')?.focus();
      }));
    }
    return;
  }
  if (act && act.dataset.act === 'closeadd') { closeAdd(); return; }
  if (e.target.id === 'cmodal') { closeAdd(); return; }               // click the backdrop to close
  const add = e.target.closest('[data-add]');
  if (add) { if (toggleCmp(add.dataset.add)) { closeAdd(); render(true); } return; }
  const arr = e.target.closest('[data-dl]');
  if (arr) {
    const r = $('#dlrow'), c = r && r.querySelector('.dl');
    if (c) r.scrollBy({ left: +arr.dataset.dl * (c.getBoundingClientRect().width + 12) * 2,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return;
  }
  const L = e.target.closest('[data-lang]');
  if (L) { if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return; e.preventDefault(); st.lang = PREF_LANG = L.dataset.lang; save(); render(true); return; }
  if (e.target.closest('#themeBtn')) {
    // two themes only: white-blue and dark-blue. From 'auto', flip away from what the OS shows.
    const osDark = matchMedia('(prefers-color-scheme:dark)').matches;
    st.theme = st.theme === 'auto' ? (osDark ? 'light' : 'dark') : st.theme === 'dark' ? 'light' : 'dark';
    save(); paintChrome(); return;
  }
  const tg = e.target.closest('button[data-f]');
  if (tg) { const k = tg.dataset.f; st[k] = !st[k]; refresh(); return; }
  const secType = e.target.closest('[data-sec-type]');
  if (secType && SECTION_TABS[st.cat]) {
    const type = secType.dataset.secType;
    st[SECTION_TABS[st.cat].arr] = type ? [type] : [];
    st.page = 1;
    if (location.hash.startsWith('#/c/' + st.cat + '/')) history.replaceState(history.state, '', '#/c/' + st.cat);
    refresh();
    return;
  }
  const ap = e.target.closest('[data-apply]');
  if (ap) { commitPanel(ap.closest('.fdrop'), ap.dataset.apply); return; }
  const cl = e.target.closest('[data-clear]');
  if (cl) {
    const pn = cl.closest('.fdrop');
    pn.querySelectorAll('input[type="checkbox"]').forEach(i => i.checked = false);
    pn.querySelectorAll('input[type="radio"][value="0"]').forEach(i => i.checked = true);
    pn.querySelectorAll('input[data-f="pmin"]').forEach(i => i.value = PMIN);
    pn.querySelectorAll('input[data-f="pmax"]').forEach(i => i.value = PMAX);
    commitPanel(pn, cl.dataset.clear);
    return;
  }
  // construct page: category card, a question chip, a brand chip
  const cc = e.target.closest('[data-ccat]');
  // Straight to the products, filters open. This used to step into a questionnaire - screen size,
  // then brand, then a "Show 78" button - so choosing a section showed nothing until three more
  // decisions were made. The owner wants the whole section at once, with the filters already out
  // for whoever does want to narrow it.
  if (cc) { st.cat = cc.dataset.ccat; Object.assign(st, { q: '', scrmin: 0, touch: 0, weight: 0, brands: [], ram: 0, stor: 0, batt: 0, hz: 0, scrs: [], g5: false, nfc: false, chg: 0, wless: false, sd: false, page: 1 });
    st.fopen = true; save(); location.hash = '#/c/' + st.cat; return; }
  const cq = e.target.closest('[data-cq]');
  if (cq) { const k = cq.dataset.cq, v = cq.dataset.cqv;
    if (k === 'scr') st.scrs = st.scrs.includes(v) ? st.scrs.filter(z => z !== v) : [...st.scrs, v];
    else st[k] = +v;
    save(); $('#main').innerHTML = constructView(); return; }
  const cbrand = e.target.closest('[data-cqb]');
  if (cbrand) { const b = cbrand.dataset.cqb;
    st.brands = st.brands.includes(b) ? st.brands.filter(z => z !== b) : st.brands.concat(b);
    save(); $('#main').innerHTML = constructView(); return; }
  if (e.target.closest('[data-cs-clear]')) { st.cmp = []; save(); paintTray(); render(true); return; }   // re-render so every + and 'In compare' resets
  const hr = e.target.closest('[data-hrange]');
  if (hr) { HRANGE = +hr.dataset.hrange; document.querySelectorAll('[data-hrange]').forEach(b => b.setAttribute('aria-pressed', b === hr)); hIdx = -1; histHide(); paintHist(); return; }
  const bud = e.target.closest('[data-budget]');
  if (bud) { const n = +bud.dataset.budget, on = st.pmax === n && st.pmin === PMIN;
    st.pmin = PMIN; st.pmax = on ? PMAX : n; save(); refresh(); return; }
  const rm = e.target.closest('[data-rm]');
  if (rm) {
    const k = rm.dataset.rm;
    if (k === 'all') {
      Object.assign(st, { q: '', scrmin: 0, pmin: PMIN, pmax: PMAX });
      for (const kk in FILT) { const f = FILT[kk]; if (f.kind === 'set') st[f.arr] = []; else st[kk] = D[kk]; }
      if ($('#q')) $('#q').value = '';
      $$('.fdrop.dirty').forEach(d => d.classList.remove('dirty'));
    }
    else if (k === 'price') { st.pmin = PMIN; st.pmax = PMAX; }
    else if (k.includes(':')) {
      const i = k.indexOf(':'), f = FILT[k.slice(0, i)];
      if (f) st[f.arr] = (st[f.arr] || []).filter(v => v !== k.slice(i + 1));
    }
    else st[k] = D[k] ?? 0;
    if (['#/catalog', '#/construct'].includes(location.hash)) { save(); $('#main').innerHTML = constructView(); return; }
    // Let the chip collapse before the grid moves underneath it, so the reflow reads as caused
    // by the dismissal rather than as the page jumping. Reduced motion skips the wait entirely.
    const slow = k !== 'all' && rm.classList.contains('chip')
      && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (slow) { rm.classList.add('gone'); setTimeout(refresh, 240); } else refresh();
    return;
  }
  const clr = e.target.closest('[data-act="clearcmp"]');
  if (clr) { st.cmp = []; st.cmpConfigs = {}; save(); paintTray(); render(); return; }
  const fav = e.target.closest('[data-cmp]');
  if (fav) {
    e.preventDefault();
    const id = fav.dataset.cmp, wasIn = st.cmp.includes(id);
    if (toggleCmp(id) && wasIn && location.hash === '#/compare') render();
    return;
  }
  const cw = e.target.closest('[data-cw]');
  if (cw) { st.cmp = cw.dataset.cw.split('|'); save(); return; }
  const cb = e.target.closest('[data-cmp-btn]');
  if (cb) {
    const id = cb.dataset.cmpBtn;
    if (toggleCmp(id)) {
      const on = st.cmp.includes(id);
      cb.textContent = on ? t('detail.in_compare') : t('detail.add_compare');
      cb.classList.toggle('ghost', on);
    }
    return;
  }
  const pgb = e.target.closest('[data-page]');
  if (pgb && !pgb.disabled) {
    st.page = Math.max(1, +pgb.dataset.page || 1);
    save(); refresh();
    const top = $('#results');
    if (top) window.scrollTo({ top: top.getBoundingClientRect().top + window.scrollY - 70, behavior: 'smooth' });
    return;
  }
  if (e.target.closest('[data-fsheet]')) { openSheet(); return; }
  if (e.target.closest('[data-fsclose]')) { closeSheet(); return; }
  if (e.target.closest('[data-fsgo]')) {
    for (const pn of $$('.fdrop.dirty:not(.r)')) { Object.assign(st, panelDraft(pn, pn.dataset.drop)); pn.classList.remove('dirty'); }
    st.page = 1; closeSheet(); refresh(); return;
  }
  const fm = e.target.closest('[data-fmore]');
  if (fm) { st.fopen = !st.fopen; save(); render(true); return; }
  const correction = e.target.closest('[data-correct]');
  if (correction) { st.q = correction.dataset.correct; $('#q').value = st.q; submitSearch(); return; }
  if (e.target.closest('#qgo') || e.target.closest('[data-sgall]')) { submitSearch(); return; }
  if (!e.target.closest('.srch')) closeSuggest();
  const ofc = e.target.closest('[data-of]');
  if (ofc) { OSEL[ofc.dataset.of] = ofc.dataset.ofv; render(true); return; }
  const opt = e.target.closest('[data-color],[data-storage],[data-ram],[data-cpu],[data-esim],[data-size],[data-band],[data-cell],[data-nt]');
  if (opt) {
    if (opt.disabled) return;
    fxFlashAll = true;   // every price on the page is about to answer a different question
    const ph = byId(SEL.id);
    if (opt.dataset.color !== undefined && ph) SEL = chooseConfig(ph, SEL, 'color', opt.dataset.color);
    // second click on the chosen one clears it, so "either" is reachable without a third button
    if (opt.dataset.esim !== undefined) {
      const want = opt.dataset.esim === '1';
      SEL = ph ? chooseConfig(ph, SEL, 'esim', SEL.esim === want ? null : want) : {...SEL, esim: want};
    }
    if (opt.dataset.cell !== undefined && ph) SEL = chooseConfig(ph, SEL, 'cell', opt.dataset.cell === '1');
    if (opt.dataset.nt !== undefined && ph) SEL = chooseConfig(ph, SEL, 'nt', opt.dataset.nt === '1');
    // RAM and storage ship as a pair (Galaxy A26 is 6/128 or 8/256, never 8/128 here),
    // so picking one snaps the other to a combination that actually exists.
    if (opt.dataset.band !== undefined && ph) SEL = chooseConfig(ph, SEL, 'band', opt.dataset.band);
    for (const axis of ['cpu', 'size', 'storage', 'ram']) {
      if (opt.dataset[axis] !== undefined && ph) SEL = chooseConfig(ph, SEL, axis, axis === 'cpu' ? opt.dataset[axis] : +opt.dataset[axis]);
    }
    render(true);
    return;
  }
  // one dropdown open at a time; click outside closes
  const d = e.target.closest('[data-drop]');
  if (!document.documentElement.classList.contains('fs-open'))
    $$('[data-drop][open]').forEach(o => { if (o !== d) foldDetails(o, false); });
});
document.addEventListener('keydown', e => {
  if (e.target.id === 'q' && !e.isComposing && e.keyCode !== 229) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (moveSuggest(e.key === 'ArrowDown' ? 1 : -1)) e.preventDefault();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault(); clearTimeout(qT);
      const option = activeSuggestion();
      if (option) option.click(); else submitSearch();
      return;
    }
    if (e.key === 'Tab') closeSuggest();
  }
  if (e.key !== 'Escape') return;
  if (e.target.id === 'q') { e.preventDefault(); clearTimeout(qT); }
  closeSuggest();
  closeSheet();
  $$('[data-drop][open]').forEach(o => foldDetails(o, false));
  closeAdd();
});
document.addEventListener('change', e => {
  const el = e.target, f = el.dataset.f;
  if (el.dataset.cmpAxis) {
    const p = byId(el.dataset.cmpId);
    if (p) updateComparison(p, el.dataset.cmpAxis, el.dataset.cmpAxis === 'cpu' ? el.value : +el.value);
    return;
  }
  if (el.id === 'diffonly') { $('#cwrap').classList.toggle('hide-same', el.checked); return; }
  if (!f) return;
  // Inside a filter panel nothing is decided until Apply. The panel marks itself changed so the
  // button can say so, and the range readout still tracks the handle, because a slider whose
  // number does not move while you drag it is broken whatever it does afterwards.
  const panel = el.closest && el.closest('.fdrop:not(.r)');
  if (panel && f !== 'sort') {
    panel.classList.add('dirty');
    if (f === 'pmin' || f === 'pmax') paintRange(panel);
    paintDraftCount(panel);
    return;
  }
  if (f === 'sort') { st.sort = el.value; const dd = el.closest('[data-drop]'); if (dd) foldDetails(dd, false); }
  else if (FILT[f] && FILT[f].kind === 'set') {
    const a = FILT[f].arr;
    st[a] = el.checked ? [...new Set([...(st[a] || []), el.value])] : (st[a] || []).filter(v => v !== el.value);
  }
  else if (f === 'pmin') st.pmin = Math.min(+el.value, st.pmax);
  else if (f === 'pmax') st.pmax = Math.max(+el.value, st.pmin);
  else st[f] = +el.value;
  refresh();
});
// Suggestions under the box: the fastest route to ONE product, without leaving the page you
// are on. The full grid, with every filter, lives behind Enter or the search button.
const SUGG_MAX = 8;
let suggestionTicket = 0;
// UX review 2 Dec: "iphone 17" listed the Pro Max first - the model whose name is exactly what was typed leads
const exactName = (p, w) => [fullName(p), p.name, `${p.brand} ${p.name}`].some(n => String(n || '').toLowerCase().trim() === w);
function suggestFor(q) {
  if (!String(q || '').trim()) return [];
  const hit = DATA.filter(p => hayMatch(p, q));
  // A product whose name STARTS with what was typed is what the person meant; the rest follow.
  // Within each of those two groups, the best-known model wins: searching "playstation" should
  // put the Pro and the Slim above a dozen controllers and headsets, and it used to do the
  // opposite - cheapest first meant every accessory outranked the console it plugs into.
  const w = q.trim().toLowerCase();
  const scores = searchMatches(q).hits;
  hit.sort((a, b) => (scores.get(a.id) - scores.get(b.id)) || (exactName(b, w) - exactName(a, w)) || (hay(b).startsWith(w) - hay(a).startsWith(w))
    || (b.popularity - a.popularity) || bestOf(a) - bestOf(b));
  return hit.slice(0, SUGG_MAX);
}
function paintSuggest() {
  if(!String(st.q||'').trim()){closeSuggest();return;}
  if(!catalogueReady()){
    const query=st.q,ticket=suggestionTicket;
    ensureCatalogue().then(()=>{if(ticket===suggestionTicket&&st.q===query&&document.activeElement===$('#q'))paintSuggest()}).catch(()=>{
      const box=$('#sugg');if(ticket!==suggestionTicket||!box||st.q!==query||!query.trim()||document.activeElement!==$('#q'))return;
      box.innerHTML=`<button type="button" data-catalogue-search-retry>${esc(({hy:'Կրկին փորձել',ru:'Повторить',en:'Retry search'})[st.lang])}</button>`;box.hidden=false;setExpanded(true);
    });return;
  }
  const box = $('#sugg');
  if (!box) return;
  const list = suggestFor(st.q);
  const total = DATA.filter(p => hayMatch(p, st.q)).length;
  if (!list.length) {
    // where the results grid is on screen it already says so; say it once
    const said = !!$('#gridbox');
    box.innerHTML = st.q.trim() && !said ? `<p class="sg-none">${esc(x('emptyT'))}</p>` : '';
    box.hidden = !st.q.trim() || said;
    setExpanded(!box.hidden);
    return;
  }
  $('#q')?.removeAttribute('aria-activedescendant');
  box.innerHTML = (searchMatches(st.q).fuzzy ? `<p class="sg-none">${esc(didYouMean())}</p>` : '') + list.map((p, i) => `<a class="sg-i" id="sg-option-${i}" role="option" aria-selected="false" tabindex="-1" href="#/p/${esc(p.id)}">
      <img src="${esc(THUMB(p.id))}" alt="" loading="lazy" decoding="async">
      <span class="sg-n">${esc(fullName(p))}${nameTag(p)}</span>
      <span class="sg-p num">${amd(bestOf(p))}</span></a>`).join('')
    + (total > list.length ? `<button class="sg-all" id="sg-option-all" role="option" aria-selected="false" tabindex="-1" data-sgall="1">${esc(x('seeAll'))} (${total})</button>` : '');
  box.hidden = false;
  setExpanded(true);
  canonicalLinks(box);
}
function closeSuggest() { suggestionTicket++; $('#q')?.removeAttribute('aria-activedescendant'); const b = $('#sugg'); if (b) { b.hidden = true; b.innerHTML = ''; } setExpanded(false); }
function activeSuggestion() {
  const box = $('#sugg'), id = $('#q')?.getAttribute('aria-activedescendant');
  return box && !box.hidden && id ? [...box.querySelectorAll('[role="option"]')].find(el => el.id === id) : null;
}
function moveSuggest(direction) {
  clearTimeout(qT);
  const box = $('#sugg'), q = $('#q');
  if (!box || !q) return false;
  if (box.hidden) paintSuggest();
  const options = [...box.querySelectorAll('[role="option"]')];
  if (box.hidden || !options.length) return false;
  const current = options.findIndex(el => el.id === q.getAttribute('aria-activedescendant'));
  const next = current < 0 ? (direction > 0 ? 0 : options.length - 1) : (current + direction + options.length) % options.length;
  for (const [index, el] of options.entries()) el.setAttribute('aria-selected', String(index === next));
  q.setAttribute('aria-activedescendant', options[next].id);
  options[next].scrollIntoView({block:'nearest'});
  return true;
}
// the combobox has to SAY whether its list is open; it was announced closed the whole time
function setExpanded(v) { const q = $('#q'); if (q) q.setAttribute('aria-expanded', v ? 'true' : 'false'); }
// Enter, or the search button, is what opens the results page.
function submitSearch() {
  // Enter inside the 140 ms debounce left the timer armed, and it reopened the suggestions on top
  // of the results page it had just opened.
  clearTimeout(qT);
  closeSuggest();
  const el = $('#q');
  if (el) el.blur();
  save();
  // GA's automatic site search reads ?q= from the address; this search lives in the hash, so it never fired.
  // view_search_results is the event GA's site-search report reads (2026-11-11: it listed no terms)
  if (st.q) { const term = String(st.q).slice(0, 100), found = catalogueReady() ? searchMatches(st.q).hits.size : undefined;
    window.gtag?.('event', 'view_search_results', { search_term: term, results: found });
    // what people look for and we do not carry: the list of products to add next
    if (found === 0) window.gtag?.('event', 'search_no_results', { search_term: term });
    if (found !== undefined) gcEvent(`search/${found ? 'found' : 'none'}/${st.lang}`);
    // the words of a search that found nothing, only when they look like a product name: letters and
    // short numbers, no e-mail or phone-like digit runs (search text otherwise never leaves the page)
    const words = term.toLowerCase().replace(/[^\p{L}\p{N} +.-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (found === 0 && words.length >= 2 && !/\d{5,}|@/.test(term)) gcEvent(`search-none/${words.replace(/ /g, '-')}`, words); }
  if (location.hash !== '#/search') location.hash = '#/search'; else render();
}
// Most people tap a suggestion instead of pressing Enter, so the search is reported there too.
document.addEventListener('click', e => { const a = e.target.closest?.('a.sg-i'); if (a && st.q) window.gtag?.('event', 'view_search_results', { search_term: String(st.q).slice(0, 100), product_id: (a.getAttribute('href') || '').replace('#/p/', '') }); }, true);
document.addEventListener('focusin',e=>{if(e.target.id==='q'&&!catalogueReady())ensureCatalogue().catch(()=>{})});
document.addEventListener('click',e=>{if(e.target.closest('[data-catalogue-search-retry]')){$('#q')?.focus();paintSuggest()}});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'q') {
    st.q = el.value;
    // An edited query invalidates the old keyboard selection before the debounce.
    closeSuggest();
    // A keystroke used to rebuild all 111 cards. Coalesce to one repaint per pause - short
    // enough that it still feels immediate, long enough that typing never redraws mid-word.
    clearTimeout(qT);
    qT = setTimeout(() => {
      // refresh() only repaints the catalogue grid, so from a product/offers/compare page a
      // query had nowhere to land. Go to the catalogue and let render() draw the results.
      // typing refines whatever list you are already looking at; it never navigates on its
      // own. Enter or the search button is what opens the results page.
      paintSuggest();
      if ($('#gridbox')) refresh();
    }, 140);
    return;
  }
  if (el.id === 'cmq') { paintCmpRes(); return; }
  if (el.dataset.fs) {
    const q = el.value.trim().toLowerCase();
    el.closest('.panel').querySelectorAll('.opt').forEach(o => { o.hidden = !!q && !o.textContent.toLowerCase().includes(q); });
    return;
  }
  if (el.dataset.f === 'pmin' || el.dataset.f === 'pmax') {
    const a = +$('[data-f="pmin"]').value, b = +$('[data-f="pmax"]').value;
    $('[data-rng="min"]').textContent = money(Math.min(a, b)) + ' ֏';
    $('[data-rng="max"]').textContent = money(Math.max(a, b)) + ' ֏';
  }
});

// Going back to the catalogue should land where you left it, not at the top. Product pages
// still open at the top - you clicked them to read them from the start.
// The browser restores its OWN remembered scroll on a history back, asynchronously and after
// our scrollTo has already run, so the two fought and the catalogue landed at neither position.
// Turning that off makes scrollMem the single source of truth.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
const scrollMem = new Map();
const remembers = h => h === '/' || h.startsWith('/c/');
// Fade out, then hide: hiding first would cut the transition off before it ran. Under reduced
// motion the duration is the same but the transition is dropped, so it simply closes.
let addOpener = null;
function closeAdd() {
  const m = $('#cmodal'); if (!m || m.hidden) return;
  m.classList.remove('on');
  setTimeout(() => { m.hidden = true; }, 200);
  addOpener?.focus(); addOpener = null;   // put the keyboard back where it was
}
// Each history entry carries its place in the trail (navI), so a hash change knows Back from a new visit:
// on phones Back from a product to the product before it drops the page too (owner 5 Dec: "slide down
// everywhere mobile"). A new entry has no state; Back/Forward bring an entry's own number back.
let navIdx = 0, navBackDir = false;
try { if (typeof history.state?.navI !== 'number') history.replaceState({ ...(history.state || {}), navI: 0 }, ''); navIdx = history.state.navI; } catch {}
window.addEventListener('hashchange', e => {
  { const si = history.state?.navI; navBackDir = typeof si === 'number' && si < navIdx;
    if (typeof si === 'number') navIdx = si; else { navIdx++; try { history.replaceState({ ...(history.state || {}), navI: navIdx }, ''); } catch {} } }
  const from = new URL(e.oldURL).hash.replace(/^#/, '') || '/';
  if (remembers(from)) scrollMem.set(from, window.scrollY);
  const to = location.hash.replace(/^#/, '') || '/';
  // Coming back from the catalogue is a fresh visit, even to the same model.
  // Option/theme/language rerenders and explicit comparison links keep their choice.
  if(from.startsWith('/')&&!/^\/(?:p|offers)\//.test(from)&&from!=='/compare'&&/^\/p\//.test(to))SEL={id:null};
  // Leaving the comparison used to end it, so the Back button threw a comparison away. The picks
  // are not invisible state: the nav's Compare link carries their count. Only Clear all empties it.
  // No card-to-page morph: the owner tried it and turned it down (4 Dec 2026).
  // Owner 5 Dec: the animation lab's picks go live instead - see navFx below.
  if (NAV_LIST(from) && /^\/p\//.test(to)) pdpFrom = { hash: from, len: history.length };
  const fx = navFx(from, to); navFling = 0; navFlingAnim = null;
  const mn = $('#main'); mn.style.transform = mn.style.willChange = ''; mn.getAnimations().forEach(a => a.cancel());   // a swipe-down left the page moving; the ghost copy carries it on from there
  render(false);
  if (navUnder) { navUnder.g.remove(); navUnder = null; mn.classList.remove('navin'); }   // render took the list back out of it
  fx?.();
  if (navHeld) setTimeout(() => navHold(false), 360);   // a swipe-down's way back: thaw once the page has dropped (<= 320 ms)
});
// Opening a product and going back (owner picked these in the animation lab, 4-5 Dec 2026).
// Phones, C: the product slides up as a sheet over the catalogue, and Back drops it down with the
// catalogue already underneath at your scroll. Desktop the same since 5 Dec (owner: "try c and c for
// pc" after the photo flight was removed); under Reduce Motion both get a calm crossfade.
// render() rebuilds #main, so the old view is kept for the motion as a sharp DOM copy fixed in
// place (.navghost, inert, appended last so getElementById still finds the live page first).
let navDone = null, navKeep = null, navSearch = false;
// no text selection while a page moves (it was a user-select rule on every element; restyling them all cost Safari a frame)
document.addEventListener('selectstart', e => { if (document.documentElement.classList.contains('navfx')) e.preventDefault(); }, true);
// a tapped suggestion (Enter on one clicks it too) - read by navFxRun on the hashchange that follows
document.addEventListener('click', e => { if (e.target.closest?.('a.sg-i')) navSearch = true; }, true);
// what the catalogue's cards are built from: if any of it changed while a product was open, rebuild
const navSig = () => JSON.stringify([st, catalogueReady(), lazyDone, DATA.length, location.search]);
const NAV_LIST = h => remembers(h) || ['/deals', '/search', '/catalog'].includes(h) || h.startsWith('/gifts');
function navGhost(z) {
  const g = document.createElement('div'); g.className = 'navghost'; g.setAttribute('aria-hidden', 'true'); g.inert = true; g.style.zIndex = z;
  // Measure both before moving either: emptying the hero collapsed it, and #main measured after that
  // sat a hero's height too high - the catalogue behind an opening product jumped up (owner 5 Dec).
  for (const [el, r] of [$('#masthero'), $('#main')].map(el => [el, el && !el.hidden && el.getBoundingClientRect()])) {
    if (!r || r.bottom < 0 || r.top > innerHeight) continue;
    // The live nodes move into the copy instead of being cloned: render() replaces both with
    // innerHTML anyway, and a clone's photos (lazy, not decoded) painted blank for the first frames -
    // the page "flashed" as a product opened (owner 5 Dec: "make freeze and just open").
    // Safari laid out and painted the whole list in the copy as a card opened - only the screen of it
    // is ever seen, so what lies wholly below the screen is set aside until the nodes are used again.
    const off = g._off ||= [], trim = (p, d) => { for (const k of p.children) { const q = k.getBoundingClientRect();
      if (q.top > innerHeight) { off.push([k, k.style.display]); k.style.display = 'none'; } else if (d < 6 && q.bottom > innerHeight) trim(k, d + 1); } };
    trim(el, 0);
    const c = el.cloneNode(false); c.append(...el.childNodes); c.removeAttribute('tabindex');
    Object.assign(c.style, { position: 'absolute', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', margin: 0, boxSizing: 'border-box', transform: 'none' });
    g.append(c); (g._src ||= []).push([el, c]);
  }
  document.body.append(g); return g;
}
const navUntrim = off => { for (const [k, d] of off?.splice(0) || []) k.style.display = d; };
// the colour in a photo's file name: <id>__<colour>[-hash][-size].webp
const shotColour = u => /__([a-z0-9-]+?)(?:-[0-9a-f]{12})?(?:-\d+)?\.webp/.exec(String(u || '').split('?')[0])?.[1] || null;
function navFx(from, to) {
  const f = navFxRun(from, to); if (!f) return null;
  const fin = navLast;
  return () => {
    const h = document.documentElement;
    if (!h.classList.contains('route-pending')) return f();
    let t = 0; const mo = new MutationObserver(() => { if (!h.classList.contains('route-pending')) go(); });
    const go = () => { mo.disconnect(); clearTimeout(t); if (navDone === stop) f(); };
    const stop = () => { mo.disconnect(); clearTimeout(t); fin(); };
    navDone = stop; mo.observe(h, { attributes: true, attributeFilter: ['class'] }); t = setTimeout(go, 6000);
  };
}
function navFxRun(from, to) {
  navDone?.(); navDone = null;
  // A search suggestion opens with a short fade-up, not the card's sheet (owner 5 Dec: the sheet is
  // for tapping a card). On phones the product always drops down when you leave it, wherever to
  // (owner 5 Dec: "keep slide down animation everywhere mobile").
  const viaSearch = navSearch && /^\/p\//.test(to); navSearch = false;
  const open = (NAV_LIST(from) || viaSearch) && /^\/p\//.test(to),
    back = /^\/p\//.test(from) && (NAV_LIST(to) || ((!/^\/p\//.test(to) || navBackDir) && matchMedia('(max-width:800px)').matches));
  if ((!open && !back) || !document.body.animate) return null;
  const main = $('#main'), parts = [];
  const finish = () => { for (const f of parts.splice(0)) f(); main.classList.remove('navin'); main.getAnimations().forEach(a => a.cancel()); };
  navLast = finish;
  // The header shrinks/grows with a transition when the page scrolls (body.scrolled). The route change
  // jumps the scroll, and that transition re-laid out the whole page on every frame of the slide.
  document.documentElement.classList.add('navfx'); parts.push(() => document.documentElement.classList.remove('navfx'));
  const done = all => Promise.all(all).catch(() => {}).then(() => { if (navDone === finish) { navDone = null; finish(); } });
  // A transition dropped before the new page was drawn (it was still loading, and an in-page link like
  // the skip link came first) hands the live nodes back, or the page stayed empty and the catalogue
  // was drawn in its place (browser check, route-race, since 4 Dec).
  const ghost = z => { const g = navGhost(z); parts.push(() => { for (const [el, c] of g._src || []) if (!el.childNodes.length && c.childNodes.length) { navUntrim(g._off); el.append(...c.childNodes); } g.remove(); });
    // the catalogue's own nodes now sit in the copy; keep them for the way back
    const m = open && [...g.children].find(c => c.id === 'main'); if (m) navKeep = { hash: from, sig: navSig(), nodes: [...m.childNodes], off: g._off, top: parseFloat(m.style.top),
      hero: [...g.children].find(c => c.id === 'masthero') || null };   // the front page's banner, for the pull-down underlay only (render rebuilds the real one)
    return g; };
  const scrim = (z, a, b, ms) => { const s = document.createElement('div'); s.className = 'navscrim'; s.style.zIndex = z; document.body.append(s); parts.push(() => s.remove());
    return s.animate([{ opacity: a }, { opacity: b }], { duration: ms, easing: b ? 'cubic-bezier(.2,0,0,1)' : 'cubic-bezier(.4,0,1,1)', fill: 'both' }).finished; };
  // First open of a product: its big photo is not downloaded yet, and the sheet slid up with an
  // empty dark box that filled in only after it landed (owner, 5 Dec: "goes full dark than opens").
  // The card's own photo is already loaded - it stands in until the big one arrives (and stays if
  // that fails). Read from the live card, before render() swaps the page: a clone has no currentSrc.
  const id = open && to.slice(3).split(/[/?]/)[0];
  const thumb = open && ([...document.querySelectorAll('#main .pcard')].find(c => c.dataset.id === id)?.querySelector('.pimg')?.currentSrc
    || [...document.querySelectorAll('#sugg a.sg-i')].find(a => new RegExp(`/p/${id}(/|$)`).test(a.dataset.route || a.getAttribute('href')))?.querySelector('img')?.currentSrc);
  const standIn = () => {
    const hi = $('#hpShot');
    if (!hi || !thumb || (hi.complete && hi.naturalWidth)) return;
    // only a photo of the same colour: a colour no shop sells opens on one that is sold (initialConfig)
    if (shotColour(thumb) !== shotColour(hi.getAttribute('src') || hi.src)) return;
    hi.style.background = `url("${thumb}") center/contain no-repeat content-box`;
    hi.addEventListener('load', () => { hi.style.background = ''; }, { once: true });
  };
  // Reduce Motion: nothing slides or flies - a calm crossfade, the old view fading off while the new
  // one comes up (owner 5 Dec: "calm transition for those who turn off animation", on his Mac)
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) {
    const g = ghost(60);
    return () => { navDone = finish; standIn(); const soft = 'cubic-bezier(.4,0,.2,1)';
      done([g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: soft, fill: 'forwards' }).finished,
        main.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 460, delay: 60, easing: soft, fill: 'backwards' }).finished]); };
  }
  // Search: the suggestion's photo flies up and becomes the product's big photo while the list fades
  // off and the page rises in under it (owner 5 Dec picked "photo from row" in the lab). The copy is
  // made now, before render() closes the suggestions, so it holds the tapped spot while details load.
  if (open && viaSearch) {
    const g = ghost(60);
    const ri = [...document.querySelectorAll('#sugg a.sg-i')].find(a => new RegExp(`/p/${id}(/|$)`).test(a.dataset.route || a.getAttribute('href')))?.querySelector('img');
    const rr = ri?.complete && ri.naturalWidth ? ri.getBoundingClientRect() : null;
    let f = null;
    if (rr?.width) {
      f = document.createElement('img'); f.className = 'navfly'; f.alt = ''; f.draggable = false; f.src = ri.currentSrc || ri.src;
      Object.assign(f.style, { left: rr.left + 'px', top: rr.top + 'px', width: rr.width + 'px', height: rr.height + 'px' });
      document.body.append(f); parts.push(() => f.remove());
    }
    const rise = () => main.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay: 110, easing: 'cubic-bezier(0,0,.2,1)', fill: 'backwards' }).finished;
    return async () => { navDone = finish; standIn();
      // The copy of the list still covers everything, so the short waits below show nothing. Until its
      // details land the page shows the product's first photo, which may be a colour no shop sells (the
      // page then turns to a sold one): wait a moment for them (usually there - they start on touch).
      const H = document.documentElement; if (f) { H.classList.add('navfly-on'); parts.push(() => H.classList.remove('navfly-on')); }
      const t0 = performance.now();
      while (main.classList.contains('pdp-wait') && performance.now() - t0 < 300) await new Promise(r => requestAnimationFrame(r));
      if (navDone !== finish) return;
      const pending = main.classList.contains('pdp-wait');
      const hi = $('#hpShot'), jobs = []; let hr = hi?.getBoundingClientRect(); const off = () => jobs.push(g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).finished);
      // (the big photo is hidden by a class above, not on the element: the page is drawn again when its
      // details land, and the new photo showed under the flying one - two photos on screen, phones, 5 Dec)
      if (!f || !hr?.width || hr.bottom < 0 || hr.top > innerHeight) { f?.remove(); H.classList.remove('navfly-on'); off(); jobs.push(rise()); done(jobs); return; }
      // Land with the big photo itself when it is here (decoded first, so no blank frame); otherwise the
      // small one lands where it also stands in until the big one loads. A colour no shop sells opens on
      // one that is sold: then only the page's own photo may fly, never one that changes colour on
      // landing (owner 5 Dec: Pixel 10 flew black and landed Frost) - or, if it is not ready, none.
      const heroC = shotColour(hi.getAttribute('src') || hi.src), selC = SEL.color ? slugOf(SEL.color) : null;
      // still waiting and the photo shown is not the colour the page will settle on: no flight, a calm fade
      if (pending && selC && heroC !== selC) { f.remove(); H.classList.remove('navfly-on'); off(); jobs.push(rise()); done(jobs); return; }
      const same = shotColour(f.src) === heroC;
      if (same ? hi.complete && hi.naturalWidth : true) { const b = new Image(); b.src = hi.currentSrc || hi.src;
        const ok = await Promise.race([b.decode().then(() => true, () => false), new Promise(r => setTimeout(r, same ? 120 : 350, false))]);
        if (ok) f.src = b.src; else if (!same) { if (navDone !== finish) return; f.remove(); H.classList.remove('navfly-on'); off(); jobs.push(rise()); done(jobs); return; } }
      if (navDone !== finish) return;
      // the copy takes the big photo's box and fit; it starts scaled down onto the row's photo, centres matched
      const hr0 = hr; hr = { left: hr0.left, top: hr0.top, width: hr0.width, height: hr0.height };
      const cs = getComputedStyle(hi), pad = parseFloat(cs.paddingLeft) || 0, side = Math.min(hr.width, hr.height) - 2 * pad;
      Object.assign(f.style, { left: hr.left + 'px', top: hr.top + 'px', width: hr.width + 'px', height: hr.height + 'px', padding: cs.padding, objectFit: cs.objectFit || 'contain', boxSizing: 'border-box' });
      const k = Math.min(rr.width, rr.height) / Math.max(1, side), dx = rr.left + rr.width / 2 - (hr.left + hr.width / 2), dy = rr.top + rr.height / 2 - (hr.top + hr.height / 2);
      const fa = f.animate([{ transform: `translate(${dx}px,${dy}px) scale(${k})` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,0,0,1)', fill: 'both' });
      off(); jobs.push(fa.finished, rise());
      // if that redraw moves the big photo, the flight lands where it is now
      const follow = () => { if (fa.playState !== 'running') return; const r = $('#hpShot')?.getBoundingClientRect();
        if (r?.width && (Math.abs(r.left - hr.left) > .5 || Math.abs(r.top - hr.top) > .5 || Math.abs(r.width - hr.width) > .5 || Math.abs(r.height - hr.height) > .5)) {
          Object.assign(hr, { left: r.left, top: r.top, width: r.width, height: r.height });
          Object.assign(f.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); }
        requestAnimationFrame(follow); };
      requestAnimationFrame(follow);
      done(jobs); };
  }
  if (open) {                    // C up: ~480 ms (380 until owner 5 Dec: "make lil slower"), the catalogue stays put underneath
    ghost(30);
    return () => { navDone = finish; main.classList.add('navin'); standIn();
      // dark pages need less dimming, or the catalogue behind the sheet reads as black
      const html = document.documentElement, dark = html.dataset.theme ? html.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;
      const d = Math.max(200, innerHeight - main.getBoundingClientRect().top);
      done([scrim(31, 0, dark ? .3 : .45, 480), main.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.32,.72,0,1)' }).finished]); };
  }
  // C down: ~320 ms, eases in. After a swipe-down the page is already mid-fling: it carries on from
  // where it is now over what is left, under a scrim already part-faded.
  const off = navFling ? Math.min(innerHeight, Math.max(0, new DOMMatrix(getComputedStyle(main).transform).m42)) : 0, left = 1 - off / innerHeight;
  // a swipe's own fall carries on in the copy - same curve, same clock - so the hand-over has no seam
  const fa = navFling && navFlingAnim, ft = fa && fa.effect?.getTiming(), fk = fa && fa.effect?.getKeyframes(), t0 = fa ? Number(fa.currentTime) || 0 : 0, born = performance.now();
  const g = ghost(60), html = document.documentElement, dark = html.dataset.theme ? html.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;
  // after a swipe the product already sits low: the copy's own page-coloured box (from the top of the
  // screen) hid the page above it while it fell - a blank band under the banner (owner 5 Dec, iPhone).
  // The product carries its own background (.navin), so the box needs none.
  if (off) g.style.background = 'none';
  const cont = !!(ft && fk?.length && off);
  if (cont) { for (const c of g.children) c.style.top = (parseFloat(c.style.top) - off) + 'px'; g.style.transform = `translateY(${off}px)`; }
  const ms = navFling ? Math.min(320, Math.max(90, Math.round((innerHeight - off) / navV))) : 320;   // at the finger's speed
  return () => { navDone = finish;
    if (cont) {
      const ga = g.animate(fk.map(k => ({ transform: k.transform })), { duration: ft.duration, easing: ft.easing, fill: 'forwards' });
      const t = Math.min(ft.duration - 1, t0 + performance.now() - born); ga.currentTime = t;
      done([scrim(59, (dark ? .3 : .45) * left, 0, Math.max(60, ft.duration - t)), ga.finished]); return;
    }
    done([scrim(59, (dark ? .3 : .45) * left, 0, ms),
      g.animate([{ transform: 'none' }, { transform: `translateY(${innerHeight - off}px)` }], { duration: ms, easing: off ? 'linear' : 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).finished]); };
}
// Phones: on a product page scrolled to the very top, pulling down drops it back to the list it was
// opened from (owner 5 Dec: "swipe down gesture to return, but only when on top"). Holding the pull
// also keeps the browser's own pull-to-refresh from reloading the page under it.
let pdpFrom = null, navFling = 0, navV = 1.6, navUnder = null, navFlingAnim = null;
// While the page is pulled down, the list it came from shows behind it, dimmed, where you left it -
// the same nodes the way back puts in place (navKeep), so letting go simply uncovers them
// (owner 5 Dec: the pull showed an empty dark gap). On the front page its banner goes behind too.
// Nothing kept - the product page was opened by a link, a reload, or the browser bringing the tab back
// (owner 5 Dec, "not fixed yet": the pull still showed a dark gap): build the page letting go leads to,
// the front page with its banner or the section, from the first page of its cards.
function navUnderBuild(m) {
  const h = pdpFrom?.hash || '/', c0 = h.startsWith('/c/') ? h.slice(3).split('/')[0] : '';
  if ((h !== '/' && !c0) || !catalogueReady() || typeof DATA === 'undefined') return null;
  const was = st.cat, tmp = document.createElement('div');
  try {
    st.cat = c0 && DATA.some(p => catOf(p) === c0) ? c0 : '';
    tmp.innerHTML = catalogView();
    const box = tmp.querySelector('#gridbox'); if (box) box.innerHTML = results().slice(0, 12).map(p => card(p)).join('');   // a screen or two is all a pull uncovers
  } catch { return null; } finally { st.cat = was; }
  let hero = null;
  if (h === '/') { hero = document.createElement('div'); hero.className = 'shell mast-hero'; hero.id = 'masthero'; try { hero.innerHTML = mastHero(); } catch { hero = null; } }
  return { hash: h, nodes: [...tmp.childNodes], hero, top: m.getBoundingClientRect().top + scrollY, flow: true };
}
function navUnderShow(m) {
  let k = navKeep; if (!k || k.hash !== pdpFrom?.hash) k = navUnderBuild(m); if (!k) return;
  const html = document.documentElement, dark = html.dataset.theme ? html.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;
  const g = document.createElement('div'); g.className = 'navghost'; g.setAttribute('aria-hidden', 'true'); g.inert = true; g.style.zIndex = 31;
  const c = m.cloneNode(false); c.removeAttribute('tabindex'); c.classList.remove('navin', 'pdp-wait'); c.style.cssText = '';
  Object.assign(c.style, { position: 'absolute', left: 0, top: k.top + 'px', width: '100%', margin: 0, boxSizing: 'border-box' });
  c.append(...k.nodes);
  const sc = document.createElement('div'); sc.className = 'navscrim'; sc.style.cssText = `position:absolute;inset:0;opacity:${dark ? .3 : .45}`;
  if (k.flow) {   // built: banner and list stacked in the page's own flow, from where the page starts
    const w = document.createElement('div'); Object.assign(w.style, { position: 'absolute', left: 0, top: k.top + 'px', width: '100%' });
    Object.assign(c.style, { position: 'static', top: '' }); if (k.hero) w.append(k.hero); w.append(c); g.append(w, sc);
  } else {
    if (k.hero) g.append(k.hero);   // keeps its id for its styles; the live #masthero comes first in the page, so lookups still find it
    g.append(c, sc);
  }
  document.body.append(g); m.classList.add('navin');
  navUnder = { g, sc, a: dark ? .3 : .45 };
}
function navUnderDrop() { if (!navUnder) return; navUnder.g.remove(); navUnder = null; $('#main').classList.remove('navin'); }
// While a pull is held everything on screen stands still, so only the drag moves (owner 5 Dec: "make all
// elements frozen, so all move smooth"): the looping decorations (New Year lights, deal shimmer) pause and
// the header's transitions are off. One-shot entries (the grid's fade-in) are left alone - paused, they
// would hold the cards invisible.
let navHeld = null;
function navHold(on) {
  const h = document.documentElement;
  if (on) { if (navHeld) return; h.classList.add('navfx');
    navHeld = document.getAnimations().filter(x => x.playState === 'running' && x.effect?.getComputedTiming().iterations === Infinity); navHeld.forEach(x => x.pause()); }
  else if (navHeld) { navHeld.forEach(x => { if (x.playState === 'paused') x.play(); }); navHeld = null; if (!navDone) h.classList.remove('navfx'); }
}

(() => {
  const touch = matchMedia('(hover:none) and (pointer:coarse)'), main = () => $('#main');
  let on = false, y0 = 0, x0 = 0, dy = 0, py = 0, pt = 0, v = 0;
  const can = e => touch.matches && e.touches.length === 1 && scrollY <= 0 && !navDone && /^#\/p\//.test(location.hash)
    && !document.documentElement.classList.contains('fs-open') && !e.target.closest('input,textarea,select,[role=dialog],.cmodal');
  document.addEventListener('touchstart', e => {
    on = can(e) ? null : false; if (on === false) return;
    y0 = py = e.touches[0].clientY; x0 = e.touches[0].clientX; pt = e.timeStamp; dy = v = 0;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (on === false) return;
    const t = e.touches[0];
    if (on === null) {   // decide once: a downward, mostly vertical pull from the top
      const ddy = t.clientY - y0, ddx = t.clientX - x0;
      if (Math.abs(ddy) < 8 && Math.abs(ddx) < 8) return;
      on = ddy > 0 && ddy > Math.abs(ddx) * 1.2 && scrollY <= 0; if (!on) return;
      y0 = t.clientY; main().style.willChange = 'transform';   // its own layer: the drag moves it, never repaints it
      getSelection()?.removeAllRanges();   // a touch on the name selected it: a blue box on iPhone (owner 5 Dec)
      navUnderShow(main()); navHold(true);
      // a page opened from Google has no catalogue yet: fetch it now and put it behind as soon as it lands
      if (!navUnder && !catalogueReady()) ensureCatalogue().then(() => { if (on === true && !navUnder) navUnderShow(main()); }).catch(() => {});
    }
    e.preventDefault();
    dy = Math.max(0, t.clientY - y0);
    if (e.timeStamp > pt) { v = (t.clientY - py) / (e.timeStamp - pt); py = t.clientY; pt = e.timeStamp; }
    main().style.transform = dy ? `translateY(${dy}px)` : '';
    if (navUnder) navUnder.sc.style.opacity = navUnder.a * (1 - Math.min(1, dy / innerHeight));
  }, { passive: false });
  const end = () => {
    if (!on) { on = false; return; } on = false;
    const m = main();
    if (dy > Math.min(140, innerHeight * .18) || (dy > 40 && v > .45)) {
      navFling = dy;
      // keep it moving at the finger's speed at once: going back takes a moment to arrive, and the page
      // used to stop dead where the finger let go until it did (owner 5 Dec: "much more smoother")
      // ...starting at the finger's own speed: a finger that stopped half way let go into a sudden
      // 1.6 px/ms - a little jump (owner 5 Dec). Slow: ease in from that speed; fast: carry on linear.
      const to = innerHeight, D = Math.max(1, to - dy), sp = Math.max(0, v); navV = Math.max(1.6, v);
      let T = Math.round(Math.min(340, Math.max(160, 2 * D / (sp + 2.4)))), ease;
      if (sp * T >= D) { T = Math.max(120, Math.round(D / sp)); ease = 'linear'; }
      else ease = `cubic-bezier(.4,${(.4 * sp * T / D).toFixed(3)},1,1)`;   // start slope = the finger's speed
      m.style.transform = '';
      const a = navFlingAnim = m.animate([{ transform: `translateY(${dy}px)` }, { transform: `translateY(${to}px)` }], { duration: T, easing: ease, fill: 'forwards' });
      if (navUnder) navUnder.sc.animate([{ opacity: navUnder.sc.style.opacity }, { opacity: 0 }], { duration: T, easing: ease, fill: 'forwards' });
      const at = location.hash; setTimeout(() => { if (location.hash === at) { a.cancel(); m.style.willChange = ''; navFling = 0; navFlingAnim = null; navUnderDrop(); navHold(false); } }, 1500);   // the way back never came
      if (pdpFrom && history.length === pdpFrom.len) history.back(); else location.hash = '#' + (pdpFrom?.hash || '/');
      return;
    }
    m.style.transform = '';
    if (dy) m.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' }).finished.then(() => { m.style.willChange = ''; navUnderDrop(); navHold(false); }, () => {});
    else { m.style.willChange = ''; navUnderDrop(); navHold(false); }
  };
  document.addEventListener('touchend', end); document.addEventListener('touchcancel', end);
})();
// A product page opened from Google or a link loads without the catalogue, so going back - by the
// button or a swipe down - stopped on "Loading" (owner 5 Dec). Once the page has settled, fetch it quietly.
{ const warm = () => setTimeout(() => { if (!catalogueReady() && (/^#\/p\//.test(location.hash) || /^\/(?:ru\/|en\/)?p\//.test(location.pathname)))
  (typeof requestIdleCallback === 'function' ? requestIdleCallback : f => f())(() => ensureCatalogue().catch(() => {})); }, 2500);
  if (document.readyState === 'complete') warm(); else if (typeof addEventListener === 'function') addEventListener('load', warm, { once: true }); }   // this script may arrive after load
// A card opens its product on the colour the card was showing (owner 4 Dec 2026).
// A search suggestion does the same: its photo flies up into the page, so the page must be that colour
// (owner 5 Dec: an orange iPhone 17 Pro flew in and landed silver).
document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('.pcard a[href^="#/p/"], .pcard a[data-route^="#/p/"], #sugg a.sg-i');
  const card = a && a.closest('.pcard'), img = card ? card.querySelector('.pimg') : a && a.querySelector('img');
  const pid = card ? card.dataset.id : a && /\/p\/([^/?#]+)/.exec(a.dataset.route || a.getAttribute('href') || '')?.[1];
  // photo names end <id>__<colour>[-hash][-size].webp; "main" is a product with one photo
  const m = img && /__([a-z0-9-]+?)(?:-[0-9a-f]{12})?(?:-\d+)?\.webp/.exec(img.dataset.cur || img.currentSrc || img.src);
  openColor = m && m[1] !== 'main' && pid ? { id: pid, slug: m[1] } : null; }, true);

document.addEventListener('click',e=>{if(e.target.closest('[data-detail-retry]'))render(true)});

/* Approved Bento/Wine presentation; native catalogue data and pricing stay above. */
const BX_WORDS={"en":{"better":"Better prices.","picks":"Popular picks, compared across Armenian shops.","deal":"Deal of the day","vsMedian":"vs median shop price","models":"models","offers":"offers","shops":"shops","from":"from","phone":"Phones","laptop":"Laptops","tv":"TVs","headphones":"Audio","kitchen":"Kitchen","vacuum":"Vacuums","watch":"Watches"},"ru":{"better":"Лучшие цены.","picks":"Популярные товары в магазинах Армении.","deal":"Предложение дня","vsMedian":"относительно медианной цены","models":"моделей","offers":"предложений","shops":"магазинов","from":"от","phone":"Телефоны","laptop":"Ноутбуки","tv":"Телевизоры","headphones":"Аудио","kitchen":"Кухня","vacuum":"Пылесосы","watch":"Часы"},"hy":{"better":"Ամենամատչելի գները","picks":"Հայտնի ապրանքներ՝ Հայաստանի խանութներից։","deal":"Օրվա առաջարկը","vsMedian":"խանութների միջին գնի համեմատ","models":"մոդել","offers":"առաջարկ","shops":"խանութ","from":"սկսած","phone":"Հեռախոսներ","laptop":"Նոութբուքեր","tv":"Հեռուստացույցներ","headphones":"Աուդիո","kitchen":"Խոհանոց","vacuum":"Փոշեկուլներ","watch":"Ժամացույցներ"}};
const BX_DATA={"hero":{"id":"apple-iphone-18-pro","photo":"images/bento/apple-iphone-18-pro-800-c9939905a9.webp"},"categories":[{"id":"phone","name":"Phones","product":"samsung-galaxy-s26-ultra","count":198,"min":11900,"photo":"images/bento/samsung-galaxy-s26-ultra-800-1e8ce53916.webp"},{"id":"laptop","name":"Laptops","product":"apple-macbook-air-13-m5","count":396,"min":109000,"photo":"images/bento/apple-macbook-air-13-m5-800-d723dc514a.webp"},{"id":"tv","name":"TVs","product":"lg-oled55c6rla","count":368,"min":85000,"photo":"images/bento/lg-oled55c6rla-800-0a76bd0558.webp"},{"id":"headphones","name":"Audio","product":"sony-wh-1000xm6","count":239,"min":3900,"photo":"images/bento/sony-wh-1000xm6-800-eaf270cb6b.webp"},{"id":"kitchen","name":"Kitchen","product":"kitchenaid-5ksm175ps","count":84,"min":9500,"photo":"images/bento/kitchenaid-5ksm175ps-800-65fbccbfc6.webp"},{"id":"vacuum","name":"Vacuums","product":"dyson-v12-detect-slim-cordless-vacuum-cleaner","count":163,"min":39000,"photo":"images/bento/dyson-v12-complete-800-06c74d8a58.webp"},{"id":"watch","name":"Watches","product":"apple-watch-series-11","count":92,"min":11400,"photo":"images/bento/apple-watch-series-11-800-2e01847c5f.webp"}]};
const BX_ASSETS={"images/bento/apple-iphone-18-pro-800-c9939905a9.webp":[{"src":"images/bento/apple-iphone-18-pro-96-14437ada47.webp","width":96,"bytes":2262},{"src":"images/bento/apple-iphone-18-pro-160-f592f5865e.webp","width":160,"bytes":3646},{"src":"images/bento/apple-iphone-18-pro-320-c9d42a02fb.webp","width":320,"bytes":8440},{"src":"images/bento/apple-iphone-18-pro-480-5f61deeda0.webp","width":480,"bytes":15170},{"src":"images/bento/apple-iphone-18-pro-800-c9939905a9.webp","width":800,"bytes":59686}],"images/bento/samsung-galaxy-s26-ultra-800-1e8ce53916.webp":[{"src":"images/bento/samsung-galaxy-s26-ultra-96-3dabb31680.webp","width":96,"bytes":2468},{"src":"images/bento/samsung-galaxy-s26-ultra-160-924bf39e54.webp","width":160,"bytes":3850},{"src":"images/bento/samsung-galaxy-s26-ultra-320-bdd1a15b5e.webp","width":320,"bytes":8518},{"src":"images/bento/samsung-galaxy-s26-ultra-480-b9ecf708bb.webp","width":480,"bytes":13680},{"src":"images/bento/samsung-galaxy-s26-ultra-800-1e8ce53916.webp","width":800,"bytes":25214}],"images/bento/apple-macbook-air-13-m5-800-d723dc514a.webp":[{"src":"images/bento/apple-macbook-air-13-m5-96-76648fcfbb.webp","width":96,"bytes":2746},{"src":"images/bento/apple-macbook-air-13-m5-160-d0e7b51517.webp","width":160,"bytes":5270},{"src":"images/bento/apple-macbook-air-13-m5-320-3eb014bad1.webp","width":320,"bytes":12812},{"src":"images/bento/apple-macbook-air-13-m5-480-b6abf1b9c3.webp","width":480,"bytes":21040},{"src":"images/bento/apple-macbook-air-13-m5-800-d723dc514a.webp","width":800,"bytes":38356}],"images/bento/lg-oled55c6rla-800-0a76bd0558.webp":[{"src":"images/bento/lg-oled55c6rla-96-b3f7b72550.webp","width":96,"bytes":2068},{"src":"images/bento/lg-oled55c6rla-160-3482a6988b.webp","width":160,"bytes":3836},{"src":"images/bento/lg-oled55c6rla-320-142cd299f3.webp","width":320,"bytes":9786},{"src":"images/bento/lg-oled55c6rla-480-fa24319944.webp","width":480,"bytes":16148},{"src":"images/bento/lg-oled55c6rla-800-0a76bd0558.webp","width":800,"bytes":31224}],"images/bento/sony-wh-1000xm6-800-eaf270cb6b.webp":[{"src":"images/bento/sony-wh-1000xm6-96-7e9b10b27a.webp","width":96,"bytes":2898},{"src":"images/bento/sony-wh-1000xm6-160-72cc8d39ea.webp","width":160,"bytes":4982},{"src":"images/bento/sony-wh-1000xm6-320-333511c4fd.webp","width":320,"bytes":10356},{"src":"images/bento/sony-wh-1000xm6-480-f728fc0fae.webp","width":480,"bytes":16108},{"src":"images/bento/sony-wh-1000xm6-800-eaf270cb6b.webp","width":800,"bytes":28488}],"images/bento/kitchenaid-5ksm175ps-800-65fbccbfc6.webp":[{"src":"images/bento/kitchenaid-5ksm175ps-96-b1a1efa912.webp","width":96,"bytes":4550},{"src":"images/bento/kitchenaid-5ksm175ps-160-44f0a5c6ef.webp","width":160,"bytes":8140},{"src":"images/bento/kitchenaid-5ksm175ps-320-ab99cc07ad.webp","width":320,"bytes":17690},{"src":"images/bento/kitchenaid-5ksm175ps-480-7fcd8b9c26.webp","width":480,"bytes":28100},{"src":"images/bento/kitchenaid-5ksm175ps-800-65fbccbfc6.webp","width":800,"bytes":44500}],"images/bento/dyson-v12-complete-800-06c74d8a58.webp":[{"src":"images/bento/dyson-v12-complete-96-068a369686.webp","width":96,"bytes":1496},{"src":"images/bento/dyson-v12-complete-160-376e225365.webp","width":160,"bytes":2596},{"src":"images/bento/dyson-v12-complete-320-15053eee24.webp","width":320,"bytes":5316},{"src":"images/bento/dyson-v12-complete-480-cd1d818123.webp","width":480,"bytes":8436},{"src":"images/bento/dyson-v12-complete-800-06c74d8a58.webp","width":800,"bytes":15636}],"images/bento/apple-watch-series-11-800-2e01847c5f.webp":[{"src":"images/bento/apple-watch-series-11-96-26173371eb.webp","width":96,"bytes":3894},{"src":"images/bento/apple-watch-series-11-160-3782fe62d5.webp","width":160,"bytes":6520},{"src":"images/bento/apple-watch-series-11-320-ee76288007.webp","width":320,"bytes":13844},{"src":"images/bento/apple-watch-series-11-480-66b7c678ef.webp","width":480,"bytes":22294},{"src":"images/bento/apple-watch-series-11-800-2e01847c5f.webp","width":800,"bytes":39018}]};
const bxText=k=>(BX_WORDS[st.lang]||BX_WORDS.en)[k]||BX_WORDS.en[k]||k;
function bxIcon(kind){const paths={phone:'<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M10 18h4"/>',laptop:'<rect x="4" y="3" width="16" height="13" rx="1.5"/><path d="m4 16-2 4h20l-2-4"/>',tv:'<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 22h8m-4-4v4"/>',headphones:'<path d="M4 14v-3a8 8 0 0 1 16 0v3"/><rect x="2" y="12" width="5" height="9" rx="2"/><rect x="17" y="12" width="5" height="9" rx="2"/>',kitchen:'<path d="M5 3v5m3-5v5M2 3v5c0 3 6 3 6 0M5 10v11m13-8h3V3c-4 0-6 8-3 10Zm0 0v8"/>',vacuum:'<path d="m15 3-6 15m-4 0h9l2 4H3Zm9-14 4 2 2-4-4-2Z"/>',watch:'<rect x="6" y="6" width="12" height="12" rx="3"/><path d="m8 6 1-4h6l1 4m-8 12 1 4h6l1-4m-4-8v3l2 1"/>'};return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[kind]||paths.phone}</svg>`;}
function bxPhoto(src, alt, hero = false) {
  const assets = BX_ASSETS[src] || [];
  const fallback = assets.find(x => x.width >= 480) || assets.at(-1);
  const srcset = items => items.map(x => `${esc(x.src)} ${x.width}w`).join(', ');
  const sizes = hero ? '(max-width:800px) 42vw, min(23vw, 320px)' : '(max-width:800px) 48px, 380px';
  const img = `<img src="${esc(fallback?.src || src)}" ${assets.length ? `srcset="${srcset(assets)}" sizes="${sizes}"` : ''} alt="${esc(alt)}" width="800" height="800" ${hero ? 'fetchpriority="high" loading="eager" decoding="sync"' : 'loading="lazy" decoding="async"'}>`;
  const mobile = hero ? assets.filter(x => x.width <= 400) : [];
  return mobile.length
    ? `<picture class="bx-deal-picture"><source media="(max-width:800px)" srcset="${srcset(mobile)}" sizes="42vw">${img}</picture>`
    : img;
}
function bxHeroFor(id){
  if(!id||id===BX_DATA.hero.id)return BX_DATA.hero;
  const photo=IMG(id), thumb=THUMB(id);
  if(!BX_ASSETS[photo]){
    const assets=[];
    if(/(?:^|\/)images\/thumb\/.+\.webp$/.test(thumb)){
      for(const width of [240,320])assets.push({src:thumb.replace(/\.webp$/, '-'+width+'.webp'),width});
      assets.push({src:thumb,width:480});
    }
    const preview=HERO_PREVIEWS[photo];
    if(preview)assets.push({src:preview.src,width:preview.width});
    assets.push({src:photo,width:preview?.fullWidth||1200});
    BX_ASSETS[photo]=assets;
  }
  return {id,photo};
}
// The five biggest savings (share under the usual price) take turns in the tile.
function bxTopDeals(){const src=typeof DROPS!=='undefined'?DROPS:[];const l=src.filter(d=>byId(d.id)&&IMG(d.id)!==NOPHOTO&&offersFor(byId(d.id)).length&&offersFor(byId(d.id))[0].price===d.lo).sort((a,b)=>b.fall/(b.lo+b.fall)-a.fall/(a.lo+a.fall)).slice(0,5).map(d=>bxHeroFor(d.id));return l.length?l:[BX_DATA.hero];} // owner 28 Nov: the 5 biggest real price drops, by percent
function bxHero(){return bxTopDeals()[0];}
function bxHeroOffers(id=bxHero().id){const p=byId(id);if(!p)return[];const list=selectionOffers(p,initialConfig(p)).slice().sort((a,b)=>a.price-b.price);return [...new Map(list.slice().reverse().map(o=>[o.shop,o])).values()].sort((a,b)=>a.price-b.price);}
let BX_TIMER = 0;
let bxRotationGeneration = 0;
function bxScheduleRotation(home) {
  clearInterval(BX_TIMER);
  const generation = ++bxRotationGeneration;
  if (!home) return;
  bxPaintDots();   // the prerendered page counts desktop slides; phones have more
  const queue = () => setTimeout(() => {
    if (generation === bxRotationGeneration) { bxRotate(); bxSideRotate(); }
  }, 3000);
  if (document.readyState === 'complete') {
    const loadedAt = performance.getEntriesByType('navigation')[0]?.loadEventEnd;
    setTimeout(() => {
      if (generation === bxRotationGeneration) { bxRotate(); bxSideRotate(); }
    }, Math.max(0, 3000 - (loadedAt ? performance.now() - loadedAt : 0)));
  } else window.addEventListener('load', queue, { once: true });
}
// Swap the tile every few seconds; pauses on hover/focus and in background tabs; reduced motion swaps without the animation.
// owner 2 Dec: no ghosting - the tile box never changes (same background for every deal), so the old content fades out fully
// first and only then the new content fades in; nothing is ever shown on top of something else.
// Top tile (owner 2 Dec): the 3 biggest deals, then the LA Solar ad, then (phones, New Year) the Secret Santa gifts,
// one slide at a time. Same box: only the content fades. A different kind of slide (ad, gifts) fades the whole
// tile out and the new one in - never two on screen at once (no ghosting).
// owner 3 Dec: LA Solar's own banners per language (v2 text; revised Russian files 3 Dec evening; ?v busts caches)
const AD_SLIDES=[{img:l=>`/images/ads/la-solar-1074x576-${l}.webp?v=2`,wide:l=>`/images/ads/la-solar-1376x320-${l}.webp?v=2`,alt:'LA Solar',alts:{hy:'LA Solar՝ ձեռք բեր հիմա, մինչև գարուն ոչինչ մի վճարիր',ru:'LA Solar: купите сейчас, до весны ничего не платите',en:'LA Solar: buy now, pay nothing until spring'},url:l=>`https://lasolar.am/${l}/quote/?utm_source=better.am&utm_medium=banner&utm_campaign=home-top`}];
// lazy: phones hide this desktop ad (display:none), so it is never fetched there - 35 KB saved on mobile
function bxAdTop(){const a=AD_SLIDES[0],l=['hy','ru','en'].includes(st.lang)?st.lang:'hy';return `<a class="bx-summary bx-adtop" href="${esc(a.url(l))}" target="_blank" rel="sponsored noopener" data-ad="${esc(a.alt)}"><img src="${esc(a.wide(l))}" width="1376" height="320" alt="${esc(a.alts[l])}" loading="lazy" decoding="async"><span class="ad-tag">${esc(({hy:'Գովազդ',ru:'Реклама',en:'Ad'})[st.lang]||'Ad')}</span></a>`;}
// owner 2 Dec: on desktop the top-right slot switches LA Solar ad <-> Secret Santa, like the deal pictures (offset by 3 s)
let SIDE_TIMER=0;
function bxSideRotate(){clearInterval(SIDE_TIMER);clearTimeout(SIDE_TIMER);if(!NY_ON)return;let i=0;const kinds=['ad','gift'];
  SIDE_TIMER=setTimeout(()=>{SIDE_TIMER=setInterval(()=>{const el=document.querySelector('.bx-adtop');if(!el||!el.getClientRects().length){return}if(document.hidden||el.matches(':hover,:focus-within'))return;
    i=(i+1)%kinds.length;const t=document.createElement('div');t.innerHTML=kinds[i]==='ad'?bxAdTop():nyGifts('bx-summary bx-adtop bx-santa ny-gifts');const nu=t.firstElementChild;
    const go=()=>{if(!el.isConnected)return;el.replaceWith(nu);if(nu.animate&&!matchMedia('(prefers-reduced-motion:reduce)').matches)nu.animate([{opacity:0},{opacity:1}],{duration:420,easing:'cubic-bezier(0,0,.2,1)'});};
    const im=nu.querySelector('img');(im?.decode?im.decode():Promise.resolve()).catch(()=>{}).then(()=>{if(el.animate&&!matchMedia('(prefers-reduced-motion:reduce)').matches)el.animate([{opacity:1},{opacity:0}],{duration:280,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'}).finished.then(go,go);else go();});
  },6000)},3000);}
function bxAdA(a){const l=['hy','ru','en'].includes(st.lang)?st.lang:'hy';return `<a class="bx-deal bx-ad" href="${esc(a.url(l))}" target="_blank" rel="sponsored noopener" data-ad="${esc(a.alt)}"><img src="${esc(a.img(l))}" width="1074" height="576" alt="${esc(a.alts[l])}" decoding="async"><span class="ad-tag">${esc(({hy:'Գովազդ',ru:'Реклама',en:'Ad'})[st.lang]||'Ad')}</span></a>`;}
// count ad clicks in GA (event ad_click) - numbers for the advertiser
document.addEventListener('click',e=>{const a=e.target.closest('a[data-ad]');if(!a)return;window.gtag?.('event','ad_click',{ad_name:a.dataset.ad,link_url:a.href,language:st.lang});adCount('ad-click',a);},true);
// GA counts only visitors who allowed cookies; GoatCounter is cookie-free and counts everyone (unless
// Do Not Track), so the advertiser gets full numbers: ad-view = half the banner on screen for 1 s,
// once per page load and placement; ad-click = every click. Path: ad-view/<ad>/<top|slide>/<lang>
const adSlug=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const adCount=(kind,a)=>{try{if(navigator.globalPrivacyControl||navigator.doNotTrack==='1'||window.doNotTrack==='1')return;const where=a.classList.contains('bx-adtop')?'top':'slide';
  window.goatcounter?.count?.({path:`${kind}/${adSlug(a.dataset.ad)}/${where}/${st.lang}`,title:`${a.dataset.ad} · ${kind} · ${where}`,event:true});}catch(e){}};
const AD_SEEN=new Set(),AD_IO=typeof IntersectionObserver==='function'?new IntersectionObserver(es=>{for(const en of es){const a=en.target;
  if(en.isIntersecting){a._adT=setTimeout(()=>{const k=a.dataset.ad+(a.classList.contains('bx-adtop')?'|top':'|slide');if(!AD_SEEN.has(k)){AD_SEEN.add(k);adCount('ad-view',a);}AD_IO.unobserve(a);},1000);}
  else clearTimeout(a._adT);}},{threshold:.5}):null;
if(AD_IO)new MutationObserver(()=>{for(const a of document.querySelectorAll('a[data-ad]:not([data-adw])')){a.dataset.adw='1';AD_IO.observe(a);}}).observe(document.documentElement,{childList:true,subtree:true});
// owner 2 Dec: phones - the 1074x576 ad is a slide; desktop - the 1376x320 ad sits fixed top-right, so the slides are deals + gifts
// phones (owner 2 Dec): deal 1, Secret Santa, the ad, then the other deals
function bxSlides(){const phone=matchMedia('(max-width:800px)').matches;const d=bxTopDeals().slice(0,3).map(h=>({k:'deal',h}));if(!phone)return d;const out=d.slice(0,1);if(NY_ON)out.push({k:'gift'});for(const a of AD_SLIDES)out.push({k:'ad',a});return out.concat(d.slice(1));}
function bxSlideHTML(x,cls){return x.k==='deal'?bxDealA(x.h,cls):x.k==='ad'?bxAdA(x.a).replace('class="bx-deal','class="bx-deal'+cls):nyGifts('bx-deal bx-gift ny-gifts'+cls);}
// Deal-tile switch styles under review (owner 2 Dec, "smooth animation"): ?anim=a|b|c|d or localStorage bxAnim. a = current.
const BX_ANIM=()=>{try{const q=new URLSearchParams(location.search).get('anim');return q||'b'}catch(e){return 'b'}};   // owner 3 Dec: B (slide) chosen
function bxAnimSwap(V,el,nu,kids,whole,done,dir=1){const E='cubic-bezier(.65,0,.35,1)',OUT='cubic-bezier(.4,0,1,1)',IN='cubic-bezier(0,0,.2,1)';
  nu.classList.remove('bx-in');const nk=()=>whole?[nu]:[...nu.children];let fin=false;const end=()=>{if(fin)return;fin=true;done();};
  if(V==='b'){ // slide, velocity-matched: old leaves left, new enters from right, never on screen together
    // owner 4 Dec: "laggy, make it smooth and slow". Only transform and opacity move now (the GPU does
    // those; the clip-path it used before was repainted on every frame), the incoming slide starts one
    // frame after it is inserted so the swap's layout never lands inside the motion, and it is calmer:
    // 0.55 s out, 1 s in; owner 4 Dec evening: "a little faster" -> 0.4 s out, 0.7 s in; 5 Dec again -> 0.3 s out, 0.55 s in. Desktop shifts 32 px, phones 10% of the card.
    const desk=whole&&!matchMedia('(max-width:800px)').matches,u=desk?'px':'%',d=desk?32:10,sh=`${d*dir}${u}`,back=`${-d*dir}${u}`,SOFT='cubic-bezier(.22,1,.36,1)';
    const enter=()=>{nu.style.opacity='0';el.replaceWith(nu);requestAnimationFrame(()=>requestAnimationFrame(()=>{nu.style.opacity='';
      Promise.all(nk().map(k=>k.animate([{transform:`translateX(${sh})`,opacity:0},{transform:'none',opacity:1}],{duration:550,easing:SOFT}).finished)).then(end,end);}));};
    Promise.all(kids.map(k=>k.animate([{transform:'none',opacity:1},{transform:`translateX(${back})`,opacity:0}],{duration:300,easing:'cubic-bezier(.45,0,.55,1)',fill:'forwards'}).finished)).then(enter,end);
  } else if(V==='c'){ // rack focus: blur out, blur in with a slight zoom
    Promise.all(kids.map(k=>k.animate([{filter:'blur(0)',opacity:1,transform:'scale(1)'},{filter:'blur(10px)',opacity:0,transform:'scale(1.03)'}],{duration:300,easing:OUT,fill:'forwards'}).finished)).then(()=>{el.replaceWith(nu);nk().forEach(k=>k.animate([{filter:'blur(10px)',opacity:0,transform:'scale(.97)'},{filter:'blur(0)',opacity:1,transform:'scale(1)'}],{duration:560,easing:IN}));setTimeout(end,580)},end);
  } else { // d: cascade - lines leave one by one upward, arrive one by one from below
    Promise.all(kids.map((k,i)=>k.animate([{transform:'translateY(0)',opacity:1},{transform:'translateY(-18px)',opacity:0}],{duration:260,delay:i*50,easing:OUT,fill:'forwards'}).finished)).then(()=>{el.replaceWith(nu);const n=nk();n.forEach((k,i)=>k.animate([{transform:'translateY(22px)',opacity:0},{transform:'none',opacity:1}],{duration:520,delay:i*70,easing:'cubic-bezier(.16,1,.3,1)',fill:'backwards'}));setTimeout(end,520+n.length*70)},end);
  }
  setTimeout(end,2600);}
// owner 3 Dec: the main banner also moves by hand - small arrows left and right, dots for the current slide, swipe on phones.
// A manual move restarts the 6 s timer so the tile doesn't jump on right after.
let BX_I=0,BX_BUSY=false;
const BX_L=()=>({hy:['Նախորդը','Հաջորդը','Սլայդ'],ru:['Назад','Вперёд','Слайд'],en:['Previous','Next','Slide']})[st.lang]||['Previous','Next','Slide'];
function bxDotsHTML(n){const L=BX_L();return Array.from({length:n},(_,k)=>`<button type="button" data-bx-dot="${k}" aria-label="${esc(L[2])} ${k+1}"${k===BX_I?' aria-current="true"':''}></button>`).join('');}
function bxNavHTML(){BX_I=0;BX_BUSY=false;const n=bxSlides().length;if(n<2)return '';const L=BX_L(),ch=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  return `<button type="button" class="bx-arr bx-prev" data-bx-go="-1" aria-label="${esc(L[0])}">${ch('M15 18l-6-6 6-6')}</button><button type="button" class="bx-arr bx-next" data-bx-go="1" aria-label="${esc(L[1])}">${ch('M9 6l6 6-6 6')}</button><div class="bx-dots">${bxDotsHTML(n)}</div>`;}
function bxPaintDots(){const d=document.querySelector('.bx-dots');if(!d)return;const n=bxSlides().length;if(d.children.length!==n){d.innerHTML=bxDotsHTML(n);return}[...d.children].forEach((b,k)=>k===BX_I?b.setAttribute('aria-current','true'):b.removeAttribute('aria-current'));}
let BX_NEXT=null;const bxFree=()=>{BX_BUSY=false;if(BX_NEXT){const[n,d]=BX_NEXT;BX_NEXT=null;bxGo(n,d);}};
function bxGo(n,dir=1){const el=document.querySelector('.bx-deal');if(!el)return;if(BX_BUSY){BX_NEXT=[n,dir];return;}BX_NEXT=null;const list=bxSlides();if(list.length<2)return;n=((n%list.length)+list.length)%list.length;if(n===BX_I)return;BX_I=n;bxPaintDots();const t=document.createElement('div');t.innerHTML=bxSlideHTML(list[n],' bx-in');
const nu=t.firstElementChild,img=nu.querySelector('img');BX_BUSY=true;(img?.decode?img.decode():Promise.resolve()).catch(()=>{}).then(()=>{if(!el.isConnected){bxFree();return}const whole=true,kids=whole?[el]:[...el.children],swap=()=>{if(el.isConnected)el.replaceWith(nu);if(whole&&nu.animate)nu.animate([{opacity:0},{opacity:1}],{duration:420,easing:'cubic-bezier(0,0,.2,1)'});setTimeout(()=>{nu.classList.remove('bx-in');bxFree()},900);};if(!kids.length||!kids[0].animate||matchMedia('(prefers-reduced-motion:reduce)').matches){swap();return}const V=BX_ANIM();if(V!=='a'){bxAnimSwap(V,el,nu,kids,whole,()=>{if(el.isConnected)el.replaceWith(nu);nu.classList.remove('bx-in');bxFree();},dir);return}let left=kids.length;kids.forEach(k=>k.animate([{opacity:1},{opacity:0}],{duration:280,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'}).finished.then(()=>{if(--left===0)swap()},()=>{if(--left===0)swap()}));setTimeout(()=>{if(left>0){left=0;swap()}},600);});}
// Decode every slide's picture ahead, so a change starts at once instead of waiting ~0.5 s for the next image.
let BX_PRE=[];function bxPreload(){BX_PRE=bxSlides().map(x=>{const t=document.createElement('div');t.innerHTML=bxSlideHTML(x,'');const i=t.querySelector('img');if(i){i.loading='eager';i.decode?.().catch(()=>{});}return i;});}
function bxTick(){clearInterval(BX_TIMER);if(bxSlides().length<2)return;bxPreload();BX_TIMER=setInterval(()=>{const el=document.querySelector('.bx-deal');if(!el){clearInterval(BX_TIMER);return}if(document.hidden||(el.closest('.bx-stage')||el).matches(':hover,:focus-within'))return;bxGo(BX_I+1,1);},6000);}
function bxRotate(){bxTick();}
document.addEventListener('click',e=>{const g=e.target.closest('[data-bx-go],[data-bx-dot]');if(!g)return;e.preventDefault();if(g.dataset.bxDot!=null){const n=+g.dataset.bxDot;bxGo(n,n>BX_I?1:-1);}else{const d=+g.dataset.bxGo;bxGo(BX_I+d,d);}bxTick();});
let BX_SX=null;
document.addEventListener('touchstart',e=>{BX_SX=e.target.closest('.bx-stage')?[e.touches[0].clientX,e.touches[0].clientY]:null;},{passive:true});
document.addEventListener('touchend',e=>{if(!BX_SX)return;const t=e.changedTouches[0],dx=t.clientX-BX_SX[0],dy=t.clientY-BX_SX[1];BX_SX=null;if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.5){const d=dx<0?1:-1;bxGo(BX_I+d,d);bxTick();}},{passive:true});
function bxDealA(h,cls=''){const p=byId(h.id),config=initialConfig(p),rows=bxHeroOffers(h.id),lo=rows[0]?.price,sorted=rows.map(o=>o.price),mid=sorted.length?(sorted[Math.floor((sorted.length-1)/2)]+sorted[Math.ceil((sorted.length-1)/2)])/2:0;const saving=lo?Math.round(mid-lo):0;return `<a class="bx-deal${cls}" href="#/p/${esc(h.id)}" data-bx-deal="${esc(h.id)}">${(()=>{const d=(typeof DROPS!=='undefined'?DROPS:[]).find(x=>x.id===h.id);return d?`<span class="bx-save">−${Math.round(d.fall/(d.lo+d.fall)*100)}%</span><span class="bx-baseline"><s>${money(d.lo+d.fall)} ֏</s></span>`:''})()}${bxPhoto(h.photo,fullName(p),true)}<div class="bx-deal-copy"><h2>${esc(fullName(p))}</h2><p class="bx-config">${[config.storage!=null?gb(config.storage):'',config.ram!=null?gb(config.ram):'',config.esim===true?'eSIM':config.esim===false?'Nano-SIM':''].filter(Boolean).map(esc).join(' · ')}</p><p class="bx-price">${lo?money(lo)+' ֏':'—'}</p><p class="bx-deal-date">${esc(bxText('deal'))} · ${esc(updatedOn().slice(0,5))}</p><div class="bx-bars">${rows.slice(0,2).map((o,i)=>`<div><span>${esc(shopName(o.shop))}</span><i><b style="width:${Math.round(lo/o.price*100)}%"></b></i><strong>${money(o.price)}</strong></div>`).join('')}</div></div></a>`;}
// New Year look (owner approved v2, live 2 Dec 2026 - 10 Jan 2027; switches itself off): lights, snow, gift panel, deal tag
const NY_ON = (() => { const d = new Date().toISOString().slice(0, 10); return d >= '2026-12-02' && d <= '2027-01-10'; })();
function nyGifts(cls='bx-summary ny-gifts'){const T=({hy:['Գաղտնի Ձմեռ պապի նվերներ','մինչև','Ավելին →'],ru:['Подарки для Тайного Санты','до','Ещё →'],en:['Secret Santa gifts','up to','More →']})[st.lang]||[];
  // owner 3 Dec: budgets start at 10k (under 5k had 2 products) and each opens its own gifts page, not the home grid
  return `<section class="${cls}" aria-label="${esc(T[0])}"><h2>${GIFT_SVG}${esc(T[0])}</h2><div class="row">${NY_BUDGETS.map(v=>`<a href="#/gifts/${v}"><span class="ut">${esc(T[1])} </span>${money(v)} ֏</a>`).join('')}<a class="o" href="#/blog/new-year-2027-gifts-by-budget">${esc(T[2])}</a></div></section>`;}
const NY_BUDGETS=[10000,20000,50000];
const GIFT_SVG='<svg class="gift-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/></svg>';
// products from the New Year gift guides get a monochrome gift tag on their card (owner 2 Dec)
let NY_GIFT_IDS=null;const isGift=p=>{if(!NY_ON)return false;if(!NY_GIFT_IDS){NY_GIFT_IDS=new Set();try{for(const a of (typeof BLOG!=='undefined'?BLOG:[]))if(a.giftGuide)for(const s of (a.hy&&a.hy.body)||[])if(typeof s==='string'&&s.startsWith('!items:'))s.slice(7).split(',').forEach(x=>x&&NY_GIFT_IDS.add(x))}catch(e){}}return NY_GIFT_IDS.has(p.id)};
function nyStart(){if(!NY_ON)return;document.documentElement.classList.add('nyear');
  // owner 2 Dec: snow only on the home page
  const home=()=>document.documentElement.classList.toggle('ny-home',/^#?\/?(\?.*)?$/.test(location.hash));home();addEventListener('hashchange',home);
  const nav=document.querySelector('.topnav');if(nav&&!nav.querySelector('.ny-lights')){const W=Math.max(320,Math.round(nav.getBoundingClientRect().width||innerWidth)),cols=['#CFE3F0','#C24B62','#F5F3EF','#3fae7f'],n=Math.floor((W-20)/45)+1;let d='M0 4';for(let x=90;x<=W+90;x+=180)d+=` Q ${x} 22 ${x+90} 6`;const sv=(c,x)=>`<svg class="ny-lights${c}" viewBox="0 0 ${W} 24" preserveAspectRatio="xMinYMid slice" aria-hidden="true"${x}>`;let v=sv('','')+`<path d="${d}" stroke="#3a2a24" stroke-width="2" fill="none"/></svg>`;
    // one layer per twinkle phase, faded whole: Safari repainted the strip every frame when each circle faded on its own
    for(let k=0;k<5;k++){v+=sv(' tw',` style="animation-delay:${k*.6}s"`);for(let i=k;i<n;i+=5)v+=`<circle cx="${20+i*45}" cy="${(9+5*Math.sin(i*1.4)).toFixed(1)}" r="5" fill="${cols[i%4]}"/>`;v+='</svg>';}
    nav.insertAdjacentHTML('beforeend',v);}
  if(!document.querySelector('.ny-snow')){const sn=document.createElement('div');sn.className='ny-snow';sn.setAttribute('aria-hidden','true');let r=5,h='';const R=()=>(r=(r*16807)%2147483647)/2147483647;for(let i=0;i<70;i++){const z=(2+R()*4).toFixed(1);h+=`<i style="--y:${(R()*100).toFixed(1)};left:${(R()*100).toFixed(1)}%;width:${z}px;height:${z}px;animation-duration:${(14+R()*16).toFixed(1)}s;animation-delay:-${(R()*30).toFixed(1)}s"></i>`}sn.innerHTML=h;document.body.append(sn);}}
function bxMastHero(){const h=bxHero();const listed=DATA.filter(hasReal).length;return `<section class="bx-grid" aria-label="Better.am"><h1 class="vh">${esc(({hy:'Սարքերի գների համեմատություն Հայաստանում',ru:'Сравнение цен на технику в Армении',en:'Compare electronics prices in Armenia'})[st.lang]||'Better.am')}</h1>
<div class="bx-stage">${bxDealA(h)}${bxNavHTML()}</div>

${bxAdTop()}
<div class="bx-categories">${BX_DATA.categories.map(c=>{const cat=catOf(byId(c.product)||{category:c.id});const pool=DATA.filter(p=>catOf(p)===cat&&hasReal(p)),min=Math.min(...pool.map(p=>offersFor(p)[0]?.price).filter(v=>v>0));return `<a class="bx-category bx-${c.id}" href="#/c/${esc(cat)}"><h2>${esc(bxText(c.id))}</h2><p>${esc(bxText('from'))} <b>${Number.isFinite(min)?money(min)+' ֏':'—'}</b></p><span class="bx-art">${bxPhoto(c.photo,byId(c.product)?.name||bxText(c.id))}</span><span class="bx-count">${pool.length} ${esc(bxText('models'))}</span><span class="bx-type">${bxIcon(c.id)}</span></a>`;}).join('')}${`<a class="bx-category bx-all" href="#/catalog"><h2>${esc(({hy:'Բոլորը',ru:'Все',en:'All'})[st.lang]||'All')}</h2><span class="bx-art"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg></span></a>`}</div></section>`;}

function bxObserveHeader(){const h=document.querySelector('.topnav');if(!h)return;const update=()=>document.documentElement.style.setProperty('--bx-header-height',Math.ceil(h.getBoundingClientRect().height)+'px');new ResizeObserver(update).observe(h,{box:'border-box'});update();}
function bxPlaceSort(){const bar=document.querySelector('#fbar'),row=document.querySelector('#results'),sort=bar?.querySelector('[data-drop=sort]');if(sort&&row)row.append(sort);}
function bxObserveCatalogue(){const main=document.querySelector('#main');if(main)new MutationObserver(bxPlaceSort).observe(main,{childList:true});bxPlaceSort();}
function bxDecorateCatalogue(){for(const card of document.querySelectorAll('.ccard[data-ccat]'))if(!card.querySelector('.bx-category-icon'))card.insertAdjacentHTML('afterbegin',bxCategoryIcon(card.dataset.ccat));const heading=document.querySelector('#results h1,#results h2');heading?.querySelectorAll('.bx-category-icon').forEach(icon=>icon.remove());document.querySelectorAll('#nav a>.bx-category-icon').forEach(icon=>icon.remove());}
function bxWatchCatalogueIcons(){const main=document.querySelector('#main');if(main)new MutationObserver(bxDecorateCatalogue).observe(main,{childList:true});bxDecorateCatalogue();}

// Restore the earlier visible form presentation using the original full-catalogue filter definitions.
const BX_FILTER_WORDS={en:{category:'Category',all:'All categories',more:'More filters',find:'Find a brand',budget:'Up to'},ru:{category:'Категория',all:'Все категории',more:'Другие фильтры',find:'Найти бренд',budget:'До'},hy:{category:'Բաժին',all:'Բոլոր բաժինները',more:'Այլ զտիչներ',find:'Գտնել բրենդ',budget:'Մինչև'}};
const bxFilterWord=k=>(BX_FILTER_WORDS[st.lang]||BX_FILTER_WORDS.en)[k];
function bxPriceRange(low,high,minimum=PMIN,maximum=PMAX){const max=high===''?maximum:+high,min=low===''?Math.min(minimum,max):+low;return {min,max,valid:Number.isFinite(min)&&Number.isFinite(max)&&min>=0&&max>=min};}
function bxFilterSignature(){return JSON.stringify([st.lang,st.cat,st.pmin,st.pmax,...Object.keys(FILT).map(k=>FILT[k].arr?st[FILT[k].arr]:st[k])]);}
function bxFilterOptions(k){if(k==='ram'||k==='stor'){const vals=[...new Set(inView().flatMap(p=>FILT[k].all(p)).filter(v=>typeof v==='number'&&v>0))].sort((a,b)=>a-b);return [{value:'0',label:x('any')},...vals.map(v=>({value:String(v),label:FILT[k].fmt(v)}))];}const decode=s=>s.replace(/&(amp|lt|gt|quot|#39);/g,(_,k)=>({amp:'&',lt:'<',gt:'>',quot:'\"','#39':"'"}[k]));return [...(filterBodies.get(k)||'').matchAll(/<label class="opt"><input type="radio"[^>]*value="([^"]*)"[^>]*><span>([\s\S]*?)<\/span>/g)].map(m=>({value:decode(m[1]),label:decode(m[2])}));}
const BX_FILTER_OPEN=new Map();
function bxFilterSection(key,label,body,active=false){const open=BX_FILTER_OPEN.has(key)?BX_FILTER_OPEN.get(key):active;return `<details class="bx-filter-section" data-bx-section="${esc(key)}" ${open?'open':''}><summary><span>${esc(label)}</span>${active?'<span class="bx-filter-active" aria-hidden="true">●</span>':''}</summary><div class="bx-filter-content">${body}</div></details>`;}
function bxFilterGroup(k,pool){const body=bxFilterGroupBody(k,pool),f=FILT[k];if(!body||!f)return '';const active=f.arr?(st[f.arr]||[]).length>0:!!st[k];return bxFilterSection(k,f.label(),body,active);}
function bxFilterForm(barHTML){return bxFilterFormBody(barHTML);}
document.addEventListener('toggle',e=>{if(e.target.matches?.('.bx-filter-section,.bx-more-filters'))BX_FILTER_OPEN.set(e.target.dataset.bxSection,e.target.open);},true);
document.addEventListener('invalid',e=>{const section=e.target.closest?.('.bx-filter-section');if(section)section.open=true;},true);
function bxFilterGroupBody(k,pool){const f=FILT[k];if(!f)return'';const label=esc(f.label());if(f.kind==='set'){const vals=setVals(k,f,pool);if(vals.length<2)return'';return `<fieldset class="bx-fieldset" data-bx-set="${k}"><legend>${label}</legend>${k==='brand'?`<input class="bx-brand-find" type="search" placeholder="${esc(bxFilterWord('find'))}" aria-label="${esc(bxFilterWord('find'))}">`:''}<div class="bx-check-grid">${vals.map(v=>`<label><input type="checkbox" name="${k}" value="${esc(String(v))}" data-bx-field="${k}" ${(st[f.arr]||[]).includes(v)?'checked':''}><span>${esc(f.fmt?f.fmt(v):v)}</span></label>`).join('')}</div></fieldset>`;}
if(f.kind==='flag')return `<label class="bx-flag"><input type="checkbox" data-bx-field="${k}" ${st[k]?'checked':''}><span>${label}</span></label>`;
const options=bxFilterOptions(k);if(options.length<2)return'';return `<label class="bx-field">${label}<select name="${k}" data-bx-field="${k}">${options.map(o=>`<option value="${esc(o.value)}" ${String(st[k]||0)===o.value?'selected':''}>${esc(o.label)}</option>`).join('')}</select></label>`;}
// Option B (owner, 2026-11-06): the questions most people ask are answered without opening
// anything - brand and the section's first three specs as one-click chips - and the rest fold
// under one "More filters" line, so the whole sidebar fits the first screen.
const BX_TOP_SPECS=3;
function bxChipGroup(k,pool){const f=FILT[k];if(!f)return'';const label=esc(f.label());
  if(f.kind==='flag')return bxFilterGroup(k,pool);
  if(f.kind==='set'){const vals=setVals(k,f,pool);if(vals.length<2)return'';let n=v=>cnt({[f.arr]:[v]});if(k==='brand'){const by=new Map(),s0={...st,brands:[]};for(const p of DATA)if(matches(p,s0))by.set(p.brand,(by.get(p.brand)||0)+1);n=v=>by.get(v)||0;}
    const sorted=k==='brand'?[...vals].filter(v=>n(v)>0||(st[f.arr]||[]).includes(v)).sort((a,b)=>n(b)-n(a)):vals,top=sorted.slice(0,6),rest=sorted.slice(6); // owner review 28 Nov: no 'Apple 0' chips
    const on=v=>(st[f.arr]||[]).includes(v);
    const chip=v=>`<label class="bx-chip"><input type="checkbox" name="${k}" value="${esc(String(v))}" data-bx-field="${k}" ${on(v)?'checked':''}><span>${esc(f.fmt?f.fmt(v):v)}${k==='brand'?` <i class="num">${n(v)}</i>`:''}</span></label>`;
    return `<fieldset class="bx-fieldset bx-chipset" data-bx-set="${k}"><legend>${label}</legend><div class="bx-chips">${top.map(chip).join('')}${rest.length?`<details class="bx-chip-more" ${rest.some(on)?'open':''}><summary>+${rest.length}</summary><div class="bx-chips">${rest.map(chip).join('')}</div></details>`:''}</div></fieldset>`;}
  // the same sampled steps the toolbar offers (at most six), not every distinct RAM size
  const decode=t=>t.replace(/&(amp|lt|gt|quot|#39);/g,(_,c)=>({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'"}[c]));
  let options=[...(filterBodies.get(k)||'').matchAll(/<label class="opt"><input type="radio"[^>]*value="([^"]*)"[^>]*><span>([\s\S]*?)<\/span>/g)].map(m=>({value:decode(m[1]),label:decode(m[2])})).filter(o=>o.value!=='0');
  if(!options.length)options=bxFilterOptions(k).filter(o=>o.value!=='0');if(!options.length)return'';
  const cur=String(st[k]||0),plus=f.kind==='min'?'+':'';
  if(cur!=='0'&&!options.some(o=>o.value===cur))options.push(...bxFilterOptions(k).filter(o=>o.value===cur));
  const chip=(v,l)=>`<label class="bx-chip"><input type="radio" name="${k}" value="${esc(v)}" data-bx-field="${k}" ${cur===v?'checked':''}><span>${esc(l)}</span></label>`;
  return `<fieldset class="bx-fieldset bx-chipset"><legend>${label}</legend><div class="bx-chips">${chip('0',x('any'))}${options.map(o=>chip(o.value,o.label+plus)).join('')}</div></fieldset>`;}
function bxTopAndMore(keys,flags,pool){
  const top=[],rest=[];
  for(const k of keys){const html=top.length<BX_TOP_SPECS?bxChipGroup(k,pool):'';if(html)top.push(html);else{const g=bxFilterGroup(k,pool);if(g)rest.push(g);}}
  const shop=bxFilterGroup('shop',pool),flagHTML=flags.map(k=>bxFilterGroup(k,pool)).join('');
  const more=[shop,...rest].filter(Boolean),n=more.length+flags.filter(k=>bxFilterGroupBody(k,pool)).length;
  const active=/bx-filter-active/.test(more.join('')+flagHTML),open=BX_FILTER_OPEN.has('more')?BX_FILTER_OPEN.get('more'):active;
  return `${top.join('')}${n?`<details class="bx-more-filters" data-bx-section="more" ${open?'open':''}><summary>${esc(bxFilterWord('more'))} <span class="num">${n}</span></summary><div class="bx-spec-fields">${more.join('')}</div><div class="bx-flag-fields">${flagHTML}</div></details>`:''}`;}
function bxFilterFormBody(barHTML){const pool=inView(),bar=barHTML||filterBar(),keys=[...bar.matchAll(/<details[^>]*data-drop="([^"]+)"/g)].map(m=>m[1]).filter(k=>!['brand','price','shop','sort'].includes(k));const flags=[...bar.matchAll(/<button class="toggle[^"]*" data-f="([^"]+)"/g)].map(m=>m[1]);const cats=[...new Set(DATA.filter(hasReal).map(catOf))];return `<form class="bx-filter-form"><div class="bx-filter-head"><h2>${esc(x('filtersT'))}</h2><button type="submit" class="bx-filter-quick">${esc(x('applyF'))}</button><button type="button" class="bx-filter-close" data-fsclose="1" aria-label="${esc(x('closeL'))}">×</button></div><div class="bx-filter-fields">${st.cat?'':bxCategoryChoices(cats)}${bxChipGroup('brand',pool)}<fieldset class="bx-fieldset"><legend>${esc(t('filter.price'))} · ֏</legend><div class="bx-price-inputs"><label>${esc(t('common.from'))}<input name="min" type="number" inputmode="numeric" min="0" step="1" data-bx-min value="${st.pmin!==PMIN?st.pmin:''}" placeholder="${money(PMIN)} ֏"></label><label>${esc(t('common.to'))}<input name="max" type="number" inputmode="numeric" min="0" step="1" data-bx-max value="${st.pmax!==PMAX?st.pmax:''}" placeholder="${money(PMAX)} ֏"></label></div><p class="bx-filter-error" role="alert" hidden></p></fieldset>${bxTopAndMore(keys,flags,pool)}</div><div class="bx-filter-actions"><button type="button" data-rm="all">${esc(t('common.reset'))}</button><button type="submit" class="bx-apply">${esc(x('applyF'))}</button></div></form>`;}
function bxRestoreFilters(force=false){const bar=document.querySelector('#fbar');if(!bar)return;let panel=document.querySelector('.bx-filter-sidebar');const signature=bxFilterSignature();if(panel&&!force&&panel.dataset.signature===signature)return;if(!panel){panel=document.createElement('aside');panel.className='bx-filter-sidebar';panel.setAttribute('aria-label',x('filtersT'));bar.before(panel);}panel.dataset.signature=signature;panel.innerHTML=bxFilterForm();}
// On a phone the sidebar is a closed sheet (display:none) until "Filters" is tapped. Building it
// inside the route change was a third of going back to the catalogue on a phone, for a form
// nobody could see yet - so there it is built just after the new page has painted.
const bxSheetHidden=()=>matchMedia('(max-width:800px)').matches&&!document.documentElement.classList.contains('fs-open');
const bxLater=typeof requestIdleCallback==='function'?f=>requestIdleCallback(f,{timeout:500}):f=>setTimeout(f,50);
function bxStartFilters(){const main=document.querySelector('#main');if(main)new MutationObserver(()=>{if(bxSheetHidden())bxLater(()=>bxRestoreFilters());else bxRestoreFilters();}).observe(main,{childList:true});bxRestoreFilters();}
document.addEventListener('click',e=>{const budget=e.target.closest('[data-bx-budget]');if(budget){const form=budget.closest('form');form.querySelector('[data-bx-min]').value='';form.querySelector('[data-bx-max]').value=budget.dataset.bxBudget;form.querySelector('[data-bx-max]').setCustomValidity('');}if(e.target.closest('[data-fsheet]')){bxFilterInvoker=e.target.closest('[data-fsheet]');bxRestoreFilters(true);const panel=document.querySelector('.bx-filter-sidebar');panel?.setAttribute('role','dialog');panel?.setAttribute('aria-modal','true');panel?.querySelector('.bx-filter-close')?.focus();}if(e.target.closest('[data-fsclose]'))bxCloseFilterFocus();if(e.target.closest('[data-rm]'))queueMicrotask(()=>bxRestoreFilters(true));});
document.addEventListener('input',e=>{if(e.target.matches('[data-bx-min],[data-bx-max]'))e.target.closest('form').querySelector('[data-bx-max]').setCustomValidity('');if(!e.target.matches('.bx-brand-find'))return;const query=e.target.value.toLocaleLowerCase(st.lang);for(const label of e.target.closest('fieldset').querySelectorAll('.bx-check-grid label'))label.hidden=!label.textContent.toLocaleLowerCase(st.lang).includes(query);});
// Non-category filters remain drafts until Apply. Rendering a draft must not
// mutate the catalogue state, price bounds or the native toolbar's option cache.
function bxReadFilterForm(form) {
  const cat=form.querySelector('[data-bx-category]:checked')?.value??st.cat;
  const bounds=priceBounds(cat);
  const range=bxPriceRange(form.querySelector('[data-bx-min]').value,form.querySelector('[data-bx-max]').value,bounds.min,bounds.max);
  const next={...st,cat,pmin:range.min,pmax:range.max,bounds:[bounds.min,bounds.max],page:1};
  for(const [k,f]of Object.entries(FILT))next[f.arr||k]=f.arr?[]:D[k];
  for(const group of form.querySelectorAll('[data-bx-set]'))
    next[FILT[group.dataset.bxSet].arr]=[...group.querySelectorAll('input:checked')].map(el=>el.value);
  for(const el of form.querySelectorAll('.bx-chipset input[type=radio][data-bx-field]:checked'))next[el.dataset.bxField]=+el.value;
  for(const el of form.querySelectorAll('select[data-bx-field],.bx-flag input'))
    next[el.dataset.bxField]=el.type==='checkbox'?el.checked:+el.value;
  return {next,valid:range.valid};
}
function bxFilterDraftHTML(next) {
  const applied=st,min=PMIN,max=PMAX,bodies=new Map(filterBodies);
  try {
    st={...next};const bounds=priceBounds(st.cat);PMIN=bounds.min;PMAX=bounds.max;
    pruneFilters();
    return bxFilterForm();
  }finally{
    st=applied;PMIN=min;PMAX=max;filterBodies.clear();
    for(const [key,value]of bodies)filterBodies.set(key,value);
  }
}
// Categories navigate immediately; other form inputs remain drafts until Apply.
document.addEventListener('change',e=>{
  if(!e.target.matches('[data-bx-category]'))return;
  const cat=e.target.value;
  closeSheet();bxCloseFilterFocus();
  location.hash=cat?'#/c/'+encodeURIComponent(cat):'#/';
});
document.addEventListener('submit',e=>{
  if(!e.target.matches('.bx-filter-form'))return;
  e.preventDefault();
  const form=e.target,hi=form.querySelector('[data-bx-max]');
  const {next,valid}=bxReadFilterForm(form);
  if(!valid){
    hi.setCustomValidity(st.lang==='ru'?'Максимум должен быть не меньше минимума':st.lang==='hy'?'Առավելագույն գինը չի կարող նվազագույնից փոքր լինել':'Maximum must be at least the minimum');
    hi.reportValidity();return;
  }
  hi.setCustomValidity('');const changed=next.cat!==st.cat;
  Object.assign(st,next);setBounds();pruneFilters();
  if(!sortKeys().includes(st.sort))st.sort='popular';
  closeSheet();bxCloseFilterFocus();save();
  if(changed)location.hash=st.cat?'#/c/'+st.cat:'#/';
  else{refresh();bxRestoreFilters(true);}
});

let bxFilterInvoker=null;function bxCloseFilterFocus(){const mobile=document.querySelector('.bx-mobile-nav');if(mobile)mobile.inert=false;const panel=document.querySelector('.bx-filter-sidebar');panel?.removeAttribute('role');panel?.removeAttribute('aria-modal');if(bxFilterInvoker?.isConnected)bxFilterInvoker.focus();bxFilterInvoker=null;}
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!document.documentElement.classList.contains('fs-open'))bxCloseFilterFocus();return;}if(e.key!=='Tab'||!document.documentElement.classList.contains('fs-open'))return;const panel=document.querySelector('.bx-filter-sidebar');if(!panel)return;const els=[...panel.querySelectorAll('button,input,select,a[href]')].filter(el=>!el.disabled&&el.getClientRects().length);const first=els[0],last=els.at(-1);if((e.shiftKey&&document.activeElement===first)||(!e.shiftKey&&document.activeElement===last)||!panel.contains(document.activeElement)){e.preventDefault();(e.shiftKey?last:first)?.focus();}});
function bxCategoryIcon(category=''){const grid='M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z';return `<svg class="bx-category-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${esc(CAT_ICON[category]||grid)}"/></svg>`;}
function bxCategoryChoices(cats){const pool=DATA.filter(hasReal),count=c=>c?pool.filter(p=>catOf(p)===c).length:pool.length;const primary=['phone','laptop','tv','headphones','kitchen','vacuum','watch'].filter(c=>cats.includes(c));const others=cats.filter(c=>!primary.includes(c)).sort((a,b)=>count(b)-count(a));const row=c=>`<label class="bx-category-choice"><input type="radio" name="category" value="${esc(c)}" data-bx-category ${st.cat===c?'checked':''}><span class="bx-category-symbol">${bxCategoryIcon(c)}</span><span class="bx-category-label">${esc(c?catName(c):bxFilterWord('all'))}</span><span class="bx-category-count num">${count(c)}</span></label>`;const more=({en:'More categories',ru:'Ещё категории',hy:'Այլ բաժիններ'})[st.lang];return `<fieldset class="bx-category-fieldset"><legend>${esc(bxFilterWord('category'))}</legend><div class="bx-category-choices">${['',...primary].map(row).join('')}</div><details class="bx-more-categories" ${others.includes(st.cat)?'open':''}><summary>${esc(more)} <span>${others.length}</span></summary><div class="bx-category-choices">${others.map(row).join('')}</div></details></fieldset>`;}

// Approved mobile C: compact offer, swipeable category photos, sticky search, bottom navigation.
let bxMobilePendingCategory=false;
function bxMobileIcon(kind){const paths={home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',category:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',compare:'<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>'};return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[kind]}</svg>`;}
function bxMobileLabels(){return({en:{home:'Home',category:'Category',compare:'Compare',nav:'Main navigation'},ru:{home:'Главная',category:'Категории',compare:'Сравнить',nav:'Основная навигация'},hy:{home:'Գլխավոր',category:'Բաժիններ',compare:'Համեմատել',nav:'Հիմնական նավարկում'}})[st.lang]||{home:'Home',category:'Category',compare:'Compare',nav:'Main navigation'};}
function bxMobileCategory(){const trigger=document.querySelector('[data-fsheet]');if(!trigger){bxMobilePendingCategory=true;location.hash='#/';return;}bxMobilePendingCategory=false;trigger.click();bxFilterInvoker=document.querySelector('[data-bx-mobile-category]');}
function bxSyncMobileNav(){let nav=document.querySelector('.bx-mobile-nav');if(!nav){nav=document.createElement('nav');nav.className='bx-mobile-nav';document.body.append(nav);}const w=bxMobileLabels(),route=location.hash.replace(/^#/,'')||'/',key=JSON.stringify([st.lang,route,st.cmp.length]);if(nav.dataset.signature!==key){nav.dataset.signature=key;nav.setAttribute('aria-label',w.nav);nav.innerHTML=`<a href="#/" data-bx-mobile-home ${route==='/'?'aria-current="page"':''}>${bxMobileIcon('home')}<span>${esc(w.home)}</span></a><a href="#/catalog" data-bx-mobile-catalog ${/^\/(c\/|catalog|construct)/.test(route)?'aria-current="page"':''}>${bxMobileIcon('category')}<span>${esc(t('nav.catalog'))}</span></a><a href="#/compare" ${route==='/compare'?'aria-current="page"':''}>${bxMobileIcon('compare')}<span>${esc(w.compare)}</span><b ${st.cmp.length?'':'hidden'}>${st.cmp.length}</b></a>`;}const opened=document.documentElement.classList.contains('fs-open');nav.inert=opened;nav.querySelector('[data-bx-mobile-category]')?.setAttribute('aria-expanded',String(opened));if(bxMobilePendingCategory&&document.querySelector('#fbar'))bxMobileCategory();}
function bxStartMobileC(){const main=document.querySelector('#main'),selection=document.querySelector('#compareSelection');if(main)new MutationObserver(bxSyncMobileNav).observe(main,{childList:true});if(selection)new MutationObserver(bxSyncMobileNav).observe(selection,{childList:true,subtree:true});new MutationObserver(bxSyncMobileNav).observe(document.documentElement,{attributes:true,attributeFilter:['class']});bxSyncMobileNav();}
document.addEventListener('click',e=>{if(e.target.closest('[data-bx-mobile-home]')){e.preventDefault();document.querySelector('.logo')?.click();}if(e.target.closest('[data-bx-mobile-category]'))bxMobileCategory();});

// the v2 phone page's "all specs" button scrolls to the full table (a #specs link would leave the hash route)
document.addEventListener('click',e=>{if(e.target.closest('[data-p2-specs]'))document.getElementById('specs')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});});
document.addEventListener('click',e=>{const q=e.target.closest('[data-bx-search]');if(q){st.q=q.dataset.bxSearch;save();if(location.hash==='#/search')render();else location.hash='/search';}});

// Phone header (owner 23 Nov): language dropdown and the search button. Both pop in and fade back
// out the same way (outro), instead of vanishing.
let langsOut = null, srchOut = null;
function closeLangs(langs) {
  if (!langs?.classList.contains('open') || langsOut) return;
  langs.querySelector('.lang-btn')?.setAttribute('aria-expanded', 'false');
  langsOut = outro(langs.querySelector('.lang-list'), [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-4px) scale(.985)' }], 120,
    () => { langsOut = null; langs.classList.remove('open'); });
}
function closeSrch() {
  const b = document.body;
  if (!b.classList.contains('srch-open') || srchOut) return;
  srchOut = outro(document.querySelector('.topnav .srch'), [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-6px)' }], 140,
    () => { srchOut = null; b.classList.remove('srch-open'); });
}
document.addEventListener('click', e => {
  const langs = document.getElementById('langs');
  if (e.target.closest('.lang-btn')) {
    if (langsOut) { langsOut.cancel(); langsOut = null; }
    else if (langs.classList.contains('open')) { closeLangs(langs); return; }
    langs.classList.add('open');
    e.target.closest('.lang-btn').setAttribute('aria-expanded', 'true');
    return;
  }
  if (langs && langs.classList.contains('open') && (!e.target.closest('#langs') || e.target.closest('[data-lang]'))) closeLangs(langs);
  if (e.target.closest('#msrchBtn')) {
    // the icon toggles: a second tap closes the bar again (owner 23 Nov)
    if (srchOut) { srchOut.cancel(); srchOut = null; }
    else if (document.body.classList.contains('srch-open')) { closeSrch(); document.getElementById('q')?.blur(); return; }
    document.body.classList.add('srch-open');
    window.scrollTo(0, 0);
    const q = document.getElementById('q'); if (q) setTimeout(() => q.focus(), 30);
  }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const langs = document.getElementById('langs');
  if (langs?.classList.contains('open')) { closeLangs(langs); langs.querySelector('.lang-btn')?.focus(); }
});
window.addEventListener('hashchange', () => { document.body.classList.remove('mbar-up', 'hdr-hide'); if (location.hash !== '#/search') closeSrch(); });
// Filters/Sort bar on phones: hide while scrolling down, show again on any scroll up (owner 23 Nov).
{ let lastY = window.scrollY;
  window.addEventListener('scroll', () => {
    const y = window.scrollY, b = document.body;
    b.classList.toggle('scrolled', b.classList.contains('scrolled') ? y > 8 : y > 90); // hysteresis: the header shrinking moved the page under the 40px line and it flickered (owner 29 Nov) // phone header slims down once the page scrolls (owner 23 Nov)
    if (!matchMedia('(max-width:800px)').matches) { b.classList.remove('mbar-up', 'hdr-hide'); lastY = y; return; }
    // the opened search bar folds away on scroll down unless someone is typing in it
    if (y > lastY + 6 && b.classList.contains('srch-open') && location.hash !== '#/search' && document.activeElement?.id !== 'q') closeSrch();
    // Filters/Sort no longer float (owner, 2026-12-03): only the header comes back on a scroll up and goes on a scroll down
    if (y > lastY + 6 && y > 120 && !b.classList.contains('srch-open')) b.classList.add('hdr-hide'); else if (y < lastY - 24 || y <= 120) b.classList.remove('hdr-hide'); // 24: ignore the 16 px jump when the header slims
    if (y > lastY + 6 || y < lastY - 24) lastY = y;
  }, { passive: true }); }
render();
nyStart();bxObserveHeader();bxObserveCatalogue();bxWatchCatalogueIcons();bxStartFilters();bxStartMobileC();
// Safari (every iPhone browser) starts a lazy photo only as it reaches the screen, so on mobile data
// the cards scrolled in empty and filled a second or two later (owner 5 Dec: "why not load sometimes").
// Chromium already looks ~2 screens ahead; do the same everywhere by switching a photo to eager there.
if (typeof IntersectionObserver === 'function' && typeof MutationObserver === 'function') {
  const ahead = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { ahead.unobserve(e.target); e.target.loading = 'eager'; } }, { rootMargin: '1600px 0px' });
  const watch = n => { if (n.matches('img[loading="lazy"]')) ahead.observe(n); else for (const i of n.querySelectorAll('img[loading="lazy"]')) ahead.observe(i); };
  watch(document.body);
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) watch(n); }).observe(document.body, { childList: true, subtree: true });
}
