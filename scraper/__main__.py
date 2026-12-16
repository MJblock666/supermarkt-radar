"""Run all scrapers and write the website's data files.

    python -m scraper                      # all shops -> site/data
    python -m scraper --only jumbo,aldi    # some shops (others keep their last data)
    python -m scraper --home               # also read AH Bonus + Hoogvliet offers live
    python -m scraper --out other/dir
    python -m scraper --no-photos          # skip saving offer photos (data/img/)
    python -m scraper --bundle             # only pack the saved photos into a few
                                           # files, for hosts with a file limit
    python -m scraper --backfill ../checkjebon   # rebuild the price history from a clone
                                           # of github.com/supermarkt/checkjebon
    python -m scraper --index              # only rebuild the market index from the history

AH and Hoogvliet block data-centre addresses, so their live offers are only
read with --home, i.e. when you run this on your own computer at home.
Without it they get shelf prices from open data and keep last run's offers.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import logging
import os
import sys
import time
import traceback

from .categories import NameModel, category_table, classify_name
from .stores import aldi, detailresults, jumbo, opendata
from .stores import ah, hoogvliet
from . import history, images

log = logging.getLogger("scraper")

# Order = default priority on the website (Jumbo first, then the shops near home).
SHOPS = [
    {"id": "jumbo", "name": "Jumbo", "run": jumbo.scrape, "meta": jumbo.STORE},
    {"id": "ah", "name": "Albert Heijn", "run": ah.scrape, "meta": ah.STORE, "fallback": "ah", "home": True},
    {"id": "aldi", "name": "ALDI", "run": aldi.scrape, "meta": aldi.STORE},
    {"id": "hoogvliet", "name": "Hoogvliet", "run": hoogvliet.scrape, "meta": hoogvliet.STORE, "fallback": "hoogvliet", "home": True,
     "weekEnd": 1},  # offers carry no dates; Hoogvliet's offer week runs Wednesday to Tuesday
    {"id": "dirk", "name": "Dirk", "run": detailresults.scrape_dirk, "meta": detailresults.DIRK, "fallback": "dirk"},
    {"id": "dekamarkt", "name": "DekaMarkt", "run": detailresults.scrape_deka, "meta": detailresults.DEKA, "fallback": "dekamarkt"},
    {"id": "plus", "name": "PLUS", "meta": {"site": "https://www.plus.nl", "promoUrl": "https://www.plus.nl/aanbiedingen"}, "fallback": "plus"},
    {"id": "spar", "name": "SPAR", "meta": {"site": "https://www.spar.nl", "promoUrl": "https://www.spar.nl/aanbiedingen/"}, "fallback": "spar"},
    {"id": "vomar", "name": "Vomar", "meta": {"site": "https://www.vomar.nl", "promoUrl": "https://www.vomar.nl/aanbiedingen"}, "fallback": "vomar"},
    {"id": "poiesz", "name": "Poiesz", "meta": {"site": "https://www.poiesz-supermarkten.nl", "promoUrl": "https://www.poiesz-supermarkten.nl/aanbiedingen"}, "fallback": "poiesz"},
]

PRODUCT_FIELDS = ["id", "name", "brand", "size", "price", "promoPrice", "unitPrice", "unit", "cat", "img", "url", "promo", "promoEnd"]
PROMO_FIELDS = ["id", "title", "sub", "label", "flags", "price", "was", "pct", "from", "to", "est", "seen", "cat", "nc", "img", "imgSrc", "url", "n"]
UNDATED_DAYS = 6  # offers without an end date are dropped this many days after we last saw them


def _valid(p: dict, today: str) -> bool:
    if p.get("to"):
        return p["to"] >= today
    seen = p.get("seen")
    if not seen:
        return False
    d = dt.date.fromisoformat(seen) + dt.timedelta(days=UNDATED_DAYS)
    return d.isoformat() >= today


def _week_end(seen: str, weekday: int) -> str:
    """The first day on or after `seen` that is `weekday` (Monday = 0): the estimated last day of an undated offer."""
    d = dt.date.fromisoformat(seen)
    return (d + dt.timedelta(days=(weekday - d.weekday()) % 7)).isoformat()


def _with_end(p: dict, shop: dict) -> dict:
    if not p.get("to") and p.get("seen") and shop.get("weekEnd") is not None:
        return {**p, "to": _week_end(p["seen"], shop["weekEnd"]), "est": 1}
    return p


def _today() -> str:
    return dt.datetime.now(dt.timezone(dt.timedelta(hours=1))).date().isoformat()


def _read(path: str, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:  # noqa: BLE001
        return default


def _write(path: str, obj) -> int:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)
    return os.path.getsize(path)


def _common_prefix(values: list[str]) -> str:
    vals = [v for v in values if v]
    if len(vals) < 20:
        return ""
    pre = os.path.commonprefix(vals)
    # cut back to the last '/', so prefixes stay readable
    return pre[: pre.rfind("/") + 1] if "/" in pre else ""


def pack_products(shop_id: str, products: list[dict]) -> dict:
    img_base = _common_prefix([p.get("img") or "" for p in products])
    url_base = _common_prefix([p.get("url") or "" for p in products])
    rows = []
    for p in products:
        row = []
        for f in PRODUCT_FIELDS:
            v = p.get(f)
            if f == "img" and v and img_base and v.startswith(img_base):
                v = v[len(img_base):]
            if f == "url" and v and url_base and v.startswith(url_base):
                v = v[len(url_base):]
            row.append(v if v not in ("", []) else None)
        while row and row[-1] is None:
            row.pop()
        rows.append(row)
    return {"store": shop_id, "fields": PRODUCT_FIELDS, "imgBase": img_base, "urlBase": url_base, "rows": rows}


def _training_pairs(out_dir: str, fresh: dict[str, list[dict]]) -> list[tuple[str, str]]:
    """(name, category) pairs from shops whose categories come from real aisles."""
    pairs = []
    for sid in ("jumbo", "aldi"):
        prods = fresh.get(sid)
        if prods:
            pairs += [(p["name"], p["cat"]) for p in prods if p.get("path")]
            continue
        d = _read(os.path.join(out_dir, "products", f"{sid}.json"), None)
        if d:
            ix = {f: i for i, f in enumerate(d["fields"])}
            pairs += [(r[ix["name"]], r[ix["cat"]]) for r in d["rows"] if len(r) > ix["cat"] and r[ix["cat"]]]
    return pairs


def run(only: set[str] | None, out_dir: str, home: bool = False, photos: bool = True) -> int:
    meta_path = os.path.join(out_dir, "meta.json")
    promos_path = os.path.join(out_dir, "promos.json")
    old_meta = {s["id"]: s for s in _read(meta_path, {}).get("stores", [])}
    old_promos = _read(promos_path, [])
    today = _today()
    stores_meta = []
    all_promos: list[dict] = []
    fresh_products: dict[str, list[dict]] = {}
    sources: dict[str, str] = {}
    failures = 0

    for shop in SHOPS:
        sid = shop["id"]
        prev = old_meta.get(sid, {})
        info = {
            "id": sid,
            "name": shop["name"],
            "site": shop["meta"].get("site"),
            "promoUrl": shop["meta"].get("promoUrl"),
        }
        if only and sid not in only:
            # keep what we had
            if prev:
                stores_meta.append(prev)
            all_promos.extend(p for p in old_promos if p.get("s") == sid and _valid(p, today))
            continue

        t0 = time.time()
        result, err = {"products": [], "promos": []}, None
        live = bool(shop.get("run")) and (home or not shop.get("home"))
        if shop.get("home") and not home:
            log.info("%s: live offers only with --home (site blocks cloud servers)", sid)
        if live:
            try:
                result = shop["run"]()
            except Exception as e:  # noqa: BLE001
                err = f"{type(e).__name__}: {e}"
                log.error("%s failed: %s", sid, err)
                log.debug(traceback.format_exc())
        products = result.get("products") or []
        promos = result.get("promos") or []
        product_source = shop["meta"].get("source", "official") if products else None
        promo_source = shop["meta"].get("source", "official") if promos else None

        if not products and shop.get("fallback"):
            products = opendata.products(sid, alias=shop["fallback"])
            product_source = "opendata" if products else None

        kept = []
        if not promos and (err or not live):
            # keep last run's still-valid promotions instead of showing nothing
            kept = [q for q in (_with_end(p, shop) for p in old_promos if p.get("s") == sid) if _valid(q, today)]
            if kept:
                promo_source = prev.get("promoSource") or "official"
                info["promosFrom"] = prev.get("promosFrom") or prev.get("updated")

        if not products and not promos and not kept and prev:
            stores_meta.append({**prev, "status": "stale", "error": err})
            failures += 1
            continue

        fresh = []
        for p in promos:
            p["s"] = sid
            if not p.get("to"):
                p["seen"] = today  # no end date published: remember when we saw it
                p.update(_with_end(p, shop))
            if _valid(p, today):
                fresh.append({k: p.get(k) for k in ["s"] + PROMO_FIELDS if p.get(k) not in (None, "", [])})
        if photos:
            # offer photos are saved next to the data; only shops we just read live are
            # downloaded from (AH and Hoogvliet photos therefore come from the --home run)
            images.localize(sid, fresh + kept, out_dir, download=bool(live and promos))
        all_promos.extend(fresh + kept)
        if products:
            fresh_products[sid] = products
            sources[sid] = product_source

        info.update({
            "products": len(products) or prev.get("products", 0),
            "promos": len(fresh) + len(kept),
            "productSource": product_source or prev.get("productSource"),
            "promoSource": promo_source,
            "updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="minutes"),
            "status": "ok" if not err else "partial",
        })
        if err:
            info["error"] = err[:300]
            failures += 1
        stores_meta.append(info)
        log.info("%-10s %6d products (%s)  %4d promos (%s)  %.0fs", sid, len(products), product_source, info["promos"], promo_source, time.time() - t0)

    # products and offers we only know by name get a category from a model
    # trained on the shops that publish real aisles
    model = NameModel().fit(_training_pairs(out_dir, fresh_products))
    for sid, products in fresh_products.items():
        for p in products:
            if not p.get("path"):
                p["cat"] = classify_name(f"{p['name']} {p.get('brand') or ''}", model)
        _write(os.path.join(out_dir, "products", f"{sid}.json"), pack_products(sid, products))
        history.update(out_dir, sid, products, sources[sid], today)
    for p in all_promos:
        if p.get("nc"):
            p["cat"] = classify_name(f"{p.get('title', '')} {p.get('sub', '')}", model)

    order = {s["id"]: i for i, s in enumerate(SHOPS)}
    all_promos.sort(key=lambda p: (order.get(p["s"], 99), -(p.get("pct") or 0)))
    _write(promos_path, all_promos)
    _stamp(stores_meta, history.market(out_dir, today, [s["id"] for s in SHOPS]))
    _write(meta_path, {
        "generated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="minutes"),
        "stores": stores_meta,
        "categories": category_table(),
        "sources": {"opendata": opendata.SOURCE},
        "historyEpoch": history.EPOCH.isoformat(),
    })
    log.info("wrote %d promotions, %d shops -> %s", len(all_promos), len(stores_meta), out_dir)
    return failures


def _stamp(stores_meta: list[dict], idx: dict | None) -> None:
    """Each shop's price date: the last day its price list changed (long ago for open data that stopped)."""
    for s in stores_meta:
        h = (idx or {}).get("shops", {}).get(s["id"])
        if h:
            s["pricesAsOf"] = history.date_of(h["last"]).isoformat()


def reindex(out_dir: str) -> dict | None:
    """Rebuild the market index and put the price dates into meta.json."""
    idx = history.market(out_dir, _today(), [s["id"] for s in SHOPS])
    meta_path = os.path.join(out_dir, "meta.json")
    meta = _read(meta_path, None)
    if meta:
        _stamp(meta.get("stores", []), idx)
        meta["historyEpoch"] = history.EPOCH.isoformat()
        _write(meta_path, meta)
    return idx


def backfill(repo: str, out_dir: str) -> int:
    """Price history from every daily version of the open data set, then today's product lists."""
    aliases = {s["id"]: s["fallback"] for s in SHOPS if s.get("fallback")}
    aliases["jumbo"] = "jumbo"  # the open data has Jumbo too, until our own Jumbo readings start
    current = {}
    for s in _read(os.path.join(out_dir, "meta.json"), {}).get("stores", []):
        d = _read(os.path.join(out_dir, "products", f"{s['id']}.json"), None)
        if d and s.get("updated") and s.get("productSource"):
            when = dt.datetime.fromisoformat(s["updated"]).astimezone(dt.timezone(dt.timedelta(hours=1))).date().isoformat()
            current[s["id"]] = (when, s["productSource"], history.unpack(d))
    n = history.backfill(out_dir, repo, aliases, current)
    reindex(out_dir)
    return n


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="python -m scraper", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", help="comma separated shop ids, e.g. jumbo,aldi")
    ap.add_argument("--out", default=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "site", "data"))
    ap.add_argument("--home", action="store_true", help="also scrape AH and Hoogvliet live (run at home, not on a server)")
    ap.add_argument("--no-photos", action="store_true", help="do not download offer photos (img/ next to the data)")
    ap.add_argument("--bundle", action="store_true", help="scrape nothing: pack the saved offer photos into a few JSON files "
                    "(img/pack-*.json), for hosts that limit the number of files, such as a Claude artifact")
    ap.add_argument("--backfill", metavar="CHECKJEBON_CLONE", help="scrape nothing: rebuild the price history (data/history) "
                    "from a git clone of github.com/supermarkt/checkjebon, one reading per daily version of its data")
    ap.add_argument("--index", action="store_true", help="scrape nothing: only rebuild the market index (data/history/index.json)")
    ap.add_argument("-v", "--verbose", action="store_true")
    a = ap.parse_args(argv)
    logging.basicConfig(level=logging.DEBUG if a.verbose else logging.INFO, format="%(asctime)s %(name)-9s %(message)s", datefmt="%H:%M:%S")
    if a.bundle:
        return 0 if images.bundle(a.out) else 1
    if a.backfill:
        return 0 if backfill(a.backfill, a.out) else 1
    if a.index:
        return 0 if reindex(a.out) else 1
    only = set(a.only.split(",")) if a.only else None
    failures = run(only, a.out, home=a.home, photos=not a.no_photos)
    return 0 if failures < len(SHOPS) else 1


if __name__ == "__main__":
    sys.exit(main())
