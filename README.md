# HEGEMON

[![CI](https://github.com/VABISMO/hegemon/actions/workflows/ci.yml/badge.svg)](https://github.com/VABISMO/hegemon/actions/workflows/ci.yml)
[![License: CC BY-NC-SA 4.0](https://img.shields.io/badge/License-CC%20BY--NC--SA%204.0-lightgrey.svg)](LICENSE)

Real-time world strategy on a real world map — pick an existing nation and command it.
Every country starts with its **real army, real economy, real arsenal and real alliances**,
the clock never stops (1 second = 1 game-day), and the combat model is **validated
against thirteen real wars** — from the Siege of Tyre (332 BC) to Ukraine (2022–).

![In-game map — real-time world war on real data](docs/gameplay.png)

## Features

- **Real-time with pause** — Baldur's Gate style: press `Space` to freeze the world and issue
  orders, speeds 1× / 2× / 4×. Auto-pause triggers for your battles, attacks on you, completed
  orders and battle reports (all configurable).
- **175 real nations** — every other nation is an AI that starts owning its own land with
  garrisons derived from **real armed-forces data** (personnel, tanks, aircraft, naval —
  IISS/SIPRI/World Bank). Three difficulties: **Easy** (passive neighbours), **Normal**
  (balanced opponents that react to you) and **Hard** (aggressive AIs that form coalitions
  against the leader).
- **Balanced starts (⚖)** — every country is ranked by real strength (military index +
  GDP) and the four super-powers (USA, China, Russia, India) start with **−15 % starting
  garrisons**: picking a giant is a handicap, not a free win. The SP, MP and join pickers
  show a ⚖ BALANCE badge when a super-power is selected; the other 171 nations — and
  every AI — start at their exact real figures.
- **Factions & orders (⚜)** — join one of **14 real organizations** at game start
  (Freemasonry, Sufi orders, Catholic orders, Orthodox brotherhoods, rabbinic networks,
  sanghas, party families…) whose footprints are grounded in where they actually operate
  (117 of 175 countries). One bonus by type, active only on its ground: faith networks
  **+15 % output**, esoteric orders **−10 % upgrades**, political movements **−10 %
  recruiting**. AI nations already belong to one; every dossier lists who operates there.
- **Continuous movement** — land borders plus **sea crossings** (Risk-style maritime hops)
  keep islands and opposite coasts connected; every march is a real route that burns
  logistics.
- **10 real resources** — oil, gas, cereal, livestock, fisheries, water, steel, minerals,
  manpower and GDP. Armies are built from what your land actually produces; a market converts
  surpluses.
- **Logistics** — marches burn rations and fuel upfront (FAO food baskets, EIA fuel ratios);
  every battle round spends shells, propellant and ammo. Run dry and the offensive stalls.
- **Realistic wars** — simultaneous fire with focus fire (air → artillery → armor → infantry),
  sides break at 40 % of their peak combat value (NATO doctrine), defenders get home-ground
  and fortification bonuses, and battles are validated against history (table below).
- **Reinforce mid-battle** — march units from any of your borders into a live assault or
  into a besieged garrison; defenders can evacuate and keep their units, losing only the land.
- **Missiles & missile defence** — build SRBM / cruise / MRBM / ICBM per territory and
  upgrade its BMD (level 0–5). Strikes are range-gated (real km), the target's missile
  defence rolls to intercept — better BMD stops more, longer-range tiers are harder to stop.
  Strikes attrit garrisons and destroy infrastructure, land **mid-battle on the live
  garrison**, and never capture land. Striking a nuclear heartland invites a nuclear response.
- **Foreign military bases** — 54 real bases (DoD/CSIS/IISS): forward missile launch sites
  that draw on your national stockpile, host-nation rent scaled by the host's GDP, and
  dossier intel on who is based where.
- **Battle history** — every finished battle is recorded: winner, rounds, losses of both
  sides and supplies burned per side (War Room → Battle history, last 50 kept).
- **Intelligence** — search any country and open its dossier: armed forces, production,
  current garrison, strategic arsenal, alliances, sanctions, trade ties, foreign bases.
  Colour the whole map by oil, cereal, military power… and check the world rankings.
  **Sanctions bite**: sanctioned nations pay 1.5× on the market to buy and get only
  0.7× when they sell.
- **Colour-blind safe** — the owner palette is optimised and machine-verified (402 checks)
  to stay distinguishable under protanopia and deuteranopia, with border patterns as a
  second identification channel.
- **Trade flows (who sells what to whom)** — every dossier lists **Exports to / Imports
  from — top partners** with real UN Comtrade/IMF DOTS shares valued in dollars (live
  World Bank totals, or a labelled GDP × openness estimate offline), plus SIPRI arms
  supplier/customer slices — all in the `trade_flows` schema the alliance layer builds on.
  The weekly `npm run data:sync` seeds that collection and `GET /api/trade-flows`
  serves it (with `?country=` filtering).
- **Alliances (🤝)** — propose a pact from any dossier: the **sect path** (same faction,
  may be free) or the **trade path** (direct flow or shared partner) opens the door —
  cross-sect with no trade is refused, with the reason shown. A pact grants a monthly
  resource exchange, **hard non-aggression** (ground + missiles, humans and AI alike)
  and shared battle reports; either side can **break** it for a 50-credit reparation.
  The AI proposes monthly by the same rules — emergent sect/trade blocs included —
  and its proposals wait in the Intel tab for Accept/Decline. The map gets a
  **🤝 My alliances layer** plus partner badges and tooltips.
- **Two skins** — classic dark "command center" (default) or a **pixel,
  Minecraft-inspired theme** (Press Start2P type, stone/planks/obsidian tiles generated
  by `scripts/gen-pixel-textures.mjs`, hard bevels, square everything) — one toggle in
  the nav/topbar, persisted per browser. The map and its colour-blind-tested palette
  stay untouched in both skins.
- **Security** — strict **Content-Security-Policy** on every response (no inline
  scripts, no eval), `Permissions-Policy` denying camera/mic/geo/payment, CSRF +
  origin checks on every mutation, per-actor rate limits, HttpOnly sessions.
  Full audit and policy rationale in [SECURITY.md](./SECURITY.md).
- **Live data** — the data API pulls World Bank indicators weekly (population, GDP, cereal,
  fisheries, water, military) into **MongoDB**, falling back to a bundled snapshot offline.
- **Accounts** — email/password (scrypt-hashed) or Google Sign-In; sessions are HttpOnly
  cookies. An account is required to play.
- **Multiplayer** — create a game on the home page and share the invite link (or list it
  publicly in the lobby); each player picks a country nobody has taken and takes over from
  the AI. One live world for everyone: orders sync instantly, and the **pause is shared** —
  anybody can hold it to think, and time only resumes when *nobody* holds it anymore.
- **Rankings** — public leaderboards on the landing: top players, top countries and the
  full match archive with per-game detail sheets (participants, winner, battles fought).
- **Two game modes** — pick at creation, solo or multiplayer:
  **Conquest** with a configurable victory share (10–90 %, default 50 %), or
  **Battle**: every country assigned to Side A/B with a live force-balancing
  editor (totals per unit type, missiles, GDP and a strength bar), no friendly
  fire, and the war ends only when one side is wiped out. The HUD shows
  `Side A56 % vs Side B44 %` instead of conquest progress.
- **In-game chat** — a discrete icon with an unread badge opens the team chat:
  sender colours, hover timestamps, “typing…” indicator,1–200 character
  messages enforced server-side, persisted with the room. No popups, ever.
- **Rules & guided tour** — a step-by-step walkthrough on first run, replayable anytime
  (`?` opens the rules reference with every formula, cost and cap).
- **Keyboard first** — `Space` pause, `1` `2` `3` speeds, `Enter` confirm, `Esc` close,
  `?` rules.

## Quick start

```bash
npm install
npm run server        # data API + MongoDB on http://localhost:4173 (optional)
npm run dev           # game on http://localhost:5173
# or: npm run dev:all # both together;  npm run preview  # serve the built dist/
```

Open **http://localhost:5173**, create your account and pick a nation.
Without the data server the game runs on the bundled snapshot.

The landing first asks **Single player / Multiplayer** — the matching form (nation picker
or the invite/lobby UI) appears in place, and the rankings live one section below.

Single-port production build:

```bash
npm run build && npm start   # → http://localhost:4173
```

Google Sign-In (optional): set `GOOGLE_CLIENT_ID` before starting the server.

## Multiplayer — one world, many homes

1. On the home page, section **Play with others**: name your game, pick visibility
   (public = listed in the lobby, private = link only), your difficulty and your country.
2. You get an **invite link** (`/g/<token>`) — share it. The host lands straight in the war.
3. Others open the link, sign in and choose a **country nobody has taken** (occupied
   nations are disabled); that country — and its side of the war — becomes theirs.
4. Play: the server runs the clock and the AI, everyone's orders land in the same world
   (visible in each other's War Room), and your selection/UI stays personal.

**Shared pause** works like a table of generals: `Space` (or the pause button) puts *your*
hold on the clock — everyone can keep issuing orders while frozen, but the world only
resumes when the **last** hold is released. The banner always says who is holding.

Multiplayer games persist on the server (they survive refreshes and closed laptops);
solo games still live in your browser.

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4173` | data API / production server port |
| `DATA_STORE` | auto | `file` forces the JSON store (used in CI), otherwise MongoDB when reachable |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017` | MongoDB connection string |
| `MONGODB_DB` | `realrisk` | database name |
| `GOOGLE_CLIENT_ID` | — | enables Google Sign-In |
| `CHROME_PATH` | puppeteer's own | Chrome binary for the e2e suite |

## Dependencies

**Runtime** — `react` + `react-dom` (UI), `d3-geo` / `d3-selection` / `d3-zoom` (map
projection, interaction), `topojson-client` + `world-atlas` (country geometry),
`mongodb` (optional store).

**Development** — `vite` + `@vitejs/plugin-react` (build), `puppeteer` (browser e2e),
`esbuild` (test bundling).

**CLI** (`pyproject.toml`) — `pyfiglet` (banner), `requests` (API client), `rich`
(formatted output).

Everything else is hand-written: engine, combat formulas, AI, auth (scrypt), server.

## CLI — `hegemon`

A pip-installable console client (banner included):

```bash
pip install -e .        # or: pip install --break-system-packages -e .

hegemon                 # banner + help
hegemon status          # data API / store health
hegemon serve           # start the data API in the foreground
hegemon sync            # pull fresh figures from the World Bank now
hegemon open            # open the game in your browser
hegemon wars            # historical war-validation table
hegemon countries       # list nations with key figures (--sort name|pop|gdp|oil|…)
hegemon dossier RUS     # full intelligence dossier for one nation
hegemon resources oil   # ranking of a resource
```

## Data: real numbers, weekly refresh

| Indicator | Source | Update |
|---|---|---|
| Population, GDP, cereal, fisheries, water | World Bank open API | live, weekly |
| Military personnel, military spending | World Bank / IISS | live, weekly |
| Oil, gas, proved reserves | EIA / OPEC | curated snapshot |
| Steel | World Steel Association | curated snapshot |
| Livestock, fisheries (extended) | FAO | curated snapshot |
| Minerals (iron ore + coal) | USGS geological surveys | curated snapshot |
| Tanks / aircraft / naval | IISS Military Balance | curated snapshot |
| Strategic arsenals (SRBM/MRBM/ICBM/cruise, BMD) | CSIS Missile Threat Project, IISS, SIPRI | curated snapshot |
| Foreign military bases | US DoD Base Structure Report, CSIS, IISS | curated snapshot |
| Alliances & sanctions | NATO/EU/CSTO/ANZUS… treaties, OFAC/EU/UN lists | curated snapshot |

```bash
npm run data:sync     # refresh now
# weekly cron:
0 6 * * 1 cd /path/to/hegemon && npm run data:sync
```

The API auto-syncs on boot when data is older than 6 days. Freshness and per-indicator
sources are visible in-game (database button in the top bar). The store is MongoDB when
reachable, otherwise a local JSON file — same interface. Full source tables:
[docs/DATA-SOURCES.md](docs/DATA-SOURCES.md).

## Testing — validated against real history, in CI

```bash
npm test              # … + balance + factions + tradeflows + diplomacy (see test:* scripts)
npm run test:e2e      # full browser test, single player (Chromium)
npm run test:e2e:mp   # multiplayer browser test — two isolated sessions
```

Every push runs the whole suite plus a production build and the Chromium e2e on GitHub
Actions (`.github/workflows/ci.yml`) — the badge above is live.

`npm run test:wars` replays **thirteen real wars** through the combat engine and asserts the
predicted duration lands within ±2.5× of history:

| War | Real | Predicted | Ratio |
|---|---|---|---|
| Battle of France (1940) | 46 d | 48 d | 1.04× |
| Gulf War ground offensive (1991) | 5 d | 8 d | 1.60× |
| Six-Day War (1967) | 6 d | 12 d | 2.00× |
| Battle of Stalingrad (1942) | 183 d | 76 d | 0.42× |
| Battle of Normandy (1944) | 77 d | 68 d | 0.88× |
| Battle of Kursk (1943) | 49 d | 68 d | 1.39× |
| Russia–Ukraine war (2022–) | 1750 d | 1132 d | 0.65× |
| Iran–Iraq war (1980–88) | 2890 d | 1220 d | 0.42× |
| Korean War (1950–53) | 1128 d | 792 d | 0.70× |
| Siege of Tyre (332 BC) | 213 d | 196 d | 0.92× |
| Siege of Jerusalem (70 AD) | 147 d | 100 d | 0.68× |
| Fall of Constantinople (1453) | 53 d | 28 d | 0.53× |
| Battle of Verdun (1916) | 300 d | 400 d | 1.33× |

- `test:smoke` — 4000 simulated days with 175 nations: income accrual, exact costs,
  training capacity, victory detection, invariants.
- `test:battles` — 64 semantic assertions: supremacy, home advantage, focus fire, break rule,
  durations, estimate monotonicity, auto-commit, logistics, nuclear deterrence, reinforce
  rules, battle history.
- `test:missiles` — 67 assertions: range gates, BMD interception (deterministic
  contract: an intercepted strike deals zero damage), production, BMD upgrades,
  foreign-base launches, mid-battle strikes.
- `test:actions` — 61 checks sweeping **every** action type through the layer that
  ships to the server: ownership refusals, object commitment, pause holds, report
  scoping, battle-mode sides, totals/auto-balance.
- `test:balance` — 40 checks for balanced starts: super-power tier ranking (exactly
  4 of 175), garrison scaling maths, createGame/addHuman hooks, and the contract
  that an ordinary pick starts byte-identical to the real garrisons.
- `test:factions` — 48 checks for B2: footprint data integrity (every territory
  playable), type/footprint/kind gates on all three bonuses, exact discounted costs,
  AI auto-assignment, join/migration paths.
- `test:tradeflows` — 39 checks for B3/B5 (incl. the weekly seed + store roundtrip): the `{seller, buyer, goods, value_usd,
  year, source}` schema, valuations (live WB vs labelled offline estimate), SIPRI
  arms slices, partner sorting and the `tradeBetween` gate for B4 alliances.
- `test:diplomacy` — 59 checks for B4: both alliance paths (sect/trade + refusals),
  proposal rules with AI parity, non-aggression gates (ground/missiles/AI — paired
  control test), the monthly exchange, breaking with reparations, shared battle
  reports, the action whitelist and save migration.
- `test:colors` — 402 checks: every palette pair under simulated protanopia/deuteranopia.
- `test:e2e` — 63 checks in real Chromium: theme toggle, entry choice, ⚖ balance badge, ⚜ faction picker, valued trade lists, full diplomacy flow (propose → pact → break → locked path), 🤝 map layer + partner badge, mode picker + victory slider,
  landing, mandatory auth, guided tour, refresh persistence, map, tooltips, recruitment,
  intel, data layers, time controls, attack dialog (missiles + no-scroll). Zero console errors.
- `test:e2e:mp` — 33 checks across **two isolated browser sessions**: creates a **Battle**
  game end-to-end (side editor → invite link → join with side cards → HUD meter), shared
  world tick, cross-client order sync, shared pause, chat round-trip (badge → receive →
  reply). Zero console errors. Both e2e suites clean up their test accounts so the
  rankings stay pristine.

## Architecture

```
src/game/        real-time engine: engine.js (tick, orders, battles, economy),
                 state.js (shared state utilities — leaf module),
                 arsenal.js (missile launch/production/impact), sides.js (battle
                 modes), plus AI, combat formulas, geometry, diplomacy, sanctions
src/data/        bundled snapshot (offline fallback) + loader (DB first)
src/ui, src/components   design system, SVG icon set, landing, map, panels, modals
server/          REST API (node:http), MongoDB/file store, World Bank sync, auth
scripts/         smoke / battle / war-validation / colour-blind / missile / e2e suites
docs/            screenshots + data-source tables
hegemon_cli/     pip console client (`hegemon`)
```

See `CHECKLIST.md` for the verification checklist and `BACKLOG.md` for planned features
(national politics, sects, trade-flow alliances…).

## License

[CC BY-NC-SA 4.0](LICENSE) — free to use, study, share and adapt for **non-commercial**
purposes, with attribution and the same license for derivatives. See [LICENSE](LICENSE).
