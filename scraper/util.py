"""Parsing helpers shared by all store modules."""
from __future__ import annotations

import html as htmllib
import json
import re
import unicodedata

# --------------------------------------------------------------------------- JSON in HTML

def script_json(html: str, script_id: str):
    """Return the parsed JSON of <script id="...">...</script>."""
    m = re.search(
        r'<script[^>]*\bid="%s"[^>]*>(.*?)</script>' % re.escape(script_id), html, re.S
    )
    if not m:
        return None
    return json.loads(m.group(1))


def next_data(html: str):
    return script_json(html, "__NEXT_DATA__")


_DEVALUE_WRAPPERS = {
    "ShallowReactive", "Reactive", "Ref", "ShallowRef", "NuxtError",
}


def devalue(arr: list):
    """Decode a Nuxt 3 payload (devalue 'flattened' format) into plain Python."""
    cache: dict[int, object] = {}

    def res(i):
        if not isinstance(i, int) or isinstance(i, bool):
            return i
        if i < 0:  # -1 undefined, -2 hole, -3 NaN ...
            return None
        if i in cache:
            return cache[i]
        v = arr[i]
        if isinstance(v, list):
            if v and isinstance(v[0], str):
                tag = v[0]
                if tag in _DEVALUE_WRAPPERS:
                    out = res(v[1]) if len(v) > 1 else None
                    cache[i] = out
                    return out
                if tag in ("EmptyRef", "EmptyShallowRef"):
                    return None
                if tag == "Date":
                    return v[1]
                if tag == "Set":
                    return [res(x) for x in v[1:]]
                if tag == "Map":
                    return {str(res(v[k])): res(v[k + 1]) for k in range(1, len(v) - 1, 2)}
                if tag in ("BigInt", "RegExp"):
                    return v[1] if len(v) > 1 else None
                if tag == "null":
                    obj = {}
                    cache[i] = obj
                    for k in range(1, len(v) - 1, 2):
                        obj[v[k]] = res(v[k + 1])
                    return obj
            out: list = []
            cache[i] = out
            out.extend(res(x) for x in v)
            return out
        if isinstance(v, dict):
            out_d: dict = {}
            cache[i] = out_d
            for k, x in v.items():
                out_d[k] = res(x)
            return out_d
        return v

    return res(0)


def nuxt_data(html: str):
    m = re.search(r'<script[^>]*id="__NUXT_DATA__"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        return None
    return devalue(json.loads(m.group(1)))


def walk(obj, pred):
    """Yield every dict inside obj for which pred(dict) is true (no descent into matches)."""
    stack = [obj]
    seen = set()
    while stack:
        o = stack.pop()
        if isinstance(o, dict):
            if id(o) in seen:
                continue
            seen.add(id(o))
            if pred(o):
                yield o
                continue
            stack.extend(reversed(list(o.values())))
        elif isinstance(o, list):
            if id(o) in seen:
                continue
            seen.add(id(o))
            stack.extend(reversed(o))


# --------------------------------------------------------------------------- text

def clean(s) -> str:
    if s is None:
        return ""
    s = htmllib.unescape(str(s))
    s = re.sub(r"<[^>]+>", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def fold(s: str) -> str:
    """lower-case, accents removed - for matching."""
    s = unicodedata.normalize("NFKD", s or "")
    s = "".join(c for c in s if not unicodedata.combining(c))
    return s.lower()


def to_float(v) -> float | None:
    if v is None or v == "":
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().replace("€", "").replace(" ", " ").strip()
    s = s.replace(".", "").replace(",", ".") if re.search(r",\d{1,2}$", s) else s
    try:
        return float(s)
    except ValueError:
        return None


def cents(v) -> float | None:
    f = to_float(v)
    return None if f is None else round(f / 100.0, 2)


# --------------------------------------------------------------------------- sizes & unit prices

_UNIT_MAP = {
    "g": ("kg", 0.001), "gr": ("kg", 0.001), "gram": ("kg", 0.001), "grams": ("kg", 0.001),
    "kg": ("kg", 1.0), "kilo": ("kg", 1.0), "kilogram": ("kg", 1.0),
    "mg": ("kg", 0.000001),
    "ml": ("l", 0.001), "cl": ("l", 0.01), "dl": ("l", 0.1),
    "l": ("l", 1.0), "lt": ("l", 1.0), "ltr": ("l", 1.0), "liter": ("l", 1.0), "litre": ("l", 1.0),
    "st": ("st", 1.0), "stk": ("st", 1.0), "stuk": ("st", 1.0), "stuks": ("st", 1.0),
    "pc": ("st", 1.0), "pcs": ("st", 1.0), "piece": ("st", 1.0), "pieces": ("st", 1.0),
    "rol": ("st", 1.0), "rollen": ("st", 1.0), "tabl": ("st", 1.0), "tabletten": ("st", 1.0),
    "zakjes": ("st", 1.0), "capsules": ("st", 1.0), "cups": ("st", 1.0), "pads": ("st", 1.0),
    "wasbeurten": ("st", 1.0), "doekjes": ("st", 1.0), "plakjes": ("st", 1.0),
}

_NUM = r"(\d+(?:[.,]\d+)?)"
_UNIT_RE = "|".join(sorted((re.escape(u) for u in _UNIT_MAP), key=len, reverse=True))
_MULTI = re.compile(rf"(\d+)\s*[x×]\s*{_NUM}\s*({_UNIT_RE})\b", re.I)
_SINGLE = re.compile(rf"{_NUM}\s*({_UNIT_RE})\b", re.I)


def parse_size(text: str) -> tuple[float, str] | None:
    """'6 x 330 ml' -> (1.98, 'l'); '1,5 kg' -> (1.5, 'kg'); 'per stuk' -> (1, 'st')."""
    if not text:
        return None
    t = fold(text)
    m = _MULTI.search(t)
    if m:
        n = int(m.group(1))
        qty = float(m.group(2).replace(",", "."))
        unit, f = _UNIT_MAP[m.group(3).lower()]
        return round(n * qty * f, 6), unit
    m = _SINGLE.search(t)
    if m:
        qty = float(m.group(1).replace(",", "."))
        unit, f = _UNIT_MAP[m.group(2).lower()]
        if qty <= 0:
            return None
        return round(qty * f, 6), unit
    if re.search(r"\bper stuk\b|\bstuk\b|\bper bos\b|\bper bosje\b|\bper doos\b", t):
        return 1.0, "st"
    return None


def unit_price(price: float | None, size_text: str) -> tuple[float | None, str | None]:
    if not price:
        return None, None
    ps = parse_size(size_text)
    if not ps:
        return None, None
    qty, unit = ps
    if qty <= 0:
        return None, None
    return round(price / qty, 2), unit


def norm_unit(u: str | None) -> str | None:
    if not u:
        return None
    u = fold(u).strip(" .")
    if u in ("kg", "kilo", "kilogram", "kilogramm"):
        return "kg"
    if u in ("l", "liter", "lt", "ltr", "litre"):
        return "l"
    if u in ("st", "stk", "stuk", "stuks", "piece", "pieces", "pc", "each", "per stuk"):
        return "st"
    if u in ("100g", "100 g"):
        return "100g"
    return None


# --------------------------------------------------------------------------- promotions

def discount_from_label(label: str) -> int | None:
    """Effective discount (in %) implied by a Dutch promo mechanism text."""
    if not label:
        return None
    t = fold(label)
    m = re.search(r"(\d+)\s*\+\s*(\d+)\s*gratis", t)
    if m:
        buy, free = int(m.group(1)), int(m.group(2))
        if buy + free:
            return round(100 * free / (buy + free))
    if re.search(r"2e\s*(?:artikel\s*)?halve\s*prijs|tweede\s*halve\s*prijs", t):
        return 25
    if re.search(r"2e\s*(?:artikel\s*)?gratis", t):
        return 50
    m = re.search(r"(\d+)\s*%", t)
    if m:
        v = int(m.group(1))
        if 0 < v < 100:
            return v
    return None


def pct(was: float | None, now: float | None) -> int | None:
    if not was or not now or now >= was:
        return None
    return round(100 * (1 - now / was))


def label_price(label: str) -> tuple[int, float] | None:
    """'2 voor 5,00' -> (2, 5.0); 'voor 1,99' -> (1, 1.99)."""
    if not label:
        return None
    t = fold(label)
    m = re.search(r"(\d+)\s*voor\s*(?:€\s*)?(\d+[.,]\d{2}|\d+)", t)
    if m:
        return int(m.group(1)), float(m.group(2).replace(",", "."))
    m = re.search(r"^\s*voor\s*(?:€\s*)?(\d+[.,]\d{2})", t)
    if m:
        return 1, float(m.group(1).replace(",", "."))
    return None
