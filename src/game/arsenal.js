// ============================================================
// Missiles & air defence — launch, production and impact
// resolution (B6). Split out of engine.js; depends only on the
// leaf modules (state utils, missile math, nuclear, bases).
// ============================================================
import { clone, pushLog, humanId, canAfford, pay, armyStr, sameSide, areAllied } from './state.js'
import {
  MISSILE_TIERS, MISSILE_TIERS_LIST, MISSILE_BUILD_COST, MISSILE_BUILD_DAYS,
  BMD_MAX, BMD_BUILD_DAYS, bmdBuildCost, distanceKm, inRange, interceptChance,
  strikePower,
} from './missiles.js'
import { isNuclear } from './nuclear.js'
import { armyCount, UNIT_KEYS, UNITS } from './units.js'
import { hasBase } from './bases.js'
import { UPGRADES } from './config.js'

// ------------------------------------------------------------
// Missiles & missile defence (B6)
// ------------------------------------------------------------

/**
 * Launch a missile strike as the single human (solo wrapper around
 * {@link queueMissileFor}).
 * @param {object} s game state
 * @param {string} from launch territory (needs arsenal + range)
 * @param {string} to target territory
 * @param {string} tier missile tier key
 * @returns {object} new game state (unchanged if refused)
 */
export function queueMissile(s, from, to, tier) {
  return queueMissileFor(s, from, to, tier, humanId(s))
}

/**
 * Launch a missile of `tier` from an owned territory at an enemy
 * territory within the tier's real range. Consumes one missile
 * from the launcher's finite arsenal and queues an order that
 * resolves on arrival (BMD interception roll + strike).
 * Treaty/solidarity allies and nuclear heartlands are refused.
 * @param {object} s game state
 * @param {string} from launcher territory (must be owned by playerId)
 * @param {string} to target territory (enemy, in range)
 * @param {'srbm'|'mrbm'|'icbm'|'cruise'} tier missile tier
 * @param {number} playerId launching player
 * @returns {object} new game state (unchanged if not allowed)
 */
export function queueMissileFor(s, from, to, tier, playerId) {
  const src = s.territories[from]
  const dst = s.territories[to]
  const conf = MISSILE_TIERS[tier]
  if (!src || !dst || !conf || s.winner !== null) return s
  if (dst.owner === null || dst.owner === playerId) return s
  if (sameSide(s, playerId, dst.owner)) return s // battle mode: no friendly fire
  if (areAllied(s, playerId, dst.owner)) return s // B4: non-aggression pact (break it first)
  // diplomacy: encoded TREATY blocs (NATO-style) are breakable — striking
  // one shows the pariah warning exactly like a ground assault; nuclear
  // heartlands still invite a response
  const home = s.players[playerId]?.home
  const targetHome = s.players[dst.owner]?.home
  if (isNuclear(to) && targetHome === to) return s
  // launch site: your own territory, or one of your foreign bases
  // (forward launches draw on the national stockpile at home)
  const fromOwn = src.owner === playerId
  const fromBase = !fromOwn && !!home && hasBase(home, from)
  if (!fromOwn && !fromBase) return s
  const stock = fromOwn ? src.arsenal : s.territories[home]?.arsenal
  if (!stock || (stock[tier] || 0) <= 0) return s
  if (!inRange(tier, from, to)) return s

  const flight = Math.max(1, Math.round(distanceKm(from, to) / 4000))
  const n = clone(s)
  ;(fromOwn ? n.territories[from].arsenal : n.territories[home].arsenal)[tier] -= 1
  n.orders.push({
    id: n.seq++,
    kind: 'missile',
    owner: playerId,
    from,
    to,
    tier,
    totalDays: flight,
    daysLeft: flight,
  })
  const site = fromOwn ? from : `${from} (forward base)`
  pushLog(n, 'battle', `🚀 ${n.players[playerId].name} launches a ${conf.name} at ${to} from ${site} (${Math.round(distanceKm(from, to))} km)`, playerId)
  return n
}

// ------------------------------------------------------------
// Production — build missiles & air defence like any unit
// ------------------------------------------------------------

/**
 * Start missile production as the single human (solo wrapper around
 * {@link queueMissileBuildFor}).
 * @param {object} s game state
 * @param {string} name factory territory
 * @param {string} tier missile tier key
 * @returns {object} new game state (unchanged if not allowed)
 */
export function queueMissileBuild(s, name, tier) {
  return queueMissileBuildFor(s, name, tier, humanId(s))
}

/**
 * Queue production of one missile of `tier` in an owned territory
 * (paid upfront, added to the arsenal on completion).
 * @param {object} s game state
 * @param {string} name territory (must be owned by playerId)
 * @param {'srbm'|'mrbm'|'icbm'|'cruise'} tier missile tier
 * @param {number} playerId producer
 * @returns {object} new game state (unchanged if not allowed)
 */
export function queueMissileBuildFor(s, name, tier, playerId) {
  const t = s.territories[name]
  const cost = MISSILE_BUILD_COST[tier]
  const days = MISSILE_BUILD_DAYS[tier]
  if (!t || !cost || s.winner !== null) return s
  if (t.owner !== playerId) return s
  const owner = s.players[playerId]
  if (owner.eliminated || !canAfford(owner.res, cost)) return s
  const n = clone(s)
  pay(n.players[playerId].res, cost)
  n.orders.push({
    id: n.seq++,
    kind: 'missileBuild',
    owner: playerId,
    territory: name,
    tier,
    totalDays: days,
    daysLeft: days,
  })
  return n
}

/**
 * Start a BMD upgrade as the single human (solo wrapper around
 * {@link queueBmdBuildFor}).
 * @param {object} s game state
 * @param {string} name territory receiving the missile shield
 * @returns {object} new game state (unchanged if not allowed)
 */
export function queueBmdBuild(s, name) {
  return queueBmdBuildFor(s, name, humanId(s))
}

/**
 * Queue one level of missile defence (BMD) in an owned territory.
 * Cost escalates with the current level; capped at BMD_MAX.
 * @param {object} s game state
 * @param {string} name territory (must be owned by playerId)
 * @param {number} playerId builder
 * @returns {object} new game state (unchanged if not allowed)
 */
export function queueBmdBuildFor(s, name, playerId) {
  const t = s.territories[name]
  if (!t || s.winner !== null) return s
  if (t.owner !== playerId) return s
  const level = t.bmd || 0
  if (level >= BMD_MAX) return s
  const cost = bmdBuildCost(level)
  const owner = s.players[playerId]
  if (owner.eliminated || !canAfford(owner.res, cost)) return s
  const n = clone(s)
  pay(n.players[playerId].res, cost)
  n.orders.push({
    id: n.seq++,
    kind: 'bmdBuild',
    owner: playerId,
    territory: name,
    totalDays: BMD_BUILD_DAYS,
    daysLeft: BMD_BUILD_DAYS,
  })
  return n
}

/** Destroy `frac` of a garrison, strongest units first. */
function strikeAttrition(army, frac) {
  const total = armyCount(army)
  let kill = Math.round(total * frac)
  const out = { ...army }
  const order = [...UNIT_KEYS].sort((a, b) => UNITS[b].atk + UNITS[b].hp - (UNITS[a].atk + UNITS[a].hp))
  for (const k of order) {
    if (kill <= 0) break
    const take = Math.min(out[k], kill)
    out[k] -= take
    kill -= take
  }
  return out
}

/** Resolve a missile order on arrival: BMD roll → attrition + infrastructure damage. */
export function resolveMissileImpact(n, o) {
  const dst = n.territories[o.to]
  if (!dst || dst.owner === null || dst.owner === o.owner) return
  const conf = MISSILE_TIERS[o.tier]

  // ☢ nuclear deterrence: striking a nuclear power's heartland
  // ends in a response that annihilates the strike
  const targetHome = n.players[dst.owner]?.home
  if (isNuclear(o.to) && targetHome === o.to) {
    pushLog(n, 'battle', `☢ ${n.players[dst.owner].name} launches a NUCLEAR RESPONSE — the strike on ${o.to} is annihilated`, dst.owner)
    return
  }

  const bmd = dst.bmd || 0
  const chance = interceptChance(bmd, o.tier)
  if (Math.random() < chance) {
    pushLog(n, 'battle', `🛡 ${o.to} BMD intercepts the ${conf.name} (${Math.round(chance * 100)}% odds)`, dst.owner)
    return
  }

  // the strike lands: garrison attrition + infrastructure damage.
  // The defender's battle rounds read territories[to].army directly,
  // so a strike on a besieged territory kills units MID-BATTLE.
  dst.army = strikeAttrition(dst.army, strikePower(o.tier))
  const hits = ['fort', 'dev', 'power', 'refinery', 'hydro'].filter((k) => dst[k])
  let infraNote = ''
  if (hits.length && Math.random() < 0.4) {
    const k = hits[Math.floor(Math.random() * hits.length)]
    dst[k] = 0
    infraNote = ` — ${UPGRADES[k].name} destroyed`
  }
  const besieged = Object.values(n.battles).some(
    (b) => b.state === 'active' && b.to === o.to
  )
  pushLog(
    n, 'battle',
    `💥 ${conf.name} strikes ${o.to}: ${armyStr(dst.army)} defenders remain${infraNote}` +
      (besieged ? ' — hits the garrison MID-BATTLE' : ''),
    o.owner
  )
}

