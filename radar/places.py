#!/usr/bin/env python3
"""Where a headquarters is: turns "Hamilton, ON" into [lat, lon] with the GeoNames city list in assets/geo.

Works offline and spends no credits. It returns None when it isn't sure which city is meant, and the page then
keeps that company off the map instead of guessing.
  python radar/places.py "Cambridge, Massachusetts"
"""
import functools, os, re, sys, unicodedata

GEO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", "geo")
CANADA = dict(AB="01", BC="02", MB="03", NB="04", NL="05", NS="07", ON="08", PE="09", QC="10", SK="11", YT="12", NT="13", NU="14")
ALIAS = {"usa": "US", "us": "US", "u s": "US", "u s a": "US", "united states of america": "US", "uk": "GB", "england": "GB", "scotland": "GB", "wales": "GB",
         "northern ireland": "GB", "uae": "AE", "holland": "NL", "czech republic": "CZ", "south korea": "KR", "korea": "KR"}


def norm(s):
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    return re.sub(r"^(saint|sainte) ", "st ", s)


def rows(name):
    with open(os.path.join(GEO, name), encoding="utf-8") as f:
        return [l.rstrip("\n").split("\t") for l in f]


@functools.lru_cache(1)
def tables():
    cities, areas = {}, {}
    for n, alt, cc, adm, pop, lat, lon in rows("cities.tsv"):
        for k in {norm(n), norm(alt), re.sub(r" city$", "", norm(n))} - {""}:
            cities.setdefault(k, []).append((int(pop or 0), cc, adm, float(lat), float(lon)))
    for code, n, alt in rows("regions.tsv"):
        cc, adm = code.split(".", 1)
        for k in {norm(n), norm(alt)} - {""}:
            areas.setdefault(k, set()).add((cc, adm))
        if cc == "US":
            areas.setdefault(adm.lower(), set()).add((cc, adm))
    for ab, adm in CANADA.items():
        areas.setdefault(ab.lower(), set()).add(("CA", adm))
    countries = {}
    for iso, iso3, n in rows("countries.tsv"):
        countries[norm(n)] = countries[iso3.lower()] = iso
        countries.setdefault(iso.lower(), iso)
    countries.update(ALIAS)
    return cities, areas, countries


def locate(hq):
    """[lat, lon] for a "City, State, Country" line, or None."""
    cities, areas, countries = tables()
    parts = [re.sub(r"( [a-z]\d[a-z]( \d[a-z]\d)?| \d{5}( \d{4})?)$", "", norm(p)) for p in str(hq or "").split(",")]
    parts = [p for p in parts if p]
    for i, p in enumerate(parts):          # a street address may come before the city
        found = cities.get(p) or cities.get(re.sub(r" city$", "", p))
        if not found:
            continue
        rest = parts[i + 1:]
        for q in rest:
            hit = [c for c in found if (c[1], c[2]) in areas.get(q, ()) or countries.get(q) == c[1]]
            # "CA" is both California and Canada, so either may match; anything that matches nothing rules the city out
            if not hit:
                found = []
                break
            found = hit
        if not found:
            continue
        found = sorted(found, reverse=True)
        if not rest and len(found) > 1 and found[0][0] < 5 * max(1, found[1][0]):
            return None                     # a bare "Springfield" could be anywhere
        return [found[0][3], found[0][4]]
    return None


if __name__ == "__main__":
    for q in sys.argv[1:]:
        print(q, "->", locate(q))
