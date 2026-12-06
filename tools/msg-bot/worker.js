// Better.am Messenger + Instagram reply bot (Cloudflare Worker, free plan, Workers AI).
//
// Answers the way the owner answers in the Business Suite inbox (learned from the real chats, 6 Dec):
//  - a model question ("inch arje iphone 17 pro spitak 256", "ինչ արժե Galaxy S26 Ultra") gets
//    «Բարև Ձեզ, առկա տարբերակները կարող եք ստուգել մեր կայքում՝» + that exact model's link, with the
//    colour / memory / eSIM the customer named already chosen on the page;
//  - address, phone, loan (ապառիկ), warranty, where-to-buy, stock and "is it official" questions get
//    the owner's own "we are a price-comparison site, not a shop" answers;
//  - always in the customer's language and script: Armenian, Armenian in Latin letters, Russian, English;
//  - a follow-up ("spitak guyn 256 gb", "where do I buy it?") refers to the model of the last reply;
//  - up to 3 models in one question get one link each.
// Anything else - a model we can't pin down exactly, an ad reply, an offer, a complaint - gets NO
// reply and stays in the inbox for the owner. It never guesses, never names a shop, never quotes a price.
// After the owner writes to someone by hand, the bot stays out of that chat for 12 hours.
//
// Secrets (PAGE_TOKEN, APP_SECRET, ids) live in the KV namespace BOT under "cfg", written once through
// POST /setup (header x-setup = the SETUP_KEY Worker secret), never in git.
// Models on sale come from https://better.am/data/bot/<brand>.json, written by build.mjs.

const SITE = 'https://better.am/';
const GRAPH = 'https://graph.facebook.com/v23.0';
const AI_MODEL = '@cf/google/gemma-4-26b-a4b-it';
const HUMAN_PAUSE = 12 * 3600;            // the owner answered this person: stay out for 12 h
const LAST_TTL = 24 * 3600;               // a follow-up within a day refers to the last model sent
const SUB_BRANDS = { redmi: 'xiaomi', poco: 'xiaomi', mi: 'xiaomi', galaxy: 'samsung', iphone: 'apple', ipad: 'apple', macbook: 'apple', airpods: 'apple', pixel: 'google', playstation: 'sony', ps5: 'sony', xbox: 'microsoft', surface: 'microsoft' };
const TIER = new Set(['pro', 'max', 'ultra', 'plus', 'mini', 'lite', 'fe', 'air', 'edge', 'fold', 'flip', 'se', 'neo', 'note', 'prime', 'slim', 'turbo', 'active', 'classic', 'digital']);

// The owner's own sentences (inbox, Nov-Dec 2026), one per language/script.
export const T = {
  hy: {
    hi: 'Բարև Ձեզ',
    link: 'Բարև Ձեզ, առկա տարբերակները կարող եք ստուգել մեր կայքում՝',
    links: 'Բարև Ձեզ, առկա տարբերակները կարող եք ստուգել մեր կայքում՝',
    shop: 'Better.am-ը միայն կայք է, մենք խանութ չունենք։ Մենք համեմատում ենք խանութների գները, իսկ գնումը կատարվում է հենց խանութի միջոցով։',
    buy: 'Ընտրեք ձեր նախընտրած խանութը․ հղման էջի ներքևում կտեսնեք բոլոր տարբերակները։',
    loan: 'Մենք ապառիկ չենք տրամադրում, միայն ամենամատչելի գները։ Ապառիկի տարբերակները կտեսնեք ձեր ընտրած մոդելի էջում։',
    warranty: 'Երաշխիքը կախված է այն խանութից, որտեղից գնում եք։',
    stock: 'Ինֆորմացիան ավտոմատ թարմացվում է հենց խանութների կայքերից․ եթե մեզ մոտ տեսնում եք, ապա առկա է նաև իրենց մոտ։',
    official: 'Այո, բոլորը պաշտոնական խանութներում են վաճառվում։',
    none: 'Բարև Ձեզ, այս մոդելը այս պահին մեր կայքում չկա։',
    cheap: 'Բարև Ձեզ, մեր կայքում ամենամատչելի տարբերակը՝',
    newonly: 'Մենք չենք վաճառում, բայց մեր կայքում բոլոր սարքերը նոր են։',
    noneOf: 'այս պահին մեր կայքում չկա',
    units: ['ԳԲ', 'ՏԲ'],
  },
  'hy-latn': {
    hi: 'Barev Dzez',
    link: 'Barev Dzez, arka tarberaknery karox eq stugel mer kayqum:',
    links: 'Barev Dzez, arka tarberaknery karox eq stugel mer kayqum:',
    shop: 'Better.am-y miayn kayq e, menq xanut chunenq. Menq hamematum enq xanutneri gnery, isk gnumy katarvum e hents xanuti mijocov.',
    buy: 'Yntreq dzer nakhyntrac xanuty, hxman eji nerqevum kteseq bolor tarberaknery.',
    loan: 'Menq aparik chenq tramadrum, miayn amenamatcheli gnery. Apariki tarberaknery kteseq dzer yntrac modeli ejum.',
    warranty: 'Erashxiqy kaxvac e ayn xanutic, ortexic gnum eq.',
    stock: 'Informaciayi avtomat tarmacvum e hents xanutneri kayqeric, ete mez mot tesnum eq, apa arka e naev irenc mot.',
    official: 'Ayo, bolory pashtonakan xanutnerum en vacharvum.',
    none: 'Barev Dzez, ays modely ays pahin mer kayqum chka.',
    cheap: 'Barev Dzez, mer kayqum amenamatcheli tarberaky:',
    newonly: 'Menq chenq vacharum, bayc mer kayqum bolor sarqery nor en.',
    noneOf: 'ays pahin mer kayqum chka',
    units: ['GB', 'TB'],
  },
  ru: {
    hi: 'Здравствуйте',
    link: 'Здравствуйте, все варианты можно посмотреть на нашем сайте:',
    links: 'Здравствуйте, все варианты можно посмотреть на нашем сайте:',
    shop: 'Better.am — это сайт, а не магазин. Мы сравниваем цены магазинов, а покупка оформляется в самом магазине.',
    buy: 'Выберите удобный магазин: все варианты — внизу страницы по ссылке.',
    loan: 'Мы не оформляем рассрочку, только показываем самые доступные цены. Варианты рассрочки — на странице выбранной модели.',
    warranty: 'Гарантия зависит от магазина, в котором вы покупаете.',
    stock: 'Информация обновляется автоматически с сайтов магазинов: если товар есть у нас, он есть и у них.',
    official: 'Да, всё продаётся в официальных магазинах.',
    none: 'Здравствуйте, этой модели сейчас нет на нашем сайте.',
    cheap: 'Здравствуйте, самый доступный вариант на нашем сайте:',
    newonly: 'Мы не продаём, но на нашем сайте все устройства новые.',
    noneOf: 'сейчас нет на нашем сайте',
    units: ['ГБ', 'ТБ'],
  },
  en: {
    hi: 'Hello',
    link: 'Hello, you can check all the options on our site:',
    links: 'Hello, you can check all the options on our site:',
    shop: 'Better.am is a website, not a shop. We compare shop prices; you buy directly from the shop.',
    buy: 'Pick the shop you prefer: all the options are at the bottom of the linked page.',
    loan: "We don't offer loans or installments, only the most affordable prices. The installment options are on the model's page.",
    warranty: 'The warranty depends on the shop you buy from.',
    stock: 'Prices update automatically from the shops’ own sites: if you see it on Better.am, they have it too.',
    official: 'Yes, everything is sold in official shops.',
    none: "Hello, this model isn't on our site right now.",
    cheap: 'Hello, the most affordable option on our site:',
    newonly: "We don't sell, but every device on our website is new.",
    noneOf: "isn't on our site right now",
    units: ['GB', 'TB'],
  },
};
// no 'stock' line: the owner removed it (12-06)
const TOPICS = ['shop', 'buy', 'loan', 'warranty', 'official', 'newonly'];

const READ_PROMPT = `You read one message a customer sent to Better.am. Better.am is an Armenian WEBSITE that compares electronics prices across shops; it is not a shop itself. Reply with JSON only:
{"lang":"hy"|"hy-latn"|"ru"|"en","items":[{"brand":string,"model":string,"storage_gb":number|null,"ram_gb":number|null,"color":string|null,"esim":true|false|null}],"refine":{"storage_gb":number|null,"ram_gb":number|null,"color":string|null,"esim":true|false|null}|null,"cheapest":{"brand":string|null,"series":string|null,"category":string|null}|null,"topics":[...],"other":true|false}
lang: "hy" = Armenian script; "hy-latn" = Armenian written in Latin letters (barev, inch arje, kaseq, knsheq, spitak, sev, guyn, chunenq, mersi, xndrum em...); "ru" = Russian; "en" = English.
items: each specific device model the customer asks about (price, availability, link), at most 5. A name you do not know is still a model: new devices come out all the time ("MacBook Neo", "iPhone 17e"), so put it in items as written. brand = manufacturer in Latin letters. model = the official model name without the brand, in Latin letters, exactly as specific as the customer was: never add Pro/Max/Ultra/Plus or a generation the customer did not write. "m3/m4/m5 air" = three items (MacBook Air M3, MacBook Air M4, MacBook Air M5). 8/256 means ram_gb 8, storage_gb 256; 1TB = 1024. color: the colour in English (spitak/սպիտակ = white, sev/սև = black, kapuyt = blue). esim true only if the customer asks for eSIM; false only if they want a physical / nano SIM or say \"not eSIM\" (\"esim chi\", \"sim-ov\", \"не eSIM\"); else null.
cheapest: when the customer asks for the cheapest / most affordable device of a kind without naming one model (\"amenaejan iphone@\", \"ամենամատչելի սմարթֆոնը\", \"самый дешевый ноутбук\"): brand if named, series = the product family if named (\"iPhone\", \"Galaxy A\", \"MacBook\"), category = one of phone, laptop, tablet, watch, headphones, speaker, tv, console, monitor, camera, vacuum; else null. Then items is [].
refine: when the message names NO model but only a colour, memory or eSIM (a follow-up like "spitak guyn 256 gb"), put those here; else null.
topics, any of: "shop" (asks for an address, a phone number, a visit, delivery, how to order, whether we sell, or whether we are an official dealer, representative or partner of a brand), "buy" (ONLY when the customer asks WHERE or from WHICH shop to buy, or for "the buying options", e.g. "vortex gnem", "որտեղի՞ց գնեմ", "где купить": these are never "other"; a plain price question like "inch arje", "ինչ արժե", "сколько стоит" is NOT "buy"), "loan" (loan, credit, installments, ապառիկ, aparik, rassrochka), "warranty", "stock" (is it in stock / available now), "official" (whether the DEVICE is new, original or official; never a question about who we are).
other: true when the message is not about buying electronics from us at all (an advertisement, a cooperation or partnership offer, spam, a complaint, a reply to an ad, small talk only).
A greeting alone ("barev dzez", "Բարև") gives items [], topics [], other false.`;

const PICK_PROMPT = `A customer asked about one device. From the numbered catalogue list, return JSON only: {"pick": <number or null>}.
Pick a number only if that line is EXACTLY the model the customer means: same series, same generation number, same variant words (Pro, Max, Ultra, Plus, Lite, FE, Mini...). Storage and colour do not matter. If two lines fit equally, or none fits exactly, answer {"pick": null}. Never pick the closest one.`;

export const norm = s => String(s || '').toLowerCase().replace(/\+/g, ' plus ').replace(/(\d)\s*(gb|tb|гб|тб|գբ|տբ)\b/g, '$1$2').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const toks = s => norm(s).split(' ').filter(Boolean);
// model numbers: digit runs outside sizes and memory (S26 -> 26, A57 -> 57, "17" -> 17; 43mm, 256gb skipped)
const nums = s => new Set(toks(s).filter(t => /\d/.test(t) && !/^(\d+(mm|gb|tb|гб|тб|գբ|տբ|w|mah|hz|inch|in)|[345]g)$/.test(t)).flatMap(t => t.match(/\d+/g)));
const tiers = s => new Set(toks(s).filter(t => TIER.has(t)));
// variant words in the raw message, also with an Armenian/Russian ending ("maxn", "proyi", "pro-n", "ультра")
const RU_TIER = { про: 'pro', макс: 'max', ультра: 'ultra', плюс: 'plus', мини: 'mini', лайт: 'lite', эйр: 'air' };
export const textTiers = text => new Set(String(text).toLowerCase().replace(/\+/g, ' plus ').split(/[^\p{L}\p{N}]+/u).flatMap(w => {
  w = w.replace(/^[\d]+(?=\p{L})/u, '');            // "17pro" -> "pro"
  for (const t of [...TIER, ...Object.keys(RU_TIER)]) if (w === t || (w.startsWith(t) && w.length - t.length <= 3 && /^(n|y|i|ov|in|ը|ն|ի|ով|а|е|у|ом)$/u.test(w.slice(t.length)))) return [RU_TIER[t] || t];
  return [];
}).filter(t => !['air', 'note', 'edge', 'active', 'classic', 'neo', 'prime', 'slim', 'turbo'].includes(t)));
const same = (a, b) => a.size === b.size && [...a].every(x => b.has(x));

// The model the customer wrote and the catalogue name must agree on every model number and every
// variant word. This is the guard that keeps a wrong AI pick from ever being sent.
// Every word of the catalogue name must be in what the customer wrote too ("iPhone" alone never
// becomes "iPhone Duo"), except series filler a customer leaves out ("S26 Ultra" = "Galaxy S26 Ultra").
// + generation and category filler a catalogue name carries ("Watch SE Gen.3", "V12 Detect Slim Cordless Vacuum Cleaner")
const OPTIONAL = new Set(['galaxy', '5g', '4g', 'lte', 'wifi', 'wi', 'fi', 'cellular', 'gps', 'gen', 'generation', 'cordless', 'vacuum', 'cleaner', 'wireless', 'bluetooth', 'headphones', 'earbuds', 'speaker', 'portable', 'smartphone', 'fridge', 'refrigerator', 'edition']);
// A screen size in a laptop/tablet/monitor name ("MacBook Air 13 M3") may be left out by the customer
// ("air m3"); when the same model comes in 13 and 15 inch, both agree and the pick below must choose.
const SIZED = new Set(['laptop', 'tablet', 'monitor', 'graphicstablet']);
export function agrees(query, name, cat) {
  const q = new Set(toks(query));
  const size = t => SIZED.has(cat) && /^(1[0-7]|2[0-9]|3[0-4])$/.test(t);
  // a size the customer wrote counts only when the catalogue name carries a size ("MacBook Pro M5" has none)
  const nameSized = [...nums(name)].some(size);
  const qn = new Set([...nums(query)].filter(t => nameSized || !size(t)));
  const loose = t => size(t) && !qn.has(t);
  const nn = new Set([...nums(name)].filter(t => !loose(t)));
  // variant words counted, not just present: "MacBook Pro M5" has one "pro", "MacBook Pro M5 Pro" two
  const tierList = s => toks(s).filter(t => TIER.has(t)).sort().join(' ');
  return toks(name).every(t => OPTIONAL.has(t) || q.has(t) || loose(t)) && same(qn, nn) && tierList(query) === tierList(name);
}

export function candidates(list, query) {
  const q = new Set(toks(query));
  return list.map(row => {
    const words = new Set(toks([row[1], ...row[2]].join(' ')));
    let hit = 0; for (const t of q) if (words.has(t)) hit++;
    return [hit, row];
  }).filter(([h]) => h > 0).sort((a, b) => b[0] - a[0]).slice(0, 40).map(([, r]) => r);
}

// Script is read from the letters, not trusted to the model: only Latin text can be English or Latin Armenian.
export function scriptLang(text, aiLang) {
  if (/[Ա-֏]/.test(text)) return 'hy';
  if (/[Ѐ-ӿ]/.test(text)) return 'ru';
  // Russian in Latin letters ("skolko stoit") is Russian
  if (/\b(skolko|stoit|privet|zdravstvuyte|zdravstvujte|spasibo|kupit|tsena|cena|est li|mozhno)\b/i.test(text)) return 'ru';
  if (/\b(barev|barew|dzez|dzer|inch|inchqan|arje|arji|arjeq|kaseq|knsheq|kgreq|ka|chka|kan|chunenq|mersi|merci|xndrum|khndrum|shat|qani|nor|e|en|spitak|sev|kapuyt|ktaq|kayqi|gin|gnel|unenq|uneq|dyuym|hat)\b|guyn\b/i.test(text)) return 'hy-latn';
  // only a real English sentence gets English; a bare model name ("pixel 10 pro xl") from an Armenian page reads as Latin Armenian
  if (/\b(how|much|price|what|do|does|you|have|is|are|the|hello|hi|please|can|where|cost|available|thanks|thank|need|want|buy|any)\b/i.test(text)) return 'en';
  return 'hy-latn';
}

const colourSlug = c => String(c).toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
// a colour only when exactly one of the model's colours carries the customer's word ("black" -> "Black";
// "white" never becomes "Silver"); otherwise the page opens on its default colour
// owner 12-06: a colour the model doesn't come in is matched by logic: black -> the darkest one
// ("Deep Blue" on a phone with no black), white -> the lightest, other colours -> their family
const SHADE = [[/black|onyx|obsidian|jet|phantom|carbon|midnight/, 0], [/graphite|charcoal|space|dark|deep|navy|slate|gunmetal|shadow/, 2],
  [/white|ivory|snow|pearl/, 10], [/silver|starlight|cream|beige|natural|light|cloud|mist/, 9], [/pink|gold|sky|mint|lavender|yellow|sand|desert/, 7]];
const shade = c => { for (const [re, v] of SHADE) if (re.test(norm(c))) return v; return 5; };
const FAMILY = { blue: /blue|navy|ultramarine|teal|cobalt|denim|ocean|sky/, green: /green|mint|sage|olive|jade|emerald|teal/, pink: /pink|rose|blush/,
  purple: /purple|violet|lavender|lilac|plum|orchid/, gold: /gold|champagne|desert|sand|amber/, red: /red|crimson|burgundy|coral/,
  orange: /orange|copper|coral|amber/, yellow: /yellow|lemon/, gray: /gray|grey|graphite|titanium|slate|space|shadow/ };
export function colourOf(row, want) {
  if (!want) return null;
  const cs = row[6] || [], w = norm(want), hits = cs.filter(c => norm(c) === w || toks(c).includes(w));
  if (hits.length === 1) return colourSlug(hits[0]);
  if (hits.length > 1 || !cs.length) return null;
  const ws = shade(want), by = [...cs].sort((a, b) => shade(a) - shade(b));
  if (ws <= 1) return shade(by[0]) <= 3 ? colourSlug(by[0]) : null;                       // black -> darkest
  if (ws === 10) return shade(by.at(-1)) >= 8 ? colourSlug(by.at(-1)) : null;            // white -> lightest
  const fam = Object.entries(FAMILY).find(([k]) => w.includes(k))?.[1] || Object.values(FAMILY).find(re => re.test(w));
  const kin = fam ? cs.filter(c => fam.test(norm(c))) : [];
  return kin.length ? colourSlug(kin[0]) : null;
}

// the exact link: /p/<id>/ in the customer's site language, with the choices they named
export function linkFor(row, want, lang) {
  const [id, , , storages, rams] = row, q = new URLSearchParams();
  const colour = colourOf(row, want.color);
  if (colour) q.set('color', colour);
  if (want.storage_gb && storages.includes(want.storage_gb)) {
    if (want.ram_gb && rams.includes(want.ram_gb)) q.set('ram', want.ram_gb);
    q.set('storage', want.storage_gb);
  }
  if (want.esim != null && row[7]) q.set('esim', want.esim ? '1' : '0');   // nano-SIM opens on the cheapest SIM offer
  const pre = lang === 'ru' ? 'ru/' : lang === 'en' ? 'en/' : '';
  return `${SITE}${pre}p/${id}/${q.size ? '?' + q : ''}`;
}

async function ai(env, system, user) {
  const r = await env.AI.run(AI_MODEL, { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: 400, temperature: 0, chat_template_kwargs: { enable_thinking: false }, reasoning_effort: 'none' });
  const c = r.response ?? r.choices?.[0]?.message?.content ?? '';
  const m = String(typeof c === 'string' ? c : JSON.stringify(c)).match(/\{[\s\S]*\}/);
  return m ? JSON.parse(m[0]) : null;
}

const getJSON = async url => { const r = await fetch(url, { cf: { cacheTtl: 3600, cacheEverything: true } }); return r.ok ? r.json() : null; };

// one asked-for model -> its catalogue row, or null when it can't be pinned down exactly
async function resolve(env, item, deps, index) {
  if (!item?.brand || !item?.model) return null;
  let slug = norm(item.brand).replace(/ /g, '-'), model = item.model;
  if (!index[slug] && SUB_BRANDS[slug]) { model = `${item.brand} ${model}`; slug = SUB_BRANDS[slug]; }
  // owner 12-06: a model we don't list gets "we don't have it"; a name that fits several of ours stays silent
  if (!index[slug]) return { missing: true };
  const list = deps.list ? deps.list(slug) : await getJSON(`${SITE}data/bot/${slug}.json`);
  // aliases often start with the brand ("Samsung Galaxy Watch 8 Classic"), so the brand may be in front of the model too
  const cands = candidates(list || [], model).filter(r => [r[1], ...r[2]].some(x => [model, `${index[slug]} ${model}`].some(m => agrees(m, x, r[5]))));
  if (!cands.length) {
    // "we don't have it" only when no catalogue name even contains the words written ("V15", "S99");
    // "iPhone" or "LG C5 55" (inside "OLED55C5RLA") is too vague or written differently: silent
    // only a written model number ("V15", "S99", "105") can be missing; "qx sarnaran" is just vague
    if (!/\d/.test(model)) return null;
    const words = toks(model).filter(t => !OPTIONAL.has(t) && !/^\d+(mm|gb|tb|гб|тб|w|mah|hz|inch|in)$/.test(t)), compact = s => norm(s).replace(/ /g, '');
    const near = (list || []).some(r => { const all = compact([r[1], ...r[2]].join(' ')); return words.every(w => all.includes(w)); });
    return near ? null : { missing: true };
  }
  if (cands.length === 1) return { row: cands[0], slug };
  const lines = cands.map((r, i) => `${i + 1}. ${index[slug]} ${r[1]}`).join('\n');
  const pick = deps.pick ? await deps.pick(model, lines) : await ai(env, PICK_PROMPT, `Customer wrote: ${index[slug]} ${model}\n\n${lines}`);
  const row = Number.isInteger(pick?.pick) ? cands[pick.pick - 1] : null;
  return row ? { row, slug } : null;
}

// the cheapest model of a brand / family / category; never a guess: a brand alone ("cheapest Samsung?") is too vague
const CATS = new Set(['phone', 'laptop', 'tablet', 'watch', 'headphones', 'speaker', 'tv', 'console', 'monitor', 'camera', 'vacuum']);
async function cheapestOf(c, deps, index) {
  const compact = x => norm(x).replace(/ /g, ''), series = compact(c.series || ''), cat = CATS.has(c.category) ? c.category : null;
  let slug = c.brand ? norm(c.brand).replace(/ /g, '-') : null;
  if (slug && !index[slug] && SUB_BRANDS[slug]) slug = SUB_BRANDS[slug];
  if (!slug && series) slug = Object.entries(SUB_BRANDS).find(([k]) => series.startsWith(k))?.[1] || null;
  if (!series && !cat) return null;
  if (!slug) {
    const ch = cat && ((deps.cheap || await getJSON(`${SITE}data/bot/cheap.json`)) || {})[cat];
    return ch ? { row: [ch[0], ch[2], [], [], [], cat, [], 0, ch[3]], slug: ch[1] } : null;
  }
  if (!index[slug]) return null;
  const list = (deps.list ? deps.list(slug) : await getJSON(`${SITE}data/bot/${slug}.json`)) || [];
  const fit = list.filter(r => r[8] && (!cat || r[5] === cat) && (!series || [r[1], ...r[2]].some(n => compact(n).includes(series))));
  return fit.length ? { row: fit.reduce((a, b) => (b[8] < a[8] ? b : a)), slug } : null;
}

// text (+ the last model sent to this person) -> { reply, ids } or { skip: reason }.
// No side effects; /try uses it as a dry run.
export async function answer(env, text, deps = {}, last = null) {
  const read = deps.read ? await deps.read(text) : await ai(env, READ_PROMPT, text.slice(0, 600));
  if (!read) return { skip: 'unreadable' };
  if (read.other) return { skip: 'not for the bot', read };
  // owner 12-06: used / second-hand -> "we don't sell, but everything on the site is new"
  const used = /ogtagorc|օգտագործ|б\/у|подержан|\bused\b|second.?hand|refurb/i.test(text);
  // owner 12-06: Armenian in Latin letters is answered in Armenian script
  const seen = scriptLang(text, read.lang), lang = seen === 'hy-latn' ? 'hy' : seen, L = T[lang];
  const index = deps.brands || (await getJSON(SITE + 'data/bot/brands.json'))?.brands || {};
  const items = (read.items || []).slice(0, 5);
  // the AI must not drop a variant word the customer wrote ("pro maxn" read as "Pro" would link the wrong phone)
  if (items.length) {
    const asked = textTiers(text), kept = tiers(items.map(i => i.model).join(' '));
    if ([...asked].some(t => !kept.has(t))) return { skip: 'variant word lost', read };
  }
  const found = [];
  const missing = [];
  for (const item of items) {
    const hit = await resolve(env, item, deps, index);
    if (hit?.missing) missing.push(item); else if (hit && !found.some(f => f.row[0] === hit.row[0])) found.push({ ...hit, want: item });
  }
  // a model was asked for but not every one could be pinned down exactly: the owner answers
  if (items.length && found.length + missing.length < items.length) return { skip: 'model not pinned down', read };
  // a follow-up with no model: the last model sent, with the new choices
  if (!items.length && last && (read.refine || read.topics?.includes('buy'))) {
    const list = deps.list ? deps.list(last.slug) : await getJSON(`${SITE}data/bot/${last.slug}.json`);
    const row = (list || []).find(r => r[0] === last.id);
    if (row) found.push({ row, slug: last.slug, want: { ...(last.want || {}), ...Object.fromEntries(Object.entries(read.refine || {}).filter(([, v]) => v != null)) } });
  }
  // owner 12-06: "what is your cheapest iPhone?" -> the cheapest model of that kind
  let cheapest = false;
  if (!items.length && !found.length && read.cheapest) {
    const hit = await cheapestOf(read.cheapest, deps, index);
    if (hit) { found.push({ ...hit, want: {} }); cheapest = true; }
  }
  let topics = TOPICS.filter(t => read.topics?.includes(t));
  // "are you Samsung's official representative?" is about us, not the device: we are a website, not a dealer
  if (/ներկայացուցիչ|դիլեր|գործընկեր|nerkayacucich|diler|представител|дилер|партн[её]р|representative|dealer|partner|distributor/i.test(text))
    topics = [...new Set(topics.map(t => t === 'official' ? 'shop' : t).concat('shop'))].filter(t => TOPICS.includes(t));
  if (used) topics = topics.filter(t => t !== 'shop' && t !== 'official').concat('newonly');
  if (!found.length && !missing.length && !topics.length) return { skip: 'nothing to answer', read };
  const lines = [];
  if (found.length === 1) lines.push(cheapest ? L.cheap : L.link, linkFor(found[0].row, found[0].want, lang));
  else if (found.length) lines.push(L.links, ...found.map(f => `${f.row[1]}: ${linkFor(f.row, f.want, lang)}`));
  else if (missing.length) lines.push(L.none);
  else lines.push(L.hi + (lang === 'hy' ? '։' : ','));
  if (found.length) for (const m of missing) lines.push(`${m.brand} ${m.model}: ${L.noneOf}`);
  for (const t of topics) lines.push(L[t]);
  const reply = lines.join('\n');
  const keep = found.length ? { id: found[found.length - 1].row[0], slug: found[found.length - 1].slug, want: found[found.length - 1].want } : null;
  return { reply, ids: found.map(f => f.row[0]), keep, read, lang };
}

// ---- Meta plumbing ----
let CFG = null;
const cfg = async env => CFG || (CFG = (await env.BOT.get('cfg', 'json')) || {});

async function signed(req, body, secret) {
  const sig = req.headers.get('x-hub-signature-256') || '';
  if (!secret || !sig.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const a = sig.slice(7);
  if (a.length !== mac.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ mac.charCodeAt(i);
  return d === 0;
}

// the bot's own messages start with one of these; anything else the page sends is the owner by hand
const OURS = Object.values(T).flatMap(l => [l.link, l.hi, l.shop, l.loan].map(s => s.slice(0, 14)));

async function send(c, who, message) {
  const r = await fetch(`${GRAPH}/me/messages?access_token=${encodeURIComponent(c.PAGE_TOKEN)}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ recipient: { id: who }, messaging_type: 'RESPONSE', ...message }),
  });
  if (!r.ok) console.log('send failed', r.status, (await r.text()).slice(0, 300));
}

async function handle(env, payload) {
  const c = await cfg(env);
  if (await env.BOT.get('paused')) return;   // owner's off switch: POST /pause
  for (const entry of payload.entry || []) for (const ev of entry.messaging || []) {
    const msg = ev.message;
    if (!msg) continue;
    if (msg.is_echo) {
      // the owner (not this bot) wrote to this person: leave the conversation to them for a while
      const ours = (c.APP_ID && String(msg.app_id) === String(c.APP_ID)) || OURS.some(p => (msg.text || '').startsWith(p));
      if (!ours && ev.recipient?.id) await env.BOT.put('human:' + ev.recipient.id, '1', { expirationTtl: HUMAN_PAUSE });
      continue;
    }
    if (!msg.text || msg.quick_reply || msg.is_deleted || msg.is_unsupported) continue;
    const who = ev.sender?.id;
    if (!who || (c.PAGE_ID && who === c.PAGE_ID) || (c.IG_ID && who === c.IG_ID)) continue;
    // Meta resends a webhook it thinks failed: answer each message once
    if (msg.mid) { if (await env.BOT.get('mid:' + msg.mid)) continue; await env.BOT.put('mid:' + msg.mid, '1', { expirationTtl: 86400 }); }
    if (await env.BOT.get('human:' + who)) { console.log('skip: owner is talking'); continue; }
    const last = await env.BOT.get('last:' + who, 'json');
    let res;
    try { res = await answer(env, msg.text, {}, last); } catch (e) { console.log('error', e.message); continue; }
    console.log(payload.object, res.skip ? 'skip: ' + res.skip : 'reply ' + (res.ids || []).join(','));
    if (!res.reply || !c.PAGE_TOKEN) continue;
    await send(c, who, { message: { text: res.reply } });
    if (res.keep) await env.BOT.put('last:' + who, JSON.stringify(res.keep), { expirationTtl: LAST_TTL });
  }
}

const KEYS = ['PAGE_TOKEN', 'APP_SECRET', 'APP_ID', 'PAGE_ID', 'IG_ID'];
const admin = (req, env) => env.SETUP_KEY && req.headers.get('x-setup') === env.SETUP_KEY;

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === '/webhook' && req.method === 'GET') {
      const ok = url.searchParams.get('hub.mode') === 'subscribe' && env.VERIFY_TOKEN && url.searchParams.get('hub.verify_token') === env.VERIFY_TOKEN;
      return ok ? new Response(url.searchParams.get('hub.challenge')) : new Response('forbidden', { status: 403 });
    }
    if (url.pathname === '/webhook' && req.method === 'POST') {
      const body = await req.text();
      if (!(await signed(req, body, (await cfg(env)).APP_SECRET))) return new Response('bad signature', { status: 403 });
      ctx.waitUntil(handle(env, JSON.parse(body)).catch(e => console.log('handle', e.message)));
      return new Response('ok');
    }
    if (!admin(req, env)) return new Response('Better.am', { status: 404 });
    if (url.pathname === '/setup' && req.method === 'POST') {
      const add = await req.json(), cur = (await env.BOT.get('cfg', 'json')) || {};
      for (const k of KEYS) if (add[k]) cur[k] = String(add[k]);
      await env.BOT.put('cfg', JSON.stringify(cur)); CFG = null;
      return Response.json({ set: KEYS.filter(k => cur[k]) });
    }
    if (url.pathname === '/try' && req.method === 'POST') {
      const { text, last } = await req.json();
      return Response.json(await answer(env, text || '', {}, last || null));
    }
    if (url.pathname === '/pause' && req.method === 'POST') { await env.BOT.put('paused', '1'); return Response.json({ paused: true }); }
    if (url.pathname === '/resume' && req.method === 'POST') { await env.BOT.delete('paused'); return Response.json({ paused: false }); }
    return new Response('Better.am', { status: 404 });
  },
};
