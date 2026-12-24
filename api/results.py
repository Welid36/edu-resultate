"""Public summaries and paginated searches over verified snapshots."""
import time
from threading import Lock
import hashlib
import json
import os
import re
import unicodedata
from bisect import bisect_right
from collections import defaultdict
from functools import lru_cache
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from urllib.request import urlopen

SOURCES = {
    "regular": ("results.json", "29696ef4ad2b7f393a60d4b6e3cc46f99bd7d7185f21325f32a15a3a94d17d57"),
    "session": ("output.json", "d66affcb75d09486c4e2d23291f3d8f1295bc749f934a729fda08694123ec4e3"),
}
AXES = ("wilaya", "serie", "etab")
FIELDS = (*AXES, "centre", "nomAr", "nomFr", "numbac", "moy", "decision")
RANKS = {"Nat": None, "Wil": "wilaya", "Cen": "centre", "Eta": "etab"}


def normalize(value):
    value = unicodedata.normalize("NFD", value or "").lower()
    value = re.sub(r"[\u0300-\u036f\u064b-\u065fـ]", "", value)
    return " ".join(value.replace("ة", "ه").replace("ى", "ي").split())


def number(value):
    if not re.fullmatch(r"\d{1,5}", str(value)):
        raise ValueError("invalid candidate number")
    return f"{int(value):05}"


class Results:
    def __init__(self, data):
        self.dicts = {k: data["dicts"][k] for k in (*AXES, "centre", "decision")}
        self.c = {k: i for i, k in enumerate(data["cols"])}
        self.rows = data["rows"]
        self.by_number = {}
        self.groups = defaultdict(list)
        counts = defaultdict(lambda: [0, 0])
        passed = self.dicts["decision"].index("Admis")
        leaders = defaultdict(list)
        total_passed = 0
        c = self.c
        for row in self.rows:
            key = number(row[c["numbac"]])
            if key in self.by_number:
                raise ValueError("duplicate number")
            self.by_number[key] = row
            group = counts[tuple(row[c[k]] for k in AXES)]
            group[0] += 1
            if row[c["decision"]] == passed:
                group[1] += 1
                total_passed += 1
                leaders[row[c["serie"]]].append(row)
                for axis in RANKS.values():
                    self.groups[self.group(row, axis)].append(row[c["moy"]])
        for scores in self.groups.values():
            scores.sort()
        best = [r for group in leaders.values()
                for r in sorted(group, key=lambda x: -x[c["moy"]])[:3]]
        self.top = {"dicts": self.dicts, "cols": FIELDS,
                    "rows": [[r[c[k]] if k != "numbac" else None for k in FIELDS] for r in best]}
        self.summary = {
            "dicts": self.dicts, "cols": FIELDS,
            "rows": [[*k, *v] for k, v in counts.items()],
            "total": len(self.rows), "passed": total_passed,
            "best": max((r[c["moy"]] for r in best), default=None)
        }

    def group(self, row, axis):
        return row[self.c["serie"]], axis, row[self.c[axis]] if axis else None

    def detail(self, row):
        values = [row[self.c[k]] for k in FIELDS]
        for axis in RANKS.values():
            scores = self.groups.get(self.group(row, axis))
            if scores and self.dicts["decision"][row[self.c["decision"]]] == "Admis":
                rank = len(scores) - bisect_right(scores, row[self.c["moy"]]) + 1
                values.append({"rank": rank, "total": len(scores)})
            else:
                values.append(None)
        return values

    def search(self, q="", mode="numbac", filters=None, page=0):
        if not isinstance(q, str) or len(q) > 100 or type(page) != int or not 0 <= page <= 9999:
            raise ValueError
        if mode not in ("name", "numbac") or not isinstance(filters, dict):
            raise ValueError
        if any(k not in AXES or type(v) != int or not 0 <= v < len(self.dicts[k])
               for k, v in filters.items()):
            raise ValueError
        q = normalize(q)
        if not q and not filters:
            raise ValueError
        pool = self.rows
        if q and mode == "numbac":
            match = self.by_number.get(number(q))
            pool = [match] if match else []
            q = ""
        checks = [(self.c[k], v) for k, v in filters.items()]
        hits = [r for r in pool if all(r[i] == v for i, v in checks)
                and (not q or q in normalize(r[self.c["nomAr"]]) or q in normalize(r[self.c["nomFr"]]))]
        start = 15 * page
        # A list only needs identity and filter labels. Fetch marks on selection.
        rows = [self.detail(r) if len(hits) == 1 else
                [r[self.c[k]] if k in (*AXES, "nomAr", "nomFr", "numbac") else None for k in FIELDS]
                for r in hits[start:start+15]]
        return {"total": len(hits), "rows": rows}


@lru_cache(maxsize=2)
def database(cycle):
    filename, digest = SOURCES[cycle]
    url = os.getenv("BAC_" + cycle.upper() + "_URL")
    # Temporary migration source. Never fall back after a private source fails.
    if not url and os.getenv("VERCEL") == "1":
        if os.getenv("BAC_REGULAR_URL") or os.getenv("BAC_SESSION_URL"):
            raise RuntimeError("both private sources must be configured")
        revision = "306b7b22f0a7426dc66d3d43dae05c58696aeaec"
        url = f"https://raw.githubusercontent.com/Welid36/edu-resultate/{revision}/data/{filename}"
    if url:
        if urlsplit(url).scheme != "https":
            raise RuntimeError("HTTPS required")
        with urlopen(url, timeout=12) as response:
            raw = response.read(12_000_000)
    else:
        raw = (Path(__file__).resolve().parents[1] / "private" / filename).read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise RuntimeError("unexpected snapshot")
    return Results(json.loads(raw))


_requests = {}
_lock = Lock()


def allowed(client):
    # Per-instance safeguard only. Use an edge rule for a global limit.
    minute = int(time.monotonic() // 60)
    with _lock:
        if _requests.get(None) != minute:
            _requests.clear()
            _requests[None] = minute
        _requests[client] = _requests.get(client, 0) + 1
        return _requests[client] <= 30


class handler(BaseHTTPRequestHandler):
    def reply(self, code, payload, public=False):
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "public, max-age=300" if public else "private, no-store")
        self.send_header("X-Robots-Tag", "noindex")
        self.end_headers()
        self.wfile.write(body)

    def handle_request(self, search):
        args = parse_qs(urlsplit(self.path).query)
        cycle = args.get("cycle", ["regular"])[0]
        if cycle not in SOURCES:
            return self.reply(400, {})
        try:
            db = database(cycle)
        except Exception:
            return self.reply(503, {})
        if not search:
            return self.reply(200, db.top if args.get("view") == ["top"] else db.summary, True)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 2048 or self.headers.get_content_type() != "application/json":
                raise ValueError
            result = db.search(**json.loads(self.rfile.read(size)))
        except (TypeError, ValueError):
            return self.reply(400, {})
        self.reply(200, result)

    def do_GET(self):
        self.handle_request(False)

    def do_POST(self):
        client = self.client_address[0]
        if os.getenv("VERCEL") == "1":
            client = self.headers.get("x-vercel-forwarded-for", client).split(",")[0]
        if not allowed(client):
            return self.reply(429, {})
        self.handle_request(True)
