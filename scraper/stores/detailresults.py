"""Dirk van den Broek and DekaMarkt (same shop platform). Weekly offers are
server-rendered in the /aanbiedingen page (Nuxt payload)."""
from __future__ import annotations

import logging
import urllib.parse

from .. import http
from ..categories import classify
import re

from ..util import clean, discount_from_label, label_price, nuxt_data, parse_size, pct, walk

log = logging.getLogger("detailresults")

DIRK = {
    "id": "dirk",
    "name": "Dirk",
    "site": "https://www.dirk.nl",
    "promoUrl": "https://www.dirk.nl/aanbiedingen",
    "source": "official",
    "_img": "https://web-fileserver.dirk.nl/",
}
DEKA = {
    "id": "dekamarkt",
    "name": "DekaMarkt",
    "site": "https://www.dekamarkt.nl",
    "promoUrl": "https://www.dekamarkt.nl/aanbiedingen",
    "source": "official",
    "_img": "https://web-fileserver.dekamarkt.nl/offers/",
}


def _img(store: dict, path: str | None) -> str:
    if not path:
        return ""
    return store["_img"] + urllib.parse.quote(path, safe="") + "?width=240"


def _offer(store: dict, o: dict) -> dict | None:
    title = clean(o.get("description") or o.get("headerText"))
    if not title:
        return None
    arts = o.get("articles") or o.get("products") or []
    infos = [a.get("productInformation") or {} for a in arts]
    now = o.get("actionPrice") or o.get("offerPrice")
    if not now:
        offs = [a.get("offerPrice") for a in arts if a.get("offerPrice")]
        now = min(offs) if offs else None
    # regular price: the cheapest regular price of the items the offer price applies to
    # (multi-packs in the same offer would otherwise inflate the discount)
    same = [a.get("normalPrice") for a in arts if a.get("normalPrice") and now and abs((a.get("offerPrice") or 0) - now) < 0.005]
    normals = [a.get("normalPrice") for a in arts if a.get("normalPrice")]
    was = o.get("minPrice") or o.get("normalPrice") or (min(same) if same else (min(normals) if normals else None))
    label = clean(o.get("bannerText") or o.get("textPriceSign") or "")
    if not label:
        for a in arts:
            lab = ((a.get("productOffer") or {}).get("textPriceSign"))
            if lab:
                label = clean(lab)
                break
    sub = clean(o.get("packagingDescription") or o.get("packaging") or o.get("subText") or "")
    if label and parse_size(label) and not (discount_from_label(label) or label_price(label) or re.search(r"(?i)voor|gratis|korting", label)):
        sub, label = (f"{sub} · {label}" if sub else label), ""  # "1.5 LITER" is a size, not a deal
    d = discount_from_label(label) or pct(was, now)
    aisles = [x for i in infos[:1] for x in (i.get("department"), i.get("webgroup")) if x]
    names = " ".join([title] + [clean(i.get("headerText")) for i in infos[:3]])
    start = (o.get("disclaimerStartDate") or o.get("startDate") or "")[:10]
    end = (o.get("disclaimerEndDate") or o.get("endDate") or "")[:10]
    return {
        "id": str(o.get("offerId") or o.get("promotionId")),
        "title": title,
        "sub": sub,
        "label": label,
        "flags": [],
        "price": round(float(now), 2) if now else None,
        "was": round(float(was), 2) if was and now and float(was) > float(now) else None,
        "pct": d,
        "from": start,
        "to": end,
        "img": _img(store, o.get("imageFilename") or o.get("image")),
        "url": store["promoUrl"],
        "cat": classify(aisles, names),
        "n": len(arts) or 1,
    }


def scrape_promos(store: dict) -> list[dict]:
    html = http.get_text(store["promoUrl"])
    data = nuxt_data(html)
    out: dict[str, dict] = {}
    for o in walk(data, lambda d: "offerId" in d and ("offerPrice" in d or "actionPrice" in d or "articles" in d or "products" in d)):
        p = _offer(store, o)
        if p and p["id"] not in out:
            out[p["id"]] = p
    log.info("%s: %d offers", store["id"], len(out))
    return list(out.values())


def scrape_dirk() -> dict:
    return {"products": [], "promos": scrape_promos(DIRK)}


def scrape_deka() -> dict:
    return {"products": [], "promos": scrape_promos(DEKA)}
