// ============================================================
// HEGEMON engine — real-time with pause (Baldur's Gate style)
//
// • The clock always runs (1 game-day per second at 1×).
// • The player can pause at any moment to issue orders.
// • Everything costs TIME as well as resources:
//     training  → TRAINING_DAYS per unit
//     travel    → distance-based ETA
//     battles   → one round every BATTLE_ROUND_DAYS
//     upgrades  → UPGRADE_DAYS
// • Income accrues continuously (monthly production / 30 per day).
// ============================================================
import {
  VICTORY_SHARE, REGION_BONUS, AUTO_PAUSE_DEFAULT, UPGRADES, MARKET_PRICES,
  TRAINING_DAYS, UPGRADE_DAYS, BATTLE_ROUND_DAYS, TRAINING_SLOTS,
  MAX_DAYS, UPKEEP_PER_UNIT,
} from './config.js'
import { UNITS, UNIT_KEYS, emptyArmy, armyCount, armyValue, subArmy } from './units.js'
import {
  RESOURCES, RESOURCE_KEYS, countryIncome, combatRound, defenseBonus,
  estimateWin, totalAtk, totalDef, BREAK_PCT, DMG_SCALE, DRY_ARSENAL_PENALTY,
} from './formulas.js'
import { marchCost, battleRoundCost, shortOf, payCapped, addInto } from './logistics.js'
import { isNuclear } from './nuclear.js'
import { isSanctioned, SANCTION_MARKET } from './sanctions.js'
import {
  clone, pushLog, pushReport, armyStr, formatDate, dayOf, travelDays,
  humanId, canAfford, missingResources, pay, pauseFor,
} from './state.js'
import { resolveMissileImpact } from './arsenal.js'
import { sameSide, areAllied } from './state.js'
import { handicapFor, scaleArmy } from './balance.js'
import { normalizeSect, factionForTerritory, bonusPct, discountedCost, bonusFor, factionFor } from './sects.js'
import { emptyDiplomacy, applyDiplomacyMonth } from './diplomacy.js'

export { sameSide, areAllied } from './state.js'

// public API re-exports: consumers keep importing from the engine
export { handicapFor, scaleArmy, strengthScore, SUPERPOWER_TOP, SUPERPOWER } from './balance.js'
export {
  SECT_BONUS, factionFor, normalizeSect, operatesIn, bonusFor, bonusPct,
  discountedCost, factionForTerritory,
} from './sects.js'
export { FACTIONS, FACTION_BY_KEY, FACTION_KEYS, FACTION_TYPES } from '../data/factions.js'
export {
  proposeAllianceFor, respondProposalFor, breakAllianceFor, alliancePathFor,
  minOfferFor, aiAccepts, alliancesOf, proposalsFor, normalizeTerms,
  DURATION_CHOICES, MAX_ACTIVE, BREAK_FEE, emptyDiplomacy, applyDiplomacyMonth,
} from './diplomacy.js'

// public API re-exports: consumers keep importing from the engine
export { armyStr, formatDate, dayOf, travelDays, pushReport } from './state.js'
export { queueMissile, queueMissileBuild, queueBmdBuild, queueMissileFor, queueMissileBuildFor, queueBmdBuildFor } from './arsenal.js'
export { strikeOptions } from './missiles.js'
import {
  MISSILE_TIERS, MISSILE_TIERS_LIST, BMD_MAX,

} from './missiles.js'
import { hasBase, baseRent } from './bases.js'
import { PLAYABLE_NAMES, ADJACENCY, centroidFor, isLandlocked } from './geo.js'

const START_STOCK = {
  credits: 150, oil: 40, gas: 30, cereal: 40, livestock: 20,
  fisheries: 10, water: 40, steel: 30, minerals: 30, labor: 60,
}

const EMPTY_DATA = {
  pop: 0, gdp: 0, oil: 0, gas: 0, cereal: 0, water: 0, steel: 0,
  livestock: 0, fisheries: 0, minerals: 0,
  personnel: 0, tanks: 0, aircraft: 0, naval: 0, milGdp: 0, livestockIdx: 0,
  exports: 0, imports: 0, youthPct: 0,
  trade: null, arms: null, reserves: null, missiles: null,
}

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------

// ------------------------------------------------------------
// Setup
// ------------------------------------------------------------

/**
 * Create a game in REAL-WORLD mode:
 *  • you pick an existing nation and command it
 *  • every other territory starts as its own real country (AI)
 *  • starting garrisons are derived from real armed-forces data
 *    (personnel → infantry/artillery, tank & aircraft inventories)
 */
export function createGame({ country, difficulty = 'normal', data, mode = 'conquest', sides = null, victoryShare = VICTORY_SHARE, sect = null }) {
  const dataByName = Object.fromEntries(data.map((d) => [d.name, d]))
  const names = PLAYABLE_NAMES

  const humanIdx = Math.max(0, names.indexOf(country))
  const humanName = names[humanIdx]

  // B1 balance: commanding a super-power costs starting armies
  const handicap = handicapFor(humanName, data)

  // B2 faction: the human picks one at start (or none); AI powers
  // get a real organisation present in their home country
  const humanSect = normalizeSect(sect)

  const sideOf = (n) =>
    mode === 'battle' && sides ? (sides.A?.includes(n) ? 'A' : sides.B?.includes(n) ? 'B' : null) : null
  const players = names.map((n, i) => ({
    id: i,
    name: n,
    isAI: i !== humanIdx,
    difficulty,
    colorIdx: i,
    res: { ...START_STOCK },
    eliminated: false,
    home: n,
    side: sideOf(n),
    sect: i === humanIdx ? humanSect : factionForTerritory(n),
    ...(i === humanIdx && handicap ? { handicap } : null),
  }))

  const territories = {}
  names.forEach((name, idx) => {
    const d = dataByName[name]
    const m = d?.missiles
    const arsenal = m
      ? { srbm: m.srbm || 0, mrbm: m.mrbm || 0, icbm: m.icbm || 0, cruise: m.cruise || 0 }
      : { srbm: 0, mrbm: 0, icbm: 0, cruise: 0 }
    const garrison = realGarrison(d)
    territories[name] = {
      name,
      region: d?.region ?? null,
      owner: idx, // every nation starts owning its own land
      army: idx === humanIdx && handicap ? scaleArmy(garrison, handicap.factor) : garrison,
      fort: 0,
      dev: 0,
      arsenal,
      arsenalMax: { ...arsenal },
      bmd: m?.bmd || 0, // mutable missile-defence level (upgradable)
      data: { ...EMPTY_DATA, ...(d || {}) },
    }
  })

  const state = {
    players,
    territories,
    clock: { day: 0, speed: 1, pausedBy: null, holds: [] },
    mode, // 'conquest' (control X%) | 'battle' (two sides, wipe the other out)
    sides, // battle mode: { A: [country names], B: [country names] } — null in conquest
    victoryShare: Math.min(0.9, Math.max(0.1, Number(victoryShare) || VICTORY_SHARE)),
    autoPause: { ...AUTO_PAUSE_DEFAULT },
    orders: [],
    battles: {},
    aiNext: {},
    income: {},
    seq: 1,
    selected: humanName,
    reportQueue: [],
    winner: null,
    log: [],
    logSeq: 0,
    history: [], // persistent battle history (last50)
    diplomacy: emptyDiplomacy(), // B4 alliances, proposals, log
    totalTerritories: names.length,
    humanId: humanIdx,
  }

  for (const p of players) {
    if (p.isAI) state.aiNext[p.id] = 3 + Math.random() * 3
  }

  recomputeIncome(state)
  pushLog(
    state,
    'system',
    `You command ${humanName}. The world stands as it is today: ${names.length} nations, real armies, real production. Time runs — press SPACE to pause.`
  )
  if (handicap) {
    pushLog(
      state,
      'system',
      `⚖ Balanced start: ${handicap.label} ${humanName} — starting garrisons reduced ${handicap.pct}% (fair play).`
    )
  }
  if (humanSect) {
    const f = factionFor(humanSect)
    pushLog(state, 'system', `⚜ You join the ${f.name}: ${bonusFor(humanSect).label}.`)
  }
  return state
}

/**
 * Upgrade a saved game created before newer fields existed:
 *  • missing army keys are backfilled (fleets from real ship counts)
 *  • non-finite counts are sanitised (old NaN leaks)
 *  • country data is REFRESHED from the current dataset so trends,
 *    trade ties and live sources always show the newest figures
 * @param {object} saved parsed save-game (mutated and returned)
 * @param {Array<object>} [freshData] current country dataset
 * @returns {object} the same save, migrated
 */
/**
 * Multiplayer join: hand an AI nation over to a human player.
 * @param {object} s game state
 * @param {string} country nation to take over (must be AI-held and unclaimed)
 * @param {string} [sect] faction key chosen by the joiner (or none)
 * @returns {object} new game state (unchanged if invalid or already taken)
 */
export function addHuman(s, country, sect = null) {
  const p = s.players.find((x) => x.name === country)
  if (!p || !p.isAI || s.winner !== null) return s
  const n = clone(s)
  n.players[p.id].isAI = false
  // B2: the joiner's chosen faction replaces the seat's AI one (null = none)
  n.players[p.id].sect = normalizeSect(sect)
  if (n.players[p.id].sect) {
    pushLog(
      n,
      'system',
      `⚜ ${country} joins as the ${factionFor(n.players[p.id].sect).name}: ${bonusFor(n.players[p.id].sect).label}.`
    )
  }
  if (n.mode === 'battle' && n.sides) {
    n.players[p.id].side = n.sides.A?.includes(country) ? 'A' : n.sides.B?.includes(country) ? 'B' : null
  }
  delete n.aiNext[p.id]
  pushLog(n, 'system', `⚑ ${country} is now commanded by a human player.`, p.id)
  // B1 balance: a human taking a super-power seat pays the same
  // premium as the host did at creation (their whole force trims).
  const rows = Object.values(n.territories).map((t) => t.data)
  const joinHandicap = handicapFor(country, rows)
  if (joinHandicap) {
    for (const t of Object.values(n.territories)) {
      if (t.owner === p.id) t.army = scaleArmy(t.army, joinHandicap.factor)
    }
    n.players[p.id].handicap = joinHandicap
    pushLog(
      n,
      'system',
      `⚖ Balanced start: ${country} joins as a ${joinHandicap.label} — its garrisons reduced ${joinHandicap.pct}% (fair play).`
    )
  }
  return n
}


/** Player ids of every human-controlled power (multiplayer aware). */
export function humanIdsOf(s) {
  return s.players.filter((p) => !p.isAI).map((p) => p.id)
}

/**
 * Upgrade a save written by an older build: backfills naval garrisons,
 * missile arsenals, battle history, pause holds and refreshes territory
 * data from the current dataset. Mutates and returns `saved`.
 * @param {object} saved parsed save (any previous version)
 * @param {object[]} freshData current country dataset
 * @returns {object} the same save, brought up to the current schema
 */
export function migrateSave(saved, freshData) {
  if (!saved?.territories) return saved
  const fresh = new Map((freshData || []).map((d) => [d.name, d]))
  for (const t of Object.values(saved.territories)) {
    const hadNaval = !!(t.army && 'naval' in t.army)
    t.army = { ...emptyArmy(), ...t.army }
    if (!hadNaval && t.data) t.army.naval = realGarrison(t.data).naval
    for (const k of UNIT_KEYS) if (!Number.isFinite(t.army[k])) t.army[k] = 0
    const updated = fresh.get(t.name)
    if (updated) t.data = updated // newest indicators (hist, trade, live sources…)
    if (t.bmd === undefined) t.bmd = t.data?.missiles?.bmd || 0
    // missile arsenal backfill (feature added after old saves existed)
    if (!t.arsenal) {
      const m = t.data?.missiles
      t.arsenal = m
        ? { srbm: m.srbm || 0, mrbm: m.mrbm || 0, icbm: m.icbm || 0, cruise: m.cruise || 0 }
        : { srbm: 0, mrbm: 0, icbm: 0, cruise: 0 }
      t.arsenalMax = { ...t.arsenal }
    }
  }
  // shared pause holds (multiplayer feature added after old saves)
  if (saved.clock && !Array.isArray(saved.clock.holds)) saved.clock.holds = []
  // game modes (B8): old saves are conquest with the default share
  if (!saved.mode) saved.mode = 'conquest'
  if (!saved.victoryShare) saved.victoryShare = VICTORY_SHARE
  if (saved.mode === 'battle' && !saved.sides) {
    saved.mode = 'conquest'
    saved.sides = null
  }
  if (Array.isArray(saved.players)) {
    for (const pl of saved.players) {
      if (pl.side === undefined) {
        pl.side = saved.sides ? (saved.sides.A?.includes(pl.home) ? 'A' : saved.sides.B?.includes(pl.home) ? 'B' : null) : null
      }
      if (pl.sect === undefined) pl.sect = null // B2: old saves play without factions
    }
  }
  if (!saved.diplomacy || !Array.isArray(saved.diplomacy.alliances)) {
    saved.diplomacy = emptyDiplomacy() // B4: old saves start with no pacts
  }
  // battle history + per-side supply spend (features added after old saves)
  if (!Array.isArray(saved.history)) saved.history = []
  for (const b of Object.values(saved.battles || {})) {
    if (!b.spendA) b.spendA = {}
    if (!b.spendD) b.spendD = {}
  }
  return saved
}

/** Garrison derived from real armed-forces figures (personnel in thousands, unit inventories).
 *  Superpowers field huge armies; micro-states a token garrison — the real ratio. */
export function realGarrison(d) {
  const army = emptyArmy()
  const personnel = Number(d?.personnel) || 0
  const tanks = Number(d?.tanks) || 0
  const aircraft = Number(d?.aircraft) || 0
  const ships = Number(d?.naval) || 0
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)))
  army.inf = clamp(Math.sqrt(personnel) * 0.55, 1, 20)
  army.art = clamp(personnel / 150, 0, 10)
  army.tank = clamp(tanks / 300, 0, 12)
  army.air = clamp(aircraft / 300, 0, 14)
  army.naval = clamp(ships / 50, 0, 8)
  return army
}

// ------------------------------------------------------------
// Economy
// ------------------------------------------------------------

/**
 * Monthly resource income for one power: territory output × infrastructure
 * stack, regional bonuses for controlling a whole region, upkeep from
 * standing armies.
 * @param {object} s game state
 * @param {number} playerId power to compute for
 * @returns {Record<string, number>} per-resource monthly net income
 */
export function computeIncome(s, playerId) {
  const out = Object.fromEntries(RESOURCE_KEYS.map((k) => [k, 0]))
  const regionOwned = {}
  const regionTotal = {}
  let count = 0
  let unitTotal = 0

  for (const t of Object.values(s.territories)) {
    if (t.region) regionTotal[t.region] = (regionTotal[t.region] || 0) + 1
    if (t.owner !== playerId) continue
    count++
    unitTotal += armyCount(t.army)
    if (t.region) regionOwned[t.region] = (regionOwned[t.region] || 0) + 1
    // infrastructure stack: roads + power + hydro raise everything,
    // refineries specifically raise oil & gas output; a matching
    // religious faction (B2) adds its +15 % where it operates
    const base =
      1 + (t.dev ? 0.15 : 0) + (t.power ? 0.08 : 0) + (t.hydro ? 0.06 : 0) +
      bonusPct(s.players[playerId]?.sect, t.name, 'income') / 100
    const inc = countryIncome(t.data)
    for (const k of RESOURCE_KEYS) {
      const extra = (k === 'oil' || k === 'gas') && t.refinery ? 0.25 : 0
      out[k] += Math.round(inc[k] * (base + extra))
    }
  }

  // foreign bases: the host pays rent (host-nation support scaled by GDP)
  const homeName = s.players[playerId]?.home
  if (homeName) {
    out.credits += baseRent(homeName, (host) => s.territories[host]?.data?.gdp || 0)
  }

  const bonuses = []
  for (const r of Object.keys(regionTotal)) {
    if (regionOwned[r] === regionTotal[r] && REGION_BONUS[r]) {
      out.credits += REGION_BONUS[r]
      bonuses.push({ region: r, bonus: REGION_BONUS[r] })
    }
  }
  return { resources: out, territories: count, units: unitTotal, bonuses }
}

function recomputeIncome(s) {
  for (const p of s.players) {
    s.income[p.id] = computeIncome(s, p.id)
  }
}

/** Monthly production of a player (points per game-month). */
export function playerIncome(s, playerId) {
  return s.income[playerId] || computeIncome(s, playerId)
}

/**
 * Can a stock cover a cost completely?
 * @param {Record<string, number>} res resource stock
 * @param {Record<string, number>} cost required amounts
 * @returns {boolean} true when every resource suffices
 */
// ------------------------------------------------------------
// Orders: everything costs time
// ------------------------------------------------------------

function nearestOwned(s, fromName, playerId) {
  if (s.territories[fromName]?.owner === playerId) return fromName
  const seen = new Set([fromName])
  let frontier = [fromName]
  for (let depth = 0; depth < 12 && frontier.length; depth++) {
    const next = []
    for (const cur of frontier) {
      for (const nb of ADJACENCY[cur] || []) {
        if (seen.has(nb)) continue
        seen.add(nb)
        if (s.territories[nb]?.owner === playerId) return nb
        next.push(nb)
      }
    }
    frontier = next
  }
  return null
}


/**
 * Queue a unit for the single human (solo convenience wrapper around
 * {@link queueRecruitFor}).
 * @param {object} s game state
 * @param {string} name territory to train in
 * @param {UnitKey} unitKey unit type
 * @returns {object} new game state (unchanged if not allowed)
 */
export function queueRecruit(s, name, unitKey) {
  return queueRecruitFor(s, name, unitKey, humanId(s))
}

/**
 * Queue a unit in a territory (paid upfront, deployed after training).
 * @param {object} s game state
 * @param {string} name territory name (must belong to the player)
 * @param {UnitKey} unitKey unit type to train
 * @param {number} playerId owner of the territory
 * @returns {object} new game state (unchanged if not allowed)
 */
export function queueRecruitFor(s, name, unitKey, playerId) {
  const t = s.territories[name]
  const unit = UNITS[unitKey]
  if (!t || !unit || s.winner !== null) return s
  if (t.owner !== playerId) return s
  const owner = s.players[playerId]
  // B2: a political faction operating here trims recruitment −10 %
  const cost = discountedCost(unit.cost, bonusPct(owner.sect, name, 'recruit'))
  if (owner.eliminated || !canAfford(owner.res, cost)) return s
  // training capacity: a nation can only run so many courses at once
  if (s.orders.filter((o) => o.kind === 'recruit' && o.owner === playerId).length >= TRAINING_SLOTS) return s

  const n = clone(s)
  pay(n.players[playerId].res, cost)
  n.orders.push({
    id: n.seq++,
    kind: 'recruit',
    owner: playerId,
    territory: name,
    unit: unitKey,
    totalDays: TRAINING_DAYS[unitKey],
    daysLeft: TRAINING_DAYS[unitKey],
  })
  return n
}

/**
 * Queue a territory upgrade for the single human (solo wrapper around
 * {@link queueUpgradeFor}).
 * @param {object} s game state
 * @param {string} name territory to upgrade
 * @param {string} upKey upgrade key (`fort` / `dev`)
 * @returns {object} new game state (unchanged if not allowed)
 */
export function queueUpgrade(s, name, upKey) {
  return queueUpgradeFor(s, name, upKey, humanId(s))
}

/**
 * Queue a fortification/infrastructure upgrade in a territory.
 * @param {object} s game state
 * @param {string} name territory (must belong to the player)
 * @param {string} upKey upgrade key (`fort` / `dev`)
 * @param {number} playerId owner of the territory
 * @returns {object} new game state (unchanged if not allowed)
 */
export function queueUpgradeFor(s, name, upKey, playerId) {
  const t = s.territories[name]
  const up = UPGRADES[upKey]
  if (!t || !up || s.winner !== null || t[upKey]) return s
  if (t.owner !== playerId) return s
  const owner = s.players[playerId]
  // B2: an esoteric faction operating here builds influence −10 %
  const cost = discountedCost(up.cost, bonusPct(owner.sect, name, 'upgrade'))
  if (owner.eliminated || !canAfford(owner.res, cost)) return s

  const n = clone(s)
  pay(n.players[playerId].res, cost)
  n.orders.push({
    id: n.seq++,
    kind: 'upgrade',
    owner: playerId,
    territory: name,
    up: upKey,
    totalDays: UPGRADE_DAYS[upKey],
    daysLeft: UPGRADE_DAYS[upKey],
  })
  return n
}

/**
 * March units between owned territories for the single human (solo
 * wrapper around {@link queueMoveFor}).
 * @param {object} s game state
 * @param {string} from origin territory
 * @param {string} to destination territory
 * @param {Record<string, number>} army units to send
 * @returns {object} new game state (unchanged if not allowed)
 */
export function queueMove(s, from, to, army) {
  return queueMoveFor(s, from, to, army, humanId(s))
}

/**
 * March units between adjacent owned territories (or into our own
 * ongoing assault). Supplies for the whole trip are paid upfront;
 * fleets are excluded from landlocked destinations.
 * @param {object} s game state
 * @param {string} from origin territory
 * @param {string} to destination territory
 * @param {Record<string, number>} army units to send (clamped to garrison)
 * @param {number} playerId acting player
 * @returns {object} new game state
 */
export function queueMoveFor(s, from, to, army, playerId) {
  if (s.winner !== null) return s
  const a = s.territories[from]
  const b = s.territories[to]
  if (!a || !b || a.owner !== playerId || b.owner === null) return s
  if (!(ADJACENCY[from] || []).includes(to)) return s
  if (b.owner !== playerId) {
    // moving into enemy land is only allowed to join OUR ongoing
    // assault there (reinforcements from a second border territory)
    const assault = Object.values(s.battles).some(
      (bt) => bt.state === 'active' && bt.to === to && bt.attacker === playerId
    )
    if (!assault) return s
  }
  // the besieged defender's garrison is engaged and cannot march away
  // (evacuate from the War Room instead). The attacker's COMMITTED
  // units live in the battle record — never orderable — so their
  // remaining origin garrison is free to reinforce the assault,
  // which is exactly what the Reinforce button does.
  if (
    Object.values(s.battles).some(
      (bt) => bt.state === 'active' && bt.to === from && bt.defender === playerId
    )
  )
    return s

  const send = { ...emptyArmy() }
  let total = 0
  for (const k of UNIT_KEYS) {
    // fleets cannot sail to a landlocked country
    if (k === 'naval' && isLandlocked(to)) continue
    send[k] = Math.max(0, Math.min(army?.[k] || 0, a.army[k] || 0))
    total += send[k]
  }
  if (total === 0) return s

  const days = travelDays(from, to)
  // logistics: the whole trip's supplies are paid upfront (FAO rations + fuel)
  const supply = marchCost(send, days)
  const short = shortOf(s.players[playerId].res, supply)
  if (short.length) return s

  const n2 = clone(s)
  for (const [k, v] of Object.entries(supply)) n2.players[playerId].res[k] -= v
  const nt = n2.territories[from]
  for (const k of UNIT_KEYS) nt.army[k] -= send[k]
  n2.orders.push({
    id: n2.seq++,
    kind: 'move',
    owner: playerId,
    from,
    to,
    army: send,
    supply,
    totalDays: days,
    daysLeft: days,
  })
  return n2
}

// ------------------------------------------------------------
// Battles
// ------------------------------------------------------------

/**
 * Stable id of the battle fought over one route.
 * @param {string} from attacker origin
 * @param {string} to contested territory
 * @returns {string} `from>to`
 */
export function battleId(from, to) {
  return `${from}>${to}`
}

/**
 * Launch an assault as the single human (solo wrapper around
 * {@link startAttackFor}).
 * @param {object} s game state
 * @param {string} from attacker origin (adjacent, owned)
 * @param {string} to enemy territory to contest
 * @param {number} commitment fraction of the garrison to commit (0–1)
 * @returns {object} new game state (unchanged if not allowed)
 */
export function startAttack(s, from, to, commitment) {
  return startAttackFor(s, from, to, commitment, humanId(s))
}

/**
 * Start a battle: commit units against an adjacent enemy territory.
 * One battle per origin/destination; a nuclear heartland response
 * is resolved later during the fighting rounds.
 * @param {object} s game state
 * @param {string} from attacking territory (owned by playerId)
 * @param {string} to defended territory (enemy)
 * @param {Record<string, number>} commitment units committed
 * @param {number} playerId attacker
 * @returns {object} new game state
 */
export function startAttackFor(s, from, to, commitment, playerId) {
  if (s.winner !== null) return s
  const a = s.territories[from]
  const d = s.territories[to]
  if (!a || !d || a.owner !== playerId || d.owner === null || d.owner === playerId) return s
  if (sameSide(s, playerId, d.owner)) return s // battle mode: no friendly fire
  if (areAllied(s, playerId, d.owner)) return s // B4: non-aggression pact (break it first)
  if (!(ADJACENCY[from] || []).includes(to)) return s
  if (Object.values(s.battles).some((bt) => bt.state === 'active' && (bt.from === from || bt.to === to))) return s

  const send = { ...emptyArmy() }
  let total = 0
  for (const k of UNIT_KEYS) {
    // fleets cannot bombard a landlocked country
    if (k === 'naval' && isLandlocked(to)) continue
    send[k] = Math.max(0, Math.min(commitment?.[k] || 0, a.army[k] || 0))
    total += send[k]
  }
  if (total === 0) return s

  const n = clone(s)
  const nt = n.territories[from]
  for (const k of UNIT_KEYS) nt.army[k] -= send[k]

  // war disruption: attacking a country you trade with breaks the flow
  // immediately — your economy pays for it upfront
  const homeName = n.players[playerId]?.home
  const homeTrade = homeName ? n.territories[homeName]?.data?.trade : null
  if (homeTrade && homeName !== to) {
    const tie = Math.max(
      homeTrade.exp.find((x) => x.name === to)?.share || 0,
      homeTrade.imp.find((x) => x.name === to)?.share || 0
    )
    if (tie >= 4) {
      const monthly = computeIncome(n, playerId).resources.credits || 0
      const disruption = Math.round((tie / 100) * monthly * 1.5)
      if (disruption > 0) {
        n.players[playerId].res.credits = Math.max(0, n.players[playerId].res.credits - disruption)
        pushLog(n, 'economy', `\u{1F4C9} War disruption: trade with ${to} cut (${tie}%) — ${disruption} credits lost`, playerId)
      }
    }
  }

  const id = battleId(from, to)
  n.battles[id] = {
    id,
    from,
    to,
    attacker: a.owner,
    defender: d.owner,
    a: send,
    aStart: { ...send },
    roundTimer: 0,
    roundNo: 0,
    defBonus: defenseBonus(d),
    aStartFire: totalAtk(send) + totalDef(send),
    dStartFire: totalAtk(d.army) + totalDef(d.army),
    aPeak: totalAtk(send) + totalDef(send),
    dPeak: totalAtk(d.army) + totalDef(d.army),
    aCarry: 0,
    dCarry: 0,
    startedDay: n.clock.day,
    state: 'active',
    rounds: [],
    dStart: { ...d.army },
    spendA: {},
    spendD: {},
    supplyShort: false,
  }

  // REACTIVITY: an AI whose land is attacked responds on the very next
  // tick instead of waiting for its regular strategic cycle
  if (n.players[d.owner]?.isAI) {
    n.aiNext[d.owner] = Math.min(n.aiNext[d.owner] ?? Infinity, n.clock.day)
  }

  pushLog(n, 'battle', `⚔️ ${s.players[a.owner].name} attacks ${to} (${total} units vs ${armyStr(d.army)})`, a.owner)
  triggerAutoPause(n, 'battleStart', a.owner, d.owner)
  checkVictory(n)
  return n
}

/**
 * Attacker withdraws: committed units fall back to their origin.
 * @param {object} s game state
 * @param {string} id battle id (`from>to`)
 * @returns {object} new game state
 */
export function abandonAttack(s, id, playerId = null) {
  const bt = s.battles[id]
  if (!bt || bt.state !== 'active' || s.winner !== null) return s
  if (playerId !== null && bt.attacker !== playerId) return s
  const n = clone(s)
  const b = n.battles[id]
  b.state = 'done'
  b.result = 'withdrawn'
  const backTo = nearestOwned(n, b.from, b.attacker) ?? b.from
  const t = n.territories[backTo]
  if (t && t.owner === b.attacker) {
    for (const k of UNIT_KEYS) t.army[k] += b.a[k]
  }
  recordHistory(n, b, 'withdrawn')
  delete n.battles[id]
  pushLog(n, 'battle', `🏳️ ${n.players[b.attacker].name} withdraws from ${b.to} (${armyStr(b.a)} retreat to ${backTo})`, b.attacker)
  return n
}

/**
 * Defender evacuates the garrison to a friendly neighbour, losing
 * the territory but keeping the army.
 * @param {object} s game state
 * @param {string} id battle id
 * @param {string} toTerritory friendly retreat destination
 * @returns {object} new game state
 */
export function withdrawDefense(s, id, toTerritory, playerId = null) {
  const bt = s.battles[id]
  if (!bt || bt.state !== 'active' || s.winner !== null) return s
  if (playerId !== null && bt.defender !== playerId) return s
  const b0 = s.battles[id]
  const dest = s.territories[toTerritory]
  if (!dest || dest.owner !== b0.defender) return s
  if (!(ADJACENCY[b0.to] || []).includes(toTerritory)) return s
  if (s.territories[toTerritory].army && Object.values(s.battles).some((x) => x.state === 'active' && x.to === toTerritory)) return s

  const n = clone(s)
  const b = n.battles[id]
  const garrison = { ...n.territories[b.to].army }
  b.state = 'done'
  b.result = 'defenderFled'
  recordHistory(n, b, 'fled', garrison)
  // attacker captures the emptied territory with the committed units
  const cap = n.territories[b.to]
  cap.owner = b.attacker
  cap.army = { ...b.a }
  for (const k of UNIT_KEYS) n.territories[toTerritory].army[k] += garrison[k]
  delete n.battles[id]
  pushLog(n, 'conquest', `🚩 ${n.players[b.attacker].name} takes ${b.to}: ${n.players[b.defender].name} withdrew the garrison to ${toTerritory}`, b.attacker)
  handleElimination(n, b.defender)
  recomputeIncome(n)
  checkVictory(n)
  return n
}

function triggerAutoPause(s, event, attackerId, defenderId) {
  if (s.clock.speed === 0) return
  const humanIds = s.players.filter((p) => !p.isAI).map((p) => p.id)
  if (event === 'battleStart') {
    if (s.autoPause.underAttack && humanIds.includes(defenderId)) {
      pauseFor(s, 'attack', defenderId)
      return
    }
    if (s.autoPause.myBattle && humanIds.includes(attackerId)) {
      pauseFor(s, 'battle', attackerId)
    }
  }
}

// ------------------------------------------------------------
// The tick — advance the world
// ------------------------------------------------------------

/**
 * Advance the world by `dtDays` (only while the clock runs).
 * Accrues income, progresses orders (training, works, marches),
 * resolves battle rounds and fires due AI cycles are applied by
 * the caller via aiDuePlayers()/aiCycle().
 * @param {object} s game state
 * @param {number} dtDays game-days to advance
 * @returns {object} new game state
 */
export function tick(s, dtDays) {
  if (dtDays <= 0 || s.winner !== null || s.clock.speed === 0) return s
  const prevDay = s.clock.day
  const n = clone(s)
  n.clock.day += dtDays

  // B4: crossed a month boundary → alliance installments + expiries
  if (Math.floor(n.clock.day / 30) !== Math.floor(prevDay / 30)) {
    applyDiplomacyMonth(n, prevDay)
  }

  // 1. continuous income (monthly production spread over 30 days)
  recomputeIncome(n)
  for (const p of n.players) {
    if (p.eliminated) continue
    const inc = n.income[p.id]
    if (!inc) continue
    for (const k of RESOURCE_KEYS) p.res[k] += (inc.resources[k] / 30) * dtDays
    // army upkeep: wages & maintenance for every unit in the field
    const upkeep = (inc.units || 0) * UPKEEP_PER_UNIT
    if (upkeep > 0) {
      p.res.credits -= (upkeep / 30) * dtDays
      // bankruptcy floor: never owe more than two months of income
      const floor = -2 * (inc.resources.credits || 0)
      if (p.res.credits < floor) p.res.credits = floor
    }
  }

  // 2. progress orders (training, upgrades, travel)
  const completed = []
  for (const o of n.orders) o.daysLeft -= dtDays
  const due = n.orders.filter((o) => o.daysLeft <= 0)
  n.orders = n.orders.filter((o) => o.daysLeft > 0)
  for (const o of due) completed.push(o)

  for (const o of completed) {
    if (o.kind === 'recruit') {
      const dest = nearestOwned(n, o.territory, o.owner) ?? null
      if (dest) {
        n.territories[dest].army[o.unit] += 1
        if (!n.players[o.owner].isAI && n.autoPause.queueDone) pauseFor(n, 'queue', o.owner)
      } else {
        pushLog(n, 'system', `A ${UNITS[o.unit].name} unit was lost: no territory left to deploy`, o.owner)
      }
    } else if (o.kind === 'upgrade') {
      const t = n.territories[o.territory]
      if (t && t.owner === o.owner) {
        t[o.up] = 1
        pushLog(n, 'recruit', `${UPGRADES[o.up].icon} ${UPGRADES[o.up].name} completed in ${o.territory}`, o.owner)
        if (!n.players[o.owner].isAI && n.autoPause.queueDone) pauseFor(n, 'queue', o.owner)
      }
    } else if (o.kind === 'move') {
      resolveArrival(n, o)
    } else if (o.kind === 'missile') {
      resolveMissileImpact(n, o)
    } else if (o.kind === 'missileBuild') {
      const t = n.territories[o.territory]
      if (t && t.owner === o.owner && t.arsenal) {
        t.arsenal[o.tier] += 1
        t.arsenalMax[o.tier] += 1 // produced stock raises the restock ceiling
        pushLog(n, 'recruit', `🚀 ${MISSILE_TIERS[o.tier].name} production complete in ${o.territory}`, o.owner)
        if (!n.players[o.owner].isAI && n.autoPause.queueDone) pauseFor(n, 'queue', o.owner)
      }
    } else if (o.kind === 'bmdBuild') {
      const t = n.territories[o.territory]
      if (t && t.owner === o.owner) {
        t.bmd = Math.min(BMD_MAX, (t.bmd || 0) + 1)
        pushLog(n, 'recruit', `🛡 Missile defence upgraded to level ${t.bmd} in ${o.territory}`, o.owner)
        if (!n.players[o.owner].isAI && n.autoPause.queueDone) pauseFor(n, 'queue', o.owner)
      }
    }
  }

  // arsenals restock slowly (real production — ~5% of the original
  // stock per month, so long wars never run the world dry)
  const prevMonth = Math.floor((n.clock.day - dtDays) / 30)
  const nowMonth = Math.floor(n.clock.day / 30)
  if (nowMonth > prevMonth) {
    for (const t of Object.values(n.territories)) {
      if (!t.arsenal || !t.arsenalMax) continue
      for (const k of MISSILE_TIERS_LIST) {
        const cap = t.arsenalMax[k] || 0
        if (cap > 0) t.arsenal[k] = Math.min(cap, t.arsenal[k] + Math.max(1, Math.ceil(cap * 0.05)))
      }
    }
  }

  // 3. progress battles
  for (const bt of Object.values(n.battles)) {
    if (bt.state !== 'active') continue
    bt.roundTimer += dtDays
    while (bt.roundTimer >= BATTLE_ROUND_DAYS && n.battles[bt.id]?.state === 'active') {
      bt.roundTimer -= BATTLE_ROUND_DAYS
      playBattleRound(n, bt.id)
    }
  }

  // 4. victory
  checkVictory(n)
  return n
}

/**
 * Freeze the world for a reason, attributed to a player when known.
 * Holds are the multiplayer pause model: time resumes only when no
 * hold remains (`clock.holds = [{ by, reason }]`).
 * @param {object} n game state (mutated)
 * @param {string} by pause reason (banner key)
 * @param {number|null} playerId player the pause belongs to
 */

function resolveArrival(n, o) {
  const dest = n.territories[o.to]
  if (!dest) return
  const friendly = dest.owner === o.owner
  const battle = n.battles[battleId(o.from, o.to)] || Object.values(n.battles).find((b) => b.state === 'active' && b.to === o.to)

  if (friendly) {
    for (const k of UNIT_KEYS) dest.army[k] += o.army[k]
    return
  }
  if (battle && battle.state === 'active') {
    if (battle.attacker === o.owner) {
      // reinforcement joins the assault
      for (const k of UNIT_KEYS) battle.a[k] += o.army[k]
      pushLog(n, 'battle', `🫡 Reinforcements join the assault on ${o.to} (${armyStr(o.army)})`, o.owner)
      return
    }
    if (battle.defender === o.owner) {
      for (const k of UNIT_KEYS) dest.army[k] += o.army[k]
      pushLog(n, 'battle', `🛡️ Reinforcements reach the defense of ${o.to} (${armyStr(o.army)})`, o.owner)
      return
    }
  }
  // destination lost while marching → divert to nearest friendly neighbor, else home
  const divert = nearestNeighborOwned(n, o.to, o.owner)
  if (divert) {
    for (const k of UNIT_KEYS) n.territories[divert].army[k] += o.army[k]
    pushLog(n, 'move', `Units diverted to ${divert}: ${o.to} is no longer ours`, o.owner)
  } else {
    const home = nearestOwned(n, o.from, o.owner)
    if (home) for (const k of UNIT_KEYS) n.territories[home].army[k] += o.army[k]
  }
}

function nearestNeighborOwned(s, name, playerId) {
  for (const nb of ADJACENCY[name] || []) {
    if (s.territories[nb]?.owner === playerId) return nb
  }
  return null
}

/**
 * Battle collateral: prolonged fighting degrades built infrastructure
 * (power plants, refineries, dams, roads) — fleets shred it much
 * faster through naval bombardment.
 * @param {object} n game state (mutated)
 * @param {string} terrName battlefield territory
 * @param {number} rounds battle rounds fought
 * @param {boolean} navalSupport attacker had fleets committed
 */
function damageInfra(n, terrName, rounds, navalSupport) {
  const t = n.territories[terrName]
  if (!t || rounds < 3) return
  const built = ['power', 'refinery', 'hydro', 'dev'].filter((k) => t[k])
  if (!built.length) return
  const hits = Math.min(
    built.length,
    navalSupport ? Math.max(1, Math.ceil(rounds / 3)) : Math.max(1, Math.round(rounds / 6))
  )
  for (const k of built.slice(0, hits)) {
    t[k] = 0
    pushLog(n, 'battle', `\u{1F4A5} ${UPGRADES[k].name} destroyed in the fighting at ${terrName}`)
  }
}

function playBattleRound(n, id) {
  const bt = n.battles[id]
  if (!bt || bt.state !== 'active') return
  const defT = n.territories[bt.to]
  if (!defT) {
    recordHistory(n, bt, 'annulled')
    delete n.battles[id]
    return
  }

  // logistics: both sides burn supplies every round (capped at arsenal)
  const atkSpend = payCapped(n.players[bt.attacker].res, battleRoundCost(bt.a))
  const defSpend = payCapped(n.players[bt.defender].res, battleRoundCost(defT.army))
  addInto(bt.spendA, atkSpend)
  addInto(bt.spendD, defSpend)
  const wantAtk = battleRoundCost(bt.a)
  const wantDef = battleRoundCost(defT.army)
  const aShort = Object.entries(wantAtk).some(([k, v]) => (atkSpend[k] || 0) < v - 1e-9)
  const dShort = Object.entries(wantDef).some(([k, v]) => (defSpend[k] || 0) < v - 1e-9)
  if (aShort) bt.supplyShort = true
  if (dShort) bt.defSupplyShort = true

  const res = combatRound(
    bt.a, defT.army, bt.defBonus, { a: bt.aCarry || 0, d: bt.dCarry || 0 },
    aShort ? DMG_SCALE * DRY_ARSENAL_PENALTY : DMG_SCALE,
    dShort ? DMG_SCALE * DRY_ARSENAL_PENALTY : DMG_SCALE
  )
  bt.aCarry = res.carry.a
  bt.dCarry = res.carry.d
  const { aPower, dPower, aLosses, dLosses } = res
  const beforeA = armyCount(bt.a)
  const beforeD = armyCount(defT.army)
  for (const k of UNIT_KEYS) {
    bt.a[k] = Math.max(0, bt.a[k] - aLosses[k])
    defT.army[k] = Math.max(0, defT.army[k] - dLosses[k])
  }
  bt.roundNo++
  bt.rounds.push({
    n: bt.roundNo,
    aPower: Math.round(aPower),
    dPower: Math.round(dPower),
    aLost: beforeA - armyCount(bt.a),
    dLost: beforeD - armyCount(defT.army),
    aLeft: armyCount(bt.a),
    dLeft: armyCount(defT.army),
    day: n.clock.day,
  })
  if (bt.rounds.length > 14) bt.rounds.shift()

  // ---- outcome: a side breaks when it falls below BREAK_PCT of the
  // PEAK combat value it reached (measuring against the start would
  // punish armies that mobilized reinforcements mid-battle) ----
  const fireA = totalAtk(bt.a) + totalDef(bt.a)
  const fireD = totalAtk(defT.army) + totalDef(defT.army)
  bt.aPeak = Math.max(bt.aPeak || bt.aStartFire, fireA)
  bt.dPeak = Math.max(bt.dPeak || bt.dStartFire, fireD)
  const aBroke = fireA < (bt.aPeak || bt.aStartFire) * BREAK_PCT
  const dBroke = fireD < (bt.dPeak || bt.dStartFire) * BREAK_PCT

  if (dBroke && !aBroke) {
    // ☢ NUCLEAR DETERRENCE: invading a nuclear power's heartland ends
    // in a nuclear response — the assault is annihilated
    if (isNuclear(n.players[bt.defender]?.home) && bt.to === n.players[bt.defender].home) {
      const escaped = { ...emptyArmy() }
      for (const k of UNIT_KEYS) escaped[k] = Math.floor((bt.a[k] || 0) * 0.3)
      const back = nearestOwned(n, bt.from, bt.attacker)
      n.lastReport = reportOf(n, bt, 'defender')
      recordHistory(n, bt, 'nuclear')
      delete n.battles[id]
      if (back && n.territories[back].owner === bt.attacker) {
        for (const k of UNIT_KEYS) n.territories[back].army[k] += escaped[k]
      }
      pushLog(
        n, 'battle',
        `\u2622 ${n.players[bt.defender].name} launches a NUCLEAR RESPONSE — the assault on ${bt.to} is annihilated`,
        bt.defender
      )
      return
    }

    // the defense collapses → the assault occupies; broken garrison routs
    const survivors = { ...defT.army }
    const rout = nearestNeighborOwned(n, bt.to, bt.defender)
    const prevOwner = defT.owner
    recordHistory(n, bt, 'attacker', survivors)
    defT.owner = bt.attacker
    defT.army = { ...bt.a }
    pushReport(n, reportOf(n, bt, 'attacker', survivors))
    delete n.battles[id]
    if (armyCount(survivors) > 0 && rout) {
      for (const k of UNIT_KEYS) n.territories[rout].army[k] += survivors[k]
      pushLog(n, 'conquest', `🚩 ${n.players[bt.attacker].name} conquers ${bt.to} after ${bt.roundNo} rounds — the broken garrison routs to ${rout}`, bt.attacker)
    } else if (armyCount(survivors) > 0) {
      pushLog(n, 'conquest', `🚩 ${n.players[bt.attacker].name} conquers ${bt.to} — the pocketed garrison is destroyed`, bt.attacker)
    } else {
      pushLog(n, 'conquest', `🚩 ${n.players[bt.attacker].name} conquers ${bt.to} after ${bt.roundNo} rounds`, bt.attacker)
    }
    handleElimination(n, prevOwner)
    recomputeIncome(n)
    checkVictory(n)
  } else if (aBroke) {
    // the assault breaks (or both sides collapse) → defenders hold,
    // survivors fall back to their origin
    const survivors = { ...bt.a }
    const back = nearestOwned(n, bt.from, bt.attacker)
    recordHistory(n, bt, 'defender')
    pushReport(n, reportOf(n, bt, 'defender'))
    delete n.battles[id]
    if (armyCount(survivors) > 0 && back && n.territories[back].owner === bt.attacker) {
      for (const k of UNIT_KEYS) n.territories[back].army[k] += survivors[k]
      pushLog(n, 'battle', `🏳️ ${n.players[bt.attacker].name}'s assault breaks after ${bt.roundNo} rounds — survivors fall back to ${back}`, bt.attacker)
    } else if (armyCount(survivors) > 0) {
      pushLog(n, 'battle', `🏳️ ${n.players[bt.attacker].name}'s assault breaks; the remnants are cut off and destroyed`, bt.attacker)
    } else {
      pushLog(n, 'battle', `🛡️ ${n.players[bt.defender].name} holds ${bt.to} — the assault is destroyed (round ${bt.roundNo})`, bt.defender)
    }
  }

  // collateral: the battlefield's infrastructure suffers (fleets hit harder)
  damageInfra(n, bt.to, bt.roundNo, (bt.aStart?.naval || 0) > 0)
}

/**
 * Append a finished battle to the persistent war history (kept: last50).
 * `defenderArmy` must be the defender's garrison AT THE MOMENT of
 * ending — pass it BEFORE the occupier overwrites the territory so
 * losses are exact (mid-battle missile strikes included).
 * @param {object} n game state (mutated)
 * @param {object} bt battle record
 * @param {string} winner attacker | defender | withdrawn | fled | nuclear | annulled
 * @param {object} [defenderArmy] defender garrison snapshot at the end
 */
function recordHistory(n, bt, winner, defenderArmy) {
  if (!Array.isArray(n.history)) n.history = []
  const lostA = Math.max(0, armyCount(bt.aStart) - armyCount(bt.a))
  const lostD =
    defenderArmy && bt.dStart
      ? Math.max(0, armyCount(bt.dStart) - armyCount(defenderArmy))
      : null
  n.history.unshift({
    id: bt.id,
    day: n.clock.day,
    from: bt.from,
    to: bt.to,
    attacker: bt.attacker,
    defender: bt.defender,
    winner,
    rounds: bt.roundNo || 0,
    aLost: lostA,
    dLost: lostD,
    spendA: { ...(bt.spendA || {}) },
    spendD: { ...(bt.spendD || {}) },
  })
  if (n.history.length > 50) n.history.length = 50
}

function reportOf(n, bt, winner, defenderArmy) {
  const lostA = Object.values(bt.aStart).reduce((s, v) => s + v, 0) - armyCount(bt.a)
  const defT = n.territories[bt.to]
  const lostD =
    defenderArmy && bt.dStart
      ? Math.max(0, armyCount(bt.dStart) - armyCount(defenderArmy))
      : defT && bt.dStart
        ? Math.max(0, armyCount(bt.dStart) - armyCount(defT.army))
        : null
  return {
    from: bt.from,
    to: bt.to,
    attacker: bt.attacker,
    defender: bt.defender,
    winner,
    rounds: [...bt.rounds],
    lostA,
    lostD,
    spendA: { ...(bt.spendA || {}) },
    spendD: { ...(bt.spendD || {}) },
    at: n.clock.day,
    day: formatDate(n.clock.day),
  }
}

function handleElimination(n, playerId) {
  const stillHas = Object.values(n.territories).some((t) => t.owner === playerId)
  if (stillHas || n.players[playerId].eliminated) return
  n.players[playerId].eliminated = true
  n.orders = n.orders.filter((o) => o.owner !== playerId)
  for (const [id, bt] of Object.entries(n.battles)) {
    if (bt.attacker === playerId) {
      recordHistory(n, bt, 'annulled')
      delete n.battles[id]
    }
  }
  pushLog(n, 'system', `💀 ${n.players[playerId].name} has been eliminated`, playerId)
}

// ------------------------------------------------------------
// Market & controls
// ------------------------------------------------------------

/**
 * Market trade for the single human (solo wrapper around
 * {@link tradeFor}); sanctioned nations pay worse prices.
 * @param {object} s game state
 * @param {string} resKey resource key
 * @param {'buy'|'sell'} dir trade direction
 * @param {number} amount units
 * @returns {object} new game state (unchanged if not allowed)
 */
export function trade(s, resKey, dir, amount) {
  const p = s.players.find((x) => !x.isAI && !x.eliminated) || s.players[0]
  return tradeFor(s, resKey, dir, amount, p.id)
}

/**
 * Market trade on behalf of a specific player (multiplayer).
 * @param {object} s game state
 * @param {string} resKey resource key
 * @param {'buy'|'sell'} dir direction
 * @param {number} amount units
 * @param {number} playerId acting player
 * @returns {object} new game state
 */
export function tradeFor(s, resKey, dir, amount, playerId) {
  const p = s.players[playerId]
  if (!p || p.isAI || p.eliminated) return s
  const price = MARKET_PRICES[resKey]
  if (!price || s.winner !== null || amount <= 0) return s
  // sanctioned nations struggle to trade on world markets
  const sanctioned = isSanctioned(p.home)
  const buyPrice = sanctioned ? price.buy * SANCTION_MARKET.buy : price.buy
  const sellPrice = sanctioned ? price.sell * SANCTION_MARKET.sell : price.sell
  const cost = dir === 'buy' ? buyPrice * amount : 0
  const gain = dir === 'sell' ? sellPrice * amount : 0
  if (dir === 'buy' && p.res.credits < cost) return s
  if (dir === 'sell' && (p.res[resKey] || 0) < amount) return s
  const n = clone(s)
  const pl = n.players[p.id]
  if (dir === 'buy') {
    pl.res.credits -= cost
    pl.res[resKey] += amount
  } else {
    pl.res[resKey] -= amount
    pl.res.credits += gain
  }
  return n
}

/**
 * Set the UI-selected territory (pure — safe to share with MP where
 * each client keeps its own selection locally).
 * @param {object} s game state
 * @param {string|null} name territory to select (null clears)
 * @returns {object} new game state
 */
export function select(s, name) {
  return { ...s, selected: name }
}

/**
 * Change the world speed as `playerId` (default: the single human, so
 * solo play behaves exactly as before). Pausing adds the player's hold;
 * resuming releases only that player's holds — the world stays frozen
 * while any other player still holds the pause.
 * @param {object} s game state
 * @param {number} speed 0 pauses, 1/2/4 resume at that speed
 * @param {string} by pause reason for the banner
 * @param {number} playerId acting player
 * @returns {object} new game state
 */
export function setSpeed(s, speed, by = 'manual', playerId = s.humanId) {
  const n = clone(s)
  if (!Array.isArray(n.clock.holds)) n.clock.holds = []
  if (speed === 0) {
    if (!n.clock.holds.some((h) => h.by === playerId && h.reason === by)) {
      n.clock.holds.push({ by: playerId, reason: by })
    }
    n.clock.speed = 0
    n.clock.pausedBy = by
    return n
  }
  n.clock.holds = n.clock.holds.filter((h) => h.by !== playerId)
  if (n.clock.holds.length === 0) {
    n.clock.speed = speed
    n.clock.pausedBy = null
  } else {
    // somebody else still holds the pause: stay frozen, show their reason
    n.clock.speed = 0
    n.clock.pausedBy = n.clock.holds[0].reason
  }
  return n
}

/**
 * Toggle the pause as `playerId`. Nobody can unpause while another
 * player's hold is still active (multiplayer shared pause).
 */
export function togglePause(s, by = 'manual', playerId = s.humanId) {
  const iHold = Array.isArray(s.clock.holds) && s.clock.holds.some((h) => h.by === playerId)
  if (s.clock.speed !== 0 && !iHold) return setSpeed(s, 0, by, playerId)
  return setSpeed(s, 1, by, playerId)
}

/**
 * Update auto-pause preferences (shared world settings).
 * @param {object} s game state
 * @param {Partial<Record<'myBattle'|'underAttack'|'queueDone'|'report'|'autoPass', boolean>>} opts flags to change
 * @returns {object} new game state
 */
export function setAutoPause(s, opts) {
  return { ...s, autoPause: { ...s.autoPause, ...opts } }
}

/** Advance the report queue (close=true clears it and resumes time). */
/**
 * Advance (or clear) the battle-report queue; resumes time when empty.
 * @param {object} s game state
 * @param {boolean} close clear the whole queue instead of one entry
 * @returns {object} new game state
 */
/**
 * Advance (or clear) the battle-report queue; resumes time when empty.
 * In multiplayer `mineId` scopes the dismissal to one commander's
 * reports — you never pop somebody else's, and your pause hold is only
 * released when YOUR reports are gone.
 * @param {object} s game state
 * @param {boolean} close clear the whole queue instead of one entry
 * @param {number|null} mineId acting player (null = everything, solo)
 * @returns {object} new game state
 */
export function advanceReportFor(s, close = false, mineId = null) {
  const n = clone(s)
  // display/close reach: own battles AND allied ones (B4 shared vision);
  // pause holds release on OWN participation only (allied reports never
  // paused me, so they must not keep my hold alive)
  const mine = (r) =>
    mineId === null ||
    r.attacker === mineId ||
    r.defender === mineId ||
    areAllied(s, mineId, r.attacker) ||
    areAllied(s, mineId, r.defender)
  const own = (r) => mineId === null || r.attacker === mineId || r.defender === mineId
  if (close) n.reportQueue = n.reportQueue.filter((r) => !mine(r))
  else {
    const i = n.reportQueue.findIndex(mine)
    if (i >= 0) n.reportQueue.splice(i, 1)
    else if (n.reportQueue.length > 0) n.reportQueue.shift()
  }
  const mineLeft = n.reportQueue.some(own)
  if (!mineLeft) {
    if (!Array.isArray(n.clock.holds)) n.clock.holds = []
    const before = n.clock.holds.length
    n.clock.holds = n.clock.holds.filter((h) => !(h.reason === 'report' && (mineId === null || h.by === mineId)))
    if (n.clock.pausedBy === 'report' && n.clock.holds.length !== before) {
      if (n.clock.holds.length === 0) {
        n.clock.speed = 1
        n.clock.pausedBy = null
      } else {
        n.clock.pausedBy = n.clock.holds[0].reason
      }
    }
  }
  return n
}

/** Solo-play alias: dismiss everything (the queue only holds your reports). */
export function advanceReport(s, close = false) {
  return advanceReportFor(s, close, null)
}

// ------------------------------------------------------------
// AI scheduling
// ------------------------------------------------------------

/**
 * AI powers whose decision cycle is due (skipped while paused or after
 * victory).
 * @param {object} s game state
 * @returns {number[]} player ids to run through the AI this tick
 */
export function aiDuePlayers(s) {
  if (s.winner !== null || s.clock.speed === 0) return []
  return s.players
    .filter((p) => p.isAI && !p.eliminated && s.clock.day >= (s.aiNext[p.id] ?? 0))
    .map((p) => p.id)
}

/**
 * Schedule a power's next AI decision cycle.
 * @param {object} s game state
 * @param {number} playerId AI power to reschedule
 * @param {number} day game-day of the next cycle
 * @returns {object} new game state
 */
export function setAiSchedule(s, playerId, day) {
  const n = clone(s)
  n.aiNext[playerId] = day
  return n
}

// ------------------------------------------------------------
// Victory & reporting
// ------------------------------------------------------------

/**
 * Territories controlled by each power (id → count).
 * @param {object} s game state
 * @returns {Record<number, number>} counts keyed by player id (0 included)
 */
export function territoryCounts(s) {
  const counts = Object.fromEntries(s.players.map((p) => [p.id, 0]))
  for (const t of Object.values(s.territories)) if (t.owner !== null) counts[t.owner]++
  return counts
}

/**
 * Victory check: control VICTORY_SHARE of all territories, be the
 * last power standing, or lead the world at the ten-year review.
 * @param {object} s game state (mutated when someone wins)
 */
export function checkVictory(s) {
  const counts = territoryCounts(s)
  const alive = s.players.filter((p) => counts[p.id] > 0)

  // battle mode: only the side wipe matters — no percentage, no review
  if (s.mode === 'battle') {
    const sideOf = (id) => s.players[id]?.side
    const totals = { A: 0, B: 0 }
    for (const p of alive) if (sideOf(p.id)) totals[sideOf(p.id)] += counts[p.id]
    const loser = totals.A === 0 ? 'A' : totals.B === 0 ? 'B' : null
    if (loser) {
      const winSide = loser === 'A' ? 'B' : 'A'
      const rep = alive.find((p) => sideOf(p.id) === winSide)
      if (rep) {
        s.winner = rep.id
        s.winnerSide = winSide
        pushLog(
          s,
          'system',
          `🏆 SIDE ${winSide} wipes out SIDE ${loser} — ${counts[rep.id]} territories under its flag`,
          rep.id
        )
        s.clock.speed = 0
        s.clock.pausedBy = 'victory'
      }
      return
    }
    return // battle rages on: last side standing wins
  }

  if (alive.length === 1) {
    s.winner = alive[0].id
    pushLog(s, 'system', `🏆 ${alive[0].name} rules alone: ${counts[alive[0].id]} territories`, alive[0].id)
    s.clock.speed = 0
    s.clock.pausedBy = 'victory'
    return
  }
  // configurable victory share (B8a):10–90%, default from config
  const share = s.victoryShare || VICTORY_SHARE
  for (const p of alive) {
    if (counts[p.id] / s.totalTerritories >= share) {
      s.winner = p.id
      pushLog(s, 'system', `🏆 ${p.name} controls ${Math.round((counts[p.id] / s.totalTerritories) * 100)}% of the world`, p.id)
      s.clock.speed = 0
      s.clock.pausedBy = 'victory'
      return
    }
  }
  // ten-year review: the leading power takes the world
  if (s.clock.day >= MAX_DAYS && alive.length > 0) {
    const leader = [...alive].sort(
      (a, b) =>
        counts[b.id] - counts[a.id] ||
        (s.income[b.id]?.resources.credits || 0) - (s.income[a.id]?.resources.credits || 0)
    )[0]
    s.winner = leader.id
    pushLog(s, 'system', `🏆 Ten years of world war — ${leader.name} leads the world (${counts[leader.id]} territories)`, leader.id)
    s.clock.speed = 0
    s.clock.pausedBy = 'victory'
  }
}

/**
 * Per-region ownership summary for the World panel.
 * @param {object} s game state
 * @returns {Array<object>} regions with totals, per-player counts and bonus
 */
export function regionControl(s) {
  const regions = {}
  for (const t of Object.values(s.territories)) {
    if (!t.region) continue
    const r = (regions[t.region] ||= {
      region: t.region, total: 0,
      owned: Object.fromEntries(s.players.map((p) => [p.id, 0])),
      bonus: REGION_BONUS[t.bonus] || REGION_BONUS[t.region] || 0,
    })
    r.total++
    if (t.owner !== null) r.owned[t.owner]++
  }
  return Object.values(regions).sort((a, b) => b.total - a.total)
}

/** Attack preview for the UI (Monte-Carlo win chance). */
export function estimateAttack(s, from, to, commitment) {
  const a = s.territories[from]
  const d = s.territories[to]
  if (!a || !d) return 0
  // honest odds: an army that cannot afford its own battle rounds fights at −30%
  const aShort = shortOf(s.players[a.owner]?.res || {}, battleRoundCost(commitment)).length > 0
  const dShort = shortOf(s.players[d.owner]?.res || {}, battleRoundCost(d.army)).length > 0
  return estimateWin(commitment, d.army, defenseBonus(d), 150, { a: aShort, d: dShort })
}

/**
 * Smallest sensible assault force: add units (cheap infantry first)
 * until the simulated win chance reaches 85% — everything else stays
 * home as garrison. Against a token defense you send a handful, not
 * your whole army.
 */
/**
 * Smallest assault force that still reaches ~85 % win chance:
 * cheap infantry first, everything else stays home as garrison.
 * @param {object} s game state
 * @param {string} from attacking territory
 * @param {string} to target territory
 * @returns {Record<string, number>} recommended commitment
 */
export function autoCommitForce(s, from, to) {
  const src = s.territories[from]
  const dst = s.territories[to]
  if (!src || !dst) return emptyArmy()
  if (armyCount(dst.army) === 0) {
    const one = emptyArmy()
    const k = UNIT_KEYS.find((x) => src.army[x] > 0)
    if (k) one[k] = 1
    return one
  }
  const total = armyCount(src.army)
  const step = Math.max(1, Math.floor(total / 40))
  const commit = emptyArmy()
  const ORDER = ['inf', 'art', 'tank', 'naval', 'air']
  for (const k of ORDER) {
    if (k === 'naval' && isLandlocked(to)) continue
    const have = src.army[k] || 0
    for (let i = 1; i <= have; i++) {
      commit[k] = i
      if ((i % step === 0 || i === have) && estimateWin(commit, dst.army, defenseBonus(dst), 60) >= 0.85) {
        return { ...commit }
      }
    }
  }
  return { ...src.army }
}

export { armyCount, armyValue, totalAtk, totalDef, estimateWin, defenseBonus, RESOURCE_KEYS, RESOURCES }
