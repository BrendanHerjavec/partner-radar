#!/usr/bin/env python3
"""Turn a saved run into one standalone HTML file you can open or share.

  python render.py radar/runs/tallgrassops-com-2026-12-12.json
  -> reports/tallgrassops-com-2026-12-12.html   (press R in the page to replay the run)
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
if len(sys.argv) < 2:
    sys.exit("usage: python render.py <run.json> [out.html]")
src = sys.argv[1]
with open(src, encoding="utf-8") as f:
    run = json.load(f)
with open(os.path.join(HERE, "radar", "index.html"), encoding="utf-8") as f:
    page = f.read()
marker = '<script id="embedded-run" type="application/json">null</script>'
if marker not in page:
    sys.exit("render.py: placeholder not found in radar/index.html")
data = json.dumps(run, ensure_ascii=False).replace("</", "<\\/").replace("<!--", "<\\!--")
page = page.replace(marker, '<script id="embedded-run" type="application/json">' + data + "</script>")
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(
    HERE, "reports", os.path.splitext(os.path.basename(src))[0] + ".html")
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, "w", encoding="utf-8") as f:
    f.write(page)
print(out)
