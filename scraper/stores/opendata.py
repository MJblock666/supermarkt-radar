"""Fallback price lists from the Checkjebon.nl open data set (MIT licence,
https://github.com/supermarkt/checkjebon), which is itself collected from the
shops' websites every day. Used for shops whose own website blocks our cloud
runner (AH, Hoogvliet) and for shops we do not scrape ourselves yet.
Regular shelf prices only - no promotions, images or aisles."""
from __future__ import annotations

import logging

from .. import http
from ..categories import classify
from ..util import clean, unit_price

log = logging.getLogger("opendata")

URL = "https://raw.githubusercontent.com/supermarkt/checkjebon/main/data/supermarkets.json"
SOURCE = "Checkjebon.nl open data (MIT)"

_cache: list | None = None


def _load() -> list:
    global _cache
    if _cache is None:
        _cache = http.get_json(URL, timeout=120)
    return _cache


def products(store_id: str, *, alias: str | None = None, data: list | None = None, light: bool = False) -> list[dict]:
    """Products of one shop from the open data set ([] if unavailable). `data` is
    another version of the set and `light` keeps only id and price: the price
    history is filled from old versions that way."""
    if data is None:
        try:
            data = _load()
        except Exception as e:  # noqa: BLE001
            log.warning("open data unavailable: %s", e)
            return []
    key = alias or store_id
    for s in data:
        if s.get("n") != key:
            continue
        base = s.get("u") or ""
        out = []
        for i, p in enumerate(s.get("d") or []):
            price = p.get("p")
            name = clean(p.get("n"))
            if not price or not name:
                continue
            link = p.get("l") or ""
            if light:
                out.append({"id": link or str(i), "price": round(float(price), 2)})
                continue
            size = clean(p.get("s"))
            up, unit = unit_price(float(price), size)
            out.append({
                "id": link or str(i),
                "name": name,
                "brand": "",
                "size": size,
                "price": round(float(price), 2),
                "promoPrice": None,
                "unitPrice": up,
                "unit": unit,
                "cat": classify(None, name),
                "path": "",
                "img": "",
                "url": base + link if link else "",
                "promo": None,
                "promoEnd": None,
            })
        if not light:
            log.info("open data: %s -> %d products", key, len(out))
        return out
    return []
