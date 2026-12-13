#!/usr/bin/env python3
"""Turn a saved run into a treasure map dossier you can print or hand to a client.

  python treasure.py radar/runs/tallgrassops-com-2026-12-12.json
  python treasure.py <run.json> --by "Your firm" --pdf --full-names

Page 1 is the map: an X on each partner's real headquarters, and a route from the client's nearest office.
Page 2 says how the five were chosen. Then there is one page per partner.
  --by          the name on the dossier (default: First Mate)
  --pdf         also save a PDF, if Chrome or Edge is installed
  --full-names  show contacts' full names. Without it you get "Priya R.", which is safer on a video
"""
import argparse, datetime, html, json, math, os, pathlib, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "radar"))
from places import locate  # noqa: E402

W, H = 1100, 850          # one landscape Letter page at 100 units an inch
INK, RED, SEA, LAND = "#3a2716", "#a3231a", "#d9bf8c", "#ecd9ab"
PLAYS = {"cross-sell": ("Cross-sell", "You each sell to the other's customers"),
         "expansion": ("Expansion", "They open a place or a kind of customer you don't reach yet"),
         "referral": ("Referral", "Your buyers already trust them, and they can send people to you")}
TESTS = [("overlap", "Same buyers", 40, "Do they sell to the people you sell to?"),
         ("signal", "Good timing", 25, "Is there fresh news that gives you a reason to call now?"),
         ("size", "Right size", 20, "Big enough to matter, small enough to care?"),
         ("geo", "Same ground", 15, "Do they work where you work, or where you want to go?")]
# real places, so the drawings sit where they belong
PEAKS = [(60, -138), (57, -128), (54, -121), (52, -117.5), (49.5, -114.5), (47, -113.5), (44.5, -110), (41.5, -106.5), (39, -106.3), (36.5, -105.5), (39, -119.5), (37, -118.5),
         (46.5, -121.5), (44, -71.4), (41.5, -77.5), (38.5, -79.8), (36, -82.3), (25, -100.5), (20, -98.5), (46.5, 8), (47, 12), (42.7, 0.5), (45.5, 25), (62, 9), (66, 15),
         (57, -4.7), (42.5, 44), (32, -5), (28, 86), (34, 76), (-13, -72), (-22, -67), (-33, -70), (-36, 148), (-44, 170), (36, 138)]
SEAS = [(34, -66), (37, -69), (59, -86), (32, -74), (26, -90), (37, -132), (45, -38), (30, -125), (48, -14), (56, 3), (38, 5), (15, 65), (14, 88), (-32, 160), (-25, -35), (36, 150), (-35, 10)]
esc = lambda s: html.escape(str(s if s is not None else ""))


def km(a, b):
    p, q, d = math.radians(a[0]), math.radians(b[0]), math.radians(b[1] - a[1])
    return 6371 * math.acos(max(-1, min(1, math.sin(p) * math.sin(q) + math.cos(p) * math.cos(q) * math.cos(d))))


def far(d):
    return "same city" if d < 15 else "%s km" % format(int(round(d, -1)), ",")


def trip(p):
    return "In " + p["near"]["name"] if p["near_km"] < 15 else far(p["near_km"]) + " from " + p["near"]["name"]


def day(s):
    try:
        d = datetime.date.fromisoformat(str(s)[:10])
        return "%s %d, %d" % (d.strftime("%b"), d.day, d.year)
    except ValueError:
        return ""


def made(s):   # the run is stamped in UTC; the dossier should show the local day
    return datetime.datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone().date().isoformat()


class View:
    """An equal-area map, centred and scaled so every point lands inside the box (x0, y0, x1, y1)."""

    def __init__(self, points, box, least=5.0):
        v = [(math.cos(math.radians(a)) * math.cos(math.radians(o)), math.cos(math.radians(a)) * math.sin(math.radians(o)), math.sin(math.radians(a))) for a, o in points]
        c = [sum(x[i] for x in v) for i in range(3)]
        self.lon, self.lat = math.atan2(c[1], c[0]), math.atan2(c[2], math.hypot(c[0], c[1]))
        self.k, self.dx, self.dy = 1, 0, 0
        p = [self(*q) for q in points]
        x0, x1, y0, y1 = min(q[0] for q in p), max(q[0] for q in p), min(q[1] for q in p), max(q[1] for q in p)
        least = math.radians(least)
        k = min((box[2] - box[0]) / max(x1 - x0, least), (box[3] - box[1]) / max(y1 - y0, least))
        self.k, self.dx, self.dy = k, (box[0] + box[2]) / 2 - k * (x0 + x1) / 2, (box[1] + box[3]) / 2 - k * (y0 + y1) / 2

    def __call__(self, la, lo):
        p, d = math.radians(la), math.radians(lo) - self.lon
        sp, cp, s0, c0 = math.sin(p), math.cos(p), math.sin(self.lat), math.cos(self.lat)
        x, y, cc = cp * math.sin(d), c0 * sp - s0 * cp * math.cos(d), s0 * sp + c0 * cp * math.cos(d)
        h = math.hypot(x, y) or 1e-9
        r = 2 * math.sin(min(math.acos(max(-1, min(1, cc))), 2.6) / 2) * self.k
        return x / h * r + self.dx, -y / h * r + self.dy

    def paths(self, lines, w, h, close=False):
        out = []
        for q in lines:
            pts, last = [], None
            for i in range(0, len(q), 2):
                x, y = self(q[i + 1] / 100, q[i] / 100)
                seen = -60 < x < w + 60 and -60 < y < h + 60
                if last is None or abs(x - last[0]) + abs(y - last[1]) > (0.9 if seen else 60):
                    last = (x, y)
                    pts.append(last)
            if len(pts) < 2 or max(p[0] for p in pts) < -40 or min(p[0] for p in pts) > w + 40 or max(p[1] for p in pts) < -40 or min(p[1] for p in pts) > h + 40:
                continue
            out.append("M" + "L".join("%.1f %.1f" % p for p in pts) + ("Z" if close else ""))
        return "".join(out)


def ground(view, world, w, h):
    land, lakes = view.paths(world["land"], w, h, True), view.paths(world["lakes"], w, h, True)
    s = '<rect width="%d" height="%d" fill="%s"/>' % (w, h, SEA)
    for width, a in ((30, .10), (18, .14), (8, .2)):
        s += '<path d="%s" fill="none" stroke="#7d5a2e" stroke-opacity="%s" stroke-width="%d" stroke-linejoin="round"/>' % (land, a, width)
    s += '<path d="%s" fill="%s" fill-rule="evenodd" stroke="%s" stroke-width="1.5" stroke-linejoin="round"/>' % (land, LAND, INK)
    s += '<path d="%s" fill="%s" stroke="%s" stroke-width=".9"/>' % (lakes, SEA, INK)
    s += '<path d="%s" fill="none" stroke="%s" stroke-opacity=".3" stroke-width=".7" stroke-dasharray="2 4"/>' % (view.paths(world["states"], w, h), INK)
    return s + '<path d="%s" fill="none" stroke="%s" stroke-opacity=".75" stroke-width="1.3" stroke-dasharray="9 4 2 4"/>' % (view.paths(world["borders"], w, h), INK)


def cross(x, y, r):
    s = '<g transform="translate(%.1f %.1f)" fill="%s">' % (x, y, RED)
    for a in (43, -47):
        s += '<path transform="rotate(%d)" d="M%.1f -1.5Q0 %.1f %.1f -2.5L%.1f 1.5Q0 %.1f %.1f 2.5Z"/>' % (a, -r, -r * .34, r, r * .93, r * .3, -r * 1.04)
    return s + "</g>"


def anchor(x, y, s=1.0, home=False):
    return ('<g transform="translate(%.1f %.1f) scale(%.2f)"><circle r="15" fill="%s" stroke="%s" stroke-width="1.6"/><path d="M0 -6.5V9M-5 -3H5M-8 3Q-7 9 0 9Q7 9 8 3" fill="none" stroke="%s" stroke-width="2" stroke-linecap="round"/>'
            '<circle cy="-8.6" r="2.2" fill="none" stroke="%s" stroke-width="1.6"/></g>') % (x, y, s * (1.3 if home else 1), INK if home else "#f5e8c6", INK, *(["#f5e8c6" if home else INK] * 2))


def compass(x, y, r):
    s = '<g transform="translate(%d %d)" stroke="%s" stroke-width="1">' % (x, y, INK) + "".join('<circle r="%.1f" fill="none"/>' % q for q in (r * .62, r * .68))
    for a in range(0, 360, 45):
        q, b = (r, r * .17) if a % 90 == 0 else (r * .6, r * .12)
        s += '<g transform="rotate(%d)"><path d="M0 %.1fL%.1f %.1fL0 0Z" fill="%s"/><path d="M0 %.1fL%.1f %.1fL0 0Z" fill="#f5e8c6"/></g>' % (a, -q, b, -b, INK, -q, -b, -b)
    return s + '<text y="%.1f" text-anchor="middle" stroke="none" fill="%s" class="cart" font-size="%d">N</text></g>' % (-r - 6, INK, r * .36)


SHIP = ('<g transform="translate(%.0f %.0f)" fill="none" stroke="' + INK + '" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><path d="M-36 8L-30 22Q0 30 28 22L40 4L26 10Q-4 14 -36 8Z" fill="#b98f57"/>'
        '<path d="M-18 11V-34M6 12V-46M24 10V-24"/><path d="M-27 -26Q-15 -20 -7 -27Q-5 -10 -9 0Q-18 5 -29 -1Q-24 -14 -27 -26Z" fill="#f5e8c6"/><path d="M-5 -38Q8 -31 19 -39Q22 -18 17 -4Q6 3 -7 -3Q0 -20 -5 -38Z" fill="#f5e8c6"/>'
        '<path d="M20 -19Q28 -15 33 -20Q35 -8 32 1Q26 5 19 1Q23 -8 20 -19Z" fill="#f5e8c6"/><path d="M6 -46L17 -50L6 -53Z" fill="' + RED + '"/><path d="M-52 27Q-45 22 -38 27T-24 27M-6 34Q1 29 8 34T22 34M34 26Q41 21 48 26T60 26" stroke-opacity=".6"/></g>')


def spread(marks, box):
    """Offices share cities, so marks step aside until none overlap. A mark is [x, y, r, fixed]."""
    for i, m in enumerate(marks):
        if not m[3]:
            m[0] += math.cos(i * 2.4) * .5
            m[1] += math.sin(i * 2.4) * .5
    for _ in range(300):
        hit = False
        for i, a in enumerate(marks):
            for b in marks[i + 1:]:
                dx, dy = b[0] - a[0], b[1] - a[1]
                d = math.hypot(dx, dy) or 1e-6
                o = a[2] + b[2] - d
                if o <= .2 or (a[3] and b[3]):
                    continue
                hit = True
                wa = 0 if a[3] else 1 if b[3] else .5
                a[0] -= dx / d * o * wa; a[1] -= dy / d * o * wa
                b[0] += dx / d * o * (1 - wa); b[1] += dy / d * o * (1 - wa)
        for m in marks:
            if not m[3]:
                m[0], m[1] = min(box[2], max(box[0], m[0])), min(box[3], max(box[1], m[1]))
        if not hit:
            break


def clash(a, b, pad=4):
    return a[0] < b[2] + pad and b[0] < a[2] + pad and a[1] < b[3] + pad and b[1] < a[3] + pad


def route(a, b, stop=20, bend=.13):
    dx, dy = b[0] - a[0], b[1] - a[1]
    d = math.hypot(dx, dy) or 1
    s = -1 if dx >= 0 else 1
    cx, cy = (a[0] + b[0]) / 2 - s * dy * bend * -1, (a[1] + b[1]) / 2 + s * abs(dx) * bend
    ex, ey = b[0] - cx, b[1] - cy
    e = math.hypot(ex, ey) or 1
    if d < stop * 2:
        return ""
    return '<path d="M%.1f %.1fQ%.1f %.1f %.1f %.1f" fill="none" stroke="%s" stroke-width="3" stroke-dasharray="11 8" stroke-linecap="round"/>' % (a[0], a[1], cx, cy, b[0] - ex / e * stop, b[1] - ey / e * stop, RED)


def big_map(run, picks, offices, world, title):
    pts = [o["geo"] for o in offices] + [p["geo"] for p in picks if p.get("geo")]
    view = View(pts, (150, 165, W - 190, H - 190))
    out = ground(view, world, W, H)
    marks = [[*view(*o["geo"]), 15, bool(o.get("home"))] for o in offices]
    tops = [p for p in picks if p.get("geo")]
    for p in tops:
        p["true"] = view(*p["geo"])
        p["mark"] = [*p["true"], 25, False]
    spread(marks + [p["mark"] for p in tops], (70, 70, W - 70, H - 70))
    busy = [(m[0] - m[2], m[1] - m[2], m[0] + m[2], m[1] + m[2]) for m in marks + [p["mark"] for p in tops]]
    # the title, the key and the compass each take the emptiest corner that is left
    words = []
    corners = [(1, 1), (0, 1), (0, 0), (1, 0)]

    def corner(w, h):
        def box(c):
            return (W - 48 - w if c[0] else 48, H - 48 - h if c[1] else 48, W - 48 if c[0] else 48 + w, H - 48 if c[1] else 48 + h)

        def cost(c):
            b = box(c)
            return sum(clash(b, m, 40) * 5 + clash(b, m, 110) for m in busy)
        c = min(corners, key=cost)
        corners.remove(c)
        return box(c)
    tb, kb, cb = corner(372, 176), corner(246, 150), corner(150, 160)
    walls = [tb, kb, cb]
    # names
    labels = ""
    todo = [(p["mark"], p["name"], trip(p) if p.get("near") else "", 17, p) for p in tops]
    todo += [(m, o["name"], "Head office" if o.get("home") else "Office", 14, None) for m, o in zip(marks, offices)]
    for m, name, sub, size, p in todo:
        w, h = max(len(name) * size * .5, len(sub) * 6.1) + 8, size + 19
        x, y, r = m[0], m[1], m[2] + 3
        spots = [(x + r, y - h / 2, "start"), (x - r - w, y - h / 2, "end"), (x - w / 2, y + r, "middle"), (x - w / 2, y - r - h, "middle"), (x + r * .6, y + r * .6, "start"), (x + r * .6, y - r * .6 - h, "start"),
                 (x - r * .6 - w, y + r * .6, "end"), (x - r * .6 - w, y - r * .6 - h, "end")]

        def cost(s):
            b = (s[0], s[1], s[0] + w, s[1] + h)
            own = (m[0] - m[2], m[1] - m[2], m[0] + m[2], m[1] + m[2])
            return (sum(5 for q in busy if q != own and clash(b, q, 1)) + sum(6 for q in words if clash(b, q, 1)) + sum(6 for q in walls if clash(b, q, 2)) + (b[0] < 40 or b[2] > W - 40 or b[1] < 40 or b[3] > H - 40) * 9)
        s = min(spots, key=cost)
        words.append((s[0], s[1], s[0] + w, s[1] + h))
        tx = {"start": s[0] + 3, "end": s[0] + w - 3, "middle": s[0] + w / 2}[s[2]]
        labels += '<g text-anchor="%s" class="halo"><text x="%.1f" y="%.1f" class="cart" font-size="%d">%s</text><text x="%.1f" y="%.1f" class="sub">%s</text></g>' % (s[2], tx, s[1] + size, size, esc(name), tx, s[1] + size + 14, esc(sub))
    taken = busy + words + walls
    free = lambda x, y, w, h: 40 < x - w and x + w < W - 40 and 40 < y - h and y + h < H - 40 and not any(clash((x - w, y - h, x + w, y + h), q, 8) for q in taken)
    for la, lo in PEAKS:
        for ox, oy in ((0, 0), (17, 8), (-15, 9)):
            x, y = view(la, lo)
            x, y = x + ox, y + oy
            if free(x, y, 12, 10):
                out += '<path d="M%.1f %.1fL%.1f %.1fL%.1f %.1f" fill="%s" stroke="%s" stroke-width="1.2" stroke-linejoin="round"/><path d="M%.1f %.1fl3 6l-2 4l3 5" fill="none" stroke="%s" stroke-width=".9"/>' % (x - 11, y + 8, x, y - 9, x + 11, y + 8, LAND, INK, x, y - 9, INK)
    for c in run["candidates"]:
        if c.get("geo") and c["domain"] not in {p["domain"] for p in picks}:
            x, y = view(*c["geo"])
            if not any(clash((x - 3, y - 3, x + 3, y + 3), q, 0) for q in words + walls):
                out += '<circle cx="%.1f" cy="%.1f" r="3.4" fill="#f5e8c6" stroke="%s" stroke-width="1.4"/>' % (x, y, INK)
    for p in tops:
        x, y = p["true"]
        if math.hypot(p["mark"][0] - x, p["mark"][1] - y) > 12:
            out += '<path d="M%.1f %.1fL%.1f %.1f" stroke="%s" stroke-width="1.2"/><circle cx="%.1f" cy="%.1f" r="2.6" fill="%s"/>' % (x, y, p["mark"][0], p["mark"][1], RED, x, y, RED)
        if p.get("near"):
            out += route(marks[offices.index(p["near"])], p["mark"])
    for m, o in zip(marks, offices):
        out += anchor(m[0], m[1], .95, o.get("home"))
    for p in tops:
        x, y = p["mark"][:2]
        out += cross(x, y, 20) + '<circle cx="%.1f" cy="%.1f" r="10.5" fill="%s" stroke="#f5e8c6" stroke-width="1.6"/><text x="%.1f" y="%.1f" text-anchor="middle" class="cart" font-size="15" style="fill:#f5e8c6">%s</text>' % (x - 17, y - 17, RED, x - 17, y - 12, p["rank"])
    out += labels
    for la, lo in SEAS:
        x, y = view(la, lo)
        if free(x, y, 60, 54):
            out += SHIP % (x, y)
            break
    out += compass((cb[0] + cb[2]) / 2, (cb[1] + cb[3]) / 2 + 10, 58)
    # key
    x, y = kb[0], kb[1]
    out += '<g transform="translate(%d %d)"><rect width="246" height="150" fill="#f5e8c6" fill-opacity=".92" stroke="%s" stroke-width="1.5"/>' % (x, y, INK)
    out += cross(26, 26, 11) + anchor(26, 56, .62, True) + '<path d="M12 86H42" stroke="%s" stroke-width="3" stroke-dasharray="8 6" stroke-linecap="round"/><circle cx="26" cy="112" r="3.6" fill="#f5e8c6" stroke="%s" stroke-width="1.4"/>' % (RED, INK)
    for i, t in enumerate(("A partner worth finding", "Your offices", "From your nearest office", "Also scouted, not chosen")):
        out += '<text x="54" y="%d" class="key">%s</text>' % (31 + i * 29, t)
    step = next((s for s in (50, 100, 200, 250, 500, 1000, 2000, 4000) if s / 6371 * view.k > 60), 4000)
    out += '<path d="M54 130v6h%.1fv-6" fill="none" stroke="%s" stroke-width="1.3"/><text x="%.1f" y="137" class="sub">%s km</text></g>' % (step / 6371 * view.k, INK, 60 + step / 6371 * view.k, format(step, ","))
    # title
    size = min(46, 660 / max(1, len(title)))
    out += '<g transform="translate(%d %d)"><path d="M0 0H372V176H0Z" fill="#f5e8c6" stroke="%s" stroke-width="2"/><path d="M8 8H364V168H8Z" fill="none" stroke="%s" stroke-width=".8"/>' % (tb[0], tb[1], INK, INK)
    out += '<text x="186" y="46" text-anchor="middle" class="it" font-size="21">The treasure map of</text><text x="186" y="96" text-anchor="middle" class="cart" font-size="%.1f">%s</text>' % (size, esc(title))
    out += '<path d="M126 113H246" stroke="%s" stroke-width="1.5"/><text x="186" y="138" text-anchor="middle" class="it" font-size="17">%s</text><text x="186" y="157" text-anchor="middle" class="sub">%s</text></g>' % (RED, esc(run["head"]), esc("Sample, made-up companies" if run.get("sample") else run["by"] + ", " + day(made(run["updated_at"]))))
    out += '<path d="M18 18H%dV%dH18Z" fill="none" stroke="%s" stroke-width="3"/><path d="M26 26H%dV%dH26Z" fill="none" stroke="%s" stroke-width="1"/>' % (W - 18, H - 18, INK, W - 26, H - 26, INK)
    return '<svg viewBox="0 0 %d %d" role="img" aria-label="Map of partner headquarters and client offices">%s</svg>' % (W, H, out)


def small_map(p, world):
    w, h = 300, 190
    o = p["near"]
    view = View([o["geo"], p["geo"]], (62, 52, w - 62, h - 58), 2.2)
    a, b = view(*o["geo"]), view(*p["geo"])
    same = math.dist(a, b) < 34
    if same:
        a, b = (a[0] - 26, a[1]), (b[0] + 26, b[1])
    s = ground(view, world, w, h) + route(a, b, 17) + anchor(*a, .8, o.get("home")) + cross(*b, 16)
    for (x, y), t, up in ((a, o["name"], same), (b, p["name"], False)):
        half = len(t) * 3.6
        s += '<text x="%.1f" y="%.1f" text-anchor="middle" class="cart halo" font-size="14">%s</text>' % (min(w - 8 - half, max(8 + half, x)), y - 23 if up else y + 33, esc(t))
    return '<svg class="inset" viewBox="0 0 %d %d" aria-hidden="true">%s</svg>' % (w, h, s)


CSS = """
@page{size:11in 8.5in;margin:0}*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:#2a1c10;color:#3a2716;font:400 13.5px/1.45 "Alegreya Sans",Candara,sans-serif}
.page{width:11in;height:8.5in;margin:0 auto 24px;background:#f1e2bb radial-gradient(ellipse at center,transparent 55%,#b78a4655 100%);position:relative;overflow:hidden;break-after:page}
.page:last-child{break-after:auto}.page>svg:not(.inset){display:block;width:100%;height:100%}.in{padding:.55in .65in}.frame{position:absolute;inset:.18in;border:3px solid #3a2716;outline:1px solid #3a2716;outline-offset:-9px;pointer-events:none}
h1,h2,h3,p,ol,ul{margin:0}h1,h2,h3,.cart{font-family:Grenze,Georgia,serif;font-weight:600}h1{font-size:40px;line-height:1.05}h2{font-size:20px;line-height:1.2;margin-bottom:5px}.it{font-family:"IM Fell English",Georgia,serif;font-style:italic}
text{fill:#3a2716}.sub{font:500 12px "Alegreya Sans",sans-serif}.key{font:500 14px "Alegreya Sans",sans-serif}.halo text,text.halo{paint-order:stroke;stroke:#f1e2bb;stroke-width:4px;stroke-linejoin:round}
.lead{font-size:17px;margin:6px 0 12px}.red{color:#a3231a}table{border-collapse:collapse;width:100%}td,th{text-align:left;vertical-align:top;padding:4px 12px 4px 0;border-top:1px solid #3a271655}th{font-weight:700;border:0;padding-top:0}td b{font:600 17px/1.2 Grenze,Georgia,serif}
.two{display:grid;grid-template-columns:1fr 1fr;gap:26px;margin-top:12px}.bar{height:9px;border:1px solid #3a2716;margin-top:4px}.bar i{display:block;height:100%;background:#a3231a}
.top{display:grid;grid-template-columns:auto 1fr auto;gap:18px;align-items:center;margin-bottom:16px}.top img{width:66px;height:66px;object-fit:contain;background:#fff;border:2px solid #3a2716;padding:6px}.mono{display:grid;place-items:center;width:66px;height:66px;background:#3a2716;color:#f5e8c6;font:600 30px/1 Grenze,Georgia,serif}.score{font:600 54px/1 Grenze,Georgia,serif;text-align:right}.score small{display:block;font:500 13px "Alegreya Sans",sans-serif}
.cols{display:grid;grid-template-columns:3in 1fr 3.35in;gap:24px}.cols section{margin-bottom:13px}.inset{display:block;width:100%;border:2px solid #3a2716;margin-bottom:5px}ol{padding-left:18px}
.letter{background:#fbf3dc;border:1px solid #3a271688;padding:15px 17px;font-size:12.6px;line-height:1.42;white-space:pre-line}.ev{list-style:none;padding:0}.ev li{padding:5px 0;border-top:1px solid #3a271644}.ev small{display:block;color:#6a4f31}
.foot{position:absolute;left:.65in;right:.65in;bottom:.36in;display:flex;justify-content:space-between;font-size:11.5px;color:#6a4f31}
@media screen and (max-width:11in){body{overflow-x:auto}}@media print{body{background:none}.page{margin:0}}
"""


def build(run, by, full):
    seed, run["by"] = run["seed"], by
    with open(os.path.join(HERE, "radar", "assets", "geo", "map.json"), encoding="utf-8") as f:
        world = json.load(f)
    name = seed.get("name") or seed.get("domain")
    offices = [{"name": str(seed.get("hq") or name).split(",")[0], "geo": seed.get("geo") or locate(seed.get("hq")), "home": True}]
    for q in seed.get("offices") or []:
        spot = locate(q)
        if spot and all(not o["geo"] or km(o["geo"], spot) > 15 for o in offices):
            offices.append({"name": q.split(",")[0], "geo": spot})
    offices = [o for o in offices if o["geo"]]
    known = {c["domain"]: c for c in run["candidates"]}
    picks = []
    for p in sorted(run["partners"], key=lambda x: x.get("rank") or 9)[:5]:
        p = {**known.get(p["domain"], {}), **{k: v for k, v in p.items() if v not in (None, "", [])}}
        if p.get("geo") and offices:
            p["near"] = min(offices, key=lambda o: km(o["geo"], p["geo"]))
            p["near_km"] = km(p["near"]["geo"], p["geo"])
        who = str((p.get("contact") or {}).get("name") or "").split()
        p["who"] = " ".join(who) if full or len(who) < 2 else who[0] + " " + who[-1][0] + "."
        picks.append(p)
    n = len(picks)
    words = ["No", "One", "Two", "Three", "Four", "Five"][n]
    run["head"] = "%s partner%s worth finding" % (words, "" if n == 1 else "s")
    pages = []
    if offices or any(p.get("geo") for p in picks):
        pages.append(big_map(run, picks, offices, world, name))
    play = lambda p: PLAYS.get(str((p.get("play") or {}).get("type", "")).lower())
    foot = '<div class="foot"><span>%s for %s%s</span><span>%%s</span></div>' % (esc(by), esc(name), ". Sample, made-up companies" if run.get("sample") else "")

    # how they were chosen
    s = '<div class="in"><h1>How we chose them</h1><p class="lead">A good partner sells to the same people as %s, doesn\'t compete, and has a reason to say yes now.</p><table><tr><th></th><th>Partner</th><th>What kind</th><th>Why now</th><th>Nearest office</th><th>Score</th></tr>' % esc(name)
    for p in picks:
        k, sig = play(p), p.get("signal") or {}
        s += '<tr><td class="red"><b>%s</b></td><td><b>%s</b><br>%s</td><td>%s</td><td>%s<br>%s</td><td>%s</td><td><b>%s</b></td></tr>' % (p.get("rank"), esc(p["name"]), esc(p.get("category")), k[0] if k else "", esc(sig.get("text")), day(sig.get("date")),
             esc(p["near"]["name"]) + ", " + far(p["near_km"]) if p.get("near") else "Not known", p.get("score"))
    s += '</table><div class="two"><div><h2>What the score is made of</h2><table>' + "".join('<tr><td><b>%s</b><br>%s</td><td>%d</td></tr>' % (t, q, m) for _, t, m, q in TESTS) + "</table></div><div>"
    used = [PLAYS[k] for k in PLAYS if any(play(p) == PLAYS[k] for p in picks)]
    if used:
        s += "<h2>Kinds of partnership</h2>" + "".join("<p><b>%s.</b> %s.</p>" % k for k in used)
    near = {}
    for p in picks:
        if p.get("near"):
            near.setdefault(p["near"]["name"], []).append(p["name"])
    if len(offices) > 1 and near:
        s += '<h2 style="margin-top:14px">What the map shows</h2>' + "".join("<p><b>%s</b> is the closest office to %s.</p>" % (esc(k), esc(", ".join(v[:-1]) + " and " + v[-1] if len(v) > 1 else v[0])) for k, v in near.items())
    if run.get("competitors"):
        s += '<h2 style="margin-top:14px">Left off the map</h2><p><b>Competitors:</b> %s.</p>' % esc(", ".join(c["name"] for c in run["competitors"]))
        if run.get("existing"):
            s += "<p><b>Already partners:</b> %s.</p>" % esc(", ".join(run["existing"]))
    pages.append(s + "</div></div></div>" + foot % "Scores are a judgment, based on ZoomInfo data")

    for p in picks:
        k, b, c = play(p), p.get("breakdown") or {}, p.get("contact") or {}
        logo = '<img src="%s" alt="">' % esc(p["logo"]) if str(p.get("logo", "")).startswith("data:image/") else '<span class="mono">%s</span>' % esc("".join(x[0] for x in p["name"].split()[:2]).upper())
        s = '<div class="in"><div class="top">%s<div><h1><span class="red">%s.</span> %s</h1><p>%s</p></div><div class="score">%s<small>out of 100</small></div></div><div class="cols"><div>' % (
            logo, p.get("rank"), esc(p["name"]), esc(", ".join(str(x) for x in (p.get("category"), format(p["employees"], ",") + " people" if p.get("employees") else None, p.get("hq")) if x)), p.get("score"))
        if p.get("near"):
            s += "<section>%s<p>%s</p></section>" % (small_map(p, world), esc("In the same city as your %s office" % p["near"]["name"] if p["near_km"] < 15 else "%s from your %s office" % (far(p["near_km"]), p["near"]["name"])))
        s += "<section>" + "".join('<p>%s, %s of %d</p><div class="bar" style="margin-bottom:7px"><i style="width:%d%%"></i></div>' % (t, b.get(i, 0), m, min(100, 100 * (b.get(i) or 0) / m)) for i, t, m, _ in TESTS) + "</section></div><div>"
        if k:
            s += '<section><h2 class="red">%s</h2><p>%s</p></section>' % (k[0], esc((p["play"].get("why")) or k[1]))
        s += "<section><h2>Why they fit</h2><p>%s</p></section><section><h2>What to offer together</h2><p>%s</p></section>" % (esc(p.get("reason")), esc(p.get("joint_offer")))
        s += '<section><h2>What ZoomInfo told us</h2><ul class="ev">' + "".join("<li>%s<small>%s</small></li>" % (esc(e.get("text")), esc(", ".join(x for x in (e.get("source"), day(e.get("date"))) if x))) for e in (p.get("evidence") or [])[:4]) + "</ul></section></div><div>"
        s += "<section><h2>Who to ask for</h2><p><b>%s</b><br>%s</p></section><section><h2>First call</h2><ol>%s</ol></section>" % (esc(p["who"]), esc(c.get("title")), "".join("<li>%s</li>" % esc(a) for a in (p.get("agenda") or [])[:3]))
        i = p.get("intro") or {}
        if i.get("body"):
            s += '<section><div class="letter"><b>%s</b>\n\n%s</div></section>' % (esc(i.get("subject")), esc(i["body"]))
        pages.append(s + "</div></div></div>" + foot % "Draft intro. Nothing has been sent.")
    fonts = "https://fonts.googleapis.com/css2?family=Alegreya+Sans:wght@400;500;700&amp;family=Grenze:wght@600&amp;family=IM+Fell+English:ital@1&amp;display=swap"
    body = "".join('<div class="page">%s%s</div>' % (q, "" if q.startswith("<svg") else '<div class="frame"></div>') for q in pages)
    return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=1100"><title>%s treasure map for %s</title><link rel="stylesheet" href="%s"><style>%s</style><body>%s</body></html>' % (esc(by), esc(name), fonts, CSS, body)


def to_pdf(page, pdf):
    spots = [shutil.which(x) for x in ("google-chrome", "chromium", "chrome", "msedge")] + ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
    spots += [os.path.join(os.environ.get(v, ""), *q) for v in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA") for q in (("Google", "Chrome", "Application", "chrome.exe"), ("Microsoft", "Edge", "Application", "msedge.exe"))]
    app = next((x for x in spots if x and os.path.isfile(x)), None)
    if not app:
        return print("No Chrome or Edge found. Open the page and print it to PDF instead.")
    subprocess.run([app, "--headless=new", "--no-pdf-header-footer", "--virtual-time-budget=8000", "--print-to-pdf=" + pdf, pathlib.Path(page).as_uri()], check=True, timeout=90, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print(pdf)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Make a treasure map dossier from a saved run.")
    ap.add_argument("run")
    ap.add_argument("out", nargs="?")
    ap.add_argument("--by", default="First Mate")
    ap.add_argument("--pdf", action="store_true")
    ap.add_argument("--full-names", action="store_true")
    a = ap.parse_args()
    with open(a.run, encoding="utf-8") as f:
        data = json.load(f)
    if not data.get("partners"):
        sys.exit("This run has no partners yet.")
    out = os.path.abspath(a.out or os.path.join(HERE, "reports", os.path.splitext(os.path.basename(a.run))[0] + "-treasure-map.html"))
    os.makedirs(os.path.dirname(out), exist_ok=True)
    page = build(data, a.by, a.full_names)
    with open(out, "w", encoding="utf-8") as f:
        f.write(page)
    print(out)
    if a.pdf:
        to_pdf(out, os.path.splitext(out)[0] + ".pdf")
