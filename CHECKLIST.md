# HEGEMON — Project Checklist

Living checklist. Every item must be **verified** (built, run, or tested), not just written.

> Post-v1 features (country choice, sects, trade/alliance DB) live in [BACKLOG.md](./BACKLOG.md).

## 1. Game design & rules

- [x] Real-world map (world-atlas 110m, 177 features, 175 playable)
- [x] Territory adjacency: land borders + curated sea crossings (no isolated islands)
- [ ] Real-time with pause (BG3-style): time always flows, `Space` pauses, speeds 1×/2×/4×
- [ ] Every action costs **time**: unit training (3–14 days), travel (distance-based), battles (rounds per half-day), upgrades (15–20 days)
- [ ] Continuous resource income (per game-day accrual, monthly summary)
- [ ] 10 real resources per country: oil, gas, cereal, livestock, fisheries, water, steel, minerals, manpower, economy
- [ ] 4 unit types whose costs are paid in those resources (infantry/artillery/armor/air force)
- [ ] Combat: simultaneous-fire rounds, focus fire, home-ground + fortification defense bonus, Monte-Carlo win estimate in UI
- [ ] Battles are live: watch rounds, reinforce mid-battle, retreat (attacker aborts / defender withdraws)
- [ ] Recruitment queues, move orders with ETA, upgrade construction timers
- [ ] Market: buy/sell surplus resources with credits
- [ ] Territory upgrades: Fortification (+25% def), Infrastructure (+15% output)
- [ ] Regional bonuses (10 regions, full control = extra mobilization credits)
- [ ] Victory: 60% of territories or last power standing; elimination detection
- [ ] Auto-pause options (my battle starts / I'm attacked), like BG3 auto-pause
- [ ] AI opponents: difficulty easy/normal/hard — recruits to fronts, reinforces, attacks by odds, retreats bad battles

## 2. Data layer (real data, updatable weekly)

- [x] MongoDB installed locally; store = MongoDB with automatic JSON-file fallback
- [x] `server/store.js` — same interface for both stores
- [x] `server/sync.js` — World Bank live pull (population, GDP, cereal, fisheries, water)
- [x] `server/index.js` — REST API `/api/countries`, `/api/status`, `POST /api/sync`
- [x] Auto-sync on boot if data older than 6 days
- [x] Bundled curated snapshot fallback (works offline, no server)
- [x] Extended indicators: livestock, fisheries, minerals (175 countries)
- [ ] Data files complete: americas_europe, africa, asia_oceania rows all present & valid
- [ ] Seed Mongo from snapshot on first run
- [ ] Run `npm run data:sync` once and confirm live values land in Mongo
- [ ] Sources & freshness shown in the UI (per-indicator source, year, last sync)
- [ ] Weekly scheduling documented (cron line in README)

## 3. UI / UX design system

- [ ] SVG logo (globe + tactical grid), no raster assets
- [ ] Own SVG icon set (resources, units, UI actions) — no emoji as UI icons
- [ ] Typography: display + body + monospace numerals with system fallbacks
- [ ] Color palette tokens: dark command-center, AA contrast verified (≥4.5:1 body text)
- [ ] Player colors readable on map and in badges (text contrast checked)
- [ ] Setup screen: players, AI difficulty, how-to-play summary
- [ ] Game screen: top bar (date, time controls, income, victory progress), map, sidebar
- [ ] Sidebar tabs: Territory · Arsenal (units+market) · Orders (queues/battles) · World (players/regions) · Log · Rules
- [ ] Map: hover tooltip, selection, target highlights, army badges, zoom/pan, reset view, in-transit markers, live battle markers
- [ ] Modals: battle report, victory, rules/how-to-play, data sources, settings (auto-pause)
- [ ] Attack dialog: commitment sliders + Monte-Carlo win % + time cost
- [ ] Move dialog: unit picker + ETA in days
- [ ] Empty states & disabled states explain *why* (missing resource, wrong distance…)
- [ ] Keyboard: Space pause, 1/2/3 speed, Esc close/clear, ? help
- [ ] Loading, API-down, and error states handled gracefully
- [ ] Responsive enough for laptop screens (min-width graceful)

## 4. Technical quality

- [ ] `npm run build` passes with no errors
- [ ] Dev servers run: Vite :5173 (proxy) + API :4173 + mongod
- [ ] Game playable end-to-end in browser (setup → play → AI turns → victory)
- [ ] Performance: 60fps-ish during ticks, map memoized, no runaway loops (AI/battle termination proven)
- [ ] No console errors in browser
- [ ] README: how to run, how to sync data weekly, architecture summary

## 5. Final verification pass

- [ ] Manual contrast audit of every text/background pair used
- [ ] Playtest: buy units, move, attack, retreat, pause/resume, AI cycle, victory
- [ ] Screenshots/eyeball check of logo, icons, typography, map aesthetics
