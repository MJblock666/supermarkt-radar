"""Albert Heijn - www.ah.nl

AH blocks data-centre / VPN / proxy addresses (cloud runners get
"Toegang geblokkeerd"). From a normal home connection the public bonus page
loads fine, so run the scraper on your own computer to get AH Bonus:

    python -m scraper --home --only ah

When the page cannot be read, the run falls back to the Checkjebon open data
set for AH shelf prices (see opendata.py) and keeps last week's still-valid
bonus offers.
"""
from __future__ import annotations

import logging

from .. import http
from ..categories import classify
from ..generic import embedded_json, extract_products
from ..util import discount_from_label, label_price, pct

log = logging.getLogger("ah")

STORE = {
    "id": "ah",
    "name": "Albert Heijn",
    "site": "https://www.ah.nl",
    "promoUrl": "https://www.ah.nl/bonus",
    "source": "official",
}
BASE = "https://www.ah.nl"


def scrape_promos() -> list[dict]:
    html = http.get_text(STORE["promoUrl"], headers={"Accept": "text/html,application/xhtml+xml"})
    items = extract_products(embedded_json(html), BASE)
    promos = []
    for it in items:
        label, desc = it["label"], it.get("desc") or ""
        if label and not (discount_from_label(label) or label_price(label)):
            # descriptive text such as "Alle kuipen van 150 gram", not a mechanism
            desc, label = desc or label, ""
        if not label and not it["was"]:
            continue  # not a bonus item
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
    log.info("ah: %d bonus offers", len(promos))
    if not promos:
        raise RuntimeError("bonus page loaded but no offers recognised (layout changed?)")
    return promos


def scrape() -> dict:
    # Shelf prices for the whole range come from the open data fallback;
    # this module adds the weekly Bonus offers when ah.nl is reachable.
    return {"products": [], "promos": scrape_promos()}
