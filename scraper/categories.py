"""One category tree for every shop.

Every shop has its own (often mixed) aisles, e.g. Jumbo's
"Conserven, soepen, sauzen, oliën". We map those aisles plus the product
name onto a single list of categories, so "汤类 / soepen" means the same
thing at Jumbo, AH, Aldi ...
"""
from __future__ import annotations

import re

from .util import fold

# id, 中文, Nederlands, English
CATEGORIES: list[tuple[str, str, str, str]] = [
    ("groente-fruit", "蔬菜水果", "Groente & fruit", "Fruit & veg"),
    ("vlees", "肉类禽类", "Vlees & kip", "Meat & poultry"),
    ("vis", "鱼和海鲜", "Vis & zeevruchten", "Fish & seafood"),
    ("vega", "素食蛋白", "Vega & plantaardig", "Vegetarian"),
    ("soep", "汤类", "Soepen & bouillon", "Soups & stock"),
    ("vleeswaren", "冷切熟肉", "Vleeswaren & tapas", "Deli meats"),
    ("kaas", "奶酪", "Kaas", "Cheese"),
    ("zuivel", "乳制品鸡蛋", "Zuivel & eieren", "Dairy & eggs"),
    ("brood", "面包糕点", "Brood & gebak", "Bread & bakery"),
    ("ontbijt", "早餐涂抹", "Ontbijt & beleg", "Breakfast & spreads"),
    ("maaltijden", "即食熟食", "Maaltijden & salades", "Ready meals"),
    ("pasta-rijst", "米面世界料理", "Pasta, rijst & wereldkeuken", "Pasta, rice & world"),
    ("sauzen", "酱料调味", "Sauzen, kruiden & olie", "Sauces & seasoning"),
    ("conserven", "罐头干货", "Conserven & houdbaar", "Tins & pantry"),
    ("snacks", "零食甜点", "Snoep, koek & chips", "Snacks & sweets"),
    ("diepvries", "冷冻食品", "Diepvries", "Frozen"),
    ("dranken", "饮料果汁", "Frisdrank & sap", "Soft drinks & juice"),
    ("koffie-thee", "咖啡茶", "Koffie & thee", "Coffee & tea"),
    ("alcohol", "酒类", "Bier & wijn", "Beer & wine"),
    ("baby", "母婴", "Baby & kind", "Baby & kids"),
    ("drogisterij", "个护健康", "Drogisterij", "Health & beauty"),
    ("huishouden", "家居清洁", "Huishouden", "Household"),
    ("dieren", "宠物", "Huisdieren", "Pets"),
    ("overig", "其他", "Overig", "Other"),
]
IDS = [c[0] for c in CATEGORIES]

# --------------------------------------------------------------------------- aisle keywords
# (regex on the folded aisle name, category)
PATH_RULES: list[tuple[str, str]] = [
    (r"soep|bouillon", "soep"),
    (r"huisdier|dieren|\bdier\b|kat(?:ten)?voer|honden", "dieren"),
    (r"baby|\bkind", "baby"),
    (r"drogist|verzorging|gezondheid|cosmetica|persoonlijk|hygien|beauty|make-?up|tandpasta|scheren", "drogisterij"),
    (r"huishoud|schoonma|wasmiddel|was- en|reinig|keuken en tafel|non-?food|hema|textiel|speelgoed|elektronica|kantoor", "huishouden"),
    (r"bloem|plant|tuin|feestartikel|cadeau|kerstdecoratie|seizoen-?artikel", "overig"),
    (r"\bbier|wijn|alcohol|sterke drank|gedistilleerd|likeur|slijterij|aperiti|mixdrank|bubbels|champagne", "alcohol"),
    (r"koffie|\bthee", "koffie-thee"),
    (r"frisdrank|sappen|\bsap\b|water|dranken|limonade|siroop|energy", "dranken"),
    (r"diepvries|bevroren|\bijs\b|ijsjes", "diepvries"),
    (r"vleeswaren|tapas|\bbeleg\b.*vlees|charcuterie|worst(?:jes)? en|antipasti", "vleeswaren"),
    (r"kaas", "kaas"),
    (r"vega|plantaardig|vleesvervang|vegan", "vega"),
    (r"\bvis\b|vis en|vis,|zeevruchten|schaal- en schelp", "vis"),
    (r"vlees|\bkip\b|gevogelte|slager|barbecue|bbq|gourmet", "vlees"),
    (r"zuivel|eieren|melk|yoghurt|toetjes|boter|room\b", "zuivel"),
    (r"brood|bakker|gebak|banket|afbak", "brood"),
    (r"ontbijt|beleg|granen|zoet beleg|cereal", "ontbijt"),
    (r"maaltijd|salade|gemak|kant-en-klaar|verse pasta|pizza|kant en klaar|feestelijk", "maaltijden"),
    (r"pasta|rijst|wereld|noedel|mexicaans|oosters|aziatisch|italiaans|indisch|halal", "pasta-rijst"),
    (r"saus|kruiden|olie|azijn|specerij|bakproduct|bakken|dressing|mayonaise|mosterd", "sauzen"),
    (r"conserv|houdbaar|blik|pot en|potten", "conserven"),
    (r"snoep|koek|chocola|chips|noten|zoutjes|snack|tussendoor|borrel|zoetwaren", "snacks"),
    (r"groente|fruit|aardappel", "groente-fruit"),
]
_PATH_RX = [(re.compile(rx), cat) for rx, cat in PATH_RULES]

# --------------------------------------------------------------------------- product-name keywords
# checked in this order when the aisle is mixed or unknown
NAME_RULES: list[tuple[str, str]] = [
    ("dieren", r"vitakraft|hondenspeelgoed|kattenhuis|kattengrit|\bdreamies\b|\bperfect fit\b|\bpurina\b|\bbonzo\b|\bfrolic\b|\bcatisfactions\b|kattenvoer|hondenvoer|kattenbak|kattensnack|hondensnack|\bwhiskas\b|\bfelix\b|\bsheba\b|\bpedigree\b|gourmet gold|\bfriskies\b|\bkitekat\b|vogelvoer|knaagdier|\bcesar\b"),
    ("baby", r"\bluiers?\b|billendoekjes|flesvoeding|opvolgmelk|\bpampers\b|\bkruidvat baby|babyvoeding|\bnutrilon\b|\bolvarit\b"),
    ("drogisterij", r"aquafresh|oral-?b|prodent|zendium|elvive|studio line|zwitsal|libresse|nivea|\bdove\b|\baxe\b|rexona|gillette|andrelon|schwarzkopf|l.?oreal|garnier|head (?:&|and) shoulders|pantene|sanex|palmolive|colgate|sensodyne|\balways\b|\bkotex\b|durex|\bvenus\b|\bwilkinson\b|\bdaxon\b|\btena\b|\bkneipp\b|\bfa\b douche|\bzendium\b|shampoo|douchegel|deodorant|tandpasta|tandenborstel|handzeep|bodylotion|dagcreme|nachtcreme|scheergel|scheermes|maandverband|tampons|inlegkruisjes|paracetamol|ibuprofen|vitamine|pleisters|haarverf|nagellak|mascara|lippenbalsem|zonnebrand|condoom|wattenschijf|mondwater|haargel|conditioner"),
    ("huishouden", r"\bomo\b|biotex|robijn|ariel|persil|\bdreft\b|\bsun\b vaatwas|\bsunlight\b|\bglorix\b|\bhg\b|\bcif\b|\bvanish\b|\bpage\b|\bzewa\b|\bedet\b|wasmiddel|afwasmiddel|vaatwas|wasverzachter|allesreiniger|toiletpapier|keukenpapier|wc-?reiniger|wc-?blok|vuilniszak|afvalzak|aluminiumfolie|vershoudfolie|bakpapier|batterij|theelicht|\bkaars|sponzen|schoonmaak|ontkalker|glasreiniger|vaatdoek|wasparfum|wasstrips"),
    ("soep", r"soep(?!stengel|kom|lepel|terrine|pan|bord|vlees)|bouillon|\bramen\b|cup-?a-?soup|\bbisque\b|\bminestrone\b|\bgazpacho\b|\bpho\b|\bdashi\b|\bfond\b"),
    ("vega", r"\bvega\b|vegan|vegetarisch|plantaardig|\btofu\b|tempeh|seitan|vleesvervang|garden gourmet|vegetarische slager|\bvalsse?\b|\bquorn\b|beyond meat|\blike meat\b|\bfalafel\b|\bvaless\b"),
    ("vis", r"\bfish\b|viskraam|\bfish cuisine|\bzalm|kabeljauw|tonijn|makreel|haring|garnal|mossel|pangasius|tilapia|koolvis|\bschol\b|\bforel|sardien|ansjovis|inktvis|calamar|\bkrab|kreeft|scampi|\bvis\b|vissticks?|lekkerbek|kibbeling|surimi|oester|coquille|\bpaling|\bheek\b|zeebaars|dorade|wijting|zeevruchten|visfilet|tongschar|sushi"),
    ("vleeswaren", r"borrelgemak|\btapas\b|\bunox\b knak|\bham\b|achterham|beenham|schouderham|salami|cervelaat|rookvlees|filet americain|leverworst|boterhamworst|chorizo|pastrami|rosbief|fricandeau|\bpate\b|pat[eé]\b|kipfilet(?:\s+)?(?:gerookt|plakjes|naturel beleg)|gebraden gehakt|snijworst|ontbijtspek|\bspianata\b|prosciutto|serrano|parmaham|\bcoppa\b|\bbresaola\b|plakjes"),
    ("vlees", r"gourmet mini|gourmetschotel|gourmet ?pakket|worst\b|\bfondue\b|\bsteengrill|\bkip|kippen|kipfilet|kippendij|drumstick|gehakt|\brund|runder|varken|biefstuk|\bsteak|schnitzel|karbonade|speklap|\bspek\b|spareribs|\bribs\b|rookworst|braadworst|slavink|hamburger|\bburger|\blam\b|lams(?:vlees|bout|kotelet|rack|filet|stoof|gehakt|rib|schouder)|kalkoen|\beend|shoarma|gyros|riblap|sukade|stoofvlees|entrecote|tournedos|ossenhaas|tartaar|cordon bleu|gehaktbal|bacon|\bworst|kalfs|\bfilet\b|\bvlees|\bsate\b|\bsaté\b|\bhachee\b|varkenshaas|procureur|fricandeau"),
    ("kaas", r"raclette|vache qui rit|cheez|zandvliet|old amsterdam|beemster|milner|parrano|\bmilbona\b|\bbabybel\b|\bcastello\b|\bsalakis\b|\bgalbani\b|\bkernhem\b|\bmaaslander\b|\bslankie\b|kaas|\bbrie\b|camembert|mozzarella|parmez|parmigiano|grana padano|\bfeta\b|geitenkaas|\bgouda|edammer|leerdammer|burrata|ricotta|emmentaler|gruy[eè]re|cheddar|\bcomt[eé]\b|halloumi|manchego|pecorino|mascarpone|roquefort|gorgonzola|boursin|philadelphia|\bcottage\b"),
    ("zuivel", r"m[uü]llermilk|\bm[uü]ller\b|ehrmann|activia|campina|botergoud|\bboter|optimel|danone|\barla\b|almhof|yakult|\bvifit\b|\bcampina\b|\bmona\b|\blangnese\b|\bkwark\b|\bblue band\b|becel|\bremia\b|\bzaanse\b|\boatly\b|\bmelk\b|halfvolle|volle melk|yoghurt|\bkwark|\bvla\b|\bboter\b|roomboter|slagroom|kookroom|creme fraiche|\beieren|\bei\b|karnemelk|toetje|pudding|\bskyr\b|margarine|\bzuivel|chocomel|fristi|optimel|drinkyoghurt|alpro|haverdrink|sojadrink|amandeldrink"),
    ("koffie-thee", r"nesquik|\bcacaopoeder|\bpickwick|\blipton thee|\bjacobs\b|\bl.?or espresso|\bkanis|\bgunnink|koffie|espresso|cappuccino|lungo|ristretto|koffiebonen(?!.*mok)|\bthee\b|theezakjes|\bpickwick\b|\bdouwe egberts\b|\bsenseo\b|nespresso|dolce gusto|\bcacao\b|chai\b|rooibos"),
    ("alcohol", r"alcoholvrij|\bkrat\b|jopen|brugse zot|straffe hendrik|benediktiner|^brand\b|wyborowa|vat 69|\bi heart\b|stoney creek|\bgallo\b|barefoot|bacardi|breezer|bombay|william lawson|southern comfort|\bouzo\b|luxardo|tunupa|boomsma|glen talloch|malibu|famous grouse|clan macgregor|\bstroh\b|dujardin|coebergh|passo[aã]|pisang ambon|captain morgan|j[aä]germeister|favoritos|puglia|licor 43|johnnie walker|\breserva\b|\brosso\b|\bjenever\b|\bwhisky|\bhoegaarden\b|\bpalm\b|\bduvel\b|\bkornuit\b|\bgrimbergen\b|\b0[.,]0\b|\bbier\b|\bpils|\bwijn|\bros[eé]\b|prosecco|champagne|\bcava\b|likeur|whisk(?:e)?y|wodka|vodka|\bgin\b|\brum\b|jenever|\bport\b|sherry|\bcider\b|radler|heineken|amstel|grolsch|hertog jan|brand bier|bavaria|jupiler|leffe|affligem|la chouffe|merlot|chardonnay|sauvignon|cabernet|tempranillo|rioja|malbec|pinot|shiraz|primitivo|lambrusco|advocaat|apero|aperol|baileys|campari|martini|cognac|armagnac|brandy|sake\b|\btripel\b|\bdubbel\b|ipa\b|weizen"),
    ("dranken", r"frisdrank|\bcola\b|coca-cola|pepsi|fanta|sprite|\b7up\b|rivella|sinas|cassis|ice tea|ijsthee|lipton|\bsap\b|sinaasappelsap|appelsap|jus d|smoothie|limonade|siroop|ranja|\bwater\b|bronwater|mineraalwater|spa\b|chaudfontaine|sourcy|energy|red bull|monster|tonic|ginger ale|bitter lemon|sportdrank|aquarius|\bdubbelfris\b|\bcrystal clear\b|kombucha|\bfris\b|drink\b|fruitdrink|appelsientje|\bdubbeldrank|\bjuice"),
    ("diepvries", r"kwekkeboom|\bmora\b|aviko|mccain|\b(?:van )?lieshout\b|\bdr\.? oetker ristorante|\bcrispy chicken|\bchurro|diepvries|\bijs\b|ijsjes|ijsstokjes|roomijs|magnum|ben & jerry|cornetto|\bijsco|frites|friet|patat|kroketten|bitterballen|frikandel|loempia|\bsnacks diepvries"),
    ("brood", r"brood\b|leen.?s trots|\bkerstbrood|\bbrood|bolletjes?|\bbollen\b|croissant|stokbrood|ciabatta|baguette|pistolet|krentenbol|\bcake\b|\btaart|gebak|\bmuffin|donut|tompouce|kerststol|\bstol\b|\bwraps?\b|tortilla|pita|naan|bagel|focaccia|brioche|beschuit|afbakbrood|boterkoek|appelflap|cupcake|bossche bol|oliebol"),
    ("ontbijt", r"bonne mam[ae]n|\bkellogg|\bnutella\b|\bduo penotti\b|peijnenburg|\bkellogg|\bquaker\b|\bkoopmans\b|\bcalve\b pindakaas|\bde ruijter\b|\bduo penotti\b|cornflakes|muesli|granola|havermout|hagelslag|pindakaas|\bjam\b|confiture|honing|chocopasta|hazelnootpasta|nutella|ontbijtkoek|vlokken|crackers?|rijstwafel|ontbijtgranen|cruesli|\bbrinta\b|speculoospasta|appelstroop|\bpasta.?spread|\bvlokken\b|\bcereal"),
    ("maaltijden", r"maaltijd|\bsalade|lasagne|ovenschotel|quiche|stamppot|nasi|\bbami\b|kant-en-klaar|verse pasta|\bpizza|wraps? gevuld|\bmacaroni (?:ham|kaas)|\bstoof|curry (?:met|kip)|\bdumplings?|gyoza|\bpoke\b|\bburrito"),
    ("pasta-rijst", r"bibigo|\bconimex\b|\bknorr wereld|\bliga\b mie|\bsilvo\b|\blassie\b|\bgrand.?italia\b|\bbarilla\b|\bde cecco\b|\bstreetfood\b|\bmaggi\b|\bblue dragon\b|\bpatak|\bold el paso\b|\bpasta\b|spaghetti|penne|macaroni|fusilli|farfalle|tagliatelle|lasagnebladen|\brijst\b|basmati|pandan|risotto|noedels|\bmie\b|couscous|bulgur|quinoa|\btaco|tortilla chips|kokosmelk|\bboemboe|currypasta|sambal|ketjap|sojasaus|\bwok\b|nasi kruiden|\bgnocchi|ravioli|tortellini|orzo|wereldkeuken|mexicaans|\bteriyaki"),
    ("sauzen", r"\bsaus|sauce|mayonaise|ketchup|mosterd|dressing|\bolie\b|olijfolie|zonnebloemolie|\bazijn|\bkruiden|kruidenmix|specerij|\bzout\b|\bpeper\b|paprikapoeder|\bpesto|tomatenpuree|\bjus\b|\bmarinade|\bbbq saus|\bfrituurvet|bakmix|\bbloem\b|\bsuiker\b|bakpoeder|gist\b|vanillesuiker"),
    ("conserven", r"\bblik\b|conserven|\bbonen\b|bruine bonen|witte bonen|kidneybonen|\bmais\b|doperwten|kikkererwten|\blinzen|appelmoes|augurk|olijven|tomatenblokjes|gepelde tomaten|zilveruitjes|rode kool|zuurkool|champignons in|knakworst|ananasschijven|perziken op|fruit op siroop"),
    ("snacks", r"c[oô]te d.?or|tyrrells|duyvis|nootjes|\blu\b|\bbolletje\b|\bliga\b|\bsultana\b|\bmerci\b|\bferrero\b|\braffaello\b|\blindt\b|\bcelebrations\b|\bheroes\b|\bnestle\b|\bleo\b|\bbounty\b|\blion\b|\bkinder\b|\bautodrop\b|\bklene\b|\bvenco\b|\bmentos\b|\bsmiths?\b|\bhamka\b|\bjust nuts\b|\bchips|\bsnoep|chocolade|chocola|\bkoek|koekjes|\bdrop\b|winegum|\bnoten\b|pinda|cashew|amandel|popcorn|zoutjes|\breep\b|repen|bonbon|toffee|pepernoten|kruidnoten|speculaas|stroopwafel|kerstkransjes|\bmars\b|snickers|twix|\bm&m|haribo|\bkitkat\b|\bmilka\b|tony'?s|\bverkade\b|\blays?\b|\bpringles\b|\bdoritos\b|\bcroky\b|\bborrelnootjes|\bmarshmallow|kauwgom|pastilles|mentos|\bbiscuit|\bwafels?\b|\bletterbanket|\bbanketstaaf|\bkerstkoek|\bchocoladeletter"),
    ("groente-fruit", r"groente|\bfruit|\bappels?\b|\bperen\b|\bpeer\b|banan|sinaasappel|mandarijn|clementine|druiven|aardbei|frambo|bosbes|blauwe bes|tomaat|tomaten|komkommer|paprika|\bsla\b|ijsbergsla|spinazie|broccoli|bloemkool|\bwortel|\buien\b|\bui\b|aardappel|champignon|avocado|citroen|limoen|\bkiwi|\bmango|ananas|\bprei\b|courgette|aubergine|spruit|boerenkool|andijvie|sperziebonen|knoflook|gember|\bbiet|pompoen|zoete aardappel|witlof|radijs|venkel|asperge|meloen|granaatappel|\bpitaya|\bpeterselie|basilicum|\bkoriander|\bbieslook|rucola|veldsla|snoeptomaat|cherrytomaat|\bpaksoi|\bspitskool|\bwitte kool|rode kool vers|\bijsberg|\bmaaltijdsalade"),
]
_NAME_RX = [(cat, re.compile(rx)) for cat, rx in NAME_RULES]

# when an aisle is mixed, product name keywords of these categories win (more specific first)
_SPECIFIC_FIRST = [
    "soep", "vega", "vis", "vleeswaren", "kaas", "vlees", "zuivel", "koffie-thee",
    "alcohol", "dranken", "brood", "ontbijt", "maaltijden", "pasta-rijst", "sauzen",
    "conserven", "snacks", "diepvries", "groente-fruit", "dieren", "baby",
    "drogisterij", "huishouden",
]
_NON_FOOD = {"drogisterij", "huishouden", "dieren", "baby", "overig"}


def _name_hits(name: str) -> set[str]:
    return {cat for cat, rx in _NAME_RX if rx.search(name)}


def _path_cands(level: str) -> list[tuple[int, str]]:
    out = []
    for rx, cat in _PATH_RX:
        m = rx.search(level)
        if m:
            out.append((m.start(), cat))
    return out


def classify(path: list[str] | str | None, name: str) -> str:
    """Return one category id for a product.

    path: store aisles from root to leaf (e.g. ["Vlees, vis en vega", "Kip"]).
    """
    if isinstance(path, str):
        path = [p for p in re.split(r"\s*(?:>|/|\|)\s*", path) if p]
    levels = [fold(p) for p in (path or []) if p]
    n = fold(name)
    hits = _name_hits(n)

    # Soup and vegetarian products are often filed under another aisle
    # (ready meals, tins, frozen, meat...). The name decides for food aisles.
    path_cats_all = {c for lv in levels for _, c in _path_cands(lv)}
    food_aisle = not path_cats_all or not path_cats_all <= _NON_FOOD
    if food_aisle and "soep" in hits and not ({"dieren", "drogisterij"} & path_cats_all):
        return "soep"
    if food_aisle and "vega" in hits and ({"vlees", "vleeswaren", "maaltijden", "diepvries", "vega"} & path_cats_all or not levels):
        return "vega"

    for lv in reversed(levels):  # deepest aisle first
        cands = _path_cands(lv)
        if not cands:
            continue
        cats = [c for _, c in sorted(cands)]
        if len(set(cats)) == 1:
            return cats[0]
        for c in _SPECIFIC_FIRST:
            if c in hits and c in cats:
                return c
        return cats[0]  # aisle mentioned first, e.g. "Vlees, vis en vega" -> vlees

    for c in _SPECIFIC_FIRST:
        if c in hits:
            return c
    return "overig"


def category_table() -> list[dict]:
    return [{"id": i, "zh": zh, "nl": nl, "en": en} for i, zh, nl, en in CATEGORIES]


# --------------------------------------------------------------------------- learned fallback
# Open-data shops only give a product name. A tiny naive Bayes model trained
# on the shops that do publish aisles (Jumbo, ALDI) handles the long tail of
# brands and compound words ("winterpeen" -> peen -> groente) that rules miss.
import math
from collections import Counter, defaultdict

_WORD = re.compile(r"[a-z0-9]+")


def features(name: str) -> list[str]:
    words = [w for w in _WORD.findall(fold(name)) if len(w) > 1 and not w.isdigit()]
    out = []
    for i, w in enumerate(words):
        out.append("w:" + w)
        if i == 0:
            out.append("b:" + w)  # usually the brand
        if len(w) >= 6:
            out.append("s4:" + w[-4:])
            out.append("s5:" + w[-5:])
    return out


class NameModel:
    def __init__(self):
        self.cat_n: Counter = Counter()
        self.feat: dict[str, Counter] = defaultdict(Counter)
        self.tot: Counter = Counter()
        self.vocab: set[str] = set()

    def fit(self, pairs):
        for name, cat in pairs:
            if cat == "overig":
                continue
            fs = features(name)
            if not fs:
                continue
            self.cat_n[cat] += 1
            for f in fs:
                self.feat[cat][f] += 1
                self.tot[cat] += 1
                self.vocab.add(f)
        return self

    def predict(self, name: str) -> tuple[str, float]:
        fs = [f for f in features(name) if f in self.vocab]
        if not fs or not self.cat_n:
            return "overig", 0.0
        n = sum(self.cat_n.values())
        v = len(self.vocab)
        scores = {}
        for c, k in self.cat_n.items():
            s = math.log(k / n)
            fc, tc = self.feat[c], self.tot[c] + v
            for f in fs:
                s += math.log((fc.get(f, 0) + 1) / tc)
            scores[c] = s
        best = max(scores, key=scores.get)
        m = scores[best]
        z = sum(math.exp(s - m) for s in scores.values())
        return best, 1 / z


# Unambiguous words that beat the learned model, which is fooled by neighbours such as
# "scharrel eieren" (free-range eggs -> meat) or "Zwarte Kip advocaat" (egg liqueur -> meat).
_STRONG = [
    ("zuivel", re.compile(r"eieren\b"),
     re.compile(r"chocola|paas|salade|spread|noedel|\bmie\b|pasta|verf|kleur|snoep|marsepein|suiker|likeur|advocaat")),
    ("alcohol", re.compile(r"\badvocaat\b|likeur|\bjenever\b|whiske?y\b|\bwodka\b|\bvodka\b"),
     re.compile(r"alcoholvrij|\b0[.,]0\b|bonbon|chocola|taart|\bijs\b|vla\b|toetje|vulling")),
]


def classify_name(name: str, model: NameModel | None) -> str:
    """Category for a product we only know by name."""
    rule = classify(None, name)
    f = fold(name)
    for cat, yes, no in _STRONG:
        if yes.search(f) and not no.search(f):
            return cat
    if rule in ("soep", "vega") or model is None:
        return rule
    cat, p = model.predict(name)
    if p >= 0.6:
        return cat
    if rule != "overig":
        return rule
    return cat if p >= 0.3 else "overig"
