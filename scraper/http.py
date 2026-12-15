"""Small, polite HTTP client built on the standard library only.

- one shared opener (honours HTTPS_PROXY / system CA store)
- per-host minimum interval between requests (be nice to the shops)
- retries with exponential backoff on network errors, 429 and 5xx
- transparent gzip / deflate decoding
"""
from __future__ import annotations

import gzip
import json
import logging
import random
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib

log = logging.getLogger("http")

BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)

_host_lock = threading.Lock()
_host_next: dict[str, float] = {}

# seconds between two requests to the same host
MIN_INTERVAL = 0.35


class HttpError(Exception):
    def __init__(self, status: int, url: str, body: bytes = b""):
        super().__init__(f"HTTP {status} for {url}")
        self.status = status
        self.url = url
        self.body = body


class Blocked(Exception):
    """The site answered with a bot wall / access-denied page."""


def _throttle(url: str) -> None:
    host = urllib.parse.urlsplit(url).hostname or ""
    while True:
        with _host_lock:
            now = time.monotonic()
            nxt = _host_next.get(host, 0.0)
            if now >= nxt:
                _host_next[host] = now + MIN_INTERVAL
                return
            wait = nxt - now
        time.sleep(wait)


def _decode(body: bytes, encoding: str | None) -> bytes:
    enc = (encoding or "").lower()
    if enc == "gzip" or body[:2] == b"\x1f\x8b":
        return gzip.decompress(body)
    if enc == "deflate":
        try:
            return zlib.decompress(body)
        except zlib.error:
            return zlib.decompress(body, -zlib.MAX_WBITS)
    return body


def request(
    url: str,
    *,
    method: str = "GET",
    data: bytes | str | dict | None = None,
    headers: dict | None = None,
    timeout: float = 40,
    retries: int = 3,
) -> bytes:
    hdrs = {
        "User-Agent": BROWSER_UA,
        "Accept": "*/*",
        "Accept-Language": "nl-NL,nl;q=0.9,en;q=0.8",
        "Accept-Encoding": "gzip, deflate",
    }
    if headers:
        hdrs.update(headers)
    if isinstance(data, dict):
        data = json.dumps(data).encode()
        hdrs.setdefault("Content-Type", "application/json")
    elif isinstance(data, str):
        data = data.encode()

    attempt = 0
    while True:
        attempt += 1
        _throttle(url)
        req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                body = _decode(resp.read(), resp.headers.get("Content-Encoding"))
                return body
        except urllib.error.HTTPError as e:
            try:
                body = _decode(e.read(), e.headers.get("Content-Encoding"))
            except Exception:  # noqa: BLE001
                body = b""
            if e.code in (429, 500, 502, 503, 504) and attempt <= retries:
                delay = (2 ** attempt) + random.random()
                log.warning("HTTP %s on %s, retry in %.1fs", e.code, url, delay)
                time.sleep(delay)
                continue
            raise HttpError(e.code, url, body) from None
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            if attempt <= retries:
                delay = (2 ** attempt) + random.random()
                log.warning("network error on %s (%s), retry in %.1fs", url, e, delay)
                time.sleep(delay)
                continue
            raise


def get_text(url: str, **kw) -> str:
    body = request(url, **kw).decode("utf-8", errors="replace")
    low = body[:4000].lower()
    if "<title>client challenge</title>" in low or "toegang geblokkeerd" in low or "access denied" in low[:600]:
        raise Blocked(url)
    return body


def get_json(url: str, **kw):
    return json.loads(request(url, **kw).decode("utf-8"))


def post_json(url: str, payload, **kw):
    return json.loads(request(url, method="POST", data=payload, **kw).decode("utf-8"))
