{
'use strict';

/* ================================================================ basics */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);
const fold = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
const safeUrl = u => (/^https?:\/\//i.test(u || '') ? u : '#');
const isRemote = u => /^https?:\/\//i.test(u || '');
// offer photos saved with the data are relative paths (img/<shop>/<file>); anything else is the shop's own URL
const localImg = u => (/^img\/[a-z0-9-]+\/[\w.-]+$/i.test(u || '') ? `data/${u}` : '');
function imgTag(p) {
  const local = localImg(p.img), remote = isRemote(p.img) ? p.img : isRemote(p.imgSrc) ? p.imgSrc : '';
  const src = local || (S.noRemote ? '' : remote);
  if (!src) return '';
  const alt = local && remote && !S.noRemote ? ` data-alt="${esc(remote)}"` : '';
  if (local && PK.of[p.img]) return `<img decoding="async" alt="" referrerpolicy="no-referrer" data-pk="${esc(p.img)}"${alt}>`;
  return `<img loading="lazy" decoding="async" alt="" referrerpolicy="no-referrer" src="${esc(src)}"${alt}>`;
}
// Photos can also come bundled in a few JSON files of data: URIs (python -m scraper --bundle), for hosts
// that cap how many files a site may have. A bundle is fetched when one of its cards nears the screen.
const PK = { of: {}, got: {}, io: null };
function packWatch() {
  if (!PK.io) {
    if (!Object.keys(PK.of).length) return;
    PK.io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { PK.io.unobserve(e.target); packShow(e.target); }
    }), { rootMargin: '600px 0px' });
  }
  PK.io.disconnect();
  $$('img[data-pk]:not([src])').forEach(im => PK.io.observe(im));
}
function packShow(im) {
  const path = im.dataset.pk, f = PK.of[path];
  (PK.got[f] ||= getJSON(`data/${f}`).catch(() => ({}))).then(b => {
    const d = b[path];
    // anything but a picture in the bundle: use the photo file instead (then the shop's own picture)
    im.src = typeof d === 'string' && /^data:image\/(webp|png|jpeg|gif);base64,/.test(d) ? d : `data/${path}`;
  });
}

const STORE_COLOR = {
  jumbo: '#ffd200', ah: '#00a0e2', aldi: '#1e3f94', hoogvliet: '#f18700', dirk: '#e2001a', dekamarkt: '#a5161c',
  plus: '#009a3d', spar: '#00703c', vomar: '#f26722', poiesz: '#00539b', lidl: '#0050aa',
};
const DEFAULT_ORDER = ['jumbo', 'ah', 'aldi', 'hoogvliet', 'dirk', 'dekamarkt', 'plus', 'spar', 'vomar', 'poiesz'];
const DEFAULT_MINE = ['jumbo', 'ah', 'aldi', 'hoogvliet'];
const DEFAULT_CATS = ['soep', 'vlees'];
// the stable part of a product id, as in scraper/history.py (keep both the same)
const HKEY = { ah: /^(wi\d+)/, jumbo: /-(\d+[A-Z]+)$/, plus: /-(\d+)\/?$/, spar: /-(\d+)\/?$/, vomar: /\/(\d+)$/ };
const hkey = (s, id) => { const m = HKEY[s] ? HKEY[s].exec(String(id)) : null; return m ? m[1] : String(id); };
const STALE_DAYS = 30; // a shop whose prices are older than this gets an "old price" mark
const FILL_DAYS = 7;   // a price still holds this many days after the shop's last reading

/* ================================================================ i18n */
const T = {
  zh: {
    brand: '荷兰超市比价', 'nav.deals': '每周促销', 'nav.market': '物价大盘', 'nav.compare': '比价搜索', 'nav.prefs': '我的偏好',
    loading: '正在载入本周数据…', 'deals.search': '在促销里搜索', 'deals.ph': '搜索促销：soep、kip、可乐…',
    'sort.prio': '按我的优先', 'sort.pct': '折扣最大', 'sort.price': '价格最低', 'sort.end': '即将结束',
    'group.cat': '按分类', 'group.store': '按超市', 'cmp.search': '搜索商品', 'cmp.ph': '输入商品：番茄汤、鸡胸肉、melk…',
    'cmp.go': '比价', 'cmp.promo': '只看促销中', 'sort.unit': '按单价（每公斤/升）', 'sort.price2': '按售价',
    'prefs.cats': '优先分类', 'prefs.cats.note': '选中的分类会排在促销页最前面，并在比价里优先显示。按点选顺序排列。',
    'prefs.stores': '我的超市', 'prefs.stores.note': '勾选你常去的超市；用箭头调整顺序，排在前面的优先显示。',
    'prefs.reset': '恢复默认（Jumbo → AH → ALDI → Hoogvliet）', 'prefs.data': '数据来源',
    'prefs.data.note': '“官网直采”= 直接读取超市官网；“开放数据”= Checkjebon.nl 开放数据集（MIT），只有常规价格，而且有几家超市已经停更（看“价格日期”）。AH 和 Hoogvliet 会拦截云服务器，在家里的电脑上运行 python -m scraper --home 即可抓到它们的本周促销（见 README）。',
    foot: '价格以超市官网为准。本站与任何超市无关，仅做比价参考。',
    all: '全部', mine: '我的超市', star: '优先', showAll: n => `显示全部 ${n} 个`, more: '去官网看',
    dealsHead: n => `本周 ${n} 个促销，全荷兰一页看完`,
    dealsSub: (k, upd) => `来自 <b>${k}</b> 家超市 · 更新于 ${upd}`,
    missing: (names, n) => `${names} 的本周促销暂未收录：${n > 1 ? '它们' : '它'}的官网拦截了我们的数据服务器。`,
    kpiDeals: '个促销', kpiStores: '家超市', kpiPrio: '在你的优先分类', kpiBest: '本周最大折扣',
    'prio.label': '我的优先', 'prio.none': '还没有优先分类。', 'prio.edit': '＋ 调整', 'prio.done': '完成',
    'prio.remove': c => `移除优先分类：${c}`, 'prio.cats': '优先分类', 'prio.catsNote': '点一下加入，再点取消；按点选顺序排在最前面',
    'prio.shops': '我的超市', 'prio.shopsNote': '“我的超市”筛选和排序都用它', 'prio.mine': '我的超市',
    cmpHead: '同一样东西，哪家最便宜？', cmpSub: (n, k) => `<b>${n}</b> 件商品 · ${k} 家超市 · 点任意商品看价格走势`,
    prefsHead: '常去的超市，在意的分类，排在最前', prefsSub: '促销页和比价都会按你的顺序显示。设置只保存在这台设备的浏览器里。',
    until: d => `至 ${d}`, from: d => `${d} 起`, today: '今天结束', tomorrow: '明天结束',
    untilEst: d => `约至 ${d}`, todayEst: '估计今天结束', tomorrowEst: '估计明天结束', seen: d => `${d} 抓取`,
    empty: '没有符合条件的促销。换个分类或超市试试。', none: '没找到。试试荷兰语关键词，比如 soep、kip、melk。',
    loadingProducts: (a, b) => `正在载入商品价格 ${a}/${b}…`, bytes: b => `已载入 ${b}`,
    translated: q => `已按荷兰语搜索：${q}`, cheapest: '每家最低单价', results: n => `${n} 个结果`,
    browse: '或者直接看分类里最便宜的', popular: '常用搜索',
    perUnit: { kg: '/kg', l: '/升', st: '/个' },
    src: { official: '官网直采', opendata: '开放数据', none: '—' }, th: ['超市', '商品价格', '本周促销', '价格日期', '更新时间', '状态'],
    status: { ok: '正常', partial: '部分', stale: '沿用上次' },
    flags: { 'alleen online': '仅限网购', 'alleen in de winkel': '仅限门店', 'op=op': '售完即止', 'alleen in de slijterij': '仅限酒类专柜' },
    deals: '促销', up: '上移', down: '下移', variety: n => `${n} 款可选`,
    old: d => `${d} 的旧价格`, oldNote: names => `注意：${names} 的价格来自已经停更的开放数据，是当时的旧价格（每件商品上都标了日期），只能当参考。`,
    d30: '30天',
    'r.30': '1个月', 'r.91': '3个月', 'r.365': '1年', 'r.0': '全部', table: '表格',
    'm.loading': '正在载入物价大盘…', 'm.none': '还没有价格历史', 'm.noneSub': '运行一次 python -m scraper 就会开始每天记录价格。',
    'm.head': (r, c, since) => `${r === 30 ? '近 30 天' : r === 91 ? '近 3 个月' : r === 365 ? '近一年' : `${since}以来`}，荷兰超市物价${c == null || Math.abs(c) < 0.05 ? '基本持平' : `${c > 0 ? '上涨' : '下跌'} ${nf(Math.abs(c), 1)}%`}`,
    'm.cover': names => `本期由 ${names.join('、')} 的价格算出`,
    'm.sub': (lvl, base, n, upto) => `大盘指数 <b>${lvl}</b>（${base} = 100）· 正在追踪 <b>${n}</b> 件商品的每日价格 · 数据至 ${upto}`,
    'm.fig.idx': '大盘指数', 'm.fig.7': '7 天', 'm.fig.30': '30 天', 'm.fig.365': '1 年', 'm.fig.n': '正在追踪的商品', 'm.fig.ch': '记录到的调价',
    'm.all': '大盘', 'm.base': d => `${d} 的水平`, 'm.binned': n => `每根柱子是 ${n} 天的合计。`,
    'm.ups': '涨价', 'm.downs': '降价', 'm.breadth': '每天有多少商品涨价、降价', 'm.shops': '各家超市',
    'm.shopsNote': '实线是这家超市，虚线是整体大盘，同一起点 = 100。',
    'm.gone': d => `这段时间没有数据：开放数据停在 ${d}。`, 'm.short': d => `${d} 才开始记录，数据还不够画线。`,
    'm.cats': '各品类涨跌', 'm.catsNote': '所选时段的变化；★ 是你的优先分类。', 'm.movers': '一周涨跌最多的商品',
    'm.moversNote': d => `${d} 到现在的价格变化，点商品看走势。`, 'm.rise': '涨价最多', 'm.fall': '降价最多', 'm.noMovers': '这一周没有记录到调价。',
    'm.upto': d => `数据至 ${d}`, 'm.stopped': d => `开放数据停在 ${d}`, 'm.switch': d => `${d} 起官网直采`,
    'm.tableTh': ['日期', '大盘指数', '变化', '涨价', '降价'],
    'tip.idx': '指数', 'tip.chg': '较前一天', 'tip.mkt': '大盘', 'tip.price': '价格', 'tip.promo': '促销价', 'tip.prev': '较上次',
    'pd.now': '当前价格', 'pd.last': '最后价格', 'pd.low': '最低', 'pd.high': '最高', 'pd.avg': '平均', 'pd.changes': '调价次数',
    'pd.log': '价格记录', 'pd.th': ['日期', '价格', '变化'], 'pd.gone': '下架', 'pd.first': '开始记录', 'pd.regular': '常规价', 'pd.promo': '促销价',
    'pd.open': s => `去 ${s} 官网看 ↗`, 'pd.stale': (s, d) => `${s} 的价格来自开放数据，它在 ${d} 之后没有再更新，之后的价格未知（阴影部分）。`,
    'pd.since': d => `从 ${d} 开始记录，每天更新。`, 'pd.none': '这件商品还没有价格记录。', 'pd.nodata': '无数据',
    'pd.switch': '改用官网数据', 'pd.loading': '正在载入价格记录…', 'pd.one': '目前只有一天的记录，之后每天都会补上。', close: '关闭',
  },
  nl: {
    brand: 'Supermarkt Radar', 'nav.deals': 'Aanbiedingen', 'nav.market': 'Prijsindex', 'nav.compare': 'Vergelijken', 'nav.prefs': 'Voorkeuren',
    loading: 'Aanbiedingen van deze week laden…', 'deals.search': 'Zoek in aanbiedingen', 'deals.ph': 'Zoek in aanbiedingen: soep, kip, cola…',
    'sort.prio': 'Mijn voorkeur', 'sort.pct': 'Hoogste korting', 'sort.price': 'Laagste prijs', 'sort.end': 'Loopt bijna af',
    'group.cat': 'Per categorie', 'group.store': 'Per winkel', 'cmp.search': 'Zoek product', 'cmp.ph': 'Zoek een product: tomatensoep, kipfilet…',
    'cmp.go': 'Vergelijk', 'cmp.promo': 'Alleen in de aanbieding', 'sort.unit': 'Prijs per kilo / liter', 'sort.price2': 'Winkelprijs',
    'prefs.cats': 'Favoriete categorieën', 'prefs.cats.note': 'Gekozen categorieën staan bovenaan bij de aanbiedingen en tellen zwaarder bij vergelijken. In volgorde van kiezen.',
    'prefs.stores': 'Mijn winkels', 'prefs.stores.note': 'Vink je vaste winkels aan en zet ze met de pijlen in volgorde.',
    'prefs.reset': 'Standaard (Jumbo → AH → ALDI → Hoogvliet)', 'prefs.data': 'Bronnen',
    'prefs.data.note': '"Website" = rechtstreeks van de site van de winkel; "Open data" = Checkjebon.nl open data (MIT), alleen gewone prijzen, en voor een aantal winkels niet meer bijgewerkt (zie "Prijzen van"). AH en Hoogvliet blokkeren cloudservers: draai thuis python -m scraper --home om hun aanbiedingen op te halen (zie README).',
    foot: 'Prijzen volgens de websites van de winkels; controleer altijd in de winkel. Niet verbonden aan een supermarkt.',
    all: 'Alles', mine: 'Mijn winkels', star: 'favoriet', showAll: n => `Toon alle ${n}`, more: 'naar de folder',
    dealsHead: n => `${n} aanbiedingen deze week, op één pagina`,
    dealsSub: (k, upd) => `van <b>${k}</b> supermarkten · bijgewerkt ${upd}`,
    missing: (names, n) => `Nog geen aanbiedingen van ${names}: ${n > 1 ? 'hun sites blokkeren' : 'de site blokkeert'} onze server.`,
    kpiDeals: 'aanbiedingen', kpiStores: 'supermarkten', kpiPrio: 'in jouw favorieten', kpiBest: 'hoogste korting',
    'prio.label': 'Mijn favorieten', 'prio.none': 'Nog geen favoriete categorieën.', 'prio.edit': '＋ Aanpassen', 'prio.done': 'Klaar',
    'prio.remove': c => `${c} uit favorieten halen`, 'prio.cats': 'Favoriete categorieën', 'prio.catsNote': 'tik om toe te voegen of weg te halen; in volgorde van kiezen bovenaan',
    'prio.shops': 'Mijn winkels', 'prio.shopsNote': 'voor het filter "Mijn winkels" en de volgorde', 'prio.mine': 'Mijn winkels',
    cmpHead: 'Waar is het het goedkoopst?', cmpSub: (n, k) => `<b>${n}</b> producten · ${k} winkels · tik op een product voor het prijsverloop`,
    prefsHead: 'Jouw winkels en categorieën eerst', prefsSub: 'Instellingen blijven alleen in deze browser.',
    until: d => `t/m ${d}`, from: d => `vanaf ${d}`, today: 'laatste dag', tomorrow: 't/m morgen',
    untilEst: d => `vermoedelijk t/m ${d}`, todayEst: 'vermoedelijk laatste dag', tomorrowEst: 'vermoedelijk t/m morgen', seen: d => `gezien ${d}`,
    empty: 'Geen aanbiedingen met deze filters.', none: 'Niets gevonden. Probeer een ander woord.',
    loadingProducts: (a, b) => `Prijzen laden ${a}/${b}…`, bytes: b => `${b} geladen`,
    translated: q => `Gezocht op: ${q}`, cheapest: 'Goedkoopste per winkel', results: n => `${n} resultaten`,
    browse: 'Of bekijk het goedkoopste per categorie', popular: 'Veel gezocht',
    perUnit: { kg: '/kg', l: '/l', st: '/st' },
    src: { official: 'Website', opendata: 'Open data', none: '—' }, th: ['Winkel', 'Prijzen', 'Aanbiedingen', 'Prijzen van', 'Bijgewerkt', 'Status'],
    status: { ok: 'ok', partial: 'deels', stale: 'vorige versie' },
    flags: {}, deals: 'aanbiedingen', up: 'omhoog', down: 'omlaag', variety: n => `${n} varianten`,
    old: d => `prijs van ${d}`, oldNote: names => `Let op: de prijzen van ${names} komen uit open data die niet meer wordt bijgewerkt; het zijn oude prijzen (de datum staat bij elk product).`,
    d30: '30 d',
    'r.30': '1 mnd', 'r.91': '3 mnd', 'r.365': '1 jaar', 'r.0': 'Alles', table: 'Tabel',
    'm.loading': 'Prijsindex laden…', 'm.none': 'Nog geen prijsgeschiedenis', 'm.noneSub': 'Draai python -m scraper; vanaf dan worden de prijzen elke dag bewaard.',
    'm.head': (r, c, since) => `${r === 30 ? 'In 30 dagen' : r === 91 ? 'In 3 maanden' : r === 365 ? 'In een jaar' : `Sinds ${since}`} ${c == null || Math.abs(c) < 0.05 ? 'bleven supermarktprijzen gelijk' : `werden supermarktprijzen ${nf(Math.abs(c), 1)}% ${c > 0 ? 'duurder' : 'goedkoper'}`}`,
    'm.cover': names => `in deze periode berekend uit ${names.join(', ')}`,
    'm.sub': (lvl, base, n, upto) => `Index <b>${lvl}</b> (${base} = 100) · dagelijkse prijzen van <b>${n}</b> producten · tot ${upto}`,
    'm.fig.idx': 'Index', 'm.fig.7': '7 dagen', 'm.fig.30': '30 dagen', 'm.fig.365': '1 jaar', 'm.fig.n': 'producten gevolgd', 'm.fig.ch': 'prijswijzigingen',
    'm.all': 'Markt', 'm.base': d => `niveau van ${d}`, 'm.binned': n => `Elke staaf telt ${n} dagen op.`,
    'm.ups': 'duurder', 'm.downs': 'goedkoper', 'm.breadth': 'Hoeveel producten werden elke dag duurder of goedkoper', 'm.shops': 'Per supermarkt',
    'm.shopsNote': 'Doorgetrokken lijn: de winkel; stippellijn: de hele markt. Zelfde startpunt = 100.',
    'm.gone': d => `Geen gegevens in deze periode: de open data stopt op ${d}.`, 'm.short': d => `Pas gevolgd sinds ${d}; nog te kort voor een lijn.`,
    'm.cats': 'Per categorie', 'm.catsNote': 'Verandering in de gekozen periode; ★ = jouw favorieten.', 'm.movers': 'Grootste prijswijzigingen van de week',
    'm.moversNote': d => `Prijs nu tegen ${d}. Tik op een product voor het verloop.`, 'm.rise': 'Meest duurder', 'm.fall': 'Meest goedkoper', 'm.noMovers': 'Deze week geen prijswijzigingen gezien.',
    'm.upto': d => `tot ${d}`, 'm.stopped': d => `open data stopt op ${d}`, 'm.switch': d => `vanaf ${d} van de website`,
    'm.tableTh': ['Datum', 'Index', 'Verandering', 'Duurder', 'Goedkoper'],
    'tip.idx': 'Index', 'tip.chg': 't.o.v. dag ervoor', 'tip.mkt': 'Markt', 'tip.price': 'Prijs', 'tip.promo': 'Actieprijs', 'tip.prev': 't.o.v. vorige',
    'pd.now': 'Prijs nu', 'pd.last': 'Laatste prijs', 'pd.low': 'Laagste', 'pd.high': 'Hoogste', 'pd.avg': 'Gemiddeld', 'pd.changes': 'Prijswijzigingen',
    'pd.log': 'Prijshistorie', 'pd.th': ['Datum', 'Prijs', 'Verschil'], 'pd.gone': 'uit het assortiment', 'pd.first': 'eerste meting', 'pd.regular': 'Gewone prijs', 'pd.promo': 'Actieprijs',
    'pd.open': s => `Bekijk bij ${s} ↗`, 'pd.stale': (s, d) => `De prijzen van ${s} komen uit open data die na ${d} niet meer is bijgewerkt; daarna is de prijs onbekend (gearceerd).`,
    'pd.since': d => `Gevolgd sinds ${d}, elke dag bijgewerkt.`, 'pd.none': 'Nog geen prijshistorie voor dit product.', 'pd.nodata': 'geen gegevens',
    'pd.switch': 'vanaf hier: prijzen van de website', 'pd.loading': 'Prijshistorie laden…', 'pd.one': 'Nog maar één dag gemeten; elke dag komt er een bij.', close: 'Sluiten',
  },
  en: {
    brand: 'Dutch Supermarket Radar', 'nav.deals': 'Weekly deals', 'nav.market': 'Price index', 'nav.compare': 'Compare', 'nav.prefs': 'Preferences',
    loading: "Loading this week's deals…", 'deals.search': 'Search deals', 'deals.ph': 'Search deals: soep, kip, cola…',
    'sort.prio': 'My priorities', 'sort.pct': 'Biggest discount', 'sort.price': 'Lowest price', 'sort.end': 'Ending soon',
    'group.cat': 'By category', 'group.store': 'By shop', 'cmp.search': 'Search product', 'cmp.ph': 'Search a product: tomatensoep, kipfilet…',
    'cmp.go': 'Compare', 'cmp.promo': 'Only on offer', 'sort.unit': 'Price per kg / litre', 'sort.price2': 'Shelf price',
    'prefs.cats': 'Priority categories', 'prefs.cats.note': 'Chosen categories come first on the deals page and in comparisons, in the order you pick them.',
    'prefs.stores': 'My shops', 'prefs.stores.note': 'Tick the shops you use and order them with the arrows.',
    'prefs.reset': 'Default (Jumbo → AH → ALDI → Hoogvliet)', 'prefs.data': 'Data sources',
    'prefs.data.note': '"Website" = read straight from the shop\'s site; "Open data" = Checkjebon.nl open data (MIT), regular prices only, and no longer updated for several shops (see "Prices from"). AH and Hoogvliet block cloud servers: run python -m scraper --home at home to fetch their offers (see README).',
    foot: 'Prices as published by the shops; always check in store. Not affiliated with any supermarket.',
    all: 'All', mine: 'My shops', star: 'priority', showAll: n => `Show all ${n}`, more: 'open folder',
    dealsHead: n => `${n} deals this week, all on one page`,
    dealsSub: (k, upd) => `from <b>${k}</b> Dutch supermarkets · updated ${upd}`,
    missing: (names, n) => `No deals from ${names} yet: ${n > 1 ? 'their sites block' : 'its site blocks'} our server.`,
    kpiDeals: 'deals', kpiStores: 'supermarkets', kpiPrio: 'in your priorities', kpiBest: 'top discount',
    'prio.label': 'My priorities', 'prio.none': 'No priority categories yet.', 'prio.edit': '＋ Edit', 'prio.done': 'Done',
    'prio.remove': c => `Remove ${c} from priorities`, 'prio.cats': 'Priority categories', 'prio.catsNote': 'tap to add or remove; they come first in the order you pick them',
    'prio.shops': 'My shops', 'prio.shopsNote': 'used by the "My shops" filter and the order', 'prio.mine': 'My shops',
    cmpHead: 'Where is it cheapest?', cmpSub: (n, k) => `<b>${n}</b> products · ${k} shops · tap any product for its price history`,
    prefsHead: 'Your shops and categories first', prefsSub: 'Settings stay in this browser only.',
    until: d => `until ${d}`, from: d => `from ${d}`, today: 'last day', tomorrow: 'ends tomorrow',
    untilEst: d => `probably until ${d}`, todayEst: 'probably ends today', tomorrowEst: 'probably ends tomorrow', seen: d => `seen ${d}`,
    empty: 'No deals match these filters.', none: 'Nothing found. Dutch words work best: soep, kip, melk.',
    loadingProducts: (a, b) => `Loading prices ${a}/${b}…`, bytes: b => `${b} loaded`,
    translated: q => `Searching in Dutch: ${q}`, cheapest: 'Cheapest per shop', results: n => `${n} results`,
    browse: 'Or browse the cheapest per category', popular: 'Popular searches',
    perUnit: { kg: '/kg', l: '/l', st: '/pc' },
    src: { official: 'Website', opendata: 'Open data', none: '—' }, th: ['Shop', 'Prices', 'Deals', 'Prices from', 'Updated', 'Status'],
    status: { ok: 'ok', partial: 'partial', stale: 'previous run' },
    flags: { 'alleen online': 'online only', 'alleen in de winkel': 'in store only', 'op=op': 'while stocks last', 'alleen in de slijterij': 'liquor store only' },
    deals: 'deals', up: 'up', down: 'down', variety: n => `${n} variants`,
    old: d => `price of ${d}`, oldNote: names => `Note: prices from ${names} come from open data that is no longer updated; they are old prices (each product shows the date).`,
    d30: '30 d',
    'r.30': '1 mo', 'r.91': '3 mo', 'r.365': '1 yr', 'r.0': 'All', table: 'Table',
    'm.loading': 'Loading the price index…', 'm.none': 'No price history yet', 'm.noneSub': 'Run python -m scraper; prices are kept every day from then on.',
    'm.head': (r, c, since) => `${r === 30 ? 'In 30 days' : r === 91 ? 'In 3 months' : r === 365 ? 'In a year' : `Since ${since}`}, Dutch supermarket prices ${c == null || Math.abs(c) < 0.05 ? 'held steady' : `${c > 0 ? 'rose' : 'fell'} ${nf(Math.abs(c), 1)}%`}`,
    'm.cover': names => `this period from ${names.join(', ')}`,
    'm.sub': (lvl, base, n, upto) => `Index <b>${lvl}</b> (${base} = 100) · daily prices of <b>${n}</b> products · to ${upto}`,
    'm.fig.idx': 'Index', 'm.fig.7': '7 days', 'm.fig.30': '30 days', 'm.fig.365': '1 year', 'm.fig.n': 'products tracked', 'm.fig.ch': 'price changes seen',
    'm.all': 'Market', 'm.base': d => `level of ${d}`, 'm.binned': n => `Each bar adds up ${n} days.`,
    'm.ups': 'pricier', 'm.downs': 'cheaper', 'm.breadth': 'How many products got pricier or cheaper each day', 'm.shops': 'Shop by shop',
    'm.shopsNote': 'Solid line: the shop; dashed: the whole market. Same starting point = 100.',
    'm.gone': d => `No data in this period: the open data stops on ${d}.`, 'm.short': d => `Tracked only since ${d}; too short for a line yet.`,
    'm.cats': 'By category', 'm.catsNote': 'Change over the chosen period; ★ = your priorities.', 'm.movers': "The week's biggest price changes",
    'm.moversNote': d => `Price now against ${d}. Tap a product for its history.`, 'm.rise': 'Most pricier', 'm.fall': 'Most cheaper', 'm.noMovers': 'No price changes seen this week.',
    'm.upto': d => `to ${d}`, 'm.stopped': d => `open data stops on ${d}`, 'm.switch': d => `from the website since ${d}`,
    'm.tableTh': ['Date', 'Index', 'Change', 'Pricier', 'Cheaper'],
    'tip.idx': 'Index', 'tip.chg': 'vs day before', 'tip.mkt': 'Market', 'tip.price': 'Price', 'tip.promo': 'Offer price', 'tip.prev': 'vs previous',
    'pd.now': 'Price now', 'pd.last': 'Last price', 'pd.low': 'Lowest', 'pd.high': 'Highest', 'pd.avg': 'Average', 'pd.changes': 'Price changes',
    'pd.log': 'Price log', 'pd.th': ['Date', 'Price', 'Change'], 'pd.gone': 'delisted', 'pd.first': 'first reading', 'pd.regular': 'Regular price', 'pd.promo': 'Offer price',
    'pd.open': s => `View at ${s} ↗`, 'pd.stale': (s, d) => `Prices from ${s} come from open data that stopped after ${d}; later prices are unknown (shaded).`,
    'pd.since': d => `Tracked since ${d}, updated daily.`, 'pd.none': 'No price history for this product yet.', 'pd.nodata': 'no data',
    'pd.switch': 'website prices from here', 'pd.loading': 'Loading the price log…', 'pd.one': 'Only one day so far; a day is added every day.', close: 'Close',
  },
};

/* Chinese -> Dutch search words (stems, "|" = any of) */
const ZH = {
  '番茄汤': 'tomatensoep', '西红柿汤': 'tomatensoep', '豌豆汤': 'erwtensoep', '蔬菜汤': 'groentesoep', '鸡汤': 'kippensoep',
  '蘑菇汤': 'champignonsoep', '洋葱汤': 'uiensoep', '南瓜汤': 'pompoensoep', '浓汤': 'soep', '汤': 'soep', '高汤': 'bouillon', '汤块': 'bouillon',
  '鸡胸肉': 'kipfilet', '鸡胸': 'kipfilet', '鸡腿': 'kippendij|drumstick|kippenpoot', '鸡翅': 'kippenvleugel|vleugel', '鸡': 'kip', '鸭': 'eend',
  '牛排': 'biefstuk|steak', '牛肉': 'rund', '猪排': 'karbonade|schnitzel', '猪肉': 'varken', '五花肉': 'speklap|buikspek', '排骨': 'spareribs|ribs',
  '肉末': 'gehakt', '肉馅': 'gehakt', '绞肉': 'gehakt', '羊肉': 'lam', '火鸡': 'kalkoen', '培根': 'bacon|spek', '香肠': 'worst', '火腿': 'ham',
  '肉丸': 'gehaktbal', '三文鱼': 'zalm', '鲑鱼': 'zalm', '金枪鱼': 'tonijn', '鳕鱼': 'kabeljauw', '虾仁': 'garnal', '虾': 'garnal|scampi',
  '青口': 'mossel', '贻贝': 'mossel', '鱼': 'vis', '豆腐': 'tofu', '牛奶': 'melk', '酸奶': 'yoghurt', '奶酪': 'kaas', '芝士': 'kaas', '黄油': 'boter',
  '奶油': 'room', '鸡蛋': 'eieren', '蛋': 'eieren', '面包': 'brood', '吐司': 'brood', '大米': 'rijst', '米饭': 'rijst', '米粉': 'rijstnoedel|mihoen',
  '玉米': 'mais', '米': 'rijst', '面条': 'noedel|mie', '方便面': 'noedel|ramen', '拉面': 'ramen', '意面': 'pasta|spaghetti', '意大利面': 'spaghetti|pasta',
  '面粉': 'bloem', '饺子': 'dumpling|gyoza', '春卷': 'loempia', '披萨': 'pizza', '酱油': 'sojasaus|ketjap', '醋': 'azijn', '盐': 'zout', '糖': 'suiker',
  '橄榄油': 'olijfolie', '油': 'olie', '番茄酱': 'ketchup', '蛋黄酱': 'mayonaise', '咖喱': 'curry', '椰奶': 'kokosmelk', '辣椒': 'chili|peper',
  '大蒜': 'knoflook', '蒜': 'knoflook', '姜': 'gember', '葱': 'bosui', '洋葱': 'ui', '土豆': 'aardappel', '番茄': 'tomat', '西红柿': 'tomat',
  '黄瓜': 'komkommer', '胡萝卜': 'wortel', '西兰花': 'broccoli', '花菜': 'bloemkool', '菠菜': 'spinazie', '生菜': 'sla', '白菜': 'chinese kool',
  '青菜': 'paksoi', '豆芽': 'taug', '蘑菇': 'champignon', '茄子': 'aubergine', '彩椒': 'paprika', '甜椒': 'paprika', '南瓜': 'pompoen', '红薯': 'zoete aardappel',
  '苹果': 'appel', '香蕉': 'banan', '橙子': 'sinaasappel', '橘子': 'mandarijn', '葡萄': 'druif|druiven', '草莓': 'aardbei', '蓝莓': 'blauwe bes|bosbes',
  '柠檬': 'citroen', '牛油果': 'avocado', '芒果': 'mango', '菠萝': 'ananas', '西瓜': 'watermeloen', '梨': 'peer|peren', '猕猴桃': 'kiwi',
  '可乐': 'cola', '雪碧': 'sprite', '果汁': 'sap', '橙汁': 'sinaasappelsap', '矿泉水': 'water', '水': 'water', '啤酒': 'bier', '红酒': 'rode wijn|rood',
  '白葡萄酒': 'witte wijn', '葡萄酒': 'wijn', '咖啡': 'koffie', '茶': 'thee', '绿茶': 'groene thee', '巧克力': 'chocola', '薯片': 'chips', '饼干': 'koek',
  '冰淇淋': 'ijs', '冰激凌': 'ijs', '坚果': 'noten', '花生': 'pinda', '糖果': 'snoep', '麦片': 'muesli|havermout|cornflakes', '燕麦': 'haver',
  '果酱': 'jam', '蜂蜜': 'honing', '花生酱': 'pindakaas', '寿司': 'sushi', '冷冻': 'diepvries', '薯条': 'friet|frites',
  '洗衣液': 'wasmiddel', '洗衣粉': 'waspoeder|wasmiddel', '洗洁精': 'afwasmiddel', '卫生纸': 'toiletpapier', '厨房纸': 'keukenpapier',
  '纸巾': 'tissue|zakdoek', '牙膏': 'tandpasta', '牙刷': 'tandenborstel', '洗发水': 'shampoo', '沐浴露': 'douchegel', '尿布': 'luier', '纸尿裤': 'luier',
  '猫粮': 'kattenvoer|kat', '狗粮': 'hondenvoer|hond', '垃圾袋': 'afvalzak|vuilniszak',
};
const ZH_KEYS = Object.keys(ZH).sort((a, b) => b.length - a.length);
const POPULAR = [['番茄汤', 'tomatensoep'], ['鸡胸肉', 'kipfilet'], ['肉末', 'gehakt'], ['牛奶', 'halfvolle melk'], ['鸡蛋', 'eieren'],
  ['大米', 'rijst'], ['三文鱼', 'zalm'], ['可乐', 'cola'], ['卫生纸', 'toiletpapier'], ['咖啡', 'koffiebonen']];

/* ================================================================ state */
const PREF_KEY = 'smr.prefs.v1';
const S = {
  lang: 'zh', view: 'deals', meta: null, promos: [], stores: [], catMap: {}, products: {}, loading: {}, index: undefined, end: 0,
  prefs: { cats: DEFAULT_CATS.slice(), order: DEFAULT_ORDER.slice(), mine: DEFAULT_MINE.slice() },
  deals: { q: '', stores: [], cats: [], sort: 'prio', group: 'cat', open: {}, edit: false },
  cmp: { q: '', stores: null, promo: false, sort: 'unit', cat: '', rows: [] },
  mk: { range: 365, table: false, movers: [] },
  pd: { range: 0, p: null, k: '' },
};
const store = id => S.stores.find(s => s.id === id) || { id, name: id };
const t = (k, ...a) => { const v = T[S.lang][k] ?? T.zh[k] ?? k; return typeof v === 'function' ? v(...a) : v; };
const catName = id => (S.catMap[id] || {})[S.lang] || id;

function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
    if (p && typeof p === 'object') {
      if (Array.isArray(p.cats)) S.prefs.cats = p.cats.filter(x => typeof x === 'string');
      if (Array.isArray(p.order)) S.prefs.order = p.order.filter(x => typeof x === 'string');
      if (Array.isArray(p.mine)) S.prefs.mine = p.mine.filter(x => typeof x === 'string');
      S.lang = p.lang && T[p.lang] ? p.lang : detectLang();
      return;
    }
  } catch (e) { /* storage not available */ }
  S.lang = detectLang();
}
function detectLang() {
  const l = (navigator.language || 'zh').toLowerCase();
  return l.startsWith('nl') ? 'nl' : l.startsWith('en') ? 'en' : 'zh';
}
function savePrefs() {
  try { localStorage.setItem(PREF_KEY, JSON.stringify({ ...S.prefs, lang: S.lang })); } catch (e) { /* ignore */ }
}
const orderIdx = id => { const i = S.prefs.order.indexOf(id); return i < 0 ? 99 : i; };
const prioIdx = c => { const i = S.prefs.cats.indexOf(c); return i < 0 ? 99 : i; };

/* ================================================================ formatting */
const LOC = { zh: 'zh-CN', nl: 'nl-NL', en: 'en-GB' };
const money = v => (v == null ? '' : new Intl.NumberFormat(S.lang === 'en' ? 'en-IE' : 'nl-NL', { style: 'currency', currency: 'EUR' }).format(v));
const cents = c => money(c / 100);
const nf = (x, d = 0) => new Intl.NumberFormat(LOC[S.lang], { minimumFractionDigits: d, maximumFractionDigits: d }).format(x);
const fpct = (x, d) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${nf(Math.abs(x), d ?? (Math.abs(x) < 1 ? 2 : 1))}%`;
// a change: a coloured arrow (the mark) next to the signed number in ink
const delta = (x, d) => (x == null || !isFinite(x) ? '—' : `${Math.abs(x) >= 0.005 ? `<span class="arr ${x > 0 ? 'up' : 'down'}" aria-hidden="true">${x > 0 ? '▲' : '▼'}</span>` : ''}${fpct(x, d)}`);
const WD = { zh: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'], nl: ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] };
const MON = { nl: ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] };
function pdate(s) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
function today0() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
function fdate(d) {
  if (!d) return '';
  if (S.lang === 'zh') return `${d.getMonth() + 1}月${d.getDate()}日 ${WD.zh[d.getDay()]}`;
  if (S.lang === 'nl') return `${WD.nl[d.getDay()]} ${d.getDate()} ${MON.nl[d.getMonth()]}`;
  return `${WD.en[d.getDay()]} ${d.getDate()} ${MON.en[d.getMonth()]}`;
}
// days since the price history's epoch, on local (Dutch) dates like the scraper's
let EPOCH = [2024, 0, 1];
const dayDate = n => new Date(EPOCH[0], EPOCH[1], EPOCH[2] + n);
const dayOf = d => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - dayDate(0)) / 864e5);
function setEpoch(s) { const d = pdate(s); if (d) EPOCH = [d.getFullYear(), d.getMonth(), d.getDate()]; }
function fday(n, withYear = true) {
  const d = dayDate(n), y = d.getFullYear(), m = d.getMonth(), dd = d.getDate();
  if (S.lang === 'zh') return withYear ? `${y}年${m + 1}月${dd}日` : `${m + 1}月${dd}日`;
  return `${dd} ${MON[S.lang][m]}${withYear ? ` ${y}` : ''}`;
}
function fmonth(n) {
  const d = dayDate(n);
  return S.lang === 'zh' ? `${d.getFullYear()}年${d.getMonth() + 1}月` : `${MON[S.lang][d.getMonth()]} ${d.getFullYear()}`;
}
function when(p) {
  const from = pdate(p.from), to = pdate(p.to), now = today0();
  if (from && from > now) return { txt: t('from', fdate(from)), soon: false };
  if (!to) return { txt: p.seen ? t('seen', fdate(pdate(p.seen))) : '', soon: false };
  const days = Math.round((to - now) / 864e5), e = p.est ? 'Est' : '';
  if (days <= 0) return { txt: t(`today${e}`), soon: true };
  if (days === 1) return { txt: t(`tomorrow${e}`), soon: true };
  return { txt: t(e ? 'untilEst' : 'until', fdate(to)), soon: false };
}
function fupdated(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d)) return '';
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (S.lang === 'zh') return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
  return `${d.getDate()} ${MON[S.lang][d.getMonth()]} ${hm}`;
}
function kb(n) { return n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.round(n / 1e3) + ' kB'; }
const dot = id => `<i class="dot" style="--b:${STORE_COLOR[id] || '#888'}"></i>`;
const stChip = id => `<span class="st">${dot(id)}${esc(store(id).name)}</span>`;
const flagTxt = f => (T[S.lang].flags || {})[fold(f)] || f;
// the day a shop's prices are from, if that is long ago (open data that stopped), else null
function staleDay(id) {
  const d = pdate(store(id).pricesAsOf);
  if (!d) return null;
  const n = dayOf(d);
  return S.end - n > STALE_DAYS ? n : null;
}

/* ================================================================ data */
async function getJSON(url, onBytes) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  if (!res.body || !onBytes) return res.json();
  const reader = res.body.getReader();
  const chunks = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length; onBytes(got);
  }
  const buf = new Uint8Array(got); let o = 0;
  for (const c of chunks) { buf.set(c, o); o += c.length; }
  return JSON.parse(new TextDecoder().decode(buf));
}
function progress(frac, label) {
  const el = $('#progress');
  if (frac == null) { el.hidden = true; return; }
  el.hidden = false;
  $('i', el).style.width = `${Math.max(4, Math.min(100, frac * 100))}%`;
  $('span', el).textContent = label || '';
}

async function loadProducts(ids) {
  const need = ids.filter(id => !S.products[id] && !S.loading[id] && (store(id).products || 0) > 0);
  if (!need.length) return;
  let done = 0, bytes = 0;
  const per = {};
  progress(0.02, t('loadingProducts', 0, need.length));
  await Promise.all(need.map(async id => {
    S.loading[id] = true;
    try {
      const d = await getJSON(`data/products/${id}.json`, b => {
        per[id] = b; bytes = Object.values(per).reduce((a, x) => a + x, 0);
        progress((done + 0.5) / need.length, `${t('loadingProducts', done, need.length)} ${t('bytes', kb(bytes))}`);
      });
      const F = d.fields, ix = Object.fromEntries(F.map((f, i) => [f, i]));
      S.products[id] = d.rows.map(r => {
        const g = f => r[ix[f]] ?? null;
        const img = g('img'), url = g('url'), name = g('name') || '', brand = g('brand') || '';
        return {
          s: id, id: g('id'), name, brand, size: g('size') || '', price: g('price'), promoPrice: g('promoPrice'),
          unitPrice: g('unitPrice'), unit: g('unit'), cat: g('cat') || 'overig',
          img: img ? (/^https?:/.test(img) ? img : d.imgBase + img) : '', url: url ? (/^https?:/.test(url) ? url : d.urlBase + url) : '',
          promo: g('promo'), promoEnd: g('promoEnd'), key: fold(`${name} ${brand}`),
        };
      });
    } catch (e) {
      console.warn('products', id, e);
      S.products[id] = [];
    } finally {
      S.loading[id] = false; done++;
      progress(done / need.length, t('loadingProducts', done, need.length));
    }
  }));
  progress(null);
}

// price history of one shop (data/history/<shop>.json), fetched when first needed
const HIST = {};
const hist = s => (HIST[s] ||= getJSON(`data/history/${s}.json`).then(h => (h && h.p && Array.isArray(h.days) ? h : null)).catch(() => null));
async function loadIndex() {
  if (S.index !== undefined) return S.index;
  try {
    S.index = await getJSON('data/history/index.json');
    if (S.index && S.index.epoch) setEpoch(S.index.epoch);
  } catch (e) { console.warn('index', e); S.index = null; }
  return S.index;
}
// one value per day from d0 to d1 out of a change list [day, cents, day, cents…] (null = not sold, or not read)
function daily(v, d0, d1, lastRead) {
  const out = new Array(Math.max(0, d1 - d0 + 1)).fill(null);
  if (!v) return out;
  let j = 0, cur = null;
  for (let d = d0; d <= d1; d++) {
    while (j < v.length && v[j] <= d) { cur = v[j + 1] || null; j += 2; }
    out[d - d0] = d > lastRead + FILL_DAYS ? null : cur;
  }
  return out;
}

/* ================================================================ charts */
// SVG drawn at the box's width and redrawn when that changes; hovering (or the arrow keys) moves a crosshair with a tooltip.
const CH = new Map();
const chartRO = new ResizeObserver(es => es.forEach(e => {
  const c = CH.get(e.target);
  if (c && Math.abs(e.target.clientWidth - (c._w || 0)) > 1) drawChart(e.target);
}));
function chart(box, cfg) {
  if (!CH.has(box)) { chartRO.observe(box); bindChart(box); }
  CH.set(box, cfg);
  drawChart(box);
}
function pruneCharts() {
  for (const box of CH.keys()) if (!box.isConnected) { chartRO.unobserve(box); CH.delete(box); }
}
function niceStep(span, n) {
  const raw = span / Math.max(1, n), p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
function xTicks(d0, n, W) {
  // month starts (or Mondays for short ranges), thinned so that labels stay about 64px apart
  const short = n <= 62, cand = [];
  for (let i = 0; i < n; i++) {
    const d = dayDate(d0 + i);
    if (short ? d.getDay() === 1 : d.getDate() === 1) cand.push(i);
  }
  const per = (W / Math.max(1, n - 1)) * (short ? 7 : 30.4);
  const k = [1, 2, 3, 6, 12, 24].find(s => s * per >= 64) || 24;
  return cand.filter((i, j) => {
    if (short) return j % k === 0;
    const d = dayDate(d0 + i);
    return k < 12 ? d.getMonth() % k === 0 : d.getMonth() === 0 && d.getFullYear() % (k / 12) === 0;
  }).map(i => {
    const d = dayDate(d0 + i);
    const lab = short ? fday(d0 + i, false) : d.getMonth() === 0 ? `${d.getFullYear()}${S.lang === 'zh' ? '年' : ''}` : S.lang === 'zh' ? `${d.getMonth() + 1}月` : MON[S.lang][d.getMonth()];
    return [i, lab];
  });
}
function drawChart(box) {
  const c = CH.get(box);
  if (!c) return;
  c._w = box.clientWidth;
  if (c.kind === 'bars') drawBars(box, c); else drawLines(box, c);
}
function drawLines(box, c) {
  const W = Math.max(200, box.clientWidth), H = Math.max(80, box.clientHeight || 300);
  const vals = [];
  c.series.forEach(s => s.v.forEach(v => { if (v != null) vals.push(v); }));
  if (c.ref) vals.push(c.ref.y);
  let lo, hi;
  if (c.yr) [lo, hi] = c.yr;
  else {
    lo = vals.length ? Math.min(...vals) : 0; hi = vals.length ? Math.max(...vals) : 1;
    const pad = (hi - lo) * 0.08 || Math.abs(lo) * 0.03 || 1;
    lo -= pad; hi += pad;
  }
  const step = niceStep(hi - lo, c.compact ? 2 : 4);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const dec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const fy = v => c.fy(v, dec), ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(8));
  const m = { l: c.compact ? 0 : Math.max(...ticks.map(v => fy(v).length)) * 7 + 12, r: c.endW ?? (c.compact ? 6 : 12), t: 12, b: 24 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const X = i => m.l + (c.n <= 1 ? pw / 2 : (i / (c.n - 1)) * pw);
  const Y = v => m.t + ph - ((v - lo) / (hi - lo)) * ph;
  const o = [`<svg width="${W}" height="${H}" aria-hidden="true">`], lab = []; // lab: labels drawn over the lines
  o.push(`<g class="g">${ticks.map(v => `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>`).join('')}</g>`);
  o.push(ticks.map(v => (c.compact
    ? `<text class="ax" x="0" y="${(Y(v) - 4).toFixed(1)}">${esc(fy(v))}</text>`
    : `<text class="ax" x="${m.l - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${esc(fy(v))}</text>`)).join(''));
  if (c.nodataFrom != null && c.nodataFrom < c.n) {
    const x0 = X(Math.max(0, c.nodataFrom - 0.5));
    o.push(`<rect class="nodata" x="${x0.toFixed(1)}" y="${m.t}" width="${(W - m.r - x0).toFixed(1)}" height="${ph}"/>`);
    if (W - m.r - x0 > 70) lab.push(`<text class="ax" x="${((x0 + W - m.r) / 2).toFixed(1)}" y="${m.t + 16}" text-anchor="middle">${esc(c.nodataLabel || '')}</text>`);
  }
  if (c.ref) {
    o.push(`<line class="refl" x1="${m.l}" x2="${W - m.r}" y1="${Y(c.ref.y).toFixed(1)}" y2="${Y(c.ref.y).toFixed(1)}"/>`);
    if (c.ref.label) lab.push(`<text class="lbl" x="${m.l + 4}" y="${(Y(c.ref.y) - 6).toFixed(1)}">${esc(c.ref.label)}</text>`);
  }
  (c.marks || []).forEach(k => {
    if (k.i < 0 || k.i >= c.n) return;
    const x = X(k.i);
    o.push(`<line class="mk" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${m.t}" y2="${m.t + ph}"/>`);
    lab.push(`<text class="lbl" x="${(x > W * 0.7 ? x - 5 : x + 5).toFixed(1)}" y="${m.t + 12}"${x > W * 0.7 ? ' text-anchor="end"' : ''}>${esc(k.label)}</text>`);
  });
  o.push(`<line class="base" x1="${m.l}" x2="${W - m.r}" y1="${m.t + ph}" y2="${m.t + ph}"/>`);
  o.push(xTicks(c.x0, c.n, pw).map(([i, lab]) => `<text class="ax" x="${X(i).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(lab)}</text>`).join(''));
  c.series.forEach(s => {
    let d = '', on = false, first = null, last = null;
    s.v.forEach((v, i) => {
      if (v == null) { if (on && s.step) d += `H${(X(i) - (X(1) - X(0)) / 2).toFixed(1)}`; on = false; return; }
      const x = X(i).toFixed(1), y = Y(v).toFixed(1);
      if (!on) { d += `M${x} ${y}`; on = true; if (first == null) first = i; } else d += s.step ? `H${x}V${y}` : `L${x} ${y}`;
      last = i;
    });
    if (c.wash && first != null && !s.v.slice(first, last + 1).includes(null)) o.push(`<path class="wash" d="${d}V${(m.t + ph).toFixed(1)}H${X(first).toFixed(1)}Z"/>`);
    if (d) o.push(`<path class="ln ${s.cls}" d="${d}"/>`);
    if (last != null && (s.endDot || c.n === 1)) o.push(`<circle class="pt ${s.cls}" cx="${X(last).toFixed(1)}" cy="${Y(s.v[last]).toFixed(1)}" r="4.5"/>`);
  });
  o.push(lab.join(''));
  o.push(`<g class="hov" style="display:none"><line class="xh" y1="${m.t}" y2="${m.t + ph}"/>${c.series.map(s => `<circle class="pt ${s.cls}" r="4.5"/>`).join('')}</g></svg><div class="tip" hidden></div>`);
  box.innerHTML = o.join('');
  c._f = { W, H, m, pw, ph, X, Y };
  if (c._i != null) hover(box, c._i);
}
function drawBars(box, c) {
  const W = Math.max(200, box.clientWidth), H = Math.max(80, box.clientHeight || 180);
  const maxU = Math.max(1, ...c.up), maxD = Math.max(1, ...c.down);
  const m = { l: Math.max(nf(maxU).length, nf(maxD).length) * 7 + 12, r: 12, t: 10, b: 24 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const y0 = m.t + ph * (maxU / (maxU + maxD)), k = ph / (maxU + maxD);
  const slot = pw / c.n, w = Math.max(1, Math.min(24, slot - (slot >= 4 ? 2 : slot >= 2 ? 1 : 0)));
  const X = i => m.l + i * slot + (slot - w) / 2;
  const bar = (x, h, upward) => {
    if (h < 0.5) return '';
    const r = Math.min(4, w / 2, h), s = upward ? -1 : 1, e = y0 + s * h;
    return `M${x.toFixed(1)} ${y0.toFixed(1)}V${(e - s * r).toFixed(1)}Q${x.toFixed(1)} ${e.toFixed(1)} ${(x + r).toFixed(1)} ${e.toFixed(1)}H${(x + w - r).toFixed(1)}Q${(x + w).toFixed(1)} ${e.toFixed(1)} ${(x + w).toFixed(1)} ${(e - s * r).toFixed(1)}V${y0.toFixed(1)}Z`;
  };
  const up = c.up.map((v, i) => bar(X(i), v * k, true)).join(''), dn = c.down.map((v, i) => bar(X(i), v * k, false)).join('');
  const lab = (v, y) => `<text class="ax" x="${m.l - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end">${esc(nf(v))}</text>`;
  const ticks = xTicks(c.x0, c.days, pw).map(([d, l]) => `<text class="ax" x="${(m.l + ((d + 0.5) / c.days) * pw).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(l)}</text>`).join('');
  box.innerHTML = `<svg width="${W}" height="${H}" aria-hidden="true"><g class="g"><line x1="${m.l}" x2="${W - m.r}" y1="${m.t}" y2="${m.t}"/><line x1="${m.l}" x2="${W - m.r}" y1="${m.t + ph}" y2="${m.t + ph}"/></g>
${lab(maxU, m.t)}${lab(maxD, m.t + ph)}<path class="bar-up" d="${up}"/><path class="bar-down" d="${dn}"/><line class="base" x1="${m.l}" x2="${W - m.r}" y1="${y0.toFixed(1)}" y2="${y0.toFixed(1)}"/>${ticks}
<g class="hov" style="display:none"><rect class="xh" fill="none" y="${m.t}" height="${ph}"/></g></svg><div class="tip" hidden></div>`;
  c._f = { W, H, m, pw, ph, X: i => m.l + (i + 0.5) * slot, slot };
  if (c._i != null) hover(box, c._i);
}
function hover(box, i) {
  const c = CH.get(box), f = c && c._f;
  if (!f) return;
  const g = $('.hov', box), tip = $('.tip', box);
  if (!g || !tip) return;
  if (i == null) { c._i = null; g.style.display = 'none'; tip.hidden = true; return; }
  i = Math.max(0, Math.min(c.n - 1, i));
  c._i = i;
  const x = f.X(i);
  g.style.display = '';
  if (c.kind === 'bars') {
    const r = $('rect', g);
    r.setAttribute('x', (x - f.slot / 2).toFixed(1)); r.setAttribute('width', Math.max(1, f.slot).toFixed(1));
  } else {
    const l = $('line', g);
    l.setAttribute('x1', x.toFixed(1)); l.setAttribute('x2', x.toFixed(1));
    $$('circle', g).forEach((p, k) => {
      const v = c.series[k].v[i];
      p.style.display = v == null ? 'none' : '';
      if (v != null) { p.setAttribute('cx', x.toFixed(1)); p.setAttribute('cy', f.Y(v).toFixed(1)); }
    });
  }
  const info = c.tip(i);
  tip.textContent = '';
  const b = document.createElement('b'); b.textContent = info.title; tip.append(b);
  info.rows.forEach(([k, v]) => {
    const r = document.createElement('div'); r.className = 'r';
    const a = document.createElement('span'); a.textContent = k;
    const z = document.createElement('span'); z.textContent = v;
    r.append(a, z); tip.append(r);
  });
  tip.hidden = false;
  const tw = tip.offsetWidth, left = x + 14 + tw > f.W ? x - 14 - tw : x + 14;
  tip.style.left = `${Math.max(0, left)}px`;
  tip.style.top = `${f.m.t}px`;
}
function bindChart(box) {
  const at = e => {
    const c = CH.get(box), f = c && c._f;
    if (!f) return null;
    const x = e.clientX - box.getBoundingClientRect().left;
    return c.kind === 'bars' ? Math.floor((x - f.m.l) / f.slot) : Math.round(((x - f.m.l) / f.pw) * (c.n - 1));
  };
  box.addEventListener('pointermove', e => { const i = at(e); if (i != null) hover(box, i); });
  box.addEventListener('pointerdown', e => { const i = at(e); if (i != null) hover(box, i); });
  box.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hover(box, null); });
  box.addEventListener('blur', () => hover(box, null));
  box.addEventListener('keydown', e => {
    const c = CH.get(box);
    if (!c) return;
    const step = e.shiftKey ? 7 : 1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const r = e.key === 'ArrowRight';
      hover(box, (c._i ?? (r ? -1 : c.n)) + (r ? step : -step));
    } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); hover(box, e.key === 'Home' ? 0 : c.n - 1); }
    else if (e.key === 'Escape' && c._i != null) { e.preventDefault(); hover(box, null); }
  });
}
function spark(vals) {
  const pts = vals.map((v, i) => [i, v]).filter(p => p[1] != null);
  if (pts.length < 2) return '';
  const lo = Math.min(...pts.map(p => p[1])), hi = Math.max(...pts.map(p => p[1])), n = vals.length - 1 || 1;
  const X = i => (i / n) * 72, Y = v => (hi === lo ? 10 : 18 - ((v - lo) / (hi - lo)) * 16);
  let d = '', prev = -2;
  pts.forEach(([i, v]) => { d += i === prev + 1 && d ? `H${X(i).toFixed(1)}V${Y(v).toFixed(1)}` : `M${X(i).toFixed(1)} ${Y(v).toFixed(1)}`; prev = i; });
  const [li, lv] = pts[pts.length - 1];
  return `<svg viewBox="0 0 72 20" aria-hidden="true"><path d="${d}"/><circle cx="${X(li).toFixed(1)}" cy="${Y(lv).toFixed(1)}" r="2.2"/></svg>`;
}

/* ================================================================ header / nav */
function applyLang() {
  document.documentElement.lang = S.lang === 'zh' ? 'zh-CN' : S.lang;
  $$('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
  $$('[data-tp]').forEach(el => { el.placeholder = t(el.dataset.tp); });
  $$('.lang button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === S.lang)));
  $('#pdClose').setAttribute('aria-label', t('close'));
  document.title = t('brand');
}
function setHero(h, sub) { $('#headline').textContent = h; $('#subline').innerHTML = sub || ''; }

const VIEWS = ['deals', 'market', 'compare', 'prefs'];
function route() {
  const h = location.hash.replace('#', '');
  S.view = VIEWS.includes(h) ? h : 'deals';
  $$('.view').forEach(v => { v.hidden = v.id !== `v-${S.view}`; });
  $$('.tabs a').forEach(a => { if (a.dataset.view === S.view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (a11yReady) { if (a11yReady.view !== S.view) window.scrollTo(0, 0); a11yReady.view = S.view; }
  render();
}
let a11yReady = null;

function render() {
  if (!S.meta) return;
  if (S.view === 'deals') renderDeals();
  else if (S.view === 'market') renderMarket();
  else if (S.view === 'compare') renderCompare();
  else renderPrefs();
  const g = S.meta.generated;
  $('#updated').textContent = g ? `${S.lang === 'zh' ? '数据生成于' : S.lang === 'nl' ? 'Data van' : 'Data from'} ${fupdated(g)}` : '';
}

/* ================================================================ deals */
function dealFilter() {
  const D = S.deals, q = fold(D.q).trim().split(/\s+/).filter(Boolean);
  return S.promos.filter(p => {
    if (D.stores.length && !D.stores.includes(p.s)) return false;
    if (D.cats.length && !D.cats.includes(p.cat)) return false;
    if (q.length) {
      const k = p._k || (p._k = fold(`${p.title} ${p.sub || ''} ${p.label || ''} ${store(p.s).name} ${catName(p.cat)}`));
      if (!q.every(w => k.includes(w))) return false;
    }
    return true;
  });
}
function dealSort(list, byCatFirst) {
  const D = S.deals;
  const c = {
    prio: (a, b) => (byCatFirst ? prioIdx(a.cat) - prioIdx(b.cat) : 0) || orderIdx(a.s) - orderIdx(b.s) || (b.pct || 0) - (a.pct || 0),
    pct: (a, b) => (b.pct || 0) - (a.pct || 0) || orderIdx(a.s) - orderIdx(b.s),
    price: (a, b) => (a.price ?? 1e9) - (b.price ?? 1e9),
    end: (a, b) => (a.to || '9').localeCompare(b.to || '9') || orderIdx(a.s) - orderIdx(b.s),
  }[D.sort];
  return list.slice().sort(c);
}
function card(p) {
  const w = when(p);
  const flags = (p.flags || []).map(f => `<span class="flag">${esc(flagTxt(f))}</span>`).join('');
  // the sticker already says "-50%" or "50% korting": no second badge with the same number
  const pct = p.pct && p.pct >= 5 && !(p.label || '').includes(`${p.pct}%`) ? `<span class="pct">-${p.pct}%</span>` : '';
  const label = p.label ? `<span class="stk">${esc(p.label)}</span>` : '';
  const n = p.n > 1 ? `${p.sub ? ' · ' : ''}${esc(t('variety', p.n))}` : '';
  // "1+1 gratis" offers often publish only the regular price: show it as the price, not struck through
  const price = p.price != null ? `<span class="now">${money(p.price)}</span>${p.was ? `<span class="was">${money(p.was)}</span>` : ''}`
    : p.was ? `<span class="now">${money(p.was)}</span>` : '';
  return `<a class="card" href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener">
<div class="pic"><span class="ph">${esc(catName(p.cat))}</span>${imgTag(p)}${label}${pct}</div>
<div class="body">${stChip(p.s)}<h3>${esc(p.title)}</h3>${p.sub || n ? `<p class="sub">${esc(p.sub || '')}${n}</p>` : ''}${flags}
<div class="prices">${price}</div>
${w.txt ? `<span class="when${w.soon ? ' soon' : ''}">${esc(w.txt)}</span>` : ''}</div></a>`;
}
// "★ my priorities" right on the deals page: × removes one, the panel under it adds, reorders and picks shops
function renderPrio() {
  const P = S.prefs, D = S.deals, cnt = {};
  S.promos.forEach(p => { cnt[p.cat] = (cnt[p.cat] || 0) + 1; });
  const cats = P.cats.filter(c => S.catMap[c]);
  $('#prio').innerHTML = `<span class="lbl">${esc(t('prio.label'))}</span>`
    + (cats.length ? cats.map(c => `<button type="button" class="pchip" data-unprio="${esc(c)}" aria-label="${esc(t('prio.remove', catName(c)))}">${esc(catName(c))} <b>${cnt[c] || 0}</b><span class="x" aria-hidden="true">×</span></button>`).join('')
      : `<span class="note">${esc(t('prio.none'))}</span>`)
    + `<button type="button" class="chip" id="prioEdit" aria-expanded="${D.edit}" aria-controls="prioPanel">${esc(t(D.edit ? 'prio.done' : 'prio.edit'))}</button>`
    + `<span class="shops">${esc(t('prio.mine'))}: ${P.mine.filter(id => S.stores.some(s => s.id === id)).map(id => `<span>${dot(id)}${esc(store(id).name)}</span>`).join('')}</span>`;
  const panel = $('#prioPanel');
  panel.hidden = !D.edit;
  if (!D.edit) { panel.innerHTML = ''; return; }
  const all = S.meta.categories.map(c => c.id).filter(id => id !== 'overig');
  const ids = S.prefs.order.filter(id => S.stores.some(s => s.id === id)).concat(S.stores.map(s => s.id).filter(id => !S.prefs.order.includes(id)));
  panel.innerHTML = `<h3>${esc(t('prio.cats'))} <small>· ${esc(t('prio.catsNote'))}</small></h3><div class="chips">${all.map(id => {
    const i = P.cats.indexOf(id);
    return `<button type="button" class="chip" data-pc="${esc(id)}" aria-pressed="${i >= 0}">${i >= 0 ? `<span class="ord">${i + 1}</span>` : ''}${esc(catName(id))} <span class="n">${cnt[id] || 0}</span></button>`;
  }).join('')}</div>
<h3>${esc(t('prio.shops'))} <small>· ${esc(t('prio.shopsNote'))}</small></h3><div class="chips">${ids.map(id => `<button type="button" class="chip" data-pm="${esc(id)}" aria-pressed="${P.mine.includes(id)}">${dot(id)}${esc(store(id).name)}</button>`).join('')}</div>
<button type="button" class="btn" id="prioDone">${esc(t('prio.done'))}</button>`;
}
function renderDealFilters() {
  const D = S.deals, counts = {};
  S.promos.forEach(p => { counts[p.s] = (counts[p.s] || 0) + 1; });
  const sids = S.stores.map(s => s.id).filter(id => counts[id]).sort((a, b) => orderIdx(a) - orderIdx(b));
  const mineOn = D.stores.length && D.stores.length === S.prefs.mine.filter(id => counts[id]).length && D.stores.every(id => S.prefs.mine.includes(id));
  $('#dstores').innerHTML = `<button type="button" class="chip" data-st="" aria-pressed="${!D.stores.length}">${esc(t('all'))} <span class="n">${S.promos.length}</span></button>`
    + `<button type="button" class="chip star" data-st="*mine" aria-pressed="${!!mineOn}">${esc(t('mine'))}</button>`
    + sids.map(id => `<button type="button" class="chip" data-st="${esc(id)}" aria-pressed="${D.stores.includes(id)}">${dot(id)}${esc(store(id).name)} <span class="n">${counts[id]}</span></button>`).join('');
  const base = S.promos.filter(p => !D.stores.length || D.stores.includes(p.s)), cc = {};
  base.forEach(p => { cc[p.cat] = (cc[p.cat] || 0) + 1; });
  const cats = S.meta.categories.map(c => c.id).filter(id => cc[id]).sort((a, b) => prioIdx(a) - prioIdx(b));
  $('#dcats').innerHTML = `<button type="button" class="chip" data-cat="" aria-pressed="${!D.cats.length}">${esc(t('all'))}</button>`
    + cats.map(id => `<button type="button" class="chip${S.prefs.cats.includes(id) ? ' star' : ''}" data-cat="${esc(id)}" aria-pressed="${D.cats.includes(id)}">${esc(catName(id))} <span class="n">${cc[id]}</span></button>`).join('');
  $('#dsort').value = D.sort;
  $('#gcat').setAttribute('aria-pressed', String(D.group === 'cat'));
  $('#gstore').setAttribute('aria-pressed', String(D.group === 'store'));
}
function renderDeals() {
  const D = S.deals, list = dealFilter();
  renderPrio();
  renderDealFilters();
  const nStores = new Set(S.promos.map(p => p.s)).size;
  setHero(t('dealsHead', nf(S.promos.length)), t('dealsSub', nStores, esc(fupdated(S.meta.generated))));

  const out = [];
  const nPrio = S.promos.filter(p => S.prefs.cats.includes(p.cat)).length;
  const best = S.promos.reduce((m, p) => (p.pct || 0) > (m ? m.pct || 0 : 0) ? p : m, null);
  if (!D.q && !D.cats.length && !D.stores.length) {
    out.push(`<div class="figs" style="margin-top:18px"><div class="fig"><b>${nf(S.promos.length)}</b><span>${esc(t('kpiDeals'))}</span></div>
<div class="fig"><b>${nStores}</b><span>${esc(t('kpiStores'))}</span></div>
<div class="fig"><b>${nf(nPrio)}</b><span>★ ${esc(t('kpiPrio'))}</span></div>
${best ? `<div class="fig"><b>-${best.pct}%</b><span>${esc(t('kpiBest'))} · ${esc(store(best.s).name)} ${esc(best.title)}</span></div>` : ''}</div>`);
  }
  // shops the user cares about that have no offers this week (AH blocks cloud servers): say so instead of hiding it
  const gone = S.prefs.mine.filter(id => S.stores.some(s => s.id === id) && !S.promos.some(p => p.s === id));
  if (gone.length && (!D.stores.length || D.stores.some(id => gone.includes(id)))) {
    out.push(`<p class="notice"><span>${esc(t('missing', gone.map(id => store(id).name).join(S.lang === 'zh' ? '、' : ', '), gone.length))}</span>${gone.map(id => store(id).promoUrl
      ? `<a href="${esc(safeUrl(store(id).promoUrl))}" target="_blank" rel="noopener">${esc(store(id).name)} ${esc(t('more'))} ↗</a>` : '').join('')}</p>`);
  }
  if (!list.length) out.push(`<p class="empty">${esc(t('empty'))}</p>`);

  let groups;
  if (D.group === 'store') {
    const by = {};
    dealSort(list, true).forEach(p => (by[p.s] = by[p.s] || []).push(p));
    groups = Object.keys(by).sort((a, b) => orderIdx(a) - orderIdx(b)).map(id => ({
      key: `s:${id}`, title: store(id).name, items: by[id], star: S.prefs.mine.includes(id), link: store(id).promoUrl, shop: id,
    }));
  } else {
    const by = {};
    dealSort(list, false).forEach(p => (by[p.cat] = by[p.cat] || []).push(p));
    const order = S.meta.categories.map(c => c.id);
    groups = Object.keys(by).sort((a, b) => (D.sort === 'prio' ? prioIdx(a) - prioIdx(b) : 0) || order.indexOf(a) - order.indexOf(b)).map(c => ({
      key: `c:${c}`, title: catName(c), items: by[c], star: S.prefs.cats.includes(c),
    }));
  }
  const filtered = D.q || D.cats.length;
  for (const g of groups) {
    const limit = D.open[g.key] || filtered || g.star ? 1e9 : 12;
    const shown = g.items.slice(0, limit);
    out.push(`<section class="sec"><header>${g.shop ? dot(g.shop) : ''}<h2>${esc(g.title)}</h2><span class="count">${g.items.length}</span>${g.star ? `<span class="tag">★ ${esc(t('star'))}</span>` : ''}${g.link ? `<a class="more" href="${esc(safeUrl(g.link))}" target="_blank" rel="noopener">${esc(t('more'))} ↗</a>` : ''}</header>
<div class="grid">${shown.map(card).join('')}</div>
${g.items.length > shown.length ? `<button type="button" class="loadmore" data-open="${esc(g.key)}">${esc(t('showAll', g.items.length))}</button>` : ''}</section>`);
  }
  $('#dgrid').innerHTML = out.join('');
  packWatch();
}

/* ================================================================ market */
function renderMarket() {
  const X = S.index, body = $('#v-market .wrap');
  if (X === undefined) {
    setHero(t('m.loading'), '');
    loadIndex().then(() => { if (S.view === 'market') renderMarket(); });
    return;
  }
  if (!X || !Array.isArray(X.all) || !X.all.length) {
    setHero(t('m.none'), esc(t('m.noneSub')));
    body.hidden = true;
    return;
  }
  body.hidden = false;
  pruneCharts();
  const a = X.all, end = a.length - 1, R = S.mk.range;
  const s = R ? Math.max(0, end - R) : 0, len = end - s + 1, day = i => X.start + s + i;
  const chg = (arr, i0, i1) => (arr[i0] && arr[i1] ? (arr[i1] / arr[i0]) * 100 - 100 : null);
  const live = Object.values(X.shops).filter(v => X.end - v.last <= 14);
  const tracked = live.reduce((n, v) => n + v.n, 0);
  // the shops that have a reading inside the range: the index of this range is made of these alone
  const cover = S.stores.filter(x => X.shops[x.id] && X.shops[x.id].last > X.start + s && X.shops[x.id].first < X.end).map(x => x.name);
  setHero(t('m.head', R, chg(a, s, end), fmonth(X.start)), t('m.sub', nf(a[end], 1), esc(fday(X.start)), esc(nf(tracked)), esc(fday(X.end))) + (cover.length ? ` · ${esc(t('m.cover', cover))}` : ''));
  $$('#mrange button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.r === R)));
  const back = d => chg(a, Math.max(0, end - d), end);
  $('#mfigs').innerHTML = [[nf(a[end], 1), t('m.fig.idx')], [delta(back(7)), t('m.fig.7')], [delta(back(30)), t('m.fig.30')], [delta(back(365)), t('m.fig.365')],
    [nf(tracked), t('m.fig.n')], [nf(X.changes || 0), t('m.fig.ch')]].map(([v, l]) => `<div class="fig"><b>${v}</b><span>${esc(l)}</span></div>`).join('');

  // the index itself
  const av = a.slice(s);
  $('#mchart').setAttribute('aria-label', `${t('m.all')}: ${fday(day(0))} ${nf(av[0], 1)} → ${fday(day(len - 1))} ${nf(av[len - 1], 1)}`);
  chart($('#mchart'), {
    x0: X.start + s, n: len, wash: true, fy: (v, d) => nf(v, d),
    series: [{ v: av, cls: 'main', endDot: true }],
    ref: { y: av[0], label: t('m.base', fday(day(0))) },
    tip: i => ({ title: fday(day(i)), rows: [[t('tip.idx'), nf(av[i], 2)], ...(i ? [[t('tip.chg'), fpct((av[i] / av[i - 1]) * 100 - 100)]] : []),
      [t('m.ups'), nf(X.up[s + i] || 0)], [t('m.downs'), nf(X.down[s + i] || 0)]] }),
  });
  // the same numbers as a table (a row a week or so for long ranges)
  const tb = $('#mtablebox');
  tb.hidden = !S.mk.table;
  $('#mtable').setAttribute('aria-pressed', String(S.mk.table));
  if (S.mk.table) {
    const st = Math.max(1, Math.ceil(len / 150)), rows = [];
    const sum = (arr, i0, i1) => arr.slice(i0, i1).reduce((x, y) => x + y, 0);
    for (let i = len - 1; i >= 0; i -= st) {
      const j = Math.max(0, i - st);
      rows.push(`<tr><td>${esc(fday(day(i)))}</td><td class="r">${nf(av[i], 2)}</td><td class="r">${i ? fpct((av[i] / av[j]) * 100 - 100) : ''}</td><td class="r">${nf(sum(X.up, s + j + 1, s + i + 1))}</td><td class="r">${nf(sum(X.down, s + j + 1, s + i + 1))}</td></tr>`);
    }
    const th = t('m.tableTh');
    tb.innerHTML = `<table class="data"><thead><tr>${th.map((h, k) => `<th${k ? ' class="r"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  }

  // rises and falls (summed into at most about 90 bars)
  const bin = Math.max(1, Math.ceil(len / 90)), nb = Math.ceil(len / bin), ups = [], dns = [];
  for (let b = 0; b < nb; b++) {
    const i0 = s + b * bin, i1 = Math.min(s + len, i0 + bin);
    ups.push(X.up.slice(i0, i1).reduce((x, y) => x + y, 0));
    dns.push(X.down.slice(i0, i1).reduce((x, y) => x + y, 0));
  }
  $('#mbreadthNote').textContent = bin > 1 ? t('m.binned', bin) : '';
  chart($('#mbreadth'), {
    kind: 'bars', x0: X.start + s, days: len, n: nb, up: ups, down: dns,
    tip: b => {
      const d0 = day(b * bin), d1 = day(Math.min(len - 1, b * bin + bin - 1));
      return { title: d0 === d1 ? fday(d0) : `${fday(d0, false)} – ${fday(d1)}`, rows: [[t('m.ups'), nf(ups[b])], [t('m.downs'), nf(dns[b])]] };
    },
  });

  // small multiples: each shop against the market, both 100 where the shop's line starts in this range
  const panels = S.stores.map(x => x.id).filter(id => X.shops[id]).map(id => {
    // no reading inside the range (the index carries a shop's last price on for a while): nothing to draw
    if (X.shops[id].last <= X.start + s) return { id, v: null };
    const v = X.shops[id].v.slice(s), j0 = v.findIndex((x, i) => x != null && av[i] != null);
    if (j0 < 0 || v.filter(x => x != null).length < 2) return { id, v: null };
    return { id, v: v.map(x => (x == null ? null : (x / v[j0]) * 100)), m: av.map((x, i) => (i < j0 ? null : (x / av[j0]) * 100)) };
  });
  let lo = 100, hi = 100;
  panels.forEach(p => { if (p.v) [...p.v, ...p.m].forEach(x => { if (x != null) { lo = Math.min(lo, x); hi = Math.max(hi, x); } }); });
  const pad = (hi - lo) * 0.08 || 0.5;
  $('#mshops').innerHTML = panels.map(p => {
    const info = X.shops[p.id], src = info.src || [], sw = src.length > 1 ? src[src.length - 1] : null;
    const stale = X.end - info.last > 14;
    const note = [stale ? t('m.stopped', fday(info.last)) : t('m.upto', fday(info.last)), sw ? t('m.switch', fday(sw[0])) : src[0] ? T[S.lang].src[src[0][1]] || '' : ''].filter(Boolean).join(' · ');
    const last = p.v ? p.v.filter(x => x != null).pop() : null;
    return `<div class="sm"><h3>${dot(p.id)}${esc(store(p.id).name)}<span class="chg">${p.v ? delta(last - 100) : ''}</span></h3><p>${esc(note)}</p>
${p.v ? `<figure class="chart" id="sm-${esc(p.id)}" tabindex="0" aria-label="${esc(store(p.id).name)}"></figure>` : `<div class="gone">${esc(info.first > X.end - 3 ? t('m.short', fday(info.first)) : t('m.gone', fday(info.last)))}</div>`}</div>`;
  }).join('');
  panels.forEach(p => {
    if (!p.v) return;
    chart($(`#sm-${CSS.escape(p.id)}`), {
      x0: X.start + s, n: len, compact: true, yr: [lo - pad, hi + pad], fy: (v, d) => nf(v, d),
      series: [{ v: p.m, cls: 'ref' }, { v: p.v, cls: 'main', endDot: true }],
      tip: i => ({ title: fday(day(i)), rows: [[store(p.id).name, p.v[i] == null ? '—' : nf(p.v[i], 1)], [t('tip.mkt'), p.m[i] == null ? '—' : nf(p.m[i], 1)]] }),
    });
  });

  // categories: change over the range as diverging bars
  const cats = Object.entries(X.cats || {}).map(([c, v]) => ({ c, x: chg(v.v, s, end) })).filter(r => r.x != null && S.catMap[r.c]);
  cats.sort((p, q) => q.x - p.x);
  const mx = Math.max(0.1, ...cats.map(r => Math.abs(r.x)));
  $('#mcatsNote').textContent = t('m.catsNote');
  $('#mcats').innerHTML = cats.map(r => {
    const w = (Math.abs(r.x) / mx) * 34, up = r.x >= 0;
    return `<div class="cb"><span class="nm${S.prefs.cats.includes(r.c) ? ' star' : ''}">${esc(catName(r.c))}</span><span class="tr"><span class="cbar ${up ? 'up' : 'down'}" style="width:${w.toFixed(1)}%"></span><span class="v" style="${up ? `left:calc(50% + ${w.toFixed(1)}% + 6px)` : `right:calc(50% + ${w.toFixed(1)}% + 6px)`}">${fpct(r.x, 1)}</span></span></div>`;
  }).join('');

  // the week's movers
  const mv = X.movers || {}, ups2 = mv.up || [], dns2 = mv.down || [];
  $('#mmoversNote').textContent = mv.since != null ? t('m.moversNote', fday(mv.since)) : '';
  const li = (m, k) => `<li><button type="button" data-mv="${k}"><span class="t">${esc(m.n)}</span><span class="m">${stChip(m.s)}${m.z ? `<span>${esc(m.z)}</span>` : ''}<span>${esc(fday(m.d, false))}</span></span><span class="p"><b>${delta((m.b / m.a) * 100 - 100, 0)}</b><small>${cents(m.a)} → ${cents(m.b)}</small></span></button></li>`;
  S.mk.movers = [...ups2, ...dns2];
  $('#mup').innerHTML = ups2.map((m, k) => li(m, k)).join('') || `<li class="note">${esc(t('m.noMovers'))}</li>`;
  $('#mdown').innerHTML = dns2.map((m, k) => li(m, ups2.length + k)).join('') || `<li class="note">${esc(t('m.noMovers'))}</li>`;
}

/* ================================================================ compare */
function translate(q) {
  let rest = q.trim(), out = '';
  const parts = [], cjk = /[㐀-鿿]/;
  if (!cjk.test(rest)) return { tokens: tok(rest), shown: '' };
  while (rest.length) {
    const ch = rest[0];
    if (!cjk.test(ch)) { out += ch; rest = rest.slice(1); continue; }
    const k = ZH_KEYS.find(x => rest.startsWith(x));
    if (k) { out += ` ${ZH[k]} `; parts.push(ZH[k]); rest = rest.slice(k.length); } else rest = rest.slice(1);
  }
  return { tokens: tok(out), shown: parts.join(' + ') };
}
function tok(s) {
  // words; a word with "|" means any of; multi-word alternatives keep their spaces
  return fold(s).split(/\s+(?![^|]*\|)/).map(w => w.trim()).filter(Boolean)
    .flatMap(w => (w.includes('|') ? [w.split('|').map(x => x.trim()).filter(Boolean)] : w.split(/[^a-z0-9&'+-]+/).filter(x => x.length > 1).map(x => [x])));
}
function search(q, ids) {
  const { tokens, shown } = translate(q);
  if (!tokens.length) return { shown, rows: [] };
  const pool = ids.flatMap(id => S.products[id] || []);
  const wb = (k, w) => new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(k);
  let rows = pool.filter(p => tokens.every(alts => alts.some(a => p.key.includes(a))));
  const strict = rows.filter(p => tokens.every(alts => alts.some(a => wb(p.key, a))));
  if (strict.length >= 6) rows = strict;
  return { shown, rows };
}
function unitTxt(p) {
  if (p.unitPrice == null || !p.unit) return '';
  return `${money(p.unitPrice)}${(T[S.lang].perUnit || T.zh.perUnit)[p.unit] || ''}`;
}
function row(p, i) {
  const now = p.promoPrice && p.promoPrice < p.price ? p.promoPrice : p.price, old = staleDay(p.s);
  return `<button type="button" class="item" data-pi="${i}">
<span class="thumb"><span class="ph">${esc(catName(p.cat))}</span>${imgTag(p)}</span>
<span><span class="t">${esc(p.name)}</span><span class="m">${stChip(p.s)}${p.size ? `<span>${esc(p.size)}</span>` : ''}${p.promo ? `<span class="promo">${esc(p.promo)}</span>` : ''}${old != null ? `<span class="stale">${esc(t('old', fmonth(old)))}</span>` : `<span class="spark" data-s="${esc(p.s)}" data-k="${esc(hkey(p.s, p.id))}"></span>`}</span></span>
<span class="p"><b>${money(now)}</b>${now !== p.price ? `<small><s>${money(p.price)}</s></small>` : ''}<small>${esc(unitTxt(p))}</small></span></button>`;
}
// a sparkline of the last half year and the change against 30 days ago, once the shop's history is in
function fillSparks() {
  const shops = [...new Set($$('#cmp .spark:empty').map(e => e.dataset.s))];
  shops.forEach(sid => hist(sid).then(h => {
    if (!h) return;
    const last = h.days[h.days.length - 1];
    $$(`#cmp .spark[data-s="${CSS.escape(sid)}"]:empty`).forEach(e => {
      const vals = daily(h.p[e.dataset.k], S.end - 179, S.end, last), sv = spark(vals);
      if (!sv) return;
      const a = vals[vals.length - 31], b = vals[vals.length - 1];
      e.innerHTML = sv + (a && b && a !== b ? `${delta((b / a) * 100 - 100, 0)} ${esc(t('d30'))}` : '');
    });
  }));
}
function cmpStores() {
  const avail = S.stores.filter(s => (s.products || 0) > 0).map(s => s.id).sort((a, b) => orderIdx(a) - orderIdx(b));
  if (!S.cmp.stores) S.cmp.stores = avail.filter(id => S.prefs.mine.includes(id));
  if (!S.cmp.stores.length) S.cmp.stores = avail.slice(0, 4);
  return avail;
}
function renderCompare() {
  const C = S.cmp, avail = cmpStores();
  const total = S.stores.reduce((a, s) => a + (s.products || 0), 0);
  setHero(t('cmpHead'), t('cmpSub', nf(total), avail.length));
  $('#cstores').innerHTML = avail.map(id => `<button type="button" class="chip" data-cs="${esc(id)}" aria-pressed="${C.stores.includes(id)}">${dot(id)}${esc(store(id).name)} <span class="n">${nf(store(id).products || 0)}</span></button>`).join('');
  $('#cpromo').checked = C.promo;
  $('#csort').value = C.sort;
  if ($('#cq') !== document.activeElement) $('#cq').value = C.q;
  const old = C.stores.filter(id => staleDay(id) != null);
  $('#cstale').textContent = old.length ? t('oldNote', old.map(id => `${store(id).name} (${fmonth(staleDay(id))})`).join(S.lang === 'zh' ? '、' : ', ')) : '';
  const missing = C.stores.filter(id => !S.products[id]);
  if (missing.length) {
    $('#cmp').innerHTML = '';
    loadProducts(missing).then(() => { if (S.view === 'compare') renderCompare(); });
    return;
  }
  if (!C.q && !C.cat) { $('#chint').textContent = ''; $('#cmp').innerHTML = cmpIntro(); return; }

  let shown = '', rows;
  if (C.cat && !C.q) rows = C.stores.flatMap(id => S.products[id] || []).filter(p => p.cat === C.cat);
  else ({ shown, rows } = search(C.q, C.stores));
  $('#chint').textContent = shown ? t('translated', shown) : '';
  if (C.promo) rows = rows.filter(p => p.promo || (p.promoPrice && p.promoPrice < p.price));
  if (!rows.length) { $('#cmp').innerHTML = `<p class="empty">${esc(t('none'))}</p>`; return; }

  // bars compare like with like: the category and the unit most results share
  // ("kipfilet" also finds ready meals with chicken; those should not win the chicken-breast bar)
  const catN = {};
  rows.forEach(p => { catN[p.cat] = (catN[p.cat] || 0) + 1; });
  const topCat = Object.keys(catN).sort((a, b) => catN[b] - catN[a])[0];
  let pool = rows.filter(p => p.cat === topCat);
  if (new Set(pool.map(p => p.s)).size < 2) pool = rows;
  const uc = {};
  pool.forEach(p => { if (p.unitPrice != null && p.unit) uc[p.unit] = (uc[p.unit] || 0) + 1; });
  const unit = Object.keys(uc).sort((a, b) => uc[b] - uc[a])[0];
  const byStore = {};
  pool.forEach(p => {
    if (p.unit !== unit || p.unitPrice == null) return;
    const b = byStore[p.s];
    if (!b || p.unitPrice < b.unitPrice) byStore[p.s] = p;
  });
  const best = Object.values(byStore).sort((a, b) => a.unitPrice - b.unitPrice);
  const max = best.length ? best[best.length - 1].unitPrice : 1;
  const bars = best.length > 1 ? `<div class="bars"><h2>${esc(t('cheapest'))} <small>${esc(pool !== rows ? catName(topCat) : '')} ${esc((T[S.lang].perUnit || {})[unit] || '')}</small></h2>${best.map((p, i) => {
    const od = staleDay(p.s);
    return `<div class="brow${i === 0 ? ' best' : ''}">${stChip(p.s)}<div class="track"><div class="fill" style="width:${Math.max(8, (p.unitPrice / max) * 100).toFixed(1)}%"></div><div class="tlabel"><span>${esc(p.name)}${od != null ? ` · ${esc(t('old', fmonth(od)))}` : ''}</span><b>${esc(unitTxt(p))}</b></div></div></div>`;
  }).join('')}</div>` : '';

  const key = C.sort === 'unit' ? (p => (p.unit === unit && p.unitPrice != null ? p.unitPrice : 1e6 + (p.unitPrice ?? 1e6))) : (p => p.promoPrice || p.price || 1e9);
  rows.sort((a, b) => key(a) - key(b) || prioIdx(a.cat) - prioIdx(b.cat) || orderIdx(a.s) - orderIdx(b.s));
  const lim = C.limit || 80;
  C.rows = rows.slice(0, lim);
  $('#cmp').innerHTML = `${bars}<div class="res"><h2>${esc(t('results', nf(rows.length)))}</h2><div class="list">${C.rows.map(row).join('')}</div>
${rows.length > lim ? `<button type="button" class="loadmore" id="cmore">${esc(t('showAll', nf(rows.length)))}</button>` : ''}</div>`;
  packWatch();
  fillSparks();
}
function cmpIntro() {
  const cats = S.meta.categories.map(c => c.id).filter(id => id !== 'overig').sort((a, b) => prioIdx(a) - prioIdx(b));
  return `<h2 class="sub-h">${esc(t('popular'))}</h2><div class="row">${POPULAR.map(([zh, nl]) => `<button type="button" class="chip" data-q="${esc(S.lang === 'zh' ? zh : nl)}">${esc(S.lang === 'zh' ? `${zh} · ${nl}` : nl)}</button>`).join('')}</div>
<h2 class="sub-h">${esc(t('browse'))}</h2><div class="cats-intro">${cats.map(id => `<button type="button" class="cat-tile${S.prefs.cats.includes(id) ? ' star' : ''}" data-ccat="${esc(id)}">${esc(catName(id))}<small>${esc(S.lang === 'zh' ? (S.catMap[id] || {}).nl || '' : '')}</small></button>`).join('')}</div>`;
}

/* ================================================================ product drawer */
// p: a product from the price lists, or a mover from the index ({s, k, n, z, u, c})
function openProduct(p) {
  if (!p) return;
  S.pd.p = p;
  S.pd.k = p.k || hkey(p.s, p.id);
  const dlg = $('#pd'), url = p.url || p.u;
  $('#pdPic').innerHTML = p.img ? `<span class="ph">${esc(catName(p.cat || p.c || ''))}</span>${imgTag(p)}` : '';
  $('#pdPic').hidden = !p.img;
  $('#pdTitle').textContent = p.name || p.n || '';
  $('#pdMeta').innerHTML = stChip(p.s);
  $('#pdSub').innerHTML = [p.size || p.z ? `<span>${esc(p.size || p.z)}</span>` : '', p.unitPrice != null ? `<span>${esc(unitTxt(p))}</span>` : '',
    url ? `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener">${esc(t('pd.open', store(p.s).name))}</a>` : ''].join('');
  $('#pdFigs').innerHTML = '';
  $('#pdNote').textContent = t('pd.loading');
  $('#pdTable').innerHTML = '';
  $('#pdLegend').innerHTML = '';
  $('#pdChart').innerHTML = '';
  if (!dlg.open) dlg.showModal();
  hist(p.s).then(h => { if (S.pd.p === p) renderProduct(h); });
}
function renderProduct(h) {
  const p = S.pd.p, k = S.pd.k, v = h && h.p[k];
  $$('#pdRange button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.r === S.pd.range)));
  if (!v) { $('#pdNote').textContent = t('pd.none'); $('#pdChart').innerHTML = ''; return; }
  const last = h.days[h.days.length - 1], first = v[0], end = Math.max(S.end, last);
  const d0 = S.pd.range ? Math.max(first, end - S.pd.range) : first;
  const vals = daily(v, d0, end, last), q = h.q && h.q[k], qv = q ? daily(q, d0, end, last) : null;
  const hasQ = !!qv && qv.some(x => x != null);
  const known = vals.filter(x => x != null);
  const cur = [...vals].reverse().find(x => x != null);
  const stale = end - last > FILL_DAYS;
  const lo = known.length ? Math.min(...known) : null, hi = known.length ? Math.max(...known) : null;
  const avg = known.length ? known.reduce((x, y) => x + y, 0) / known.length : null;
  // a change is a new price against the last known one, also when the product was gone in between
  let changes = 0;
  for (let j = 0, prev = 0; j < v.length; j += 2) {
    const c = v[j + 1];
    if (!c) continue;
    if (prev && c !== prev && v[j] >= d0) changes++;
    prev = c;
  }
  const at = x => d0 + vals.indexOf(x);
  $('#pdFigs').innerHTML = [[cur != null ? cents(cur) : '—', t(stale ? 'pd.last' : 'pd.now')],
    [lo != null ? cents(lo) : '—', `${t('pd.low')}${lo != null ? ` · ${fday(at(lo))}` : ''}`],
    [hi != null ? cents(hi) : '—', `${t('pd.high')}${hi != null ? ` · ${fday(at(hi))}` : ''}`],
    [avg != null ? cents(Math.round(avg)) : '—', t('pd.avg')], [nf(changes), t('pd.changes')]]
    .map(([x, y]) => `<div class="fig"><b>${x}</b><span>${esc(y)}</span></div>`).join('');
  $('#pdLegend').innerHTML = hasQ ? `<span><i></i>${esc(t('pd.regular'))}</span><span><i class="promo"></i>${esc(t('pd.promo'))}</span>` : '';
  const marks = (h.src || []).slice(1).map(([d]) => ({ i: d - d0, label: t('pd.switch') }));
  chart($('#pdChart'), {
    x0: d0, n: end - d0 + 1, fy: c => cents(c),
    series: [{ v: vals, cls: 'main', step: true, endDot: true }, ...(hasQ ? [{ v: qv, cls: 'promo', step: true }] : [])],
    marks, nodataFrom: stale ? last + FILL_DAYS + 1 - d0 : null, nodataLabel: t('pd.nodata'),
    tip: i => {
      const rows = [[t('tip.price'), vals[i] == null ? t('pd.nodata') : cents(vals[i])]];
      if (hasQ && qv[i] != null) rows.push([t('tip.promo'), cents(qv[i])]);
      if (vals[i] != null) {
        let j = i - 1;
        while (j >= 0 && (vals[j] == null || vals[j] === vals[i])) j--;
        if (j >= 0) rows.push([t('tip.prev'), fpct((vals[i] / vals[j]) * 100 - 100, 1)]);
      }
      return { title: fday(d0 + i), rows };
    },
  });
  $('#pdChart').setAttribute('aria-label', `${p.name || p.n || ''}: ${fday(d0)} – ${fday(end)}`);
  $('#pdNote').textContent = stale ? t('pd.stale', store(p.s).name, fday(last)) : h.days.length < 2 || first === last ? t('pd.one') : t('pd.since', fday(first));
  // the log: every change, newest first
  const rows = [];
  for (let j = 0, pc = 0; j < v.length; j += 2) {
    const c = v[j + 1];
    rows.push(`<tr><td>${esc(fday(v[j]))}</td><td class="r">${c ? cents(c) : esc(t('pd.gone'))}</td><td class="r">${!j ? esc(t('pd.first')) : c && pc ? fpct((c / pc) * 100 - 100, 1) : ''}</td></tr>`);
    if (c) pc = c;
  }
  const th = t('pd.th');
  $('#pdTable').innerHTML = `<table class="data"><thead><tr><th>${esc(th[0])}</th><th class="r">${esc(th[1])}</th><th class="r">${esc(th[2])}</th></tr></thead><tbody>${rows.reverse().join('')}</tbody></table>`;
}

/* ================================================================ prefs */
function renderPrefs() {
  setHero(t('prefsHead'), esc(t('prefsSub')));
  $('#pcats').innerHTML = S.meta.categories.filter(c => c.id !== 'overig').map(c => {
    const i = S.prefs.cats.indexOf(c.id);
    return `<button type="button" class="chip" data-pc="${esc(c.id)}" aria-pressed="${i >= 0}">${i >= 0 ? `<span class="ord">${i + 1}</span>` : ''}${esc(catName(c.id))}</button>`;
  }).join('');
  const ids = S.prefs.order.filter(id => S.stores.some(s => s.id === id)).concat(S.stores.map(s => s.id).filter(id => !S.prefs.order.includes(id)));
  $('#pstores').innerHTML = ids.map((id, i) => {
    const s = store(id);
    return `<li><input type="checkbox" id="mine-${esc(id)}" data-mine="${esc(id)}" ${S.prefs.mine.includes(id) ? 'checked' : ''}>
<label for="mine-${esc(id)}">${stChip(id)}<small>${(s.promos || 0)} ${esc(t('deals'))}</small></label>
<button type="button" class="icon" data-mv="${esc(id)}" data-d="-1" aria-label="${esc(t('up'))}" ${i === 0 ? 'disabled' : ''}>↑</button>
<button type="button" class="icon" data-mv="${esc(id)}" data-d="1" aria-label="${esc(t('down'))}" ${i === ids.length - 1 ? 'disabled' : ''}>↓</button></li>`;
  }).join('');
  const th = t('th');
  $('#psrc').innerHTML = `<thead><tr>${th.map(x => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${S.stores.map(s => {
    const asof = pdate(s.pricesAsOf), old = staleDay(s.id) != null;
    return `<tr><td>${stChip(s.id)}</td><td>${nf(s.products || 0)}<small>${esc(t('src')[s.productSource] || t('src').none)}</small></td>
<td>${s.promos || 0}<small>${esc(t('src')[s.promoSource] || t('src').none)}</small></td><td class="${old ? 'warn' : ''}">${asof ? esc(fday(dayOf(asof))) : '—'}</td><td>${esc(fupdated(s.updated))}</td>
<td class="${s.status === 'ok' ? 'ok' : 'warn'}">${esc(t('status')[s.status] || s.status || '')}</td></tr>`;
  }).join('')}</tbody>`;
}

/* ================================================================ events */
// Pictures on the shops' own servers may be blocked (e.g. a sandbox's content policy):
// then only our saved photos are used, and cards turn compact if there are none at all.
function noRemote() {
  if (S.noRemote) return;
  S.noRemote = true;
  $$('img').forEach(i => { if (isRemote(i.getAttribute('src'))) i.remove(); else delete i.dataset.alt; });
  flatCards();
}
function flatCards() {
  document.body.classList.toggle('noimg', !!S.noRemote && !S.promos.some(p => localImg(p.img)));
}
function togglePrio(id) {
  const P = S.prefs;
  P.cats = P.cats.includes(id) ? P.cats.filter(x => x !== id) : P.cats.concat(id);
  savePrefs();
}
function toggleMine(id, on) {
  const P = S.prefs;
  P.mine = on ? [...new Set(P.mine.concat(id))] : P.mine.filter(x => x !== id);
  P.mine.sort((a, b) => orderIdx(a) - orderIdx(b));
  S.cmp.stores = null;
  savePrefs();
}
const refocus = sel => { const el = $(sel); if (el) el.focus(); return !!el; };
function bind() {
  window.addEventListener('hashchange', route);
  let remoteOk = 0, remoteBad = 0;
  document.addEventListener('load', e => {
    const im = e.target;
    if (im.tagName !== 'IMG') return;
    im.classList.add('ok');
    if (isRemote(im.getAttribute('src'))) remoteOk++;
  }, true);
  document.addEventListener('error', e => {
    const im = e.target;
    if (im.tagName !== 'IMG') return;
    const alt = im.dataset.alt;
    if (alt && !S.noRemote) { delete im.dataset.alt; im.src = alt; return; } // our copy is missing: try the shop's picture
    const remote = isRemote(im.getAttribute('src'));
    im.remove();
    if (remote && ++remoteBad >= 6 && !remoteOk) noRemote();
  }, true);
  document.addEventListener('securitypolicyviolation', e => { if (/^img-src/.test(e.effectiveDirective || e.violatedDirective || '')) noRemote(); });
  $$('.lang button').forEach(b => b.addEventListener('click', () => {
    S.lang = b.dataset.lang; savePrefs(); applyLang(); render();
    if ($('#pd').open && S.pd.p) hist(S.pd.p.s).then(renderProduct);
  }));

  let dqT;
  $('#dq').addEventListener('input', e => { clearTimeout(dqT); dqT = setTimeout(() => { S.deals.q = e.target.value; renderDeals(); }, 180); });
  $('#dsort').addEventListener('change', e => { S.deals.sort = e.target.value; renderDeals(); });
  $('#gcat').addEventListener('click', () => { S.deals.group = 'cat'; renderDeals(); });
  $('#gstore').addEventListener('click', () => { S.deals.group = 'store'; renderDeals(); });
  $('#dstores').addEventListener('click', e => {
    const b = e.target.closest('[data-st]'); if (!b) return;
    const id = b.dataset.st, D = S.deals;
    if (!id) D.stores = [];
    else if (id === '*mine') D.stores = S.prefs.mine.slice();
    else D.stores = D.stores.includes(id) ? D.stores.filter(x => x !== id) : D.stores.concat(id);
    renderDeals();
  });
  $('#dcats').addEventListener('click', e => {
    const b = e.target.closest('[data-cat]'); if (!b) return;
    const id = b.dataset.cat, D = S.deals;
    D.cats = !id ? [] : D.cats.includes(id) ? D.cats.filter(x => x !== id) : D.cats.concat(id);
    renderDeals();
  });
  $('#dgrid').addEventListener('click', e => {
    const b = e.target.closest('[data-open]'); if (!b) return;
    S.deals.open[b.dataset.open] = true; renderDeals();
  });
  // priorities, edited in place on the deals page
  $('#prio').addEventListener('click', e => {
    const x = e.target.closest('[data-unprio]');
    if (x) { togglePrio(x.dataset.unprio); renderDeals(); if (!refocus('#prio .pchip')) refocus('#prioEdit'); return; }
    if (e.target.closest('#prioEdit')) { S.deals.edit = !S.deals.edit; renderDeals(); refocus(S.deals.edit ? '#prioPanel [data-pc]' : '#prioEdit'); }
  });
  $('#prioPanel').addEventListener('click', e => {
    const c = e.target.closest('[data-pc]'), m = e.target.closest('[data-pm]');
    if (c) { togglePrio(c.dataset.pc); renderDeals(); refocus(`#prioPanel [data-pc="${CSS.escape(c.dataset.pc)}"]`); }
    else if (m) { toggleMine(m.dataset.pm, !S.prefs.mine.includes(m.dataset.pm)); renderDeals(); refocus(`#prioPanel [data-pm="${CSS.escape(m.dataset.pm)}"]`); }
    else if (e.target.closest('#prioDone')) { S.deals.edit = false; renderDeals(); refocus('#prioEdit'); }
  });

  // market
  $('#mrange').addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (!b) return; S.mk.range = +b.dataset.r; renderMarket(); });
  $('#mtable').addEventListener('click', () => { S.mk.table = !S.mk.table; renderMarket(); });
  $('#v-market').addEventListener('click', e => { const b = e.target.closest('[data-mv]'); if (b) openProduct(S.mk.movers[+b.dataset.mv]); });

  // compare
  $('#cform').addEventListener('submit', e => { e.preventDefault(); S.cmp.q = $('#cq').value.trim(); S.cmp.cat = ''; S.cmp.limit = 0; renderCompare(); });
  let cqT;
  $('#cq').addEventListener('input', e => { clearTimeout(cqT); cqT = setTimeout(() => { S.cmp.q = e.target.value.trim(); S.cmp.cat = ''; S.cmp.limit = 0; renderCompare(); }, 300); });
  $('#cstores').addEventListener('click', e => {
    const b = e.target.closest('[data-cs]'); if (!b) return;
    const id = b.dataset.cs, C = S.cmp;
    C.stores = C.stores.includes(id) ? C.stores.filter(x => x !== id) : C.stores.concat(id);
    if (!C.stores.length) C.stores = [id];
    renderCompare();
  });
  $('#cpromo').addEventListener('change', e => { S.cmp.promo = e.target.checked; renderCompare(); });
  $('#csort').addEventListener('change', e => { S.cmp.sort = e.target.value; renderCompare(); });
  $('#cmp').addEventListener('click', e => {
    const q = e.target.closest('[data-q]'), c = e.target.closest('[data-ccat]'), m = e.target.closest('#cmore'), it = e.target.closest('[data-pi]');
    if (q) { S.cmp.q = q.dataset.q; S.cmp.cat = ''; $('#cq').value = S.cmp.q; renderCompare(); }
    if (c) { S.cmp.cat = c.dataset.ccat; S.cmp.q = ''; $('#cq').value = ''; renderCompare(); }
    if (m) { S.cmp.limit = 100000; renderCompare(); }
    if (it) openProduct(S.cmp.rows[+it.dataset.pi]);
  });

  // product drawer
  const dlg = $('#pd');
  $('#pdClose').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }); // a click on the backdrop
  $('#pdRange').addEventListener('click', e => {
    const b = e.target.closest('[data-r]'); if (!b || !S.pd.p) return;
    S.pd.range = +b.dataset.r; hist(S.pd.p.s).then(renderProduct);
  });

  // preferences page
  $('#pcats').addEventListener('click', e => {
    const b = e.target.closest('[data-pc]'); if (!b) return;
    togglePrio(b.dataset.pc); renderPrefs();
    refocus(`#pcats [data-pc="${CSS.escape(b.dataset.pc)}"]`);
  });
  $('#pstores').addEventListener('change', e => {
    const id = e.target.dataset.mine; if (!id) return;
    toggleMine(id, e.target.checked); renderPrefs();
  });
  $('#pstores').addEventListener('click', e => {
    const b = e.target.closest('[data-mv]'); if (!b) return;
    const ids = S.prefs.order.filter(id => S.stores.some(s => s.id === id)).concat(S.stores.map(s => s.id).filter(id => !S.prefs.order.includes(id)));
    const i = ids.indexOf(b.dataset.mv), j = i + Number(b.dataset.d);
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    S.prefs.order = ids; savePrefs(); renderPrefs();
    const again = $(`[data-mv="${CSS.escape(b.dataset.mv)}"][data-d="${b.dataset.d}"]`); if (again && !again.disabled) again.focus();
  });
  $('#preset').addEventListener('click', () => {
    S.prefs.order = DEFAULT_ORDER.slice(); S.prefs.mine = DEFAULT_MINE.slice(); S.cmp.stores = null; savePrefs(); renderPrefs();
  });
}

/* ================================================================ start */
async function start() {
  loadPrefs();
  applyLang();
  bind();
  try {
    progress(0.05, '');
    const [meta, promos, packs] = await Promise.all([
      getJSON('data/meta.json'),
      getJSON('data/promos.json', b => progress(0.1 + Math.min(0.85, b / 6e5), t('bytes', kb(b)))),
      getJSON('data/img/packs.json').catch(() => null), // only where the photos were bundled
    ]);
    progress(null);
    for (const [f, list] of Object.entries(packs || {})) {
      if (/^img\/pack-[a-z0-9-]+\.json$/.test(f) && Array.isArray(list)) for (const u of list) if (localImg(u)) PK.of[u] = f;
    }
    S.meta = meta;
    setEpoch(meta.historyEpoch);
    // the data's "today": the date it was made (charts end there, not on the reader's clock)
    const gen = meta.generated ? new Date(meta.generated) : new Date();
    S.end = dayOf(isNaN(gen) ? new Date() : gen);
    S.stores = meta.stores.slice().sort((a, b) => orderIdx(a.id) - orderIdx(b.id));
    S.catMap = Object.fromEntries(meta.categories.map(c => [c.id, c]));
    const now = today0();
    S.promos = promos.filter(p => {
      const to = pdate(p.to), seen = pdate(p.seen);
      if (to) return to >= now;
      return !seen || (now - seen) / 864e5 <= 6; // no end date published: keep for a week after we saw it
    });
  } catch (e) {
    progress(null);
    setHero(S.lang === 'zh' ? '数据还没生成' : 'No data yet', esc(S.lang === 'zh' ? '先运行 python -m scraper 生成 site/data，再刷新页面。' : 'Run python -m scraper to create site/data, then reload.'));
    console.error(e);
    return;
  }
  a11yReady = { view: null };
  route();
}
start();
}
