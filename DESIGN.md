# Partner Radar design system: the map room

One idea runs through every screen: **a commander's map table.** Partnerships are a campaign. You look at the field, rule some pieces out, and decide who to approach first. The tool does the scouting, and a person makes the move.

## What each thing on the board means

| On the board | What it means |
| --- | --- |
| The sign on the big brass base | Your company, standing at its headquarters. The king if you press `L` |
| Where a company stands, map view | Its real headquarters. A gold thread leads back to the city if it had to step aside. On the rim: city unknown |
| Distance to your company, fit view (`V`) | The fit score. Closer is better. The rings are fit 90, 75, 60 and 45 |
| A slice of the board, fit view | A partner category. Its name is lettered on the leather rim |
| Small sign | A company found in ZoomInfo. As chess pieces (`L`), grey means not scored yet and brass means scored |
| Big sign with a number | Picks 1 to 5. As chess pieces: queen, rook, rook, bishop, knight |
| Red flag | Fresh news, so now is a good time |
| Red line | An intro from you to them |
| Dotted trail | Where a piece just marched from |
| Black pieces on the table | Competitors, ruled out |

## Colour: every colour has one job

| Name | Value | Job |
| --- | --- | --- |
| Ink | `#10171d`, `#18222a` | Panels |
| Wool | `#3d556d` | The board in the fit view |
| Land, sea | `#4f5a49`, `#16293a` | The real map |
| Bone | `#ece6d6` | Text, and your side of the board |
| Brass | `#d6a94f` | Data: scores, counts, the rim |
| Signal red | `#ff6b4e` on ink | News and timing. Nothing else is red |
| Smoke | `#9fadb6` | Quiet text |

The saved report uses the same names on a light background (the `body.paper` block in `radar/index.html`). Press `D` to switch.

## Type

- **Grenze** for titles, names and numbers. It is a cross between a roman and a blackletter, so it feels like an old map without being hard to read.
- **Alegreya Sans** for everything else.
- Six sizes and no others: 0.95, 1.1, 1.4, 2, 3 and 5.4 rem, plus the caption at 2.35 rem (45 px at 1080p). One rem is 1% of the window's width.
- Sentence case. No all-caps labels, no pills, no rows of identical rounded cards.

Both fonts are free under the SIL Open Font License, from Google Fonts.

## The scale bar

The alternating blocks on a map's distance scale are the signature. They are the run's progress bar, the fit bars, the sliders, the edge of every panel and the border of the 3D map. A new screen should use it and should not invent another motif.

Spacing has six steps: 0.25, 0.5, 1, 1.5, 2.5 and 4 rem. Corners are square. Only rank tokens are round, because they are tokens.

## One voice

The large caption at the bottom left is the only place the tool speaks. It names the step, announces the picks and explains every slider change. Most people watch feed video with the sound off, so the story has to work from the caption alone.

## The simulation

The fit score has four parts: same buyers (40), right size (20), same region (15) and good timing (25). Each slider multiplies how much its part counts: 0, 0.5, 1, 2 or 4 times. The result is scaled back to 100. With every slider on Normal, the scores are exactly the run's own. Nothing new is fetched, so it costs no credits.

## Motion

Pieces drop, march, hop and fall like real objects. Nothing on the panel moves unless the data changed or you did something. People who ask their computer for less motion get very little.

## Small surprises

- The coffee cup on the table carries the Juniply mark. Click it.
- Click the king three times.
- Type the old cheat code: up, up, down, down, left, right, left, right, B, A.
- Pick up any piece and try to drop it somewhere better.

## Where the 3D objects come from

All scans are from [Poly Haven](https://polyhaven.com), free under CC0 with no credit required: the chess set, compass, binoculars, sword, horse statue, candles, goblets, books, the stone hall, wood, wool and leather. They live in `radar/assets/`. The map is drawn from Natural Earth outlines (public domain), with city positions from GeoNames (CC BY 4.0), in `radar/assets/geo/`. The Juniply mark is in `radar/assets/juniply.svg`.

## Shots worth recording

1. The title card, while the hall fades in.
2. Competitors knocked off the board.
3. The field landing on real cities, the five promotions, then `V`: the whole map marches into order of fit.
4. Open pick 1. Point at the evidence: each line has its ZoomInfo tool and date.
5. Click a piece that missed, then "Try it on the board". This is the moment to slow down for.
6. The end card (`E`).

## Signs and crests

Every company stands as a framed sign with its logo, or its colours and initials if there is no logo. The page trims the empty edges off each logo and matches the sign to its background. `sign()` in `index.html` draws it.

Press L (or add `?logos=0`) for the chess set instead. There, every company carries a shield, so no two pieces look alike. The company's name picks the field colour, the mark (chevrons, bars, checks, dots, waves or a lozenge) and the initials. `crest()` in `index.html` draws it once, and the board, the list and the dossier all use that drawing. No crest uses red, because red means fresh news.

Logos are only there to identify the companies a run finds. Real runs and their logos stay out of this repo.
