"""ALDI Nederland - www.aldi.nl. Product data is server-rendered in each aisle page."""
from __future__ import annotations

import datetime as dt
import json
import logging
import re

from .. import http
from ..categories import classify
from ..util import clean, discount_from_label, next_data, norm_unit, pct, unit_price

log = logging.getLogger("aldi")

STORE = {
    "id": "aldi",
    "name": "ALDI",
    "site": "https://www.aldi.nl",
    "promoUrl": "https://www.aldi.nl/aanbiedingen.html",
    "source": "official",
}
BASE = "https://www.aldi.nl"
SKIP_AISLES = ("/producten/aldi-merken",)


def _hits(html: str) -> list[dict]:
    nd = next_data(html) or {}
    state = ((nd.get("props") or {}).get("pageProps") or {}).get("algoliaState") or {}
    hits = []
    for v in (state.get("initialResults") or {}).values():
        for r in v.get("results") or []:
            hits.extend(r.get("hits") or [])
    return hits


def _image(h: dict) -> str:
    for a in h.get("assets") or []:
        if a.get("type") == "primary":
            return a.get("url") or ""
    return ""


def _base_price(cp: dict) -> tuple[float | None, str | None]:
    for b in cp.get("basePrice") or []:
        unit = norm_unit(b.get("basePriceScale"))
        if unit and b.get("basePriceValue"):
            return round(float(b["basePriceValue"]), 2), unit
    return None, None


def _path(h: dict) -> list[str]:
    hc = h.get("hierarchicalCategories") or {}
    for lvl in ("lvl2", "lvl1", "lvl0"):
        vals = hc.get(lvl)
        if vals:
            return [p.strip() for p in vals[0].split(">")]
    return []


def _date(ts) -> str:
    try:
        return dt.datetime.fromtimestamp(int(ts), dt.timezone(dt.timedelta(hours=1))).date().isoformat()
    except Exception:  # noqa: BLE001
        return ""


def _strike(v) -> float | None:
    if isinstance(v, dict):
        v = v.get("strikePriceValue") or v.get("value") or v.get("priceValue")
    try:
        return round(float(v), 2) if v else None
    except (TypeError, ValueError):
        return None


def _label(cp: dict) -> str:
    labels = cp.get("priceTagLabels") or {}
    return clean(" ".join(str(v) for v in labels.values() if v))


def _product(h: dict) -> dict | None:
    cp = h.get("currentPrice") or {}
    price = cp.get("priceValue")
    if not price:
        return None
    price = round(float(price), 2)
    size = clean(h.get("salesUnit"))
    up, unit = _base_price(cp)
    if up is None:
        up, unit = unit_price(price, size)
    name = clean(h.get("name"))
    brand = clean(h.get("brandName"))
    label = _label(cp)
    was = _strike(cp.get("strikePrice"))
    path = _path(h)
    return {
        "id": h.get("objectID"),
        "name": name,
        "brand": brand,
        "size": size,
        "price": price,
        "promoPrice": None,
        "was": was,
        "unitPrice": up,
        "unit": unit,
        "cat": classify(path, name),
        "path": " > ".join(path),
        "img": _image(h),
        "url": f"{BASE}/product/{h.get('productSlug')}.html" if h.get("productSlug") else BASE,
        "promo": label if label and (was or discount_from_label(label) or re.search(r"\d", label)) else None,
        "promoEnd": _date(cp.get("validUntil")) if label else None,
    }


def scrape_products() -> list[dict]:
    home = http.get_text(BASE + "/")
    aisles = sorted(set(re.findall(r'href="(https://www\.aldi\.nl/producten/[a-z0-9-]+/[a-z0-9-]+\.html)"', home)))
    aisles = [a for a in aisles if not any(s in a for s in SKIP_AISLES)]
    log.info("aldi: %d aisles", len(aisles))
    seen: dict[str, dict] = {}
    for url in aisles:
        try:
            hits = _hits(http.get_text(url))
        except Exception as e:  # noqa: BLE001
            log.warning("aldi: %s failed: %s", url, e)
            continue
        for h in hits:
            oid = h.get("objectID")
            if not oid or oid in seen:
                continue
            p = _product(h)
            if p:
                seen[oid] = p
    log.info("aldi: %d products with a price", len(seen))
    return list(seen.values())


def scrape_promos() -> list[dict]:
    html = http.get_text(BASE + "/aanbiedingen.html")
    nd = next_data(html) or {}
    api = ((nd.get("props") or {}).get("pageProps") or {}).get("apiData")
    if isinstance(api, str):
        api = json.loads(api)
    promos = []
    for entry in api or []:
        if not (isinstance(entry, list) and len(entry) > 1 and entry[0] == "OFFER_GET"):
            continue
        res = entry[1].get("res") or {}
        data = res.get("algoliaDataMap") or {}
        for period in res.get("categories") or []:
            start, end = period.get("startDate") or "", period.get("endDate") or ""
            for block in period.get("content") or []:
                aisle = clean(block.get("title"))
                for pid in block.get("productIds") or []:
                    h = data.get(pid)
                    if not h:
                        continue
                    cp = h.get("currentPrice") or {}
                    pp = (h.get("promotionPrices") or [{}])[0]
                    price = pp.get("priceValue") or cp.get("priceValue")
                    was = _strike(pp.get("strikePrice")) or _strike(cp.get("strikePrice"))
                    label = _label(pp) or _label(cp)
                    name = clean(h.get("name"))
                    size = clean(h.get("salesUnit"))
                    d = discount_from_label(label) or pct(was, price)
                    flags = ["OP=OP"] if "op=op" in label.lower() else []
                    if flags and label.upper().strip() == "OP=OP":
                        label = ""
                    promos.append({
                        "id": f"{pid}-{start}",
                        "title": name,
                        "sub": size,
                        "label": label or ("-%d%%" % d if d else ""),
                        "flags": flags,
                        "price": round(float(price), 2) if price else None,
                        "was": was,
                        "pct": d,
                        "from": pp.get("validFromLocalDate") or start,
                        "to": pp.get("validUntilLocalDate") or end,
                        "img": _image(h),
                        "url": f"{BASE}/product/{h.get('productSlug')}.html" if h.get("productSlug") else STORE["promoUrl"],
                        "cat": classify([aisle] + _path(h), name),
                        "n": 1,
                    })
    # the same product can sit in two blocks: keep one
    uniq = {}
    for p in promos:
        uniq.setdefault(p["id"], p)
    return list(uniq.values())


def scrape() -> dict:
    return {"products": scrape_products(), "promos": scrape_promos()}
