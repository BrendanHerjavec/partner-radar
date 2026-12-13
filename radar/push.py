#!/usr/bin/env python3
"""Update radar/run.json so the Partner Radar page animates while a run works.

Usage (Claude runs these, you don't need to):
  python radar/push.py init tallgrassops.com      start a fresh run
  python radar/push.py <<'JSON'                    apply a patch
  {"stage": {"id": "candidates", "status": "running", "detail": "Searching payments"}}
  JSON
  python radar/push.py logos                       fill in missing logos (see fill_logos)
  python radar/push.py finish                      mark done and save a copy in radar/runs/

Patch keys:
  stage          {id, status, detail} or a list of them
  log            {tool, note, credits?} or a list. Stamped with the running stage.
                 credits like {"data": 10} or {"workflow_calls": 1}; no credits counts as a free call.
  append         {"candidates": [...], "competitors": [...], "categories": [...]}  (deduped by domain or name)
  set_candidate  {domain, ...fields} or a list, merged into an existing candidate (score, signal)
  partner        {domain, ...fields} or a list, merged into partners by domain
  error          text; marks the run as stopped
  anything else  replaces that top level key (seed, partners, competitors, ...)
Any company with an "hq" like "Hamilton, ON" gets its map position ("geo") worked out here, offline and for free.
A candidate may carry "logo": an https image link that ZoomInfo returned. The picture is saved inside the run.
Emails and phone numbers are always stripped, so they never reach the page or a video.
"""
import base64, datetime, json, os, re, sys, tempfile, time, urllib.parse, urllib.request

from places import locate

HERE = os.path.dirname(os.path.abspath(__file__))
RUN = os.path.join(HERE, "run.json")
STAGES = [("understand", "Understanding the company"), ("competitors", "Ruling out competitors"),
          ("categories", "Picking partner categories"), ("candidates", "Finding candidate partners"),
          ("signals", "Checking timing signals"), ("score", "Scoring fit"),
          ("contacts", "Finding the right person"), ("intros", "Drafting intros")]
BLOCKED = re.compile(r"(email|e_mail|phone|mobile|direct_dial|fax)", re.I)


def now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def scrub(x):
    if isinstance(x, dict):
        return {k: scrub(v) for k, v in x.items() if not BLOCKED.search(k)}
    if isinstance(x, list):
        return [scrub(v) for v in x]
    return x


KINDS = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/svg+xml": "svg", "image/gif": "gif",
         "image/x-icon": "ico", "image/vnd.microsoft.icon": "ico"}


def site_icon(domain):
    """The icon a company publishes for browsers: named on its home page, or at the standard address."""
    def get(url, most):
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.geturl(), r.headers.get_content_type(), r.read(most)
    base, html = "https://" + (domain if domain.count(".") > 1 else "www." + domain), b""
    try:
        base, _, html = get(base, 800000)
    except (OSError, ValueError):
        pass
    found = []
    for tag in re.findall(r"<link[^>]+>", html.decode("utf-8", "ignore")):
        href = re.search(r"href=[\"']?([^\"' >]+)", tag)
        if href and re.search(r"rel=[\"']?[^\"'>]*icon", tag, re.I):
            size = re.search(r"sizes=[\"']?(\d+)", tag)
            found.append((1000 * ("apple" in tag) + int(size[1] if size else 0), href[1]))
    for _, href in sorted(found, reverse=True)[:3] + [(0, "/apple-touch-icon.png")]:
        try:
            url = urllib.parse.urljoin(base, href)
            if not url.startswith("https://"):
                continue
            _, kind, data = get(url, 300001)
            if kind in KINDS and 300 < len(data) <= 300000:
                return "data:%s;base64,%s" % (kind, base64.b64encode(data).decode())
        except (OSError, ValueError):
            pass
    return None


def fill_logos(run):
    """Best logo first: a file you saved as radar/logos/<domain>.png, then ZoomInfo's, then the company's own website icon."""
    for c in [run["seed"]] + run["candidates"]:
        for kind, ext in KINDS.items():
            path = os.path.join(HERE, "logos", "%s.%s" % (os.path.basename(c.get("domain") or "?"), ext))
            if os.path.exists(path):
                with open(path, "rb") as f:
                    c["logo"] = "data:%s;base64,%s" % (kind, base64.b64encode(f.read()).decode())
                break
        else:
            if not c.get("logo") and c.get("domain"):
                icon = site_icon(c["domain"])
                if icon:
                    c["logo"] = icon
        print("logo" if c.get("logo") else "none", c.get("name"))


def inline_logo(item):
    """Swap a logo link for the picture itself, so the page and the saved report need no outside site. No picture: the crest stays."""
    url = item.get("logo") if isinstance(item, dict) else None
    if not url or str(url).startswith("data:image/"):
        return item
    item.pop("logo")
    if str(url).startswith("https://"):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=6) as r:
                kind, data = r.headers.get_content_type(), r.read(300001)
            if kind in ("image/png", "image/jpeg", "image/webp", "image/svg+xml", "image/gif") and len(data) <= 300000:
                item["logo"] = "data:%s;base64,%s" % (kind, base64.b64encode(data).decode())
        except (OSError, ValueError):
            pass
    return item


def pin(item):
    """Give a company its spot on the map from the HQ city ZoomInfo returned. No match, no pin: never a guess."""
    if isinstance(item, dict) and item.get("hq") and item.get("geo_for") != item["hq"]:
        item.pop("geo", None)
        spot = locate(item["hq"])
        item["geo_for"] = item["hq"]
        if spot:
            item["geo"] = spot


def load():
    try:
        with open(RUN, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return fresh("")


def save(run):
    if run["status"] != "done" or not run.get("updated_at"):   # a finished run keeps its real finish time
        run["updated_at"] = now()
    fd, tmp = tempfile.mkstemp(dir=HERE, suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(run, f, indent=1, ensure_ascii=False)
    for i in range(20):   # on Windows the page may be reading the file at this moment
        try:
            os.replace(tmp, RUN)
            return
        except PermissionError:
            time.sleep(0.05)
    os.replace(tmp, RUN)


def fresh(domain):
    return {"version": 1, "status": "running", "sample": False, "started_at": now(), "updated_at": now(),
            "seed": {"domain": domain, "name": domain},
            "stages": [{"id": i, "label": l, "status": "pending", "detail": ""} for i, l in STAGES],
            "competitors": [], "categories": [], "candidates": [], "partners": [],
            "credits": {"data": 0, "workflow_calls": 0, "free_calls": 0}, "tool_calls": []}


def as_list(v):
    return v if isinstance(v, list) else [v]


def key(item):
    return (item.get("domain") or item.get("name") or "").lower()


def apply(run, patch):
    patch = scrub(patch)
    for st in as_list(patch.pop("stage", [])):
        for s in run["stages"]:
            if s["id"] == st.get("id"):
                s.update({k: v for k, v in st.items() if k != "id"})
    for entry in as_list(patch.pop("log", [])):
        running = next((s["id"] for s in run["stages"] if s["status"] == "running"), None)
        entry.setdefault("stage", running)
        entry["t"] = now()
        run["tool_calls"].append(entry)
        cr = entry.get("credits") or {}
        if cr.get("data") or cr.get("workflow_calls"):
            run["credits"]["data"] += int(cr.get("data", 0))
            run["credits"]["workflow_calls"] += int(cr.get("workflow_calls", 0))
        else:
            run["credits"]["free_calls"] += 1
    for name, items in (patch.pop("append", {}) or {}).items():
        lst = run.setdefault(name, [])
        have = {key(i) for i in lst}
        for it in as_list(items):
            if key(it) not in have:
                lst.append(inline_logo(it))
                have.add(key(it))
    for upd in as_list(patch.pop("set_candidate", [])):
        for c in run["candidates"]:
            if key(c) == key(upd):
                c.update(inline_logo(upd))
    for upd in as_list(patch.pop("partner", [])):
        match = next((p for p in run["partners"] if key(p) == key(upd)), None)
        if match:
            match.update(upd)
        else:
            run["partners"].append(upd)
    if "error" in patch:
        run["status"] = "error"
        run["error"] = patch.pop("error")
        for s in run["stages"]:
            if s["status"] == "running":
                s["status"] = "error"
    if isinstance(patch.get("seed"), dict):
        inline_logo(patch["seed"])
    run.update(patch)
    for item in [run.get("seed")] + run["candidates"] + run["partners"]:
        pin(item)
    return run


def slugify(t):
    return re.sub(r"[^a-z0-9]+", "-", (t or "run").lower()).strip("-") or "run"


def main():
    args = sys.argv[1:]
    if args and args[0] == "init":
        run = fresh(args[1] if len(args) > 1 else "")
        save(run)
        print("Started a fresh run in", RUN)
        return
    if args and args[0] == "logos":
        run = load()
        fill_logos(run)
        save(run)
        return
    if args and args[0] == "finish":
        run = load()
        if run["status"] != "done":
            run["updated_at"] = now()
        for s in run["stages"]:
            if s["status"] in ("running", "pending"):
                s["status"] = "done"
        run["status"] = "done"
        save(run)
        os.makedirs(os.path.join(HERE, "runs"), exist_ok=True)
        name = "%s-%s.json" % (slugify(run["seed"].get("domain") or run["seed"].get("name")),
                               datetime.date.today().isoformat())
        path = os.path.join(HERE, "runs", name)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(run, f, indent=1, ensure_ascii=False)
        print(path)
        return
    raw = sys.stdin.buffer.read().decode("utf-8-sig").strip()   # Windows would guess the wrong encoding
    if not raw:
        sys.exit("push.py: no patch on stdin")
    run = apply(load(), json.loads(raw))
    save(run)
    print("ok", run["status"], len(run["candidates"]), "candidates", len(run["partners"]), "partners")


if __name__ == "__main__":
    main()
