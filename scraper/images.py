"""Offer photos saved next to the data (<data>/img/<shop>/), so the website shows
them without loading pictures from the shops' servers. That also makes them work
where remote images are blocked, such as the preview inside Claude.

With Pillow installed (pip install pillow) every photo becomes a small WebP
thumbnail of about 10 kB; without it the original file is stored.
Each offer keeps the shop's own URL in "imgSrc", which the site falls back to
when the local file is missing (for example in a fresh clone of the repository).

`python -m scraper --bundle` also packs the photos into a few JSON files, for
hosts that limit how many files a site may have (see bundle()).
"""
from __future__ import annotations

import base64
import hashlib
import io
import json
import logging
import os
import re

from . import http

log = logging.getLogger("images")

MAX_SIDE = 320  # px; cards show photos at about 170 css px
try:
    from PIL import Image
except ImportError:  # optional dependency
    Image = None

_MAGIC = [(b"\x89PNG", ".png"), (b"\xff\xd8", ".jpg"), (b"GIF8", ".gif")]


def _shrink(data: bytes) -> tuple[bytes, str]:
    """(file bytes, extension), or (b"", "") when the download is not an image."""
    if Image is not None:
        try:
            im = Image.open(io.BytesIO(data))
            im.thumbnail((MAX_SIDE, MAX_SIDE))
            if im.mode not in ("RGB", "RGBA"):
                alpha = "A" in im.getbands() or "transparency" in im.info
                im = im.convert("RGBA" if alpha else "RGB")
            out = io.BytesIO()
            im.save(out, "WEBP", quality=72, method=5)
            return out.getvalue(), ".webp"
        except Exception as e:  # noqa: BLE001 - not something Pillow can read
            log.debug("cannot convert image: %s", e)
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return data, ".webp"
    for magic, ext in _MAGIC:
        if data.startswith(magic):
            return data, ext
    return b"", ""


def localize(shop: str, promos: list[dict], data_dir: str, download: bool = True) -> int:
    """Point the shop's offers at local copies of their photos, downloading the
    ones we do not have yet (only when `download`). Photos no offer uses any more
    are deleted. Returns the number of photos downloaded."""
    folder = os.path.join(data_dir, "img", shop)
    if download:
        os.makedirs(folder, exist_ok=True)
    have = {os.path.splitext(f)[0]: f for f in os.listdir(folder)} if os.path.isdir(folder) else {}
    used: set[str] = set()
    new = failed = 0
    for p in promos:
        src = p.get("imgSrc") or p.get("img") or ""
        if not src.startswith(("http://", "https://")):
            continue
        stem = hashlib.sha1(src.encode()).hexdigest()[:16]
        name = have.get(stem)
        if not name and download:
            try:
                data = http.request(src, headers={"Accept": "image/webp,image/png,image/jpeg,image/*;q=0.8"}, timeout=30, retries=2)
            except Exception as e:  # noqa: BLE001
                log.debug("photo %s: %s", src, e)
                data = b""
            data, ext = _shrink(data) if data else (b"", "")
            if data:
                name = stem + ext
                with open(os.path.join(folder, name), "wb") as f:
                    f.write(data)
                have[stem] = name
                new += 1
            else:
                failed += 1
        if name:
            p["img"], p["imgSrc"] = f"img/{shop}/{name}", src
            used.add(name)
        else:
            p["img"] = src  # no local copy: the site loads the shop's own picture
            p.pop("imgSrc", None)
    for f in have.values():
        if f not in used:
            os.remove(os.path.join(folder, f))
    if new or failed:
        log.info("%s: %d photos downloaded%s", shop, new, f", {failed} failed" if failed else "")
    return new


_MIME = {".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif"}


def bundle(data_dir: str, per_file: int = 40) -> int:
    """Pack the saved offer photos into a few JSON files of data: URIs, for hosts
    that limit how many files a site may have (a Claude artifact holds at most 512).

    Writes img/pack-<category>-<n>.json ({photo path: data URI}, at most `per_file`
    photos each) and img/packs.json ({bundle: [photo paths]}). Photos are grouped
    by category in the order of promos.json, so the site fetches a bundle about
    when its section of the deals page comes into view. The photo files stay where
    they are; the site uses them for any photo no bundle lists.
    Returns the number of photos packed."""
    img_dir = os.path.join(data_dir, "img")
    if not os.path.isdir(img_dir):
        return 0
    for f in os.listdir(img_dir):  # bundles of an earlier run
        if f == "packs.json" or (f.startswith("pack-") and f.endswith(".json")):
            os.remove(os.path.join(img_dir, f))
    with open(os.path.join(data_dir, "promos.json"), encoding="utf-8") as f:
        promos = json.load(f)
    groups: dict[str, list[str]] = {}
    seen: set[str] = set()
    for p in promos:
        path = p.get("img") or ""
        if (not re.fullmatch(r"img/[a-z0-9-]+/[\w.-]+", path) or path in seen
                or os.path.splitext(path)[1] not in _MIME or not os.path.isfile(os.path.join(data_dir, path))):
            continue
        seen.add(path)
        groups.setdefault(re.sub(r"[^a-z0-9-]+", "-", (p.get("cat") or "overig").lower()), []).append(path)
    index: dict[str, list[str]] = {}
    for cat, paths in groups.items():
        parts = -(-len(paths) // per_file)
        size = -(-len(paths) // parts)  # even parts, e.g. 121 photos -> 31+30+30+30
        for i in range(parts):
            chunk = paths[i * size:(i + 1) * size]
            name = f"img/pack-{cat}-{i + 1}.json"
            data = {}
            for path in chunk:
                with open(os.path.join(data_dir, path), "rb") as f:
                    data[path] = f"data:{_MIME[os.path.splitext(path)[1]]};base64,{base64.b64encode(f.read()).decode()}"
            with open(os.path.join(data_dir, name), "w", encoding="utf-8") as f:
                json.dump(data, f, indent=0)  # one photo per line
            index[name] = chunk
    with open(os.path.join(img_dir, "packs.json"), "w", encoding="utf-8") as f:
        json.dump(index, f, indent=0)
    log.info("packed %d photos into %d bundles", len(seen), len(index))
    return len(seen)
