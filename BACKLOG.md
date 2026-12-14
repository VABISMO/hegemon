# HEGEMON — Backlog (post-v1)

Features agreed with the user for **version 2**. Do NOT implement until v1 is finished and playable.

## B1. Choose your country at game start
- Setup screen lets the player pick their starting country instead of (or in addition to) a random deal.
- Other players/AI are dealt the rest; balance check so picking a super-power is compensated (e.g., fewer starting armies).

## B2. Factions / sects (real organizations per territory)
- At start, choose your **sect/faction** — real ones that actually exist in each territory, e.g.:
  Freemasonry, Illuminati-style orders, Rabbinic networks, Arab religious orders (e.g. Sufi orders, Muslim Brotherhood-style),
  Catholic orders, Orthodox brotherhoods, etc. **Must be grounded in real data** (where each one actually operates).
- DB: `factions` collection → { name, type: 'esoteric'|'religious'|'political', territories: [...], colors, bonuses }.
- Faction grants bonuses (e.g., cheaper influence, extra income in matching territories, espionage).

## B3. Trade-relations database ("who sells what to whom")
- DB: `trade_flows` → { seller, buyer, goods, value_usd, year, source }.
- Real sources to wire in v2: **UN Comtrade** (goods trade), **SIPRI** (arms transfers), **IEA/EIA** (energy flows).
- UI: trade tab on a country → "exports to / imports from" lists; used to derive **alliances**.

## B4. Alliance system
- Ally with a territory (or bloc) in exchange for resources (or free, if conditions align).
- An alliance = periodic resource exchange + non-aggression + shared vision; can be broken (with penalty).
- **Who you can ally with is gated by two paths:**
  1. **Trade path**: you already have trade flow with them (or share a trade partner) → trade-based alliance.
  2. **Religious/sect path**: same or compatible sect → religious-based alliance (different sects block or penalize it).
- Your chosen sect (B2) decides which path is open/cheaper. Cross-sect alliances require a trade route instead.
- AI must propose/reject alliances using the same rules; alliance UI: proposal modal (offer X resources/turn, duration, terms).

## B5. Supporting work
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
