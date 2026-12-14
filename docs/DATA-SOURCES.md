# HEGEMON — Data sources & how every figure is used

All gameplay numbers derive from real-world figures. Each country document
carries **per-field provenance** (`_sources`), visible in-game via the
database button in the top bar and in the CLI (`hegemon dossier <country>`).

## 1. Live sources (pulled weekly from the World Bank open API)

| Field | World Bank code | Unit | Used for |
|---|---|---|---|
| Population | `SP.POP.TOTL` | millions | **Manpower** resource → infantry recruitment, manpower ranking |
| GDP | `NY.GDP.MKTP.CD` | billion USD | **Economy** resource → credits (unit costs, upgrades, market) |
| Cereal production | `AG.PRD.CREL.MT` | million t/year | **Cereal** resource → infantry rations |
| Fisheries production | `ER.FSH.PROD.MT` | million t/year | **Fisheries** resource → infantry rations |
| Renewable water | `ER.H2O.INTR.K3` | km³/year | **Water** resource → all armies on the march |
| Armed forces personnel | `MS.MIL.TOTL.P1` | thousands | Starting garrisons (real army size), Intel dossiers, rankings |
| Military spending (% GDP) | `MS.MIL.XPND.GD.ZS` | % of GDP | Intel dossiers, CLI `hegemon military` |
| Livestock production index | `AG.PRD.LVSK.XD` | index 2014-16=100 | Intel trend (meat output evolution) |
| Exports of goods & services | `NE.EXP.GNFS.CD` | billion USD/yr | Trade trends, trade-balance display |
| Imports of goods & services | `NE.IMP.GNFS.CD` | billion USD/yr | Trade trends, trade-balance display |
| Population aged 0–14 | `SP.POP.0014.TO.ZS` | % of population | "Future manpower" trend |

- **History**: the sync also stores the full **year-series (2019→latest)** per field
  (`hist`) → powers the Intel trend sparklines (economy, population, cereal,
  personnel, military spending).
- **Refresh**: `npm run data:sync` / `hegemon sync` weekly (`0 6 * * 1` cron),
  automatically on API boot when older than 6 days. Per-batch retries; a slow
  indicator never kills the sync (partial updates keep previous values).
- **Store**: MongoDB (`realrisk` database, `countries` collection) with a
  JSON-file fallback — same interface, game always runs offline.

## 2. Curated snapshot (official annual publications, bundled in `src/data/`)

| Field | Official source | File | Used for |
|---|---|---|---|
| Oil production | EIA / OPEC estimates | base rows (`americas_europe`, `africa`, `asia_oceania`) | **Oil** resource → armor & aviation fuel, march fuel |
| Natural gas | EIA estimates | base rows | **Gas** resource → artillery propellant, industry |
| Steel production | World Steel Association | base rows | **Steel** resource → fortifications, armor, artillery |
| Livestock (meat) | FAO | `extended.js` | **Livestock** resource → infantry rations |
| Minerals (iron ore + coal + copper + bauxite) | USGS mineral surveys | `extended.js` | **Minerals** resource → armor production |
| Tanks / aircraft / naval vessels | IISS Military Balance | `military.js` | Starting garrisons → armor/air/**fleets** (ships÷50), Intel, rankings |
| Personnel (fallback) | IISS Military Balance | `military.js` | When WB value missing |

Base rows also carry population/GDP/cereal/water as **offline fallback** —
whenever the live value exists it overwrites the snapshot (and vice versa:
snapshot fills gaps the API never delivered).

## 3. Derived mechanics (calibrated, not raw)

| Mechanic | Basis | Realism note |
|---|---|---|
| Resource → game points | `points = √(raw × scale)` | Square-root compression: super-producers dominate without making small nations worthless |
| Starting garrison | personnel √×0.55 (inf), /150 (artillery), tanks/300, aircraft/300 | Real army size → US ≈ 56 units, Fiji ≈ 1 |
| Combat lethality | `DMG_SCALE = 0.06` | Calibrated so attrition ≈ 1–3 %/day of engaged strength (France 1940, Normandy, Stalingrad rates) |
| Battle break | 40 % of peak combat value | NATO/US doctrine: units combat-ineffective at 30–40 % losses |
| Battle duration | 1 round = 4 game-days | Validated against **9 real wars** (`npm run test:wars`), ±2.5× band |
| Training time | inf 30 d · art/tank 45 d · air 150 d | Real pipelines (8–12 wks / 3–4 mo / 1–2 yrs) compressed ≈3× |
| March speed | ~40–60 km/game-day | Mechanized army road-march rates; supplies paid upfront |
| March supplies | FAO rations (grain/meat/fish/water per soldier-day) + EIA fuel ratios | `logistics.js` |
| Battle supplies | shells (steel), propellant (gas), fuel (oil) per unit-round | `logistics.js` |
| Regions & bonuses | 10 macro-regions | Full-control mobilization bonus |

## 4. Not yet implemented — planned sources (see BACKLOG.md)

| Missing reality | Source to use | Planned effect |
|---|---|---|
| **Consumption (food balance)** | FAO Food Balance Sheets (production + imports − exports) | Real consumption trends per capita; famine risk for import-dependent nations |
| **Bilateral trade time-series** | UN Comtrade public API (free key) | Full partner matrix + trade flows evolving over time (top partners are curated today) |
| **Oil & gas reserves** | EIA proved reserves | ✅ DONE — `src/data/reserves.js` (46 majors): 'years at current output' in dossiers |
| **Strategic arsenals** | CSIS Missile Threat Project, IISS Military Balance 2024, SIPRI Yearbook | ✅ DONE — `src/data/missiles.js` (34 holders): SRBM/MRBM/ICBM/cruise counts + BMD level 0–5 + systems; drives `missileStrike` (range-gated, BMD interception roll, garrison attrition, infrastructure damage) + **production** (`queueMissileBuild`/`queueBmdBuild` — build missiles & upgrade BMD like any unit) — see `src/game/missiles.js` |
| **Foreign military bases** | US DoD Base Structure Report, CSIS military-bases database, IISS Military Balance 2024 | ✅ DONE — `src/data/bases.js` (54 bases): forward missile launch sites (draw on home arsenal), host-nation rent scaled by host GDP, dossier sections — see `src/game/bases.js` |
| **Arms transfers** | SIPRI-style figures | ✅ DONE — `src/data/arms.js` suppliers/customers per nation, shown in dossiers |
| **Sanctions** | OFAC / EU / UN curated lists | ✅ DONE — `src/game/sanctions.js`:10 regimes; sanctioned nations pay ×1.5 buy / ×0.7 sell on the market, chip in dossiers |
| **Arms transfers** | SIPRI Arms Transfers Database | Buy/sell equipment between nations instead of only building |
| **Alliances & treaties** | Official lists (NATO, CSTO, AUKUS, bilateral pacts) | ✅ DONE — `src/game/alliances.js`:9 blocs +10 pairs, AI never attacks encoded allies |
| **Sanctions** | EU / OFAC / UN sanctions lists | Embargoes that cut trade income |
| **Energy reserves** | EIA proved reserves | Strategic depth: Venezuela-class producers matter |
| **Food import dependency** | FAO food trade balance | Vulnerability: Egypt-class importers risk famine events |
| **Armed-conflict intensity** | ACLED, UCDP/PRIO | Instability modifiers, partisan risk |
| **Nuclear status** | NPT / official declarations | Deterrence & escalation rules |
| **Sea distances & chokepoints** | UNCTAD, Suez/Panama authorities | Realistic naval logistics, strait control |
| **Nuclear status** | NPT / official declarations | Deterrence & escalation rules |
| **Conflict intensity** | ACLED / UCDP (open data) | Instability modifiers, partisan risk in conquered lands |

## 5. Where to see it

- **In game**: 🗄 button (top bar) → per-indicator source, last sync, manual sync.
- **CLI**: `hegemon status`, `hegemon dossier <country>`, `hegemon sync`.
- **Tests**: `npm run test:wars` (historical validation), `npm run test:battle`… (`test:battles`).
