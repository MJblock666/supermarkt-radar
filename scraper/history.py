"""Daily price history: what every product cost on each day we read its shop,
and a price index for the whole market ("大盘"), each shop and each category.

One file per shop, site/data/history/<shop>.json, one product per line so a
day's changes make a small git diff:

    {"shop":"ah","epoch":"2026-01-01",
    "days":[227,228,...],            readings we have, as days since the epoch
    "seen":[16173,16170,...],        products in each reading
    "src":[[227,"opendata"]],        where the prices came from, from that day on
    "p":{
    "wi415202":[227,249,260,259],    day, cents, day, cents...: only the changes; 0 = no longer sold
    ...},
    "q":{...}}                       the same for promotion prices, where a shop publishes them; 0 = promotion over

and site/data/history/index.json, rebuilt after every run (see market()).

A product keeps its key when the shop renames it: hkey() drops the readable
part of ids such as AH's "wi415202/100-coconut-grove". site/app.js has the
same rules; change both together.
"""
from __future__ import annotations

import datetime as dt
import json
import logging
import math
import os
import re
import subprocess

log = logging.getLogger("history")

EPOCH = dt.date(2024, 1, 1)
TRIM = math.log(3)   # a price that triples, or drops to a third, is a new pack size or a typo: left out of the index
FULL = 0.9           # a reading with fewer products than this share of the last one may be cut short: nothing is marked gone
MIN_CAT = 15         # products a shop needs in a category to count in that category's index
STALE = 14           # days a shop's last reading still counts for the index (the open data of some shops stopped)
WEEK = 7             # window for the biggest movers
MOVERS = 12          # movers listed each way
PER_SHOP = 3         # at most this many movers from one shop

_KEY = {
    "ah": re.compile(r"^(wi\d+)"),
    "jumbo": re.compile(r"-(\d+[A-Z]+)$"),  # open data links end in the SKU that the official ids are
    "plus": re.compile(r"-(\d+)/?$"),
    "spar": re.compile(r"-(\d+)/?$"),
    "vomar": re.compile(r"/(\d+)$"),
}


def hkey(shop: str, pid) -> str:
    pid = str(pid)
    m = _KEY[shop].search(pid) if shop in _KEY else None
    return m.group(1) if m else pid


def day_of(date) -> int:
    d = dt.date.fromisoformat(date[:10]) if isinstance(date, str) else date
    return (d - EPOCH).days


def date_of(day: int) -> dt.date:
    return EPOCH + dt.timedelta(days=day)


def _path(out_dir: str, shop: str) -> str:
    return os.path.join(out_dir, "history", f"{shop}.json")


def new(shop: str) -> dict:
    return {"shop": shop, "epoch": EPOCH.isoformat(), "days": [], "seen": [], "src": [], "p": {}, "q": {}}


def load(out_dir: str, shop: str) -> dict:
    try:
        with open(_path(out_dir, shop), encoding="utf-8") as f:
            h = json.load(f)
        if h.get("epoch") == EPOCH.isoformat() and isinstance(h.get("p"), dict):
            h.setdefault("q", {})
            h.setdefault("src", [])
            if len(h.get("seen") or []) != len(h["days"]):
                h["seen"] = [sum(1 for v in h["p"].values() if v[-1])] * len(h["days"])
            return h
        log.warning("%s: history file has another layout, starting over", shop)
    except FileNotFoundError:
        pass
    except (OSError, ValueError) as e:
        log.warning("%s: history unreadable (%s), starting over", shop, e)
    return new(shop)


def save(out_dir: str, h: dict) -> int:
    path = _path(out_dir, h["shop"])
    os.makedirs(os.path.dirname(path), exist_ok=True)

    def tight(o):
        return json.dumps(o, ensure_ascii=False, separators=(",", ":"))

    lines = [f'{{"shop":{tight(h["shop"])},"epoch":{tight(h["epoch"])},', f'"days":{tight(h["days"])},',
             f'"seen":{tight(h["seen"])},', f'"src":{tight(h["src"])},']
    for name in ("p", "q"):
        rows = [f"{tight(k)}:{tight(v)}" for k, v in sorted(h[name].items())]
        body = ("\n" + ",\n".join(rows) + "\n") if rows else ""
        lines.append(f'"{name}":{{{body}}}' + ("," if name == "p" else ""))
    lines.append("}")
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    os.replace(tmp, path)
    return os.path.getsize(path)


def _latest(series: dict) -> dict:
    return {k: v[-1] for k, v in series.items() if v}


def _forget(h: dict, day: int) -> None:
    """Drop the reading of `day`: a second run on the same day replaces the first."""
    for name in ("p", "q"):
        s = h[name]
        for k in list(s):
            v = s[k]
            if len(v) >= 2 and v[-2] == day:
                del v[-2:]
                if not v:
                    del s[k]
    if h["days"] and h["days"][-1] == day:
        h["days"].pop()
        h["seen"].pop()
    if h["src"] and h["src"][-1][0] == day:
        h["src"].pop()


def observe(h: dict, day: int, src: str, prices: dict, promos: dict | None = None) -> bool:
    """Add one day's reading (cents per product key). False if it adds nothing."""
    days = h["days"]
    if days and day < days[-1]:
        return False
    if days and day == days[-1]:
        _forget(h, day)
    last = _latest(h["p"])
    present = {k: c for k, c in last.items() if c}
    last_src = h["src"][-1][1] if h["src"] else None
    if src == "opendata" and last_src == "opendata" and days and len(prices) == h["seen"][-1] \
            and all(last.get(k) == c for k, c in prices.items()):
        return False  # the open data set has not been refreshed since our last reading
    # a reading much smaller than the last one may have been cut short: then nothing is marked gone
    # (a second reading of that size is believed)
    complete = not days or len(prices) >= FULL * h["seen"][-1]
    for k, c in prices.items():
        if last.get(k) != c:
            h["p"].setdefault(k, []).extend((day, c))
    if complete:
        for k in present.keys() - prices.keys():
            h["p"][k].extend((day, 0))
    promos = promos or {}
    lastq = _latest(h["q"])
    for k, c in promos.items():
        if lastq.get(k) != c:
            h["q"].setdefault(k, []).extend((day, c))
    if complete:
        for k in [k for k, c in lastq.items() if c and k not in promos]:
            h["q"][k].extend((day, 0))
    days.append(day)
    h["seen"].append(len(prices))
    if last_src != src:
        h["src"].append([day, src])
    return True


def readings(shop: str, products: list[dict]) -> tuple[dict, dict]:
    prices, promos = {}, {}
    for p in products:
        price = p.get("price")
        if not price or price <= 0:
            continue
        k = hkey(shop, p["id"])
        if k in prices:
            continue
        prices[k] = round(price * 100)
        pp = p.get("promoPrice")
        if pp and 0 < pp < price:
            promos[k] = round(pp * 100)
    return prices, promos


def update(out_dir: str, shop: str, products: list[dict], src: str, today: str) -> bool:
    prices, promos = readings(shop, products)
    if not prices:
        return False
    h = load(out_dir, shop)
    if not observe(h, day_of(today), src, prices, promos):
        log.info("%-10s prices unchanged since %s (source not refreshed): no new reading", shop, date_of(h["days"][-1]))
        return False
    size = save(out_dir, h)
    log.info("%-10s price history: %d readings, %d products, %d kB", shop, len(h["days"]), len(h["p"]), size // 1000)
    return True


def unpack(d: dict) -> list[dict]:
    """Rows of a products/<shop>.json file back into dicts."""
    F = d.get("fields") or []
    out = []
    for r in d.get("rows") or []:
        p = {f: (r[i] if i < len(r) else None) for i, f in enumerate(F)}
        for f, base in (("url", d.get("urlBase") or ""), ("img", d.get("imgBase") or "")):
            if p.get(f) and not re.match(r"https?://", p[f]):
                p[f] = base + p[f]
        out.append(p)
    return out


def backfill(out_dir: str, repo: str, aliases: dict[str, str], current: dict[str, tuple[str, str, list[dict]]]) -> int:
    """Rebuild every history from a clone of the Checkjebon repository (one version of the
    open data a day), then add the product lists we have now (`current`: shop -> (date, source, products))."""
    git = ["git", "-C", repo]
    lines = subprocess.run(git + ["log", "--reverse", "--format=%H %cI", "--", "data/supermarkets.json"],
                           capture_output=True, text=True, check=True).stdout.split()
    from .stores import opendata
    hs = {sid: new(sid) for sid in set(aliases) | set(current)}
    versions = list(zip(lines[0::2], lines[1::2]))
    for n, (sha, when) in enumerate(versions, 1):
        raw = subprocess.run(git + ["show", f"{sha}:data/supermarkets.json"], capture_output=True, check=True).stdout
        data = json.loads(raw)
        for sid, alias in aliases.items():
            prices, _ = readings(sid, opendata.products(sid, alias=alias, data=data, light=True))
            if prices:
                observe(hs[sid], day_of(when), "opendata", prices)
        log.info("open data of %s (%d/%d)", when[:10], n, len(versions))
    for sid, (date, src, products) in current.items():
        prices, promos = readings(sid, products)
        if prices:
            observe(hs[sid], day_of(date), src, prices, promos)
    for h in hs.values():
        if h["days"]:
            size = save(out_dir, h)
            log.info("%-10s %3d readings since %s, %6d products, %5d kB", h["shop"], len(h["days"]), date_of(h["days"][0]), len(h["p"]), size // 1000)
    return len(versions)


# ---------------------------------------------------------------- market index

def _price_at(v: list, day: int) -> int:
    c = 0
    for j in range(0, len(v), 2):
        if v[j] > day:
            break
        c = v[j + 1]
    return c


def _shop(h: dict, cat_of: dict) -> dict:
    """Chained Jevons index of one shop: on each reading, the mean log change of the prices of
    the products it sold at both this and the previous reading (also per category)."""
    days = h["days"]
    at = {d: i for i, d in enumerate(days)}
    n = len(days)
    switch = {d for d, _ in h["src"][1:]}  # a change of source is not a change of price
    acc = {}

    def bucket(key):
        if key not in acc:
            acc[key] = {"pres": [0] * (n + 1), "new": [0] * n, "out": [0] * n, "log": [0.0] * n}
        return acc[key]

    up, down = [0] * n, [0] * n
    for k, v in h["p"].items():
        bs = [bucket(None)] + ([bucket(cat_of[k])] if k in cat_of else [])
        prev = 0
        for j in range(0, len(v), 2):
            i, c = at[v[j]], v[j + 1]
            for b in bs:
                if c and not prev:
                    b["pres"][i] += 1
                    b["new"][i] += 1
                elif prev and not c:
                    b["pres"][i] -= 1
                elif c != prev:
                    r = math.log(c / prev)
                    if v[j] in switch or abs(r) > TRIM:
                        b["out"][i] += 1
                    else:
                        b["log"][i] += r
            if c and prev and c != prev and v[j] not in switch and abs(math.log(c / prev)) <= TRIM:
                if c > prev:
                    up[i] += 1
                else:
                    down[i] += 1
            prev = c
    levels = {}
    for key, b in acc.items():
        lv, present, L = [], 0, 0.0
        for i in range(n):
            present += b["pres"][i]
            both = present - b["new"][i] - b["out"][i]
            if i and days[i] not in switch and both > 0:
                L += b["log"][i] / both
            lv.append(L)
        levels[key] = (lv, present)
    return {"levels": levels, "up": up, "down": down}


def _daily(days: list, lv: list, d0: int, d1: int) -> list:
    """A per-reading series as one value per calendar day: the last reading's, None before the
    first reading and from STALE days after the last one (a source that stopped is not a flat price)."""
    out, i, cur = [], 0, None
    for d in range(d0, d1 + 1):
        while i < len(days) and days[i] <= d:
            cur = lv[i]
            i += 1
        out.append(cur if i < len(days) or d - days[-1] <= STALE else None)
    return out


def _chain(series: list) -> list:
    """Equal-weight market of several log-level series: the mean daily change of those that exist on both days."""
    n = len(series[0]) if series else 0
    out, L = [], 0.0
    for t in range(n):
        if t:
            ch = [s[t] - s[t - 1] for s in series if s[t] is not None and s[t - 1] is not None]
            if ch:
                L += sum(ch) / len(ch)
        out.append(L)
    return out


def _pts(lv: list) -> list:
    return [None if x is None else round(100 * math.exp(x), 2) for x in lv]


def market(out_dir: str, today: str, shops: list[str]) -> dict | None:
    """index.json: the market, each shop and each category as an index (first day = 100),
    how many prices rose and fell each day, and the biggest movers of the last week."""
    hs, prods = {}, {}
    for sid in shops:
        h = load(out_dir, sid)
        if h["days"]:
            hs[sid] = h
        try:
            with open(os.path.join(out_dir, "products", f"{sid}.json"), encoding="utf-8") as f:
                prods[sid] = {hkey(sid, p["id"]): p for p in unpack(json.load(f)) if p.get("id")}
        except (OSError, ValueError):
            prods[sid] = {}
    if not hs:
        return None
    d0 = min(h["days"][0] for h in hs.values())
    d1 = max(day_of(today), max(h["days"][-1] for h in hs.values()))
    span = d1 - d0 + 1
    shop_lv, cat_lv, up, down, info = {}, {}, [0] * span, [0] * span, {}
    for sid, h in hs.items():
        cat_of = {k: p.get("cat") or "overig" for k, p in prods[sid].items()}
        r = _shop(h, cat_of)
        lv, present = r["levels"][None]
        shop_lv[sid] = _daily(h["days"], lv, d0, d1)
        for key, (clv, cn) in r["levels"].items():
            if key is not None and cn >= MIN_CAT:
                cat_lv.setdefault(key, []).append(_daily(h["days"], clv, d0, d1))
        for i, d in enumerate(h["days"]):
            up[d - d0] += r["up"][i]
            down[d - d0] += r["down"][i]
        info[sid] = {"n": present, "first": h["days"][0], "last": h["days"][-1], "src": h["src"]}
    allv = _chain(list(shop_lv.values()))

    # movers: price now against a week ago, in shops whose source did not change in between
    since = d1 - WEEK
    cands = []
    for sid, h in hs.items():
        if any(d > since for d, _ in h["src"][1:]):
            continue
        for k, v in h["p"].items():
            if v[-2] <= since or k not in prods[sid]:
                continue
            a, b = _price_at(v, since), v[-1]
            if a and b and a != b and abs(math.log(b / a)) <= TRIM:
                p = prods[sid][k]
                cands.append({"s": sid, "k": k, "n": p.get("name") or "", "z": p.get("size") or "", "c": p.get("cat") or "overig",
                              "u": p.get("url") or "", "a": a, "b": b, "d": v[-2]})

    def pick(rows):
        out, per = [], {}
        for m in rows:
            if per.get(m["s"], 0) < PER_SHOP:
                out.append(m)
                per[m["s"]] = per.get(m["s"], 0) + 1
            if len(out) == MOVERS:
                break
        return out

    rise = pick(sorted((m for m in cands if m["b"] > m["a"]), key=lambda m: (-m["b"] / m["a"], m["n"])))
    fall = pick(sorted((m for m in cands if m["b"] < m["a"]), key=lambda m: (m["b"] / m["a"], m["n"])))
    out = {
        "epoch": EPOCH.isoformat(), "start": d0, "end": d1,
        "all": _pts(allv),
        "shops": {sid: {**info[sid], "v": _pts(lv)} for sid, lv in shop_lv.items()},
        "cats": {c: {"v": _pts(_chain(s)), "shops": len(s)} for c, s in sorted(cat_lv.items())},
        "up": up, "down": down,
        "movers": {"up": rise, "down": fall, "since": since},
        "changes": sum((len(v) // 2) - 1 for h in hs.values() for v in h["p"].values()),
    }
    path = os.path.join(out_dir, "history", "index.json")
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)
    log.info("market index %s..%s: %.2f, %d products, %d movers", date_of(d0), date_of(d1), out["all"][-1],
             sum(i["n"] for i in info.values()), len(rise) + len(fall))
    return out
