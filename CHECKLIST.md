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
- [ ] Full local suite green (see §Testing below) before any push.
- [ ] Secrets sweep clean before any push: no tokens, passwords, personal paths,
      `.data/`, `server/db/` (both gitignored) or logs staged.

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
- [x] **MP e2e** `scripts/e2e-mp.mjs` → **21/21** (two browser contexts:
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

- [ ] `npm test` → smoke `ALL CHECKS PASSED ✓` · battles `64 passed, 0 failed` ·
      wars `ALL HISTORICAL BATTLES WITHIN BAND ✓` (13 wars) · colours
      `ALL COLOURS DISTINGUISHABLE UNDER CVD ✓` (402) · missiles
      `62 passed, 0 failed`
- [ ] `node scripts/multiplayer-tests.mjs` → `43 passed, 0 failed` (grows with B8)
- [ ] `node scripts/e2e.mjs` → `37 passed, 0 failed`, **zero console errors**
- [ ] `node scripts/e2e-mp.mjs` → `21 passed, 0 failed`, zero console errors
      (both e2e suites self-clean their test accounts)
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
- [x] **Home redesign — "Apple/shadcn grade"** (B10) — sticky glass nav, hero
      with rotating globe, feature carousel with SVG scenes, illustrated &
      clickable How it works, auth modal rebuild, scroll-reveal (reduced-motion
      aware), footer, no horizontal scroll (global guard). Console clean, e2e
      selectors updated, contrast suite green. Screenshots: pending in §D
- [x] **Home flow: pick entry first** — section 03 asks Single player /
      Multiplayer first, then shows only the matching form
- [ ] **Game mode selection** (B8 UI + B8a): Conquest with a **configurable
      victory %** (slider, default 50, stored in the game state, shown in the
      HUD) vs **Battle** (two sides + the force-balancing editor from B8) —
      see §B for the full breakdown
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
- [ ] **In-game panel (match UI) redesign** — deferred: once the home is
      redone, decide whether to restyle the sidebar/topbar panels

## E. Already verified (do not re-do, keep green)

- 13-war validation table, colour-blind palette (402 checks), missiles/BMD
  (62), battle history, reinforce fix, foreign-base map markers, centroid
  regression, README completeness audit, secret sweep, `.gitignore` coverage
  (`.data/`, `server/db/`, logs, dist, egg-info), CI green on GitHub (2m10s),
  CC BY-NC-SA 4.0 license, repo About/topics, PR template.
