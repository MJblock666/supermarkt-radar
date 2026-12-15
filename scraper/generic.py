"""Shape-agnostic extraction, for shops whose site we can only reach from a
home connection (AH, Hoogvliet). Instead of relying on one exact JSON layout,
we pull every JSON blob a page embeds and pick out anything that looks like
a product (a name plus a price). This keeps working through most redesigns.
"""
from __future__ import annotations

import json
import re

from .util import clean, devalue, to_float, walk

_ASSIGN = re.compile(r"window\.(__[A-Za-z0-9_]+__)\s*=\s*", re.S)


def _balanced(s: str, i: int) -> str | None:
    """Return the JSON object/array starting at s[i] (naive brace matching)."""
    if i >= len(s) or s[i] not in "{[":
        return None
    depth, in_str, esc = 0, False, False
    for j in range(i, len(s)):
        c = s[j]
        if in_str:
            if esc:
                esc = False
            elif c == "\\":
                esc = True
            elif c == '"':
                in_str = False
            continue
        if c == '"':
            in_str = True
        elif c in "{[":
            depth += 1
        elif c in "}]":
            depth -= 1
            if depth == 0:
                return s[i : j + 1]
    return None


def embedded_json(html: str) -> list:
    blobs = []
    for m in re.finditer(r'<script[^>]*type="application/(?:ld\+)?json"[^>]*>(.*?)</script>', html, re.S):
        try:
            v = json.loads(m.group(1))
        except ValueError:
            continue
        if isinstance(v, list) and v and isinstance(v[0], (list, dict)) and 'id="__NUXT_DATA__"' in m.group(0):
            try:
                v = devalue(v)
            except Exception:  # noqa: BLE001
                pass
        blobs.append(v)
    for m in _ASSIGN.finditer(html):
        rest = html[m.end():]
        if rest.startswith("JSON.parse("):
            q = re.match(r'JSON\.parse\((".*?(?<!\\)")\)', rest, re.S)
            if q:
                try:
                    blobs.append(json.loads(json.loads(q.group(1))))
                except ValueError:
                    pass
            continue
        raw = _balanced(rest, 0)
        if raw:
            try:
                blobs.append(json.loads(raw))
            except ValueError:
                pass
    return blobs


def _dig(d, *paths):
    for path in paths:
        cur = d
        ok = True
        for k in path:
            if isinstance(cur, dict) and k in cur:
                cur = cur[k]
            elif isinstance(cur, list) and isinstance(k, int) and len(cur) > k:
                cur = cur[k]
            else:
                ok = False
                break
        if ok and cur not in (None, "", [], {}):
            return cur
    return None


NAME_KEYS = (("title",), ("name",), ("productName",), ("headerText",), ("description",))
PRICE_PATHS = (
    ("price", "now"), ("price", "amount"), ("price", "value"), ("price", "current"),
    ("currentPrice",), ("currentPrice", "amount"), ("priceValue",), ("finalPrice",),
    ("price_range", "minimum_price", "final_price", "value"), ("sellingPrice",), ("salesPrice",),
    ("bonusPrice",), ("promotionPrice",), ("offerPrice",), ("price",),
)
WAS_PATHS = (
    ("price", "was"), ("priceBeforeBonus",), ("oldPrice",), ("regularPrice",), ("normalPrice",),
    ("price_range", "minimum_price", "regular_price", "value"), ("price", "old"), ("wasPrice",),
)
SIZE_PATHS = (
    ("price", "unitSize"), ("unitSize",), ("salesUnitSize",), ("packaging",), ("packSize",),
    ("subtitle",), ("salesUnit",), ("sub_title_attributes", "volume"), ("size",), ("content",),
)
IMG_PATHS = (
    ("images", 0, "url"), ("images", 0, "src"), ("image", "url"), ("small_image", "url"),
    ("image",), ("imageUrl",), ("thumbnail", "url"), ("thumbnail",),
)
URL_PATHS = (("link",), ("url",), ("href",), ("canonical_url",), ("url_key",), ("slug",))
LABEL_PATHS = (
    ("shield", "text"), ("shield", "label"), ("discount", "label"), ("discount", "text"),
    ("discountLabels", 0, "defaultDescription"), ("discountLabels", 0, "text"),
    ("bonusMechanism",), ("promotion", "label"), ("promotionLabel",), ("label",),
    ("textPriceSign",), ("stickers", 0, "text"), ("promotion_meta_data", "promotie_label"),
)
DESC_PATHS = (
    ("promotion_meta_data", "promotie_beschrijving"), ("promotionDescription",), ("subtitle",),
    ("short_description",), ("descriptionShort",),
)


def _text(v) -> str:
    if isinstance(v, list):
        v = " ".join(str(x) for x in v if isinstance(x, (str, int, float)))
    if isinstance(v, dict):
        v = v.get("html") or v.get("text") or ""
    return clean(v) if isinstance(v, (str, int, float)) else ""


def _price(v) -> float | None:
    if isinstance(v, dict):
        v = v.get("value") or v.get("amount") or v.get("now")
    f = to_float(v)
    if f is None or f <= 0 or f > 1000:
        return None
    if isinstance(v, int) and f >= 100 and not isinstance(v, bool):
        # integer cents (e.g. 399) - only when it looks like cents
        return round(f / 100, 2)
    return round(f, 2)


def looks_like_product(d: dict) -> bool:
    if not isinstance(d, dict):
        return False
    name = _dig(d, *NAME_KEYS)
    if not isinstance(name, str) or len(name) < 3:
        return False
    return _price(_dig(d, *PRICE_PATHS)) is not None


def extract_products(blobs, base_url: str = "") -> list[dict]:
    out = []
    for blob in blobs:
        for d in walk(blob, looks_like_product):
            name = clean(_dig(d, *NAME_KEYS))
            price = _price(_dig(d, *PRICE_PATHS))
            was = _price(_dig(d, *WAS_PATHS))
            size = _dig(d, *SIZE_PATHS)
            size = clean(size) if isinstance(size, (str, int, float)) else ""
            sta = d.get("sub_title_attributes")
            if isinstance(sta, dict) and sta.get("volume") not in (None, ""):
                size = clean(f"{sta.get('volume')} {sta.get('unit') or ''}")
            img = _dig(d, *IMG_PATHS)
            img = img if isinstance(img, str) else ""
            url = _dig(d, *URL_PATHS)
            url = url if isinstance(url, str) else ""
            if url and not url.startswith("http"):
                url = base_url.rstrip("/") + "/" + url.lstrip("/")
            label = _text(_dig(d, *LABEL_PATHS))
            desc = _text(_dig(d, *DESC_PATHS))
            brand = _dig(d, ("brand",), ("brandName",), ("brand", "name"))
            brand = clean(brand) if isinstance(brand, str) else ""
            cat = _dig(d, ("category",), ("mainCategory",), ("categoryName",), ("taxonomy", "name"))
            cat = clean(cat) if isinstance(cat, str) else ""
            pid = _dig(d, ("id",), ("sku",), ("webshopId",), ("productId",), ("hqId",))
            out.append({
                "id": str(pid) if pid is not None else url or name,
                "name": name, "price": price, "was": was if was and was > price else None,
                "size": size, "img": img, "url": url, "label": label, "desc": desc, "brand": brand, "aisle": cat,
            })
    uniq = {}
    for p in out:
        uniq.setdefault(p["id"], p)
    return list(uniq.values())
