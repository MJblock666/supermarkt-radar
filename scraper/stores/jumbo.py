"""Jumbo - www.jumbo.com public GraphQL endpoint (the one the website itself uses)."""
from __future__ import annotations

import logging
import re

from .. import http
from ..categories import classify
from ..util import cents, clean, discount_from_label, label_price, norm_unit, pct, unit_price

log = logging.getLogger("jumbo")

STORE = {
    "id": "jumbo",
    "name": "Jumbo",
    "site": "https://www.jumbo.com",
    "promoUrl": "https://www.jumbo.com/aanbiedingen/nu",
    "source": "official",
}

BASE = "https://www.jumbo.com"
GQL = BASE + "/api/graphql"
PAGE = 100
_client_version = "master-v40.23.1-web"

PRODUCT_FIELDS = """
  id sku brand category: rootCategory subtitle: packSizeDisplay title image link inAssortment
  price { price promoPrice pricePerUnit { price unit } }
  promotions { id tags { text } end { date monthShort } durationTexts { shortTitle } }
"""

Q_SEARCH = """query SearchProducts($input: ProductSearchInput!) {
  searchProducts(input: $input) {
    start count
    categoryTiles { count catId name friendlyUrl }
    products { %s }
  }
}""" % PRODUCT_FIELDS

Q_PROMOS = """query promotionTab($id: String!) {
  promotionTab(id: $id) {
    id title
    runtimes { id title start { iso }
      sections { id title
        categories { id title promotions { ...P } }
        promotions { ...P }
      }
    }
  }
}
fragment P on Promotion {
  id title subtitle group isKiesAndMix image url offlineText
  start { iso } end { iso }
  tags { text } durationTexts { shortTitle }
}"""


def _headers() -> dict:
    return {
        "content-type": "application/json",
        "apollographql-client-name": "JUMBO_WEB-search",
        "apollographql-client-version": _client_version,
        "x-source": "JUMBO_WEB-search",
        "origin": BASE,
        "referer": BASE + "/producten/",
    }


def _detect_version() -> None:
    global _client_version
    try:
        html = http.get_text(BASE + "/")
        m = re.search(r'applicationVersion:"([^"]+)"', html)
        if m:
            _client_version = m.group(1)
    except Exception as e:  # noqa: BLE001
        log.warning("could not read client version (%s), using %s", e, _client_version)


def _gql(query: str, variables: dict, op: str) -> dict:
    d = http.post_json(GQL, {"operationName": op, "variables": variables, "query": query}, headers=_headers())
    if d.get("errors"):
        raise RuntimeError(f"jumbo graphql error: {d['errors'][:1]}")
    return d["data"]


def _search(friendly_url: str, offset: int) -> dict:
    inp = {
        "searchType": "category",
        "searchTerms": "producten",
        "friendlyUrl": friendly_url,
        "offSet": offset,
        "limit": PAGE,
        "currentUrl": "",
        "previousUrl": "",
        "bloomreachCookieId": "",
    }
    return _gql(Q_SEARCH, {"input": inp}, "SearchProducts")["searchProducts"]


def _real_tiles(tiles: list) -> list:
    out = []
    for t in tiles or []:
        fu = t.get("friendlyUrl") or ""
        if not t.get("count") or fu.startswith("/") or "?" in fu:
            continue
        out.append(t)
    return out


def _product(p: dict, path: list[str]) -> dict | None:
    pr = p.get("price") or {}
    price = cents(pr.get("price"))
    if price is None:
        return None
    promo_price = cents(pr.get("promoPrice"))
    upu = pr.get("pricePerUnit") or {}
    up, unit = cents(upu.get("price")), norm_unit(upu.get("unit"))
    if up is None or unit is None:
        up, unit = unit_price(price, p.get("subtitle") or p.get("title") or "")
    label, end = None, None
    for promo in p.get("promotions") or []:
        tags = [t.get("text") for t in promo.get("tags") or [] if t.get("text")]
        tags = [t for t in tags if not re.match(r"(?i)alleen|online|op=op|gratis bezorg", t)] or tags
        if tags:
            label = tags[0]
            end = ((promo.get("durationTexts") or {}).get("shortTitle")) or None
            break
    name = clean(p.get("title"))
    return {
        "id": p.get("sku") or p.get("id"),
        "name": name,
        "brand": clean(p.get("brand")),
        "size": clean(p.get("subtitle")),
        "price": price,
        "promoPrice": promo_price if promo_price and promo_price < price else None,
        "unitPrice": up,
        "unit": unit,
        "cat": classify(path, name),
        "path": " > ".join(path),
        "img": p.get("image") or "",
        "url": BASE + (p.get("link") or ""),
        "promo": label,
        "promoEnd": end,
        "promoIds": [x.get("id") for x in p.get("promotions") or [] if x.get("id")],
    }


def scrape_products() -> list[dict]:
    root = _search("", 0)
    total = root.get("count")
    cats = _real_tiles(root.get("categoryTiles"))
    log.info("jumbo: %s products in %d aisles", total, len(cats))
    seen: dict[str, dict] = {}

    def crawl(friendly: str, path: list[str], expected: int):
        off = 0
        while True:
            res = _search(friendly, off)
            items = res.get("products") or []
            for p in items:
                sku = p.get("sku") or p.get("id")
                if not sku or sku in seen:
                    continue
                prod = _product(p, path)
                if prod:
                    seen[sku] = prod
            off += PAGE
            if not items or off >= (res.get("count") or expected or 0):
                break

    for c in cats:
        before = len(seen)
        first = _search(c["friendlyUrl"], 0)
        subs = _real_tiles(first.get("categoryTiles"))
        subs = [s for s in subs if s.get("friendlyUrl") != c["friendlyUrl"]]
        for s in subs:
            crawl(s["friendlyUrl"], [c["name"], s["name"]], s.get("count") or 0)
        # products that are not in any sub-aisle
        if len(seen) - before < 0.97 * (c.get("count") or 0):
            crawl(c["friendlyUrl"], [c["name"]], c.get("count") or 0)
        log.info("jumbo: %-45s %5d -> %d unique so far", c["name"], c.get("count") or 0, len(seen))
    return list(seen.values())


def scrape_promos(products: list[dict]) -> list[dict]:
    data = _gql(Q_PROMOS, {"id": "actieprijs"}, "promotionTab")["promotionTab"]
    by_promo: dict[str, list[dict]] = {}
    for p in products:
        for pid in p.get("promoIds") or []:
            by_promo.setdefault(pid, []).append(p)

    out: dict[str, dict] = {}
    for rt in data.get("runtimes") or []:
        for sec in rt.get("sections") or []:
            groups = [(None, sec.get("promotions") or [])]
            groups += [(c.get("title"), c.get("promotions") or []) for c in sec.get("categories") or []]
            for aisle, promos in groups:
                for pr in promos:
                    pid = pr.get("id")
                    if not pid:
                        continue
                    if pid in out:
                        if aisle and not out[pid].get("_aisle"):
                            out[pid]["_aisle"] = aisle
                        continue
                    tags = [t.get("text") for t in pr.get("tags") or [] if t.get("text")]
                    flags = [t for t in tags if re.match(r"(?i)alleen|op=op", t)]
                    mech = [t for t in tags if t not in flags]
                    label = mech[0] if mech else (tags[0] if tags else "")
                    linked = by_promo.get(pid, [])
                    was = min((x["price"] for x in linked), default=None)
                    now = min((x["promoPrice"] for x in linked if x.get("promoPrice")), default=None)
                    lp = label_price(label)
                    if now is None and lp:
                        now = round(lp[1] / lp[0], 2)
                    d = discount_from_label(label) or pct(was, now)
                    out[pid] = {
                        "id": pid,
                        "title": clean(pr.get("title")),
                        "sub": clean(pr.get("subtitle")),
                        "label": label,
                        "flags": flags,
                        "price": now,
                        "was": was if (was and now and was > now) or d else None,
                        "pct": d,
                        "from": (pr.get("start") or {}).get("iso", "")[:10],
                        "to": (pr.get("end") or {}).get("iso", "")[:10],
                        "img": pr.get("image") or "",
                        "url": BASE + (pr.get("url") or "/aanbiedingen/nu"),
                        "n": len(linked),
                        "_aisle": aisle,
                        "_names": [x["name"] for x in linked[:6]],
                    }
    promos = []
    for p in out.values():
        aisle = p.pop("_aisle") or ""
        names = p.pop("_names")
        cat_name = " ".join([p["title"], p["sub"]] + names[:3])
        p["cat"] = classify([aisle] if aisle else None, cat_name)
        promos.append(p)
    return promos


def scrape() -> dict:
    _detect_version()
    products = scrape_products()
    promos = scrape_promos(products)
    for p in products:
        p.pop("promoIds", None)
    return {"products": products, "promos": promos}
