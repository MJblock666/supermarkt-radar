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

const STORE_STYLE = {
  jumbo: ['#ffd200', '#18150f'], ah: ['#00a0e2', '#ffffff'], aldi: ['#1e3f94', '#ffffff'],
  hoogvliet: ['#f18700', '#18150f'], dirk: ['#e2001a', '#ffffff'], dekamarkt: ['#a5161c', '#ffffff'],
  plus: ['#009a3d', '#ffffff'], spar: ['#00703c', '#ffffff'], vomar: ['#f26722', '#ffffff'],
  poiesz: ['#00539b', '#ffffff'], lidl: ['#0050aa', '#ffffff'],
};
const DEFAULT_ORDER = ['jumbo', 'ah', 'aldi', 'hoogvliet', 'dirk', 'dekamarkt', 'plus', 'spar', 'vomar', 'poiesz'];
const DEFAULT_MINE = ['jumbo', 'ah', 'aldi', 'hoogvliet'];
const DEFAULT_CATS = ['soep', 'vlees'];
const CAT_COLOR = {
  'groente-fruit': '#3a9d46', vlees: '#d2372b', vis: '#2a7fc1', vega: '#5f9e44', soep: '#e07b1a',
  vleeswaren: '#c2475c', kaas: '#d9a106', zuivel: '#4f86d1', brood: '#b47738', ontbijt: '#d38f1f',
  maaltijden: '#cf5a35', 'pasta-rijst': '#bf9617', sauzen: '#ad3f2c', conserven: '#86693a',
  snacks: '#a14aa0', diepvries: '#2f9cc0', dranken: '#e0402b', 'koffie-thee': '#6f4a2f',
  alcohol: '#8e2546', baby: '#de6f9c', drogisterij: '#3f9493', huishouden: '#5470c4',
  dieren: '#946539', overig: '#827d70',
};

/* ================================================================ i18n */
const T = {
  zh: {
    brand: '荷兰超市比价', 'nav.deals': '每周促销', 'nav.compare': '比价搜索', 'nav.prefs': '我的偏好',
    loading: '正在载入本周数据…', 'deals.search': '在促销里搜索', 'deals.ph': '搜索促销：soep、kip、可乐…',
    'sort.prio': '按我的优先', 'sort.pct': '折扣最大', 'sort.price': '价格最低', 'sort.end': '即将结束',
    'group.cat': '按分类', 'group.store': '按超市', 'cmp.search': '搜索商品', 'cmp.ph': '输入商品：番茄汤、鸡胸肉、melk…',
    'cmp.go': '比价', 'cmp.promo': '只看促销中', 'sort.unit': '按单价（每公斤/升）', 'sort.price2': '按售价',
    'prefs.cats': '优先分类', 'prefs.cats.note': '选中的分类会排在促销页最前面，并在比价里优先显示。按点选顺序排列。',
    'prefs.stores': '我的超市', 'prefs.stores.note': '勾选你常去的超市；用箭头调整顺序，排在前面的优先显示。',
    'prefs.reset': '恢复默认（Jumbo → AH → ALDI → Hoogvliet）', 'prefs.data': '数据来源',
    'prefs.data.note': '“官网直采”= 直接读取超市官网；“开放数据”= Checkjebon.nl 开放数据集（MIT），只有常规价格。AH 和 Hoogvliet 会拦截云服务器，在家里的电脑上运行 python -m scraper --home 即可抓到它们的本周促销（见 README）。',
    foot: '价格以超市官网为准。本站与任何超市无关，仅做比价参考。',
    all: '全部', mine: '我的超市', star: '优先', showAll: n => `显示全部 ${n} 个`, more: '去官网看',
    dealsHead: '全荷兰本周促销，一页看完',
    dealsSub: (n, k, pr, upd) => `<b>${n}</b> 个促销，来自 <b>${k}</b> 家超市${pr ? ` · 你的优先：${pr}` : ''} · 更新于 ${upd}`,
    missing: (names, n) => `${names} 的本周促销暂未收录：${n > 1 ? '它们' : '它'}的官网拦截了我们的数据服务器。`,
    kpiDeals: '个促销', kpiStores: '家超市', kpiPrio: '在你的优先分类', kpiBest: '本周最大折扣',
    cmpHead: '同一样东西，哪家最便宜？', cmpSub: (n, k) => `<b>${n}</b> 件商品 · ${k} 家超市 · 按每公斤 / 每升单价排序`,
    prefsHead: '常去的超市，在意的分类，排在最前', prefsSub: '促销页和比价都会按你的顺序显示。设置只保存在这台设备的浏览器里。',
    until: d => `至 ${d}`, from: d => `${d} 起`, today: '今天结束', tomorrow: '明天结束',
    untilEst: d => `约至 ${d}`, todayEst: '估计今天结束', tomorrowEst: '估计明天结束', seen: d => `${d} 抓取`,
    empty: '没有符合条件的促销。换个分类或超市试试。', none: '没找到。试试荷兰语关键词，比如 soep、kip、melk。',
    loadingProducts: (a, b) => `正在载入商品价格 ${a}/${b}…`, bytes: b => `已载入 ${b}`,
    translated: q => `已按荷兰语搜索：${q}`, cheapest: '每家最低单价', results: n => `${n} 个结果`,
    pickStores: '选择要比较的超市', browse: '或者直接看分类里最便宜的', popular: '常用搜索',
    perUnit: { kg: '/kg', l: '/升', st: '/个' }, onlyStores: '只看我的超市',
    src: { official: '官网直采', opendata: '开放数据', none: '—' }, th: ['超市', '商品价格', '本周促销', '更新时间', '状态'],
    status: { ok: '正常', partial: '部分', stale: '沿用上次' }, items: '件', promos: '个',
    flags: { 'alleen online': '仅限网购', 'alleen in de winkel': '仅限门店', 'op=op': '售完即止', 'alleen in de slijterij': '仅限酒类专柜' },
    deals: '促销', up: '上移', down: '下移', variety: n => `${n} 款可选`,
  },
  nl: {
    brand: 'Supermarkt Radar', 'nav.deals': 'Aanbiedingen', 'nav.compare': 'Vergelijken', 'nav.prefs': 'Voorkeuren',
    loading: 'Aanbiedingen van deze week laden…', 'deals.search': 'Zoek in aanbiedingen', 'deals.ph': 'Zoek in aanbiedingen: soep, kip, cola…',
    'sort.prio': 'Mijn voorkeur', 'sort.pct': 'Hoogste korting', 'sort.price': 'Laagste prijs', 'sort.end': 'Loopt bijna af',
    'group.cat': 'Per categorie', 'group.store': 'Per winkel', 'cmp.search': 'Zoek product', 'cmp.ph': 'Zoek een product: tomatensoep, kipfilet…',
    'cmp.go': 'Vergelijk', 'cmp.promo': 'Alleen in de aanbieding', 'sort.unit': 'Prijs per kilo / liter', 'sort.price2': 'Winkelprijs',
    'prefs.cats': 'Favoriete categorieën', 'prefs.cats.note': 'Gekozen categorieën staan bovenaan bij de aanbiedingen en tellen zwaarder bij vergelijken. In volgorde van kiezen.',
    'prefs.stores': 'Mijn winkels', 'prefs.stores.note': 'Vink je vaste winkels aan en zet ze met de pijlen in volgorde.',
    'prefs.reset': 'Standaard (Jumbo → AH → ALDI → Hoogvliet)', 'prefs.data': 'Bronnen',
    'prefs.data.note': '"Website" = rechtstreeks van de site van de winkel; "Open data" = Checkjebon.nl open data (MIT), alleen gewone prijzen. AH en Hoogvliet blokkeren cloudservers: draai thuis python -m scraper --home om hun aanbiedingen op te halen (zie README).',
    foot: 'Prijzen volgens de websites van de winkels; controleer altijd in de winkel. Niet verbonden aan een supermarkt.',
    all: 'Alles', mine: 'Mijn winkels', star: 'favoriet', showAll: n => `Toon alle ${n}`, more: 'naar de folder',
    dealsHead: 'Alle aanbiedingen van deze week, op één pagina',
    dealsSub: (n, k, pr, upd) => `<b>${n}</b> aanbiedingen van <b>${k}</b> supermarkten${pr ? ` · jouw favorieten: ${pr}` : ''} · bijgewerkt ${upd}`,
    missing: (names, n) => `Nog geen aanbiedingen van ${names}: ${n > 1 ? 'hun sites blokkeren' : 'de site blokkeert'} onze server.`,
    kpiDeals: 'aanbiedingen', kpiStores: 'supermarkten', kpiPrio: 'in jouw favorieten', kpiBest: 'hoogste korting',
    cmpHead: 'Waar is het het goedkoopst?', cmpSub: (n, k) => `<b>${n}</b> producten · ${k} winkels · op prijs per kilo of liter`,
    prefsHead: 'Jouw winkels en categorieën eerst', prefsSub: 'Instellingen blijven alleen in deze browser.',
    until: d => `t/m ${d}`, from: d => `vanaf ${d}`, today: 'laatste dag', tomorrow: 't/m morgen',
    untilEst: d => `vermoedelijk t/m ${d}`, todayEst: 'vermoedelijk laatste dag', tomorrowEst: 'vermoedelijk t/m morgen', seen: d => `gezien ${d}`,
    empty: 'Geen aanbiedingen met deze filters.', none: 'Niets gevonden. Probeer een ander woord.',
    loadingProducts: (a, b) => `Prijzen laden ${a}/${b}…`, bytes: b => `${b} geladen`,
    translated: q => `Gezocht op: ${q}`, cheapest: 'Goedkoopste per winkel', results: n => `${n} resultaten`,
    pickStores: 'Kies winkels', browse: 'Of bekijk het goedkoopste per categorie', popular: 'Veel gezocht',
    perUnit: { kg: '/kg', l: '/l', st: '/st' }, onlyStores: 'Alleen mijn winkels',
    src: { official: 'Website', opendata: 'Open data', none: '—' }, th: ['Winkel', 'Prijzen', 'Aanbiedingen', 'Bijgewerkt', 'Status'],
    status: { ok: 'ok', partial: 'deels', stale: 'vorige versie' }, items: '', promos: '',
    flags: {}, deals: 'aanbiedingen', up: 'omhoog', down: 'omlaag', variety: n => `${n} varianten`,
  },
  en: {
    brand: 'Dutch Supermarket Radar', 'nav.deals': 'Weekly deals', 'nav.compare': 'Compare', 'nav.prefs': 'Preferences',
    loading: "Loading this week's deals…", 'deals.search': 'Search deals', 'deals.ph': 'Search deals: soep, kip, cola…',
    'sort.prio': 'My priorities', 'sort.pct': 'Biggest discount', 'sort.price': 'Lowest price', 'sort.end': 'Ending soon',
    'group.cat': 'By category', 'group.store': 'By shop', 'cmp.search': 'Search product', 'cmp.ph': 'Search a product: tomatensoep, kipfilet…',
    'cmp.go': 'Compare', 'cmp.promo': 'Only on offer', 'sort.unit': 'Price per kg / litre', 'sort.price2': 'Shelf price',
    'prefs.cats': 'Priority categories', 'prefs.cats.note': 'Chosen categories come first on the deals page and in comparisons, in the order you pick them.',
    'prefs.stores': 'My shops', 'prefs.stores.note': 'Tick the shops you use and order them with the arrows.',
    'prefs.reset': 'Default (Jumbo → AH → ALDI → Hoogvliet)', 'prefs.data': 'Data sources',
    'prefs.data.note': '"Website" = read straight from the shop\'s site; "Open data" = Checkjebon.nl open data (MIT), regular prices only. AH and Hoogvliet block cloud servers: run python -m scraper --home at home to fetch their offers (see README).',
    foot: 'Prices as published by the shops; always check in store. Not affiliated with any supermarket.',
    all: 'All', mine: 'My shops', star: 'priority', showAll: n => `Show all ${n}`, more: 'open folder',
    dealsHead: 'Every Dutch supermarket deal this week, on one page',
    dealsSub: (n, k, pr, upd) => `<b>${n}</b> deals from <b>${k}</b> supermarkets${pr ? ` · your priorities: ${pr}` : ''} · updated ${upd}`,
    missing: (names, n) => `No deals from ${names} yet: ${n > 1 ? 'their sites block' : 'its site blocks'} our server.`,
    kpiDeals: 'deals', kpiStores: 'supermarkets', kpiPrio: 'in your priorities', kpiBest: 'top discount',
    cmpHead: 'Where is it cheapest?', cmpSub: (n, k) => `<b>${n}</b> products · ${k} shops · ranked by price per kg or litre`,
    prefsHead: 'Your shops and categories first', prefsSub: 'Settings stay in this browser only.',
    until: d => `until ${d}`, from: d => `from ${d}`, today: 'last day', tomorrow: 'ends tomorrow',
    untilEst: d => `probably until ${d}`, todayEst: 'probably ends today', tomorrowEst: 'probably ends tomorrow', seen: d => `seen ${d}`,
    empty: 'No deals match these filters.', none: 'Nothing found. Dutch words work best: soep, kip, melk.',
    loadingProducts: (a, b) => `Loading prices ${a}/${b}…`, bytes: b => `${b} loaded`,
    translated: q => `Searching in Dutch: ${q}`, cheapest: 'Cheapest per shop', results: n => `${n} results`,
    pickStores: 'Shops to compare', browse: 'Or browse the cheapest per category', popular: 'Popular searches',
    perUnit: { kg: '/kg', l: '/l', st: '/pc' }, onlyStores: 'Only my shops',
    src: { official: 'Website', opendata: 'Open data', none: '—' }, th: ['Shop', 'Prices', 'Deals', 'Updated', 'Status'],
    status: { ok: 'ok', partial: 'partial', stale: 'previous run' }, items: '', promos: '',
    flags: { 'alleen online': 'online only', 'alleen in de winkel': 'in store only', 'op=op': 'while stocks last', 'alleen in de slijterij': 'liquor store only' },
    deals: 'deals', up: 'up', down: 'down', variety: n => `${n} variants`,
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
  lang: 'zh', view: 'deals', meta: null, promos: [], stores: [], catMap: {}, products: {}, loading: {},
  prefs: { cats: DEFAULT_CATS.slice(), order: DEFAULT_ORDER.slice(), mine: DEFAULT_MINE.slice() },
  deals: { q: '', stores: [], cats: [], sort: 'prio', group: 'cat', open: {} },
  cmp: { q: '', stores: null, promo: false, sort: 'unit', cat: '' },
};
const store = id => S.stores.find(s => s.id === id) || { id, name: id };
const t = (k, ...a) => { const v = T[S.lang][k] ?? T.zh[k] ?? k; return typeof v === 'function' ? v(...a) : v; };
const catName = id => (S.catMap[id] || {})[S.lang] || id;

function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
    if (p && typeof p === 'object') {
      if (Array.isArray(p.cats)) S.prefs.cats = p.cats;
      if (Array.isArray(p.order)) S.prefs.order = p.order;
      if (Array.isArray(p.mine)) S.prefs.mine = p.mine;
      if (p.lang && T[p.lang]) S.lang = p.lang;
      else S.lang = detectLang();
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
const money = v => (v == null ? '' : new Intl.NumberFormat(S.lang === 'en' ? 'en-IE' : 'nl-NL', { style: 'currency', currency: 'EUR' }).format(v));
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
const stChip = (id, extra = '') => { const [b, f] = STORE_STYLE[id] || ['#888', '#fff']; return `<span class="st" style="--b:${b};--f:${f}">${esc(store(id).name)}${extra}</span>`; };
const flagTxt = f => (T[S.lang].flags || {})[fold(f)] || f;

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

/* ================================================================ header / nav */
function applyLang() {
  document.documentElement.lang = S.lang === 'zh' ? 'zh-CN' : S.lang;
  $$('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
  $$('[data-tp]').forEach(el => { el.placeholder = t(el.dataset.tp); });
  $$('.lang button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === S.lang)));
  document.title = t('brand');
}
function setHero(h, sub) { $('#headline').textContent = h; $('#subline').innerHTML = sub || ''; }

function route() {
  const h = location.hash.replace('#', '');
  S.view = ['deals', 'compare', 'prefs'].includes(h) ? h : 'deals';
  $$('.view').forEach(v => { v.hidden = v.id !== `v-${S.view}`; });
  $$('.tabs a').forEach(a => a.toggleAttribute('aria-current', a.dataset.view === S.view));
  if (a11yReady) { if (a11yReady.view !== S.view) window.scrollTo(0, 0); a11yReady.view = S.view; }
  render();
}
let a11yReady = null;

function render() {
  if (!S.meta) return;
  if (S.view === 'deals') renderDeals();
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
  const cc = CAT_COLOR[p.cat] || '#888';
  // the sticker already says "-50%" or "50% korting": no second badge with the same number
  const pct = p.pct && p.pct >= 5 && !(p.label || '').includes(`${p.pct}%`) ? `<span class="pct">-${p.pct}%</span>` : '';
  const label = p.label ? `<span class="stk">${esc(p.label)}</span>` : '';
  const img = imgTag(p);
  const n = p.n > 1 ? `${p.sub ? ' · ' : ''}${esc(t('variety', p.n))}` : '';
  // "1+1 gratis" offers often publish only the regular price: show it as the price, not struck through
  const price = p.price != null ? `<span class="now">${money(p.price)}</span>${p.was ? `<span class="was">${money(p.was)}</span>` : ''}`
    : p.was ? `<span class="now">${money(p.was)}</span>` : '';
  return `<a class="card" href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener" style="--c:${cc}">
<div class="pic"><span class="ph">${esc(catName(p.cat))}</span>${img}${label}${pct}</div>
<div class="body">${stChip(p.s)}<h3>${esc(p.title)}</h3>${p.sub || n ? `<p class="sub">${esc(p.sub || '')}${n}</p>` : ''}${flags}
<div class="prices">${price}</div>
${w.txt ? `<span class="when${w.soon ? ' soon' : ''}">${esc(w.txt)}</span>` : ''}</div></a>`;
}
function renderDealFilters(list) {
  const D = S.deals;
  const counts = {};
  S.promos.forEach(p => { counts[p.s] = (counts[p.s] || 0) + 1; });
  const sids = S.stores.map(s => s.id).filter(id => counts[id]).sort((a, b) => orderIdx(a) - orderIdx(b));
  const mineOn = D.stores.length && D.stores.length === S.prefs.mine.filter(id => counts[id]).length && D.stores.every(id => S.prefs.mine.includes(id));
  $('#dstores').innerHTML = `<button type="button" class="chip" data-st="" aria-pressed="${!D.stores.length}">${esc(t('all'))} <span class="n">${S.promos.length}</span></button>`
    + `<button type="button" class="chip star" data-st="*mine" aria-pressed="${!!mineOn}">${esc(t('mine'))}</button>`
    + sids.map(id => `<button type="button" class="chip" data-st="${esc(id)}" aria-pressed="${D.stores.includes(id)}" style="--b:${(STORE_STYLE[id] || ['#888'])[0]}"><span class="dot"></span>${esc(store(id).name)} <span class="n">${counts[id]}</span></button>`).join('');
  const base = S.promos.filter(p => !D.stores.length || D.stores.includes(p.s));
  const cc = {};
  base.forEach(p => { cc[p.cat] = (cc[p.cat] || 0) + 1; });
  const cats = S.meta.categories.map(c => c.id).filter(id => cc[id]).sort((a, b) => prioIdx(a) - prioIdx(b));
  $('#dcats').innerHTML = `<button type="button" class="chip" data-cat="" aria-pressed="${!D.cats.length}">${esc(t('all'))}</button>`
    + cats.map(id => `<button type="button" class="chip${S.prefs.cats.includes(id) ? ' star' : ''}" data-cat="${esc(id)}" aria-pressed="${D.cats.includes(id)}">${esc(catName(id))} <span class="n">${cc[id]}</span></button>`).join('');
  $('#dsort').value = D.sort;
  $('#gcat').setAttribute('aria-pressed', String(D.group === 'cat'));
  $('#gstore').setAttribute('aria-pressed', String(D.group === 'store'));
}
function renderDeals() {
  const D = S.deals;
  const list = dealFilter();
  renderDealFilters(list);
  const nStores = new Set(S.promos.map(p => p.s)).size;
  const prioTxt = S.prefs.cats.map(c => `${catName(c)} ${S.promos.filter(p => p.cat === c).length}`).join(S.lang === 'zh' ? '、' : ', ');
  setHero(t('dealsHead'), t('dealsSub', S.promos.length.toLocaleString(), nStores, esc(prioTxt), esc(fupdated(S.meta.generated))));

  const out = [];
  const nPrio = S.promos.filter(p => S.prefs.cats.includes(p.cat)).length;
  const best = S.promos.reduce((m, p) => (p.pct || 0) > (m ? m.pct || 0 : 0) ? p : m, null);
  if (!D.q && !D.cats.length && !D.stores.length) {
    out.push(`<div class="summary"><div class="kpi"><b>${S.promos.length.toLocaleString()}</b><span>${esc(t('kpiDeals'))}</span></div>
<div class="kpi"><b>${nStores}</b><span>${esc(t('kpiStores'))}</span></div>
<div class="kpi hot"><b>${nPrio}</b><span>${esc(t('kpiPrio'))}</span></div>
${best ? `<div class="kpi wide"><b>-${best.pct}%</b><span>${esc(t('kpiBest'))} · ${esc(store(best.s).name)} ${esc(best.title)}</span></div>` : ''}</div>`);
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
      key: `s:${id}`, title: store(id).name, items: by[id], star: S.prefs.mine.includes(id), link: store(id).promoUrl, chip: id,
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
    out.push(`<section class="sec"><header>${g.chip ? stChip(g.chip) : ''}<h2>${esc(g.title)}</h2><span class="count">${g.items.length}</span>${g.star ? `<span class="tag">★ ${esc(t('star'))}</span>` : ''}${g.link ? `<a class="more" href="${esc(safeUrl(g.link))}" target="_blank" rel="noopener">${esc(t('more'))} ↗</a>` : ''}</header>
<div class="grid">${shown.map(card).join('')}</div>
${g.items.length > shown.length ? `<button type="button" class="loadmore" data-open="${esc(g.key)}">${esc(t('showAll', g.items.length))}</button>` : ''}</section>`);
  }
  $('#dgrid').innerHTML = out.join('');
  packWatch();
}

/* ================================================================ compare */
function translate(q) {
  let rest = q.trim(), parts = [];
  const cjk = /[㐀-鿿]/;
  if (!cjk.test(rest)) return { tokens: tok(rest), shown: '' };
  let out = '';
  while (rest.length) {
    const ch = rest[0];
    if (!cjk.test(ch)) { out += ch; rest = rest.slice(1); continue; }
    const k = ZH_KEYS.find(x => rest.startsWith(x));
    if (k) { out += ` ${ZH[k]} `; parts.push(ZH[k]); rest = rest.slice(k.length); }
    else { rest = rest.slice(1); }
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
function row(p) {
  const cc = CAT_COLOR[p.cat] || '#888';
  const now = p.promoPrice && p.promoPrice < p.price ? p.promoPrice : p.price;
  const img = imgTag(p);
  return `<a class="item" href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener">
<span class="thumb" style="--c:${cc}"><span class="ph">${esc(catName(p.cat))}</span>${img}</span>
<span><span class="t">${esc(p.name)}</span><span class="m">${stChip(p.s)}${p.size ? `<span>${esc(p.size)}</span>` : ''}${p.promo ? `<span class="promo">${esc(p.promo)}</span>` : ''}</span></span>
<span class="p"><b>${money(now)}</b>${now !== p.price ? `<small><s>${money(p.price)}</s></small>` : ''}<small class="up">${esc(unitTxt(p))}</small></span></a>`;
}
function cmpStores() {
  const avail = S.stores.filter(s => (s.products || 0) > 0).map(s => s.id).sort((a, b) => orderIdx(a) - orderIdx(b));
  if (!S.cmp.stores) S.cmp.stores = avail.filter(id => S.prefs.mine.includes(id));
  if (!S.cmp.stores.length) S.cmp.stores = avail.slice(0, 4);
  return avail;
}
function renderCompare() {
  const C = S.cmp;
  const avail = cmpStores();
  const total = S.stores.reduce((a, s) => a + (s.products || 0), 0);
  setHero(t('cmpHead'), t('cmpSub', total.toLocaleString(), avail.length));
  $('#cstores').innerHTML = avail.map(id => `<button type="button" class="chip" data-cs="${esc(id)}" aria-pressed="${C.stores.includes(id)}" style="--b:${(STORE_STYLE[id] || ['#888'])[0]}"><span class="dot"></span>${esc(store(id).name)} <span class="n">${(store(id).products || 0).toLocaleString()}</span></button>`).join('');
  $('#cpromo').checked = C.promo;
  $('#csort').value = C.sort;
  if ($('#cq') !== document.activeElement) $('#cq').value = C.q;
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
  const bars = best.length > 1 ? `<div class="bars"><h2>${esc(t('cheapest'))} <small class="count">${esc(pool !== rows ? catName(topCat) : '')} ${esc((T[S.lang].perUnit || {})[unit] || '')}</small></h2>${best.map((p, i) => {
    const [b] = STORE_STYLE[p.s] || ['#888'];
    return `<div class="brow${i === 0 ? ' best' : ''}">${stChip(p.s)}<div class="track" style="--b:${b}"><div class="fill" style="width:${Math.max(8, (p.unitPrice / max) * 100).toFixed(1)}%"></div><div class="tlabel"><span>${esc(p.name)}</span><b>${esc(unitTxt(p))}</b></div></div></div>`;
  }).join('')}</div>` : '';

  const key = C.sort === 'unit' ? (p => (p.unit === unit && p.unitPrice != null ? p.unitPrice : 1e6 + (p.unitPrice ?? 1e6))) : (p => p.promoPrice || p.price || 1e9);
  rows.sort((a, b) => key(a) - key(b) || prioIdx(a.cat) - prioIdx(b.cat) || orderIdx(a.s) - orderIdx(b.s));
  const lim = C.limit || 80;
  $('#cmp').innerHTML = `${bars}<div class="res"><h2>${esc(t('results', rows.length))}</h2><div class="list">${rows.slice(0, lim).map(row).join('')}</div>
${rows.length > lim ? `<button type="button" class="loadmore" id="cmore">${esc(t('showAll', rows.length))}</button>` : ''}</div>`;
}
function cmpIntro() {
  const cats = S.meta.categories.map(c => c.id).filter(id => id !== 'overig').sort((a, b) => prioIdx(a) - prioIdx(b));
  return `<h2 class="sub-h">${esc(t('popular'))}</h2><div class="row chips">${POPULAR.map(([zh, nl]) => `<button type="button" class="chip" data-q="${esc(S.lang === 'zh' ? zh : nl)}">${esc(S.lang === 'zh' ? `${zh} · ${nl}` : nl)}</button>`).join('')}</div>
<h2 class="sub-h">${esc(t('browse'))}</h2><div class="cats-intro">${cats.map(id => `<button type="button" class="cat-tile${S.prefs.cats.includes(id) ? ' star' : ''}" data-ccat="${esc(id)}" style="--c:${CAT_COLOR[id]}">${esc(catName(id))}<small>${esc(S.lang === 'zh' ? (S.catMap[id] || {}).nl || '' : '')}</small></button>`).join('')}</div>`;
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
  $('#psrc').innerHTML = `<thead><tr>${th.map(x => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${S.stores.map(s => `<tr>
<td>${stChip(s.id)}</td><td>${(s.products || 0).toLocaleString()}<small>${esc(t('src')[s.productSource] || t('src').none)}</small></td>
<td>${s.promos || 0}<small>${esc(t('src')[s.promoSource] || t('src').none)}</small></td><td>${esc(fupdated(s.updated))}</td>
<td class="${s.status === 'ok' ? 'ok' : 'warn'}">${esc(t('status')[s.status] || s.status || '')}</td></tr>`).join('')}</tbody>`;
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
  $$('.lang button').forEach(b => b.addEventListener('click', () => { S.lang = b.dataset.lang; savePrefs(); applyLang(); render(); }));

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
    const q = e.target.closest('[data-q]'), c = e.target.closest('[data-ccat]'), m = e.target.closest('#cmore');
    if (q) { S.cmp.q = q.dataset.q; S.cmp.cat = ''; $('#cq').value = S.cmp.q; renderCompare(); }
    if (c) { S.cmp.cat = c.dataset.ccat; S.cmp.q = ''; $('#cq').value = ''; renderCompare(); }
    if (m) { S.cmp.limit = 100000; renderCompare(); }
  });

  $('#pcats').addEventListener('click', e => {
    const b = e.target.closest('[data-pc]'); if (!b) return;
    const id = b.dataset.pc, P = S.prefs;
    P.cats = P.cats.includes(id) ? P.cats.filter(x => x !== id) : P.cats.concat(id);
    savePrefs(); renderPrefs();
  });
  $('#pstores').addEventListener('change', e => {
    const id = e.target.dataset.mine; if (!id) return;
    const P = S.prefs;
    P.mine = e.target.checked ? [...new Set(P.mine.concat(id))] : P.mine.filter(x => x !== id);
    P.mine.sort((a, b) => orderIdx(a) - orderIdx(b));
    S.cmp.stores = null; savePrefs(); renderPrefs();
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
