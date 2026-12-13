---
name: partner-radar
description: Find the best partnership opportunities for a company using the ZoomInfo MCP, and show the run live on a visual radar page. Use when the user types /partner-radar <domain>, or asks to "run partner radar", "find partners for", or "who should <company> partner with".
---

# Partner Radar

Given one seed company (a domain or name), find 5 companies that sell to the same buyers but do not compete, score them, find the right person at each, and draft a short intro to each. Every step updates `radar/run.json`, and the page at http://localhost:8765 animates as the run works. The page is what people watch in the demo video, so push updates often and keep the text on it short and plain.

## Ground rules

- Every company, number, signal and contact on the page must come from a ZoomInfo MCP result in this run. Never invent or "fill in" companies or people. If a step returns nothing, say so on the page and carry on.
- The partner categories in step 3 are Claude's own suggestions. That is the one place Claude's judgment shows up, and the page labels it that way.
- Never write an email address or phone number into run.json, the report or the chat. `push.py` strips them anyway. Names and job titles only.
- Intros are drafts. Never send anything, never add anything to a CRM or a ZoomInfo audience.
- Plain words, short lines, no em dashes, in everything that lands on the page.
- Credits: the free tools come first. Paid calls are capped (see the budget below). Before the first paid call, say the estimate in one line and wait for a yes, unless the user's message already said go ahead or included `--yes`.

## Before the first step

1. Check the ZoomInfo MCP tools are available (a tool list that includes ZoomInfo tools such as Search Companies, Enrich Companies, Search Scoops). They may come from the ZoomInfo connector in the user's Claude settings or from the ZoomInfo plugin; either works, and one needing sign-in doesn't matter if the other answers. If neither is there, stop and tell the user to connect ZoomInfo under Connectors in Claude's settings. Do not continue with made up data.
2. Make sure the page server is running: if nothing answers at http://localhost:8765, start `./serve.sh` in the background from the project folder. Tell the user to open http://localhost:8765 (the 3D board) in a browser next to the terminal.
3. Start a fresh run: `python radar/push.py init <domain>`

## How to push updates

On this Windows PC the command is `python`. On a Mac, use `python3` instead. Use the Bash tool for these commands, not PowerShell.

Run push.py with a JSON patch on stdin, from the project folder:

```bash
python radar/push.py <<'JSON'
{"stage": {"id": "candidates", "status": "running", "detail": "Searching trades payments"},
 "log": {"tool": "Search Companies", "note": "Trades payments and financing"}}
JSON
```

- `stage`: `{id, status, detail}`. Stage ids in order: `understand`, `competitors`, `categories`, `candidates`, `signals`, `score`, `contacts`, `intros`. Status is `running` or `done`. Set the next stage to `running` as soon as the last one is `done`.
- `log`: one entry per MCP tool call, `{tool, note}`. Add `"credits": {"data": N}` for Enrich calls (N = new records enriched) or `"credits": {"workflow_calls": 1}` for Account Research. A log without credits counts as a free call.
- `append`: `{"candidates": [...]}`, `{"competitors": [...]}`, `{"categories": [...]}`. Deduped by domain.
- `set_candidate`: `{domain, ...}` to update one candidate with `score` and `breakdown`, `signal`, or `evidence`. Accepts a list. Each field you send replaces the old one, so send the full `evidence` list every time.
- `partner`: `{domain, ...}` merges into the top partners. Accepts a list.
- `seed`: replaces the seed block.
- `error`: a short reason, if the run has to stop.

Push after every tool call. Small, frequent pushes make the video move.

## The steps

### 1. understand
- Run **Account Research** on the seed (log with `workflow_calls: 1`) and **Enrich Companies** for the seed (log with `data: 1`).
- Push `seed`: `{name, domain, industry, employees, revenue, hq, summary, icp}`. `revenue` reads like "$18M est. revenue". `icp` is one line on who they sell to. Add `offices: ["City, State, Country", ...]` for the seed's other offices if ZoomInfo or its own website lists them (never guess): the treasure map draws each partner's route from the nearest one. Write `hq` as "City, State" or "City, State, Country", from ZoomInfo: the page opens on a real map and the king stands at that city. Detail line: what they do, size and city in under 60 characters.

### 2. competitors
- **Find Similar Companies** for the seed. Take up to 5 that are direct competitors (same product for the same buyer).
- Push `append.competitors` as `{name, domain}`. They walk on as black pieces, get knocked off the board, and are listed as ruled out.
- Then set aside companies the seed **already partners with**. Account Research often names some. Also read the seed's own public integrations or app marketplace page, if it has one. This is the only step that looks outside ZoomInfo. Push `existing: ["Name", ...]` with up to 9 names that would otherwise have been good candidates, and say the count in the detail line. Never add any of them as candidates. If there is no such page, skip this and don't guess.

### 3. categories
- From the seed's research, pick 4 to 6 adjacent categories: businesses that sell to the same buyer, are not competitors, and have a reason to want this seed's customers (payments, suppliers, insurance, associations, marketplaces, complementary software, and so on).
- Push `append.categories` as `{name, why}`. Keep each name under 32 characters. One push per category, a beat apart.

### 4. candidates
- Use **Lookup** to get valid filter values (industries, locations, size ranges), then **Search Companies** once per category, near the seed's markets. Do not set `redeem`, so search stays free.
- Keep 3 to 5 per category, 15 to 25 in total. Push each category's results as soon as they come back: `append.candidates` with `{name, domain, category, employees, hq}`, where `category` matches a category name exactly. `hq` is "City, State" (add the country outside the US and Canada) exactly as ZoomInfo gives it. `push.py` turns it into a map position offline, so never send coordinates yourself. If ZoomInfo gives no city, leave `hq` out: the piece waits on the rim.

### 5. signals
- **Search Scoops** for the candidates (funding, leadership changes, expansions, launches, layoffs) from the last 6 months. Also run **Search Intent** for topics close to what the seed sells. Both are free. Search Intent only works if the account has intent topics: Lookup `intent-topics` first. If it returns none, log that and carry on with scoops and news. Never claim intent was used when it wasn't.
- Scoops can't be filtered by company name, and a search on the name matches other companies too. Check the company on every result before you use it. If the tool says it is rate limited, send fewer searches at once.
- For candidates with no scoop, **Enrich Company Signals** gives company news as well. It costs 1 credit per new company, and after that Enrich Companies is free for the same company, so run it on your likely top 10 now and don't pay twice.
- Read the bad news too. A lawsuit, a regulator's fine or a fresh deal with a direct competitor should lower the timing score, and belongs in `evidence`.
- For each candidate with a useful scoop, push `set_candidate` with `signal: {type, text, date}`. `text` is one plain line under 70 characters. `date` is YYYY-MM-DD.
- Keep every useful result as evidence: `set_candidate` with `evidence: [{type, source, text, date}]`. `type` is one word (Funding, Leadership, Expansion, Launch, Hiring, Intent, News, Layoffs, Company). `source` is the exact ZoomInfo tool the fact came from. `text` is one plain line under 70 characters. Leave `date` out if the tool gave none. The page shows this list under "What ZoomInfo told us", so every line must be traceable to a tool result from this run.

### 6. score
A good partner passes three tests: it sells to the same buyers, it doesn't compete, and it has a reason to say yes now. Competitors and existing partners are already out, so the score ranks the rest. If the user gave a goal, let it guide the scoring: for **expansion**, `geo` rewards being strong in the places the seed wants to reach; for **cross-sell**, lean on `overlap`; for **referral**, favour companies their buyers already ask for advice.

Score every candidate out of 100:
- overlap, 0 to 40: how much their customers look like the seed's customers
- size, 0 to 20: similar or bigger enough to matter, not so big they won't care
- geo, 0 to 15: same countries and regions
- signal, 0 to 25: a recent funding round, partnerships hire, expansion or launch scores high; layoffs or nothing recent scores low

Then:
- Push `set_candidate` with every candidate's `score` **and** `breakdown: {overlap, size, geo, signal}` in one patch (the pieces march toward the king together). Every candidate needs a breakdown, not only the top 5: the "What matters most to you?" sliders re-rank the whole field from it, and it explains why a company missed. The four numbers must add up to `score`.
- **Enrich Companies** for the top 10 only (log `data` = the count of new records). Then **Enrich Company Signals** for the top 5 (hiring, funding, news). Add what both calls return to each company's `evidence`, aiming for 3 or 4 lines of different types per top partner.
- Re-score if enrichment changed anything, then push the top 5 as `partner` entries: `{rank, name, domain, category, score, breakdown: {overlap, size, geo, signal}, reason, signal}`. `breakdown` must add up to `score`. `reason` is two plain sentences on why they fit. Add `play: {type, why}`: `type` is `cross-sell` (each sells to the other's customers), `expansion` (they open a place or a kind of customer the seed doesn't reach) or `referral` (buyers trust them and they can send people over), and `why` is one plain sentence from the facts in this run.
- If an Enrich Companies result includes a logo link, add it with `set_candidate` as `logo: "https://..."`. `push.py` saves the picture inside the run. Use only a link ZoomInfo returned: never search the web for one or guess it, and don't spend a credit to get it. Then run `python radar/push.py logos` once: it fills the gaps with the icon from each company's own website, and prints which are still missing. Those show initials.

### 7. contacts
- For each top partner, **Search Contacts** (free, without `redeem`) with the company's id and titles such as Partnerships, Strategic Partnerships, Business Development and Strategy. Prefer an accuracy score of 90 or more and a recent valid date. **Find Recommended Contacts** (free) can help too, but it learns from past activity on the account, returns no names, and on a new account suggests mostly finance and HR. Do not enrich contacts by default; only if the user asks, and never put an email or phone on the page.
- Push one `partner` update per partner with `contact: {name, title}`.

### 8. intros
For each partner push `partner` with:
- `intro`: `{subject, body}`. Under 110 words, starts "Hi <first name>,", opens with their signal, says what the seed does in one line, proposes one concrete joint idea, asks for a 20 minute call, signs off "Thanks,\n[Your name]". No em dashes.
- `joint_offer`: one sentence describing the joint offer.
- `agenda`: three short bullets for a first call.

### Finish
1. `python radar/push.py finish` (prints the saved run path under `radar/runs/`).
2. `python render.py <that path>` to write a standalone report in `reports/`.
3. `python treasure.py <that path> --pdf` to make the treasure map dossier, the version to hand to a client. Add `--by "Firm name"` if the user gave one, and `--full-names` only if they ask for it.
4. In the chat, list the 5 partners in one line each (name, score, the signal), the credits used, and the paths of the report and the treasure map. Remind the user the intros are drafts.

## Credit budget

A normal run spends about 16 data credits (1 seed enrich, 10 candidate enriches, 5 signal enriches) and one Account Research call. Search, Lookup, Find Similar Companies, Search Contacts, Find Recommended Contacts, Search Scoops and Search Intent are free. Re-enriching the same company within 12 months is free. Never enrich more than 10 candidates in one run.
