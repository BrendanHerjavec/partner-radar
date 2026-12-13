# Partner Radar

Give it one company. It uses the ZoomInfo MCP to find the 5 best partnership opportunities (companies that sell to the same buyers but don't compete), scores them, finds the right person at each, and drafts an intro. A live 3D map table shows every step as it happens, with every company standing at its real headquarters. When the run is done, you can change what matters most to you and watch the field re-rank. Built for a 3 to 4 minute screen recording.

## What's in the folder

- `.claude/skills/partner-radar/SKILL.md`: the Claude Code skill that runs the ZoomInfo steps
- `radar/index.html`: the live radar page
- `radar/game3d.js`: the 3D board, which is the default view
- `radar/worldmap.js`: draws the real map and places the pieces on it
- `radar/places.py`: turns "Hamilton, ON" into a map position, offline (try `python radar/places.py "Hamilton, ON"`)
- `radar/room.js` and `radar/assets/`: the map room, the chess set and the table (CC0 scans from Poly Haven)
- `DESIGN.md`: the design system every screen follows, with sources
- `radar/push.py`: how the skill updates the page (writes `radar/run.json`)
- `radar/sample-run.json`: a fictional run, for previewing and rehearsing
- `radar/runs/`: each finished run is saved here
- `render.py`: turns a saved run into one standalone HTML report in `reports/`
- `treasure.py`: turns a saved run into a treasure map dossier for a client, as a page and a PDF
- `serve.sh`: serves the page at http://localhost:8765 (only on your computer)
- `reports/sample-report.html`: the sample run as a standalone report

## Setup (about 10 minutes)

You need Python 3 and Claude Code. The commands use `python`; on a Mac, use `python3`.

1. Download or clone this folder and open a terminal in it.
2. Preview the page with sample data: run `./serve.sh`, then open http://localhost:8765/?demo=1. You'll see a 30 second replay of a fictional run. Leave the server running.
3. Connect ZoomInfo in Claude's settings, under Connectors, and sign in with your ZoomInfo login. You need a ZoomInfo account with MCP access.
4. In a second terminal in the same folder, start `claude`.
5. Check it's connected: ask "what's my GTM context?" You should get an answer from ZoomInfo.
6. Do a real run: open http://localhost:8765 next to the terminal, then type `/partner-radar somecompany.com`. If the slash command doesn't show up, type "run partner radar on somecompany.com". Claude says the credit estimate first and waits for your yes.

## Recording the video

The look and the reasons behind it are in `DESIGN.md`. Short version:

- **The 3D board (the default)** opens on a real map, zoomed to fit the companies in the run. Every company is a sign with its logo, standing at its real headquarters, yours included. Companies that share a city step aside, with a gold thread back to the real spot, and a company with no known city waits on the rim. Press `V` (or "Line them up by fit") and they slide into the fit view, where closer to your company is a better fit. Competitors get knocked off the board. The top 5 get bigger signs with their rank, and a red line runs from your company to each one. Red flags mean fresh news. Point at a sign to see its city and how far away it is; each top 5 label also shows the person to talk to. It needs an internet connection (three.js and two fonts come from a CDN). If that fails, the page falls back to the flat radar.
- **The simulation:** when the run is done, use the "What matters most to you?" sliders. The same ZoomInfo evidence is weighed again, pieces march, and the top 5 changes. This uses no credits. With the sample run, set "Same buyers" to Most and TradeCover takes 4th place.
- **Click any piece.** A pick shows its evidence, with the ZoomInfo tool and date for each fact, and its intro. Any other piece shows why it missed, and what would change that.
  - Rehearse: http://localhost:8765/?demo=1
  - Real run, live: http://localhost:8765 next to the terminal
  - Clean second take: http://localhost:8765/?replay=runs/<file>.json&by=Your%20Name&end=auto
- **Without 3D:** `?game=0` is the light flat page. `?video=1` gives the same dark theme, title card and end card on the flat radar.
- Record at 1440p in Chrome, full screen (`F`). For the live part, put the terminal in a corner or show it first and cut to the radar; don't split the screen in half, because the radar text gets too small to read on a phone.
- Contact names show as first name and last initial by default. Press `M` to show full names (only if you're fine showing them on camera).
- After the run, click a partner or press `1` to `5` to open it. `0` recentres the camera and `?` shows the mouse controls. The intro types itself out. `Esc` closes it. `E` shows the end card, `T` the title card.
- Logos come from ZoomInfo first, then from the icon on the company's own website (`python radar/push.py logos`). To set one yourself, save it as `radar/logos/<domain>.png` and run that again. A company with no logo gets its initials. Logos only identify the companies found: none of them are affiliated with this project. `L` switches to chess pieces with drawn crests.
- If you use a replay in the video, say so. `?demo=1` is fictional data with a "Sample data" label: rehearse with it, don't post it.

## The treasure map

```
python treasure.py radar/sample-run.json reports/sample-treasure-map.html --pdf --by "Your firm"
```

This is what you hand to a client. Page 1 is an old-style map with an X on each partner's real headquarters and a route from the client's nearest office. Page 2 says how the five were chosen. Then each partner gets a page: the kind of partnership (cross-sell, expansion or referral), why now, the ZoomInfo facts with their sources, who to ask for and a draft intro. Last names are shortened unless you add `--full-names`. See `reports/sample-treasure-map.pdf` for one with made-up companies.

**What counts as a good partner?** It sells to the same buyers, it doesn't compete, and it has a reason to say yes now.

## Credits

About 16 data credits and one Account Research call per run. Everything else it uses is free (search, lookup, similar companies, contacts, scoops, and intent if your account has it). The map and city lookup are offline and free.

## Safety

Nothing is sent. Intros are drafts. Emails and phone numbers are never written to the page or the saved runs. Saved runs hold ZoomInfo data, so `.gitignore` keeps them out of this repo. The sample run is fictional.

## Credits for the map and the scans

- Map outlines: [Natural Earth](https://www.naturalearthdata.com), public domain
- City positions: [GeoNames](https://www.geonames.org), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), cut down to the columns this needs
- 3D scans: [Poly Haven](https://polyhaven.com), CC0
- [three.js](https://threejs.org), MIT. Grenze and Alegreya Sans, SIL Open Font License
