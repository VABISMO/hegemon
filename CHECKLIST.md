# HEGEMON — Master Checklist (everything pending)

Living checklist: every item must be **verified** (built, run or tested), not just
written. Split into: what still has to be **built**, what still has to be
**proven**, and the **gates** that block release.

> Feature specs live in [BACKLOG.md](./BACKLOG.md) (B1–B8).
> Every PR must explain ALL its changes — template in
> `.github/PULL_REQUEST_TEMPLATE.md`.

## 🚦 Release gates (blocking, standing rules)

- [x] User review happened (2026-12-14): PR #1 and PR #2 reviewed/authorized →
      merged. Standing rule now: **one feature per branch/PR, CI green on each,
      PR body lists every file changed and why (template), merge only after checks.**
- [x] Full local suite green before the PR #6 push (all suites, see §Testing).
- [x] Secrets sweep clean before the PR #6 push (no tokens, passwords, personal
      paths; `.data/`, `server/db/`, logs all gitignored).

## H. Backlog v2 (B1–B5) — active (specs in BACKLOG.md)

### B1. Balanced country starts ✅ DONE (2026-12-16, this batch)

- [x] `src/game/balance.js` (new leaf module): `strengthScore` (military index
      + GDP), `handicapFor` (top-4 rank → tier S ×0.85 / −15%), `scaleArmy`
      (per-key rounding, a present unit type never drops below 1) — no engine
      imports, so no cycles; re-exported through the engine for server/tests
- [x] `createGame`: a human super-power pick (USA/China/Russia/India) starts
      with ×0.85 garrisons, `players[humanId].handicap` recorded, public
      start-log line; AI seats and every non-tiered pick stay byte-identical
      to the old behaviour (existing suites are the contract — green unchanged)
- [x] `addHuman` (MP join): same rule for a super-power seat — the country's
      whole force trims ×0.85, public log line, applied at most once per seat
- [x] Pickers show the ⚖ BALANCE badge: SP setup dossier (garrison bars show
      the ACTUAL scaled start + "balanced −15%" caption), MP create form,
      multiplayer join screen (shared `BalanceBadge.jsx`)
- [x] Rules panel: "Balanced starts — the ⚖ handicap" section (counts derived
      from `PLAYABLE_NAMES` / `SUPERPOWER_TOP`, not hardcoded)
- [x] Save/load: `handicap` rides the state; `migrateSave` only backfills
      missing fields, so old saves keep starting exactly as they began
- [x] Tests: `scripts/balance-tests.mjs` → **40/40** (tier ranking = exactly4
      of175, scaling maths incl. round-half-up, createGame/addHuman hooks,
      byte-identical ordinary-pick contract, engine-bundle parity), wired into
      `npm test`; smoke asserts the compensated human seat; MP-API +5
      (server-side handicap via POST /api/games), e2e-SP +3 (badge on/off in
      the dossier), e2e-mp +2 (join-screen badge)

### Pending (specs in BACKLOG.md)

- [x] **B2. Factions / sects** ✅ (2026-12-16, this batch) —
      `src/data/factions.js`: **14 real organizations** with verified footprints
      (258 entries,117/175 countries: Freemasonry, Sufi orders, Catholic orders,
      Orthodox brotherhoods, rabbinic networks, sanghas, party families…);
      `src/game/sects.js` (leaf): one bonus **by type**, gated by footprint AND
      kind — religious **+15 % output**, esoteric **−10 % upgrades**, political
      **−10 % recruiting** (only where the network operates); `createGame({sect})`
      for the human pick + **AI seats auto-assigned** a real footprint faction
      (deterministic hash), `addHuman` join choice, `migrateSave` backfills
      `null` (old saves play without factions); pickers on SP/MP/join +
      `SectCard` (blurb, footprint, bonus, match check); TerritoryPanel prices
      computed through the SAME discount as the engine + `⚜` active chip;
      Intel "Factions operating here" section with `yours` chip; Rules section.
      Server validates `sect` (`400` unknown key) on create AND join.
      Tests: `scripts/faction-tests.mjs` **48/48** (in `npm test`), MP-API +9,
      e2e-SP +5 (picker/card), e2e-mp +2 (pickers present)
- [x] **B3. Trade-relations DB** ✅ (2026-12-16, this batch) —
      `src/game/tradeflows.js`: the backlog schema exactly —
      `{seller, buyer, goods, value_usd, year, source}` rows built from the real
      curated snapshots (goods = UN Comtrade/IMF DOTS top-partners shares ×
      World Bank direction totals; arms = SIPRI supplier/customer shares ×
      `arms % of trade` slice, both dated `2023` with source labels);
      `flowTotals` prefers live WB exports/imports and falls back to the
      documented offline estimate **GDP × trade openness ÷ 2** (the bundled
      snapshot has no WB totals — labelled `goodsEst`/`armsEst` so nothing
      pretends to be live); `exportPartners`/`importPartners` (valued, sorted)
      feed the UI; `tradeBetween(a, b)` = direct flows (deduped) + shared trade
      partners — the gate B4's trade-path alliance reads.
      UI: Intel dossier gains **"Exports to / Imports from — top partners"**
      lists (name · share bar · `$ value` · %) + source/year note. The collection
      seeding script + endpoint land in B5 (same weekly-sync pattern).
      Tests: `scripts/tradeflow-tests.mjs` **32/32** (in `npm test`), e2e +1
      (dossier lists valued)
- [x] **B4. Alliance system** ✅ (2026-12-16, this batch) —
      `src/game/diplomacy.js` + `areAllied` as a state predicate beside
      `sameSide` (no import cycles): **two gated paths** — sect (same faction,
      may be free) and trade (direct flow OR shared partner via B3
      `tradeBetween`); cross-sect without trade is refused with the reason.
      Alliance = **monthly resource exchange** (paid on month boundaries in
      `tick`, capped by what the payer holds, shortfall noted), **hard
      non-aggression** (ground attacks, missile launches and strike options
      refused for both humans and AI — `aiAttack` skips allies) and **shared
      battle vision** (allied humans receive each other's reports in their
      queue — pause stays with participants only). **Break** ends the pact at
      once for a **50-credit reparation** (capped by the breaker's funds).
      AI proposes monthly by the same rules (`aiDiplomacy` →
      `proposeAllianceFor` → `aiAccepts`: path + minimum offer + capacity3),
      auto-forming emergent sect/trade blocs; proposals to humans park as
      pending (Intel badge) for Accept/Decline.
      UI: `AllianceDialog` (path chip + locked-path explainer, offer resource
      + per-turn + duration + totals, accept/decline/break states),
      Intel → **Diplomacy** section (path status + Propose button, incoming
      proposals, my pacts with Break, log tail), neighbour `Ally` chip,
      AttackDialog alliance guard (button disabled + missile note), Activity
      filter `Diplomacy` + log styling; whitelist `propose/respond/
      breakAlliance` through the standard action layer (SP + MP one path);
      `migrateSave` gains an empty container (old saves start unpacted).
      Tests: `scripts/diplomacy-tests.mjs` **59/59** (in `npm test`),
      MP-API +9 (over-the-wire propose/respond/break), e2e-SP +6 (full flow:
      propose → pact chip → break → locked path)
- [x] **B5. Supporting work** ✅ (2026-12-16, this batch) —
      **Seeding**: `buildTradeFlows(rows)` in the B3 model (one flat list of
      schema rows for the whole dataset) wired into the **weekly sync**
      (`server/sync.js` regenerates the `trade_flows` collection after every
      country refresh and records `meta.tradeFlows`); generic store facade
      (`allOf`/`replaceAllOf`) + public **`GET /api/trade-flows`** (serves
      the seeded collection, derives on the fly when the store is cold,
      `?country=` filters to one nation's rows).
      **Alliance badges on the map**: new **`🤝 My alliances` layer** (my
      land keeps its colour, pact partners glow green, everyone else dims),
      a **🤝 badge on every partner's army marker** (title "Allied with
      you — non-aggression") and `· 🤝 allied` in the hover tooltip.
      **Diplomacy log** and **save/load of diplomacy state** shipped with B4
      (ledger in the Intel section + Activity filter; state rides saves with
      `migrateSave` backfill — both verified here explicitly).
      Tests: `tradeflows` +7 (**39/39** — seed shape, isolated JSON-store
      roundtrip, and a REAL `runSync` seeding1418 rows + meta), MP-API +2
      (endpoint + country filter), e2e +3 (layer option, glowing partner,
      map badge)

## A. Multiplayer (B7) — ✅ DONE (PR #2 merged)

- [x] Engine multi-human: `addHuman`, `humanIdsOf`, `*For` actions, reports
      attributed to any human (suites green after the change)
- [x] Shared pause holds: `clock.holds = [{by, reason}]` — time resumes only when
      nobody holds; single-player behaviour byte-identical
- [x] Action layer `src/game/actions.js` — whitelisted, type-checked, ownership
      enforced server-side
- [x] Server rooms `server/games.js` — esbuild engine bundle, invite tokens,
      public/private lobby, join with country pick, server-side tick + AI,
      throttled persistence, rate limit, gzip state
- [x] Routes `/api/games*` (list/create/meta/join/state/actions) with auth + CSRF
- [x] `scripts/multiplayer-tests.mjs` → **43/43** over real HTTP
- [x] **Client wiring in `src/App.jsx`**: route `/g/<token>`, rev-gated poll
      (500 ms), object-action dispatch, `human` = my seat, no local save/tick/tour
- [x] **Local-only `select`** in MP (per-client `localSel` overlay, never posted)
- [x] **Lobby UI on the home** (section 04): public list + create form
      (name, public/private, difficulty, country) + invite modal with copy
- [x] **Invite link**: after create + TopBar "Invite · N joined" button/modal
- [x] **Join screen**: info chips, seated players with colours, country picker
      with taken disabled, auth gate, idempotent rejoin
- [x] **Pause UI**: banner "Paused by X — time resumes when nobody holds it",
      Space = my own hold, speeds release only my holds
- [x] **MP e2e** `scripts/e2e-mp.mjs` → **33/33** (two browser contexts:
      create → invite → join → shared tick → cross-client order → shared pause)
- [x] README multiplayer section
- [x] Viewer-aware colours (`setViewer`): own seat red, other humans palette

## B. Game modes — Conquest vs Battle (B8, spec in BACKLOG)

- [x] Engine: `mode` + `sides` + `victoryShare` (10–90%, B8a) state,
      `player.side` derived at create/join, `migrateSave` defaults,
      `checkVictory` branches (Battle = side wipe → `winnerSide`, no
      percentage/review) — action-tests61 green
- [x] Same-side friendly fire off at engine level: `sameSide()` gates
      `startAttackFor` AND `queueMissileFor` (AI inherits — it attacks
      through the same functions); move rules unchanged (own countries only)
- [x] Pure module `src/game/sides.js`: `totalsFromState/FromData`,
      `strengthPct`, `autoBalance` (greedy by army value), `randomSplit`,
      `validateSides` — tested in action-tests (balance ≤10% delta)
- [x] **UX — mode selector**: `GameModeFields` shared by SP setup AND MP
      create (Conquest/Battle cards + victory slider 10–90 %); Battle reveals
      the side editor
- [x] **UX — side editor** (`SideEditor.jsx`): two panels with live totals
      (units per type, missiles, GDP), strength bar, country chips (click to
      move), search-to-assign, Auto-balance / Reshuffle / Reset
- [x] **UX — join screen**: read-only side cards (totals + strength +
      seated commanders) above the country picker; seat side derived
- [x] **UX — HUD/victory**: TopBar shows `Battle · Side A 56% vs Side B 44%`
      (conquest uses the configurable share); VictoryModal "SIDE X WINS" in
      side colour; neighbours show "Side X" instead of Attack (friendly fire
      off in UI too); Rules panel has a per-mode section
- [x] Server: `POST /api/games` accepts `mode` + `sides` + `victoryShare`
      with coverage validation (every country exactly once, non-empty sides,
      share bounds) — multiplayer-tests62 green; lobby/join/meta/persist
      projections carry the mode
- [x] **Tests**: side-wipe victory ✓, same-side refusal ✓ (ground + missile
      + UI chips + strikeOptions), totals/balance/validate ✓, HTTP
      create/join/validation ✓, e2e-SP mode UI (63 checks), e2e-MP creates a
      BATTLE game end-to-end (editor seed → invite → join side cards → HUD
      meter → shared pause): **33/33**
- [x] Docs: README "Two game modes" bullet, Rules panel mode section,
      BACKLOG B8/B8a → ✅

## C. Code quality (from the audit)

- [x] **`src/game/engine.js` split** — done: `state.js` (137 lines, leaf:
      clone/logs/reports/pause/dates/sameSide/helpers), `arsenal.js` (~230:
      launch, production, impact resolution), engine keeps tick/orders/
      battles/economy (~1440). No cycles: engine → arsenal → state;
      public API preserved via re-exports. Full suite green after the move
- [x] JSDoc gaps **inside engine.js** — all22 written in house style
      (engine now has JSDoc on every export;19 more in other files by sweep)
- [x] `src/game/geo.js` — inverted JSDoc above `isLandlocked` (fixed: asks landlocked)
- [x] `src/game/units.js` — `isEmptyArmy` JSDoc param name ≠ signature (fixed)
- [x] `server/auth.js` — rate-limit prunes expired keys (then oldest) instead
      of a global clear that briefly lifted every limit
- [x] `server/auth.js` — timing dummy hash derived from `SALT_ROUNDS` (cannot
      drift from `hashPassword`'s format)
- [x] **Spanish log messages → English** (4 messages in `server/sync.js` fixed;
      `server/store.js` audited — no Spanish callers remain)
- [x] `src/game/logistics.js` — `addInto` convention documented (in-place
      accumulator on purpose, JSDoc states it)

## D. Testing — run before ANY push

Local suite (all must pass, exact expected results):

- [x] `npm test` → smoke `ALL CHECKS PASSED ✓` · battles `64 passed, 0 failed` ·
      wars `ALL HISTORICAL BATTLES WITHIN BAND ✓` (13 wars) · colours
      `ALL COLOURS DISTINGUISHABLE UNDER CVD ✓` (402) · missiles
      `67 passed, 0 failed` · actions `61 passed, 0 failed` · balance
      `40 passed, 0 failed` · factions `48 passed, 0 failed` · tradeflows
      `39 passed, 0 failed` · diplomacy `59 passed, 0 failed`
- [x] `node scripts/multiplayer-tests.mjs` → `98 passed, 0 failed`
- [x] `node scripts/e2e.mjs` → `63 passed, 0 failed`, **zero console errors**
- [x] `node scripts/e2e-mp.mjs` → `33 passed, 0 failed`, zero console errors
      (both e2e suites self-clean their test accounts)
- [x] `npm run build` → clean (then re-check `dist/`: no `console.log`,
      no `debugger`)
- [x] Dev console sweep: landing + full game session + every panel/dialog →
      **zero** errors/warnings (only Vite/React framework notices)
- [x] API logs (`.data/api.log`) → no stack traces, `lastError: null`
- [x] Manual UX pass on any touched screen: create SP → play; create MP →
      invite link → second browser joins → country pick → orders → shared pause
      → time resumes when the last hold drops; Battle mode: editor feels right,
      totals update live, join screen shows sides
- [x] Screenshots refreshed (`docs/landing.png` = new home, HEGEMON,
      entry cards; `docs/gameplay.png` = live map)

## G. Security audit — technical pass DONE (2026-12-16), review together pending

Full report in [SECURITY.md](./SECURITY.md) —15 findings, all closed:

- [x] `npm audit`0 vulnerabilities; XSS scan clean (no innerHTML/eval)
- [x] Path traversal (`serveStatic` prefix), CSRF on every mutation
      (auth + games + `/api/sync`), derived timing dummy (no enumeration)
- [x] Rate limits: auth (pruning), actions90/min, state polls150/10s
- [x] IDOR: seat required for state/actions, engine re-validates ownership
- [x]64KB payload cap, action whitelist, autoPause key whitelist (no
      state pollution), generic500s (real error stays in the server log)
- [x] Secrets sweep clean; `server/db` + logs chmod600/700 on the server
- [x] **Walk through SECURITY.md together** — delivered2026-12-16 (findings
      table + accepted risks: no TLS on the demo, no CSP yet, availability);
      user acknowledged ("ok, sigue con lo que falte")

## I. CSP & security headers — round2 ✅ (2026-12-17)

- [x] `Content-Security-Policy` on **every** server response (HTML/static/JSON):
      strict `script-src 'self'` (no inline, no eval; Google GIS script as the
      single documented allowlist), `style-src` whitelisting React's inline
      style objects + Google Fonts, `frame-ancestors 'none'`,
      `base-uri/form-action/object-src` locked down
- [x] `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`
- [x] MP-API asserts both headers (CI enforces presence on every push)
- [x] Full browser session against the production stack (server + `dist/`):
      map, all panels, auth modal, map layers → **zero CSP violations**
- [x] SECURITY.md rewritten: CSP moved OUT of accepted risks into the
      implemented policy section (with allowlist rationale + residuals)

## J. Pixel theme (Minecraft-inspired) — ✅ (2026-12-18)

- [x] Theme switch `dark` ↔ `pixel` (`html[data-theme]`, persisted in
      localStorage, applied before first render — no wrong-skin flash),
      toggle button in the landing nav AND the in-game topbar
- [x] Pixel skin: Press Start2P display font (same Google origin the CSP
      already allows — one stylesheet request, font file fetched only when
      used), grass-green accent, stone/dirt/planks/obsidian **32×32 tiles
      generated by `scripts/gen-pixel-textures.mjs`** (ours — zero license,
      deterministic, ~1KB each), blanket square-everything, hard 2px bevels,
      chunky scrollbars
- [x] Access by construction: map SVG never pixelised (data legibility +
      the402-check CVD contract), owner palette `--p0..p3` untouched, body
      text stays Inter (AA contrast), e2e selectors untouched (pure CSS)
- [x] e2e +4 (toggle present → pixel applies → radius0 → classic restored)
- [x] Screenshots reviewed: landing (planks bar, pixel display type) and
      game (pixel panel titles + pristine vector map), zero console errors

## F. User-requested — pending (newest first)

- [x] **Internal multiplayer chat (B9)** — `ChatDock`: discrete fixed icon
      with unread badge + typing ping, slide-in panel (auto-scroll, hover
      timestamps, sender colours), input with1–200 char server-side rules
      and rate limit (30/min), "X typing…" indicator, persisted with the room
      (last100), seated-players-only read/write. Tests: multiplayer-tests
      **98/98** (HTTP + CSRF +403 + typing + B1 handicap + B2 factions +
      B4 alliances over the wire + B5 endpoint + security headers), e2e-mp
      **33/33** (send → badge → receive → reply across two sessions)
- [x] **Home redesign — "Apple/shadcn grade"** (B10) — sticky glass nav, hero
      with rotating globe, feature carousel with SVG scenes, illustrated &
      clickable How it works, auth modal rebuild, scroll-reveal (reduced-motion
      aware), footer, no horizontal scroll (global guard). Console clean, e2e
      selectors updated, contrast suite green. Screenshots: pending in §D
- [x] **Home flow: pick entry first** — section 03 asks Single player /
      Multiplayer first, then shows only the matching form
- [x] **Game mode selection** (B8 + B8a): Conquest with configurable
      victory % (slider 10–90, stored in state, drives the HUD meter) vs
      Battle (two sides + force-balancing editor) — implemented, tested,
      see §B
- [x] **Home rankings section** (B11) — `GET /api/rankings` + Top players /
      Top countries / Matches tabs, medal ranks, win-rate bars, match detail
      sheets, top-10 + empty state, varied palette dots
- [x] **Open games polish** — search box (game/host), scrollable list,
      presence filter: games with nobody connected disappear from the lobby
      (fresh-grace60s, connected-window15s; invite links always work)
- [x] **Attack regression fixed** — `commitment` is a per-unit counts object;
      the action layer validated it as a number → silent400 → attacks did
      nothing (MP and solo). Regression tests added (attack + abandon + hold
      cleanup) → multiplayer-tests46/46
- [x] **Attack dialog fits perfectly** — bottom-anchored (14px above the
      ticker), compact chrome, filler lines removed (supplies/chips), no
      scroll from760→950px viewports, head sticky as a safety net
- [x] **Report modals stop interrupting** — AI-vs-AI reports never queue;
      the modal only ever shows battles YOU take part in (per-viewer
      filter, auto-pass pops only yours); others' battles live in their
      own queue + the War Room battle history
- [x] **In-game panel (match UI) polish** — glass topbar (blur + inset
      highlight), gradient victory meter with mono label, segmented tabs
      with active pill, sidebar/card depth gradients, unit rows with hover
      lift + tinted icon tiles, lighter logout. CSS-only: all e2e selectors
      intact, computed styles verified, zero console errors

## E. Already verified (do not re-do, keep green)

- 13-war validation table, colour-blind palette (402 checks), missiles/BMD
  (62), battle history, reinforce fix, foreign-base map markers, centroid
  regression, README completeness audit, secret sweep, `.gitignore` coverage
  (`.data/`, `server/db/`, logs, dist, egg-info), CI green on GitHub (2m10s),
  CC BY-NC-SA 4.0 license, repo About/topics, PR template.
