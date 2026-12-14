// ============================================================
// Economy & combat formulas
//
// Real production figures are compressed with a square-root
// curve so that giant producers dominate without making small
// countries worthless:
//
//   points = round(sqrt(raw_value * scale)) + base
// ============================================================

import { UNITS, UNIT_KEYS, emptyArmy, armyCount } from './units.js'

// `raw` is the physical figure; `field` is the property name inside a country record
export const RESOURCES = [
  { key: 'oil',       name: 'Oil',           icon: 'oil',      scale: 0.6,  base: 0, field: 'oil',       rawUnit: 'thousand bbl/day', source: 'EIA / OPEC 2024 estimates' },
  { key: 'gas',       name: 'Natural gas',   icon: 'gas',      scale: 1.5,  base: 0, field: 'gas',       rawUnit: 'bcm/year',         source: 'EIA / Gas Exporting Countries Forum 2024' },
  { key: 'cereal',    name: 'Cereal',        icon: 'cereal',   scale: 6,    base: 0, field: 'cereal',    rawUnit: 'million t/year',   source: 'FAO via World Bank AG.PRD.CREL.MT (live)' },
  { key: 'livestock', name: 'Livestock',     icon: 'livestock',scale: 6,    base: 0, field: 'livestock', rawUnit: 'million t meat',  source: 'FAO 2023/24 meat production' },
  { key: 'fisheries', name: 'Fisheries',     icon: 'fish',     scale: 10,   base: 0, field: 'fisheries', rawUnit: 'million t',        source: 'World Bank ER.FSH.PROD.MT (live)' },
  { key: 'water',     name: 'Water',         icon: 'water',    scale: 0.25, base: 1, field: 'water',     rawUnit: 'km³/year',         source: 'World Bank ER.H2O.INTR.K3 (live)' },
  { key: 'steel',     name: 'Steel',         icon: 'steel',    scale: 6,    base: 0, field: 'steel',     rawUnit: 'million t/year',   source: 'World Steel Association 2024' },
  { key: 'minerals',  name: 'Minerals',      icon: 'minerals', scale: 0.5,  base: 0, field: 'minerals',  rawUnit: 'iron+coal+ore Mt', source: 'USGS / national geological surveys' },
  { key: 'labor',     name: 'Manpower',      icon: 'labor',    scale: 45,   base: 5, field: 'pop',       rawUnit: 'millions of people', source: 'UN / World Bank SP.POP.TOTL (live)' },
  { key: 'credits',   name: 'Economy',       icon: 'credits',  scale: 2,    base: 2, field: 'gdp',       rawUnit: 'GDP, billion USD', source: 'World Bank NY.GDP.MKTP.CD (live)' },
]

export const RESOURCE_KEYS = RESOURCES.map((r) => r.key)
export const RESOURCE_MAP = Object.fromEntries(RESOURCES.map((r) => [r.key, r]))

/**
 * Production points for one resource from its raw figure, compressed with the square-root curve.
 * @param {string} key resource key (unknown keys return 0)
 * @param {number} rawValue raw physical figure (negative or non-numeric values count as 0)
 * @returns {number} rounded points produced per turn
 */
export function resourceIncome(key, rawValue) {
  const r = RESOURCE_MAP[key]
  if (!r) return 0
  const v = Math.max(0, Number(rawValue) || 0)
  return Math.round(Math.sqrt(v * r.scale)) + r.base
}

/** Production points per turn for a country record (raw figures). */
export function countryIncome(raw) {
  const out = {}
  for (const r of RESOURCES) out[r.key] = resourceIncome(r.key, raw[r.field])
  return out
}

/**
 * Sum a list of per-territory income objects into one.
 * @param {Array<Record<string, number>>} list
 * @returns {Record<string, number>}
 */
export function sumIncome(list) {
  const out = {}
  for (const r of RESOURCE_KEYS) out[r] = list.reduce((s, inc) => s + (inc[r] || 0), 0)
  return out
}

// ------------------------------------------------------------
// Combat
// ------------------------------------------------------------

/** Damage rolls have ±15% variance so battles are not deterministic. */
const roll = (power) => power * (0.85 + Math.random() * 0.3)

/** Focus order: high-atk units die first (artillery/air before infantry). */
const FOCUS_ORDER = [...UNIT_KEYS].sort((a, b) => UNITS[b].atk - UNITS[a].atk) // air, art, tank, inf

// ============================================================
// Combat pacing — CALIBRATED AGAINST REAL WARS (see
// scripts/war-validation.mjs, which replays 6 historical battles
// and asserts the model lands within a realistic window):
//   • DMG_SCALE 0.06  → attrition ≈ 1–3%/day of engaged strength,
//     in line with casualty rates at France 1940, Normandy and
//     Stalingrad (casualties were a fraction of strength per day;
//     battles ended by collapse, not annihilation)
//   • BREAK_PCT 0.40 → a side is finished when it has lost 40% of
//     its combat value (NATO/US doctrine: units become combat
//     ineffective around 30–40% losses)
// ============================================================
export const DMG_SCALE = 0.06
export const BREAK_PCT = 0.4

/**
 * Total attack value of an army: each unit's count times its attack stat.
 * @param {object} army unit counts by key (missing entries count as 0)
 * @returns {number} summed attack value
 */
export function totalAtk(army) {
  let v = 0
  for (const k of UNIT_KEYS) v += (army?.[k] || 0) * UNITS[k].atk
  return v
}

/**
 * Total defense value of an army: each unit's count times its defense stat.
 * @param {object} army unit counts by key (missing entries count as 0)
 * @returns {number} summed defense value
 */
export function totalDef(army) {
  let v = 0
  for (const k of UNIT_KEYS) v += (army?.[k] || 0) * UNITS[k].def
  return v
}

/**
 * Combined combat strength of an army: attack plus defense value.
 * @param {object} army unit counts by key
 * @returns {number} total firepower
 */
export function firepower(army) {
  return totalAtk(army) + totalDef(army)
}

/**
 * Distribute `damage` hit points over an army, focusing high-atk units
 * first. Returns the LEFTOVER damage (wounds that did not kill) — the
 * caller carries it into the next round so sub-threshold fire still
 * accumulates (a wounded unit stays wounded).
 */
function applyDamage(army, damage, losses) {
  let rem = damage
  for (const key of FOCUS_ORDER) {
    if (rem <= 0) break
    const avail = army[key] || 0
    if (avail <= 0) continue
    const hp = UNITS[key].hp
    const killed = Math.min(avail, Math.floor(rem / hp))
    if (killed > 0) {
      losses[key] += killed
      rem -= killed * hp
    }
    if (rem > 0 && avail - killed > 0) break // wounded survivor carries the wound
  }
  return Math.max(0, rem)
}

function subtract(army, losses) {
  const out = { ...army }
  for (const k of UNIT_KEYS) out[k] = Math.max(0, (out[k] || 0) - (losses[k] || 0))
  return out
}

/** Home-ground advantage for the defender (+15%). */
export const DEFENDER_HOME_BONUS = 0.15
/** Extra defense from the Fortification upgrade (+25%). */
export const FORT_BONUS = 0.25

/**
 * Defense bonus for the holder of a territory: home ground plus fortification.
 * @param {object} opts options (defaults to `{}`)
 * @param {number} opts.fort fortification upgrade level (any nonzero value adds the fort bonus)
 * @returns {number} fractional bonus added to the defender's fire (0.15, or 0.40 with a fort)
 */
export function defenseBonus({ fort = 0 } = {}) {
  return DEFENDER_HOME_BONUS + (fort ? FORT_BONUS : 0)
}

export const DRY_ARSENAL_PENALTY = 0.7 // forces fight at −30% when resupplies run out

/**
 * Resolve one simultaneous-fire combat round: both sides fire from the same pre-round state.
 * @param {object} attacker attacking army by unit key
 * @param {object} defender defending army by unit key
 * @param {number} defBonus defender's multiplier bonus (home ground + fortification)
 * @param {object} carry wound-damage left over from previous rounds as `{ a, d }` (optional, defaults to no carry)
 * @param {number} aScale attacker damage scale (optional, defaults to DMG_SCALE)
 * @param {number} dScale defender damage scale (optional, defaults to the attacker's scale)
 * @returns {object} `{ aPower, dPower, aLosses, dLosses, carry }` — per-side fire power, unit losses, and unspent damage carried into the next round
 */
export function combatRound(
  attacker,
  defender,
  defBonus = DEFENDER_HOME_BONUS,
  carry = { a: 0, d: 0 },
  aScale = DMG_SCALE,
  dScale = aScale
) {
  const aPower = roll(totalAtk(attacker)) * aScale
  const dPower = roll(totalDef(defender)) * (1 + defBonus) * dScale
  const aLosses = { ...emptyArmy() }
  const dLosses = { ...emptyArmy() }
  const dmgToDefender = aPower + (carry.d || 0)
  const dmgToAttacker = dPower + (carry.a || 0)
  const newCarryD = applyDamage(defender, dmgToDefender, dLosses) // attacker's fire hits the defender
  const newCarryA = applyDamage(attacker, dmgToAttacker, aLosses) // defender's fire hits the attacker
  return { aPower, dPower, aLosses, dLosses, carry: { a: newCarryA, d: newCarryD } }
}

/**
 * Resolve a whole battle (odds estimates + validation harness).
 * A side BREAKS when its remaining combat value falls below
 * BREAK_PCT of what it started with (doctrine: 30–40% losses =
 * combat ineffective) — battles end by collapse, not annihilation.
 */
export function resolveBattle(
  attacker,
  defender,
  defBonus = DEFENDER_HOME_BONUS,
  maxRounds = 60,
  supply = null // { a: bool, d: bool } — side cannot afford its battle rounds
) {
  const aScale = supply?.a ? DMG_SCALE * DRY_ARSENAL_PENALTY : DMG_SCALE
  const dScale = supply?.d ? DMG_SCALE * DRY_ARSENAL_PENALTY : DMG_SCALE
  let a = { ...emptyArmy(), ...attacker }
  let d = { ...emptyArmy(), ...defender }
  const startA = Math.max(1, totalAtk(a) + totalDef(a))
  const startD = Math.max(1, totalAtk(d) + totalDef(d))
  const rounds = []
  let carry = { a: 0, d: 0 }

  for (let i = 0; i < maxRounds; i++) {
    const fireA = totalAtk(a) + totalDef(a)
    const fireD = totalAtk(d) + totalDef(d)
    if (fireD < startD * BREAK_PCT && fireA >= startA * BREAK_PCT) {
      return { rounds, winner: 'attacker', attackerLeft: a, defenderLeft: d }
    }
    if (fireA < startA * BREAK_PCT) {
      return { rounds, winner: 'defender', attackerLeft: a, defenderLeft: d }
    }

    const { aPower, dPower, aLosses, dLosses, carry: nextCarry } = combatRound(a, d, defBonus, carry, aScale, dScale)
    carry = nextCarry
    a = subtract(a, aLosses)
    d = subtract(d, dLosses)
    rounds.push({
      n: i + 1,
      aPower: Math.round(aPower),
      dPower: Math.round(dPower),
      aLosses,
      dLosses,
      aLeft: { ...a },
      dLeft: { ...d },
    })
  }
  // stalemate: the defense holds out
  return { rounds, winner: 'defender', attackerLeft: a, defenderLeft: d }
}

/** Composite "military index" from real inventory figures (intelligence layer). */
export function milPower(d) {
  return (d?.personnel || 0) * 1 + (d?.tanks || 0) * 0.5 + (d?.aircraft || 0) * 3 + (d?.naval || 0) * 5
}

/** Monte-Carlo estimate of the attacker's chance to take the territory. */
export function estimateWin(attacker, defender, defBonus = DEFENDER_HOME_BONUS, sims = 150, supply = null) {
  if (armyCount(attacker) === 0) return 0
  if (armyCount(defender) === 0) return 1
  let wins = 0
  for (let i = 0; i < sims; i++) {
    if (resolveBattle(attacker, defender, defBonus, 40, supply).winner === 'attacker') wins++
  }
  return wins / sims
}
