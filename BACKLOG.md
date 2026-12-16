# HEGEMON — Backlog (post-v1)

Features agreed with the user for **version 2**. v1 shipped → **B1–B5 all implemented ✅** (B1 balance, B2 factions, B3 trade flows, B4 alliances, B5 support).

## B1. Choose your country at game start ✅ IMPLEMENTED (2026-12-16)

- **Done**: the pickers already existed in real-world mode (SP setup, MP create,
  MP join — every other nation stays its own AI power, so "the rest" needs no
  dealing). **Balance compensation** is new: `src/game/balance.js` ranks all175
  countries by real strength (military index + GDP); the **top four (USA, China,
  Russia, India) start with ×0.85 garrisons (−15 %)** on human seats only —
  applied in `createGame` (host/SP) and `addHuman` (MP join), never on AI.
  ⚖ BALANCE badge on all three pickers (the SP dossier previews the scaled
  garrison), rules-panel section, public start-log line, `handicap` persisted
  with saves. Contract: an ordinary pick starts byte-identical to before.
- **Tests**: `scripts/balance-tests.mjs` (40 checks, in `npm test`), smoke
  compensated-seat assertion, MP-API +5, e2e-SP +3, e2e-mp +2.

## B2. Factions / sects (real organizations per territory) ✅ IMPLEMENTED (2026-12-16)

- **Done**: `src/data/factions.js` — **14 real organizations** with curated,
  verified footprints (`territories` = countries where each actually operates;
  258 entries, 117/175 playable countries; types `esoteric`/`religious`/
  `political`, colours + real-world blurbs). Chosen **at game start** in all
  three pickers (SP setup `#faction`, MP create `#mp-faction`, join
  `#join-faction`; `None` default = byte-identical for existing flows) with a
  shared `SectCard` (blurb, footprint size, exact bonus, "bonus active here"
  match check). **Bonuses by type, gated by footprint AND kind**
  (`src/game/sects.js`): religious **+15 % output** in matching territories
  (folded into the `computeIncome` base), esoteric **−10 % upgrade costs**
  (`queueUpgradeFor`), political **−10 % recruitment costs**
  (`queueRecruitFor`) — prices in the UI computed through the SAME
  `discountedCost` as the engine, plus a `⚜` active chip on the territory.
  AI seats get a **real footprint faction at creation** (deterministic hash —
  no randomness, client/server agree) so the B4 same-sect path has data for
  everyone; joiners replace their seat's faction via `addHuman(…, sect)`;
  `migrateSave` backfills `sect: null` (old saves play without factions).
  Server validates the key on create **and** join (`400 Unknown faction.`).
  Transparency: start/join log lines, Intel dossier section "Factions operating
  here (real footprint)" with a `yours` chip, Rules section.
- **Note**: "espionage" from the original examples is deferred (no such system
  yet); the two other example bonuses are implemented as the upgrade/recruit
  discounts above.
- **Tests**: `scripts/faction-tests.mjs` (48 checks, in `npm test`), MP-API +9,
  e2e-SP +5, e2e-mp +2.


## B3. Trade-relations database ("who sells what to whom") ✅ IMPLEMENTED (2026-12-16)

- **Done**: `src/game/tradeflows.js` — the `trade_flows` schema exactly:
  `{seller, buyer, goods, value_usd, year, source}`. Goods flows from the real
  curated UN Comtrade/IMF DOTS top-partners shares (`trade.js`), valued as
  share × World Bank direction totals; arms flows from the SIPRI-style
  supplier/customer shares (`arms.js`), valued as `arms % of trade` split by
  partner share; dated `2023`, sourced per row. `flowTotals` prefers the live
  WB exports/imports (weekly sync) and falls back to the documented offline
  estimate **GDP × trade openness ÷ 2**, flagged in the source label
  (`goodsEst`/`armsEst`) so an estimate never pretends to be live.
  Helpers: `exportPartners`/`importPartners` (valued + sorted),
  `fmtUsd`, and **`tradeBetween(a, b)` → {direct, shared}** — the exact gate
  B4's trade-path alliance will read (direct flows deduped across both
  directions + common trade partners).
  UI (the spec's trade tab): the Intel dossier shows **"Exports to / Imports
  from — top partners"** lists — partner · share bar · dollar value · % — with
  the year + source note under them (and the SIPRI arms chips were already
  present). Collection seeding + endpoint (`trade_flows` in the store, same
  weekly-sync pattern) is deferred to **B5** where the seeding scripts live.
- **Tests**: `scripts/tradeflow-tests.mjs` (32 checks, in `npm test`) + e2e
  dossier check (valued lists present).
- DB: `trade_flows` → { seller, buyer, goods, value_usd, year, source }.
- Real sources to wire in v2: **UN Comtrade** (goods trade), **SIPRI** (arms transfers), **IEA/EIA** (energy flows).
- UI: trade tab on a country → "exports to / imports from" lists; used to derive **alliances**.

## B4. Alliance system ✅ IMPLEMENTED (2026-12-16)

- **Done**: `src/game/diplomacy.js` (engine re-exports the whole API) —
  `alliancePathFor` implements the backlog's **two gates**: the **sect path**
  (same faction; free offers allowed — "your sect decides which path is open")
  and the **trade path** (direct flow or shared trade partner through B3's
  `tradeBetween`); different sects WITHOUT trade are refused with exactly the
  spec's reason ("cross-sect alliances require a trade route"). Battle mode
  has no pacts (the other side is the enemy).
  An alliance record `{a, b, path, res, perTurn, days, untilDay}` grants:
  **periodic resource exchange** — installments land on month boundaries in
  `tick` (each crossed month, capped by funds, shortfall logged); **non-
  aggression** — `areAllied` hard-gates `startAttackFor`, `queueMissileFor`
  and `strikeOptions` for players, and `aiAttack` skips allies (verified by a
  paired control test: the same AI invades its neighbour, then never does
  with pacts in place); **shared vision** — allied humans receive each
  other's battle reports (queue + modal filter + advance rights; the pause
  stays with participants only). **Breaking** (either side) ends it at once
  with a **50-credit reparation** to the former ally (capped by the breaker's
  holdings) and both a public log line and the diplomacy log.
  **AI obeys the same rules**: `aiDiplomacy` runs once per AI per month,
  scores candidates by affinity (same sect ≫ direct trade > shared partner),
  and proposes through the SAME `proposeAllianceFor`/`aiAccepts` gauntlet
  (path, `minOfferFor` — sect0 / trade ≥1 —, capacity of3); AI↔AI pacts
  form emergently (observed live: an orthodox sect bloc of four), AI→human
  proposals park as **pending** with an Intel-tab badge for Accept/Decline.
  Surfaces: `AllianceDialog` (path chip, locked-path explainer, offer +
  duration + totals, accept/decline/break), Intel → **Diplomacy** section
  (propose on the selected country, incoming proposals, my pacts, log tail),
  neighbour `Ally` chip, AttackDialog guard, Activity `Diplomacy` filter.
  Client and server share one path through the action whitelist
  (`propose`/`respond`/`breakAlliance`); `migrateSave` backfills an empty
  container so old saves simply start unpacted.
- **Tests**: `scripts/diplomacy-tests.mjs` (59 checks, in `npm test`),
  MP-API +9, e2e +6 (propose → pact → break → locked path).
- Ally with a territory (or bloc) in exchange for resources (or free, if conditions align).
- An alliance = periodic resource exchange + non-aggression + shared vision; can be broken (with penalty).
- **Who you can ally with is gated by two paths:**
  1. **Trade path**: you already have trade flow with them (or share a trade partner) → trade-based alliance.
  2. **Religious/sect path**: same or compatible sect → religious-based alliance (different sects block or penalize it).
- Your chosen sect (B2) decides which path is open/cheaper. Cross-sect alliances require a trade route instead.
- AI must propose/reject alliances using the same rules; alliance UI: proposal modal (offer X resources/turn, duration, terms).

## B5. Supporting work ✅ IMPLEMENTED (2026-12-16)

- **Data seeding (same weekly pattern as v1)**: `buildTradeFlows` flattens
  the whole country dataset into `trade_flows` rows
  (`{seller, buyer, goods, value_usd, year, source}`); `npm run data:sync`
  regenerates the collection after every World Bank refresh and records
  `meta.tradeFlows`; a generic store facade (`allOf`/`replaceAllOf`) writes
  it to either backend; public **`GET /api/trade-flows`** serves it (with
  `?country=` filtering, deriving on the fly when the store is cold).
- **Diplomacy log**: shipped with B4 — ledger in Intel → Diplomacy (last
  entries) + the Activity `Diplomacy` filter; verified here end-to-end.
- **Alliance badges on the map**: the **`🤝 My alliances` data layer**
  (my colour stays, partners glow `#34d399`, the rest dims), a **🤝 marker
  badge** with "Allied with you — non-aggression" on every partner's
  territory, and `· 🤝 allied` in the hover tooltip.
- **Save/load of diplomacy state**: rides the game state (SP localStorage +
  MP rooms) with the B4 `migrateSave` backfill — a JSON roundtrip and the
  migration defaults are asserted in the test suites.
- **Tests**: `tradeflows` +7 (**39/39**, incl. a real `runSync` seeding
  1418 rows into an isolated store), MP-API +2, e2e +3.
- Data seeding scripts for Comtrade/SIPRI snapshots (same weekly-sync pattern as v1).
- Diplomacy log + alliance badges on the map.
- Save/load of diplomacy state.

---
Reminder from user: *"deben ser posibles solo por vía comercial o religiosa según la secta"*

## B6. Missiles & anti-missile systems ✅ IMPLEMENTED (2026-09)
- **Done**: `src/data/missiles.js` (34 real holders), mechanics in `src/game/missiles.js` + `queueMissileFor`/`resolveMissileImpact` in engine (range-gated strike, BMD interception by tier difficulty, garrison attrition, infrastructure damage, nuclear-heartland refusal, treaty-ally refusal, monthly5% restock), AI softens targets before attacks, UI: Arsenal 'Strategic arsenal' + Intel dossier section + Country-tab launch panel + Rules entry, tests `scripts/missile-tests.mjs` (55 checks).
- **Done (batch5)**: **Reinforce bug fixed** — `queueMoveFor`'s guard `bt.from === from` refused marches from the assault ORIGIN (where the leftover garrison sits — exactly what the Reinforce button targets), failing silently; now only the BESIEGED DEFENDER's garrison is locked (evacuate via War Room). UI hardening: MoveDialog explains 'will join the live assault' + explicit errors for the two refused cases (no more silent refusals), Reinforce button only appears when YOU own the assault (third-party wars show a 'Battle' chip), friendly rows under siege show Reinforce (defender flow). Bonus fix: `armyStr` printed '2 undefined' for navals (missing `naval` label). Verified end-to-end in browser: attack → Reinforce → March queued → 'Reinforcements join the assault on Ukraine (1 art)'. Battle tests:64 checks.
- **Done (batch4)**: **persistent battle history** — `s.history` (last50) records every finished battle: day, attacker→defender, territory, outcome (conquered / defense held / withdrew / evacuated / nuclear response / annulled), rounds, losses of BOTH sides and supplies burned per side (per-side `spendA`/`spendD` split from the old merged `spend`). Shown in War Room → 'Battle history'; the battle report modal now also shows both sides' losses + supplies burned. `dStart` snapshot added at battle creation for exact defender losses (mid-battle missile strikes included). Backfilled in `migrateSave`. Battle tests:58 checks.
- **Done (batch3)**: missiles are now VISIBLE everywhere — garrison panel chips (stock + BMD level), map army-badge pill with quantity (fmt), hover tooltip row ('Missiles:200 SRBM · …'), War Room battle card shows incoming strikes with landing time. Battle integration proven by test: a strike on a besieged territory kills the LIVE garrison mid-battle (defender rounds read `territories[to].army`) and the log flags 'MID-BATTLE'. Missile tests:62 checks.
- **Done (batch2)**: **production** — Country-tab 'Missiles & air defence' section builds SRBM/Cruise/MRBM/ICBM and upgrades BMD (per territory, paid upfront, order → delivery; `queueMissileBuild`/`queueBmdBuild`); **foreign bases** — `src/data/bases.js` (54 real bases) + `src/game/bases.js`: forward launch sites (range from the base, stock from home arsenal), host-nation rent in income, Intel dossier sections. Also fixed a centroid regression (France→Spain, Russia→Siberia) by moving `centroidFor` to d3's antimeridian-clipping pipeline.
- **Remaining polish**: capital-based distances instead of outline-minimum; missile diplomacy (arms-control treaties); UI range preview on the map.
**Separate two strategic capabilities: STRIKE (missiles) vs DEFENSE (anti-missiles).**
- **Missile tiers by range** (real inventory per country):
  - Short-range ballistic (SRBM, <1,000 km) — e.g. Scud-heritage, Iskander-M, Fateh-110, ATACMS.
  - Medium-range (MRBM/IRBM, 1,000–5,500 km) — e.g. DF-21/26, Shahab-3, BrahMos, Redut/Dzhunhar.
  - Long-range (ICBM/SLBM, >5,500 km) — e.g. Minuteman-III, Sarmat, DF-41, Bulava, Trident II.
  - Cruise missiles counted separately (Tomahawk, Kalibr, Storm Shadow, Javelin-class etc.).
- **Sources** (same curated-snapshot pattern as `military.js` / `arms.js`):
  - **IISS Military Balance** (annual order-of-battle, launchers + warheads estimate).
  - **CSIS Missile Threat Project** (range, launcher, accuracy tables — the canonical open database).
  - **SIPRI Yearbook** (inventory & expenditure estimates).
  - **UN Register of Conventions / NSG-7 statements** (declared stockpiles).
  - Coverage: ~40–50 countries with real arsenals; everyone else = 0 (that IS the real data).
- **Anti-missile (BMD) capability per country** (separate stat!):
  - Patriot PAC-3, THAAD, Aegis/SM-3, Iron Dome, Arrow-3, S-400/500, HQ-9, Barak-8, Mamba/SAMP-T…
  - Sources: CSIS + IISS + manufacturer/DoD declarations → `bmd` field: { level: 0–5, coverage: 'strategic'|'regional'|'point' }.
- **Gameplay split (why separation matters):**
  - **Strike value**: reach = range tier → can hit any enemy territory within range WITHOUT a land border (first true power-projection tool for landlocked/isolated nations).
  - **Defense value**: BMD level rolls to intercept incoming missile strikes (and optionally air raids) — a country with high strike but low BMD is vulnerable to retaliation.
  - Counter-play matrix: missiles > no BMD (devastating) · missiles vs high BMD (attrited) · BMD alone never wins wars (it only negates).
  - Nuclear heartland rule (existing `nuclear.js`) composes: nuclear-armed + long-range = full deterrent; conventional MRBM strikes stay conventional.
- **UI**: Intel dossier section "Strategic arsenal" (tiers + ranges on a small range-bar), Arsenal panel "Missiles" tab with launch/intercept odds, Rules panel entry.
- **DB**: `missiles` collection → { country, srbm, mrbm, icbm, cruise, bmd_level, bmd_systems, source, year }; weekly sync optional (change is slow — annual snapshot fine).

Reminder from user: *"¿no hay datos de misiles medio y largo alcance? ¿y de sistemas antimisiles? ¿no deberíamos tener capacidad de misiles y antimisiles por separado para la estrategia? ¿existen los datos de todos los países? — apúntalo para cuando termines."*

## B7. Multiplayer ✅ IN PROGRESS (2026-12)

Real games between humans, each from their own home, on one server.

- **Lobby (home screen)** — create a game (name, public/private, difficulty, country);
  public games are listed on the web, private ones are joinable only via invite link
  (`/g/<token>`).
- **Join** — signed-in players pick a country that is not in use and take control of it
  (the AI player flips to human).
- **Shared pause** — every player can hold the pause; the world only resumes when
  **no** player holds it. Anyone can issue orders while paused; nobody can unpause
  while somebody else still holds (`clock.holds = [{by, reason}]`).
- **Server-authoritative** — the engine (pure ESM, DOM-free) runs in `server/games.js`
  behind an esbuild bundle; clients only send whitelisted actions
  (`src/game/actions.js`) and poll the state (gzip, rev-gated).
- **Phases**: ① engine multi-human + holds ② action layer ③ server rooms + routes
  ④ client lobby/join/pause UI ⑤ tests (API + two-browser e2e) ⑥ docs.
- Single-player behaviour must stay byte-identical (existing suites are the contract).

## B8. Game modes — Conquest vs Battle ✅ IMPLEMENTED (2026-12-15)

Two modes, chosen **at game creation** (single-player AND multiplayer).
Conquest is the current ruleset; Battle is new.

### Mode A — Conquest (default, unchanged)
- Reach **50 % of all territories** (`VICTORY_SHARE`) or be the last power standing.

### Mode B — Battle (new)
- At creation the world is split into **two sides** (A/B). Every country belongs
  to exactly one side.
- **Victory = wipe the other side out**: a side loses when it controls zero
  territories (all its powers eliminated). No percentage, no ten-year review.
- **Same side = no friendly fire**: players and AI can never attack, strike with
  missiles at, or otherwise damage a same-side country (dialogs filter targets,
  AI skips them, `queueMissileFor` refuses). Cross-side movement between
  different players' territories stays out of scope (each power keeps its own
  countries; sides decide who is enemy and who wins).

### Side editor — the core new UI (where the user calibrates forces)
Shown when Battle mode is selected: in the **SP setup form** (collapsible
"Adjust sides…", auto-balanced by default) and in the **MP create form**
(host only). Join screens show the sides read-only.

```
┌── BATTLE — assign every country to a side ──────────────────────┐
│ [⚡ Auto-balance]  [🎲 Reshuffle]  [↺ Reset]                    │
│                                                                 │
│ ┌─ 🔵 SIDE A ── 24 countries ─┐  ┌─ 🔴 SIDE B ── 24 countries ─┐│
│ │ inf 42,310  art 8,120       │  │ inf 41,880  art 8,240       ││
│ │ tank 5,104  air   640       │  │ tank 4,970  air   655       ││
│ │ naval  312  🚀 120          │  │ naval  300  🚀 114          ││
│ │ GDP $9.1T                   │  │ GDP $8.9T                   ││
│ │ STRENGTH  ██████████ 51.2 % │  │ STRENGTH  ████████ 48.8 %   ││
│ │ [France ×][Germany ×] …     │  │ [Spain ×][Italy ×] …        ││
│ └─────────────────────────────┘  └─────────────────────────────┘│
│                                                                 │
│ 🔍 Move a country: search…        (clicking a chip also moves it)│
│ ┌─────────────────────────────────────────────────────────────┐ │
│ │ France   12.4k inf · 2.1k art · 1.3k tank · GDP $890B       │ │
│ │                                  [ → B ]  [ ← A ]           │ │
│ └─────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

- **Live totals** per side, per number: the five unit types (real garrisons),
  missile arsenal, GDP, country count, and a single **STRENGTH %** bar so the
  balance is readable at a glance. Every add/remove updates all of it instantly.
- **Auto-balance**: greedy sort by army value, alternate picks → starts fair;
  the user then calibrates by moving single countries (the numbers explain why
  a side is heavier: "you'd move France to B: 54 → 46 %").
- Chips are clickable to move; the search box is the fast path for "find
  country → put it on side X".
- Colour language: Side A = `--info` blue, Side B = `--danger` red, reused in
  the HUD, chips, victory modal and map dash patterns (colour-blind safe:
  pattern + label, not colour alone).

### Where each surface changes
- **SP setup / MP create**: segmented mode cards (🌍 Conquest — "control 50 % of
  the world" / ⚔️ Battle — "two sides, wipe the enemy out"), Battle reveals the
  side editor.
- **MP join screen**: two side cards with the same totals (read-only) above the
  country picker; a country's side becomes your side.
- **HUD**: Conquest keeps "50 % to conquer"; Battle shows
  `A 52 % vs B 48 %` strength instead of the conquest progress.
- **Victory modal**: "SIDE A WINS" with the side colour; log lines announce
  side eliminations.
- **Rules panel**: one section per mode.

### Engine & data
- `createGame({ …, mode, sides })` → `state.mode`, `state.sides = {A:[names],B:[names]}`,
  `player.side` derived; `migrateSave` defaults `mode:'conquest'`.
- `checkVictory` branches on mode; `sameSide(a, b)` helper gates attacks,
  missiles and AI targeting.
- Force totals + auto-balance live in a pure module (shared by SP editor, MP
  editor and tests).
- Server: `POST /api/games` accepts `mode` + `sides`, validates coverage
  (every playable country exactly once), join flow unchanged.
- Tests: side victory, same-side attack/AI/missile refusal, totals math,
  auto-balance fairness, e2e for both editors + join screen.

## B8a. Entry flow + configurable victory share ✅ (2026-12-15 — entry flow done with B10, victory share done with B8)

- **Landing first asks Single player / Multiplayer** (two big choice cards);
  picking one reveals only that form (SP: nation+difficulty+modes;
  MP: lobby+create). No more crammed-everything page.
- **Conquest victory share is configurable**: slider10–90 % (default 50),
  stored as `state.victoryShare` (migrateSave defaults to `VICTORY_SHARE`),
  enforced by `checkVictory`, shown in the HUD meter ("X % / your slider %")
  and in the rules panel. Battle mode hides the slider (no percentage there).

## B9. Internal multiplayer chat ✅ IMPLEMENTED (2026-12-16)

Talk inside the match without leaving the game. Discrete by design:

- **Placement**: a small chat icon in the TopBar (MP only) with an **unread
  badge** (count, max "9+"); clicking slides in a compact panel over the
  sidebar bottom-right. Fully hideable — closing it keeps only the icon.
  No popups, no sound, no stealing focus (alerts stay discreet: badge + a
  one-line ticker hint "new message from Alice").
- **Audience**: seated players only; system lines (joins/leaves) in muted style.
- **Behaviour**: works while paused, "X is typing…" indicator, auto-scroll to
  bottom, own messages instant (optimistic), ~200 char limit, rate-limited
  server-side (reuse the action limiter pattern), messages persisted with the
  room (last ~100 kept), HTML-escaped plain text only.
- **Server**: `POST /api/games/:token/chat {text}` (auth+CSRF+seated) →
  appends `{id, userId, name, text, at}` → broadcast via the poll
  (chat rides along in the state payload or a light `?since=` endpoint);
  `GET` history on join.
- **UI polish**: slide/fade transition, unread badge pulse (subtle, one
  cycle), typing indicator, timestamp on hover, mobile: panel becomes a
  bottom sheet.

## B10. Home redesign — modern, Apple/shadcn grade (2026-12)

The current landing reads "90s". Full visual rebuild, content preserved:

- **Structure**: sticky glassy nav → hero with headline + dual CTA
  (Single player / Multiplayer) → logo/stat strip → carousel of feature
  slides (auto-advancing, dots, pause-on-hover, each slide with its own
  animated SVG scene) → how-it-works steps → SP form / MP lobby (revealed by
  the entry choice) → footer.
- **Visual system**: modern type scale + generous whitespace, soft glows and
  subtle gradients, glass cards with hairline borders, scroll-reveal
  animations (respect `prefers-reduced-motion`), per-section SVG
  backgrounds (topographic lines / grid horizon / particle field) drawn to
  fit each block, hover micro-interactions.
- **Craft rules**: AA contrast (colour suite must stay green), no layout
  shift, keyboard navigable, works1024→1920, e2e selectors kept working
  (or updated in the same change), fresh screenshots for the README.
- **Then**: evaluate restyling the in-game panels the same way (deferred).

## B11. Home rankings ✅ IMPLEMENTED (2026-12)

A public, always-visible leaderboard section on the landing:

- **Tabs**: `Top players` · `Top countries` · `Matches` (segmented control,
  same visual language as the entry cards).
- **Top players**: rank by wins (then games played) — medal styling for the
  podium, name, played, wins, win-rate bar. Seated humans only.
- **Top countries**: same maths keyed by the commanded nation — shows how
  often a country is picked and how often it wins.
- **Matches**: cards (name, difficulty, players, final day, status, winner,
  date) → click opens a **match sheet** modal: participants with colours and
  countries, winner, days lasted, battles fought, host, visibility.
- **Data**: `GET /api/rankings` (public) aggregates the stored `games`
  collection in one pass; O(games) and cached by rev-less short responses.
  Empty state designed ("no completed wars yet — be the first").
- Solo games live in the browser only, so rankings cover server games
  (multiplayer) — labelled honestly in the UI.
