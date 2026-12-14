# HEGEMON — Master Checklist (everything pending)

Living checklist: every item must be **verified** (built, run or tested), not just
written. Split into: what still has to be **built**, what still has to be
**proven**, and the **gates** that block release.

> Feature specs live in [BACKLOG.md](./BACKLOG.md) (B1–B8).
> Every PR must explain ALL its changes — template in
> `.github/PULL_REQUEST_TEMPLATE.md`.

## 🚦 Release gates (blocking)

- [ ] **No push to GitHub until the user has reviewed everything.** All work stays
      local/branch-only until then (rule set after PR #1).
- [ ] When review passes: one feature per branch/PR, CI green on each, PR body
      lists every file changed and why (template), squash-merge only after checks.
- [ ] Full local suite green (see §Testing below) before any push.
- [ ] Secrets sweep clean before any push: no tokens, passwords, personal paths,
      `.data/`, `server/db/` (both gitignored) or logs staged.

## A. Multiplayer (B7) — server done, client pending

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
- [x] **MP e2e** `scripts/e2e-mp.mjs` → **20/20** (two browser contexts:
      create → invite → join → shared tick → cross-client order → shared pause)
- [x] README multiplayer section
- [x] Viewer-aware colours (`setViewer`): own seat red, other humans palette

## B. Game modes — Conquest vs Battle (B8, spec in BACKLOG)

- [ ] Engine: `mode` + `sides` state, `player.side`, `migrateSave` default
      (`conquest`), `checkVictory` branches (Battle = other side holds nothing)
- [ ] Same-side friendly fire off: attack dialog filter, AI target skip,
      `queueMissileFor` refusal, move rules unchanged (own countries only)
- [ ] Pure module: per-side **force totals** (inf/art/tank/air/naval, missiles,
      GDP, country count, strength %) + **auto-balance** (greedy alternate picks
      by army value) — shared by both editors and tests
- [ ] **UX — mode selector**: segmented cards in SP setup AND MP create
      (🌍 Conquest "control 50 % of the world" / ⚔️ Battle "two sides, wipe the
      enemy out"); Battle reveals the side editor
- [ ] **UX — side editor** (see BACKLOG mockup): two side panels with live
      totals per number + strength bar, country chips (click to move), search-to-
      assign, Auto-balance / Reshuffle / Reset; SP version collapsible
      ("Adjust sides…"), MP version host-only at creation
- [ ] **UX — join screen**: read-only side cards (same totals) above the country
      picker; your country's side becomes your side
- [ ] **UX — HUD/victory**: Battle replaces conquest progress with
      `A 52 % vs B 48 %` strength; victory modal "SIDE A WINS" in side colour;
      log announces side eliminations; Rules panel section per mode
- [ ] Server: `POST /api/games` accepts `mode` + `sides` with coverage
      validation (every playable country exactly once, non-empty sides)
- [ ] **Tests**: side-wipe victory, same-side refusal (player + AI + missile),
      totals math, auto-balance fairness (both sides non-empty, Δ small),
      e2e: SP battle create, MP battle create + join showing sides
- [ ] Docs: README modes section, BACKLOG B8 → ✅

## C. Code quality (from the audit)

- [ ] **`src/game/engine.js` split** (1530 lines → `state.js` helpers + `arsenal.js`
      missiles/production; dependency analysis done: no import cycles — `tick`
      → arsenal → state → nothing)
- [ ] JSDoc gaps **inside engine.js** (the remaining ~22 exports: `armyStr`,
      `formatDate`, `dayOf`, `migrateSave`, `computeIncome`, `canAfford`,
      `missingResources`, `queueRecruit`, `queueUpgrade`(+For), `queueMove`,
      `battleId`, `startAttack`, `trade`, `queueMissile*`, `queueBmdBuild`,
      `select`, `setAutoPause`, `aiDuePlayers`, `setAiSchedule`,
      `territoryCounts`) — other files done (19 added by sweep)
- [ ] `src/game/geo.js` — inverted JSDoc above `isLandlocked` (asks "coastline?")
- [ ] `src/game/units.js` — `isEmptyArmy` JSDoc param name ≠ signature
- [ ] `server/auth.js` — rate-limit `attempts.clear()` wipes the whole map at
      5000 keys (brief global reset); prune stale keys instead
- [ ] `server/auth.js` — timing dummy `verifyPassword` hardcodes scrypt params:
      derive it from the real hash format so it can't drift
- [ ] **Spanish log messages → English** (`server/sync.js`: "sin correspondencia
      WB", "países", "base inicial cargada"; check `server/store.js` callers)
- [ ] `src/game/logistics.js` — `addInto` mutates vs siblings returning copies:
      pick one convention and document it in the JSDoc

## D. Testing — run before ANY push

Local suite (all must pass, exact expected results):

- [ ] `npm test` → smoke `ALL CHECKS PASSED ✓` · battles `64 passed, 0 failed` ·
      wars `ALL HISTORICAL BATTLES WITHIN BAND ✓` (13 wars) · colours
      `ALL COLOURS DISTINGUISHABLE UNDER CVD ✓` (402) · missiles
      `62 passed, 0 failed`
- [ ] `node scripts/multiplayer-tests.mjs` → `43 passed, 0 failed` (grows with B8)
- [ ] `node scripts/e2e.mjs` → `36 passed, 0 failed`, **zero console errors**
      (+ new MP e2e section once built)
- [ ] `npm run build` → clean (then re-check `dist/`: no `console.log`,
      no `debugger`)
- [ ] Dev console sweep: landing + full game session + every panel/dialog →
      **zero** errors/warnings (only Vite/React framework notices)
- [ ] API logs (`.data/api.log`) → no stack traces, `lastError: null`
- [ ] Manual UX pass on any touched screen: create SP → play; create MP →
      invite link → second browser joins → country pick → orders → shared pause
      → time resumes when the last hold drops; Battle mode: editor feels right,
      totals update live, join screen shows sides
- [ ] Screenshots refreshed if the UI changed (`docs/landing.png`,
      `docs/gameplay.png`) — home must say HEGEMON, hero = map view

## F. User-requested — pending (newest first)

- [ ] **Internal multiplayer chat** (spec: BACKLOG B9) — discrete, hideable
      panel inside the match; discreet unread indicator (icon + count, no
      popups); only for seated players; messages persisted with the room;
      polished: slide-in panel, unread badge, "X is typing…", auto-scroll,
      usable while paused, collapses to an icon on small screens
- [ ] **Home redesign — "Apple/shadcn grade"** (spec: BACKLOG B10) — the
      current landing looks dated: full visual rebuild with modern
      typography/spacing, hero carousel/slider with animated SVG scenes,
      per-section SVG backgrounds, card system, smooth scroll-reveal, tasteful
      dark command aesthetic. Content stays: stats, how-it-works, features,
      SP form, MP lobby. Verify: console clean, e2e selectors updated, contrast
      still AA, screenshots refreshed
- [ ] **Home flow: pick entry first** — the landing offers **Single player /
      Multiplayer** as the FIRST choice, then shows only the matching form
- [ ] **Game mode selection** (B8 UI): Conquest with a **configurable victory
      %** (slider, default 50, stored in the game state, shown in the HUD) vs
      **Battle** (two sides + the force-balancing editor from the B8 spec)
- [ ] **Home rankings section** (BACKLOG B11) — tabs **Top players /
      Top countries / Matches**; leaderboards aggregated server-side from
      stored games; match cards open a detail sheet (participants, winner,
      duration, battles fought); public endpoint, tasteful empty states
- [ ] **In-game panel (match UI) redesign** — deferred: once the home is
      redone, decide whether to restyle the sidebar/topbar panels

## E. Already verified (do not re-do, keep green)

- 13-war validation table, colour-blind palette (402 checks), missiles/BMD
  (62), battle history, reinforce fix, foreign-base map markers, centroid
  regression, README completeness audit, secret sweep, `.gitignore` coverage
  (`.data/`, `server/db/`, logs, dist, egg-info), CI green on GitHub (2m10s),
  CC BY-NC-SA 4.0 license, repo About/topics, PR template.
