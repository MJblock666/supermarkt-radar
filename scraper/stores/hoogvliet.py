"""Hoogvliet - hoogvliet.nl (moved from hoogvliet.com in 2026)

The site serves a JavaScript "client challenge" to data-centre addresses, so
like AH it needs a home connection:  python -m scraper --home --only hoogvliet
Shelf prices fall back to the Checkjebon open data set.
"""
from __future__ import annotations

import logging

from .. import http
from ..categories import classify
from ..generic import embedded_json, extract_products
from ..util import discount_from_label, label_price, pct

log = logging.getLogger("hoogvliet")

STORE = {
    "id": "hoogvliet",
    "name": "Hoogvliet",
    "site": "https://hoogvliet.nl",
    "promoUrl": "https://hoogvliet.nl/aanbiedingen",
    "source": "official",
}
BASE = "https://hoogvliet.nl"


def scrape_promos() -> list[dict]:
    html = http.get_text(STORE["promoUrl"], headers={"Accept": "text/html,application/xhtml+xml"})
    items = extract_products(embedded_json(html), BASE)
    promos = []
    for it in items:
        label, desc = it["label"], it.get("desc") or ""
        if label and not (discount_from_label(label) or label_price(label)):
            # descriptive text such as "Alle kuipen van 150 gram", not a mechanism
            desc, label = desc or label, ""
        lp = label_price(label)
        now = it["price"]
        if lp and lp[0] > 1:
            now = round(lp[1] / lp[0], 2)
        d = discount_from_label(label) or pct(it["was"], now)
        promos.append({
            "id": it["id"],
            "title": it["name"],
            "sub": desc or it["size"],
            "label": label or (f"-{d}%" if d else ""),
            "flags": [],
            "price": now,
            "was": it["was"],
            "pct": d,
            "from": "",
            "to": "",
            "img": it["img"],
            "url": it["url"] or STORE["promoUrl"],
            "cat": classify([it["aisle"]] if it["aisle"] else None, it["name"]),
            "nc": 0 if it["aisle"] else 1,
            "n": 1,
        })
    log.info("hoogvliet: %d offers", len(promos))
    if not promos:
        raise RuntimeError("offers page loaded but no offers recognised (layout changed?)")
    return promos


def scrape() -> dict:
    return {"products": [], "promos": scrape_promos()}
