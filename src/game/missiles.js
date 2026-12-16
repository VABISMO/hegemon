// ============================================================
// Missiles & missile defence (B6) — STRIKE vs DEFENCE split
//
// Real inventory data lives in src/data/missiles.js (CSIS Missile
// Threat Project / IISS Military Balance 2024 / SIPRI). This
// module holds the mechanics:
//
//   STRIKE   four tiers by real range — SRBM <1,000 km,
//            MRBM/IRBM <5,500 km, ICBM/SLBM ~global, cruise ~2,500.
//            Launching consumes one missile from the launcher's
//            finite arsenal (real counts, slowly replenished).
//   DEFENCE  the TARGET's bmd_level rolls to intercept: better BMD
//            stops more, and longer-range tiers are harder to stop
//            (only top-tier systems reach exoatmospheric targets).
//   RULES    treaty/solidarity allies cannot be struck (same rule
//            as AI ground attacks); a strike on a nuclear power's
//            HEARTLAND triggers a nuclear response that destroys
//            the strike and hits the launch site back.
//
// A strike never captures land — it attrits garrisons and damages
// infrastructure, so it composes with ground wars instead of
// replacing adjacency.
// ============================================================

import { ADJACENCY, centroidFor, featureFor as FEATURE_BY_NAME } from './geo.js'
import { isNuclear } from './nuclear.js'
import { areAllied } from './state.js'

/** @typedef {'srbm'|'mrbm'|'icbm'|'cruise'} MissileTier */

/**
 * Tier table: real range bands and conventional strike power
 * (fraction of the garrison destroyed when the strike lands).
 * @type {Record<MissileTier, {name: string, rangeKm: number, power: number, icon: string, desc: string}>}
 */
export const MISSILE_TIERS = {
  srbm: {
    name: 'SRBM',
    rangeKm: 1000,
    power: 0.15,
    icon: 'target',
    desc: 'Short-range ballistic (<1,000 km). Cheap, easy to intercept.',
  },
  cruise: {
    name: 'Cruise',
    rangeKm: 2500,
    power: 0.18,
    icon: 'bolt',
    desc: 'Sea/air-launched cruise (~2,500 km). Low and slow — hard to see, easy to hit.',
  },
  mrbm: {
    name: 'MRBM',
    rangeKm: 5500,
    power: 0.25,
    icon: 'arrowR',
    desc: 'Medium/intermediate-range ballistic (<5,500 km). Regional reach.',
  },
  icbm: {
    name: 'ICBM',
    rangeKm: 13000,
    power: 0.35,
    icon: 'flag',
    desc: 'Intercontinental ballistic (~global). hardest to intercept.',
  },
}

/** Display / iteration order (shortest range first). */
export const MISSILE_TIERS_LIST = /** @type {MissileTier[]} */ (['srbm', 'cruise', 'mrbm', 'icbm'])

const EARTH_R = 6371 // km
const MAX_SAMPLE = 80 // vertices per country for the pairwise scan
const BORDER_KM = 80 // nominal distance for neighbours (they share a border)

/** lon/lat vertex sample per territory (cached — geometry never changes). */
const vertCache = new Map()

/**
 * Sampled outline vertices of a territory (all polygons, capped).
 * @param {string} name territory name
 * @returns {Array<[number, number]>} [lon, lat] pairs
 */
function outline(name) {
  const hit = vertCache.get(name)
  if (hit) return hit
  const verts = []
  const feat = FEATURE_BY_NAME(name)
  if (feat) {
    const g = feat.geometry
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates
    for (const poly of polys) {
      const ring = poly[0] || []
      const step = Math.max(1, Math.ceil(ring.length / MAX_SAMPLE))
      for (let i = 0; i < ring.length; i += step) verts.push(ring[i])
    }
  }
  vertCache.set(name, verts)
  return verts
}

function haversineKm(a, b) {
  const toRad = (d) => (d * Math.PI) / 180
  const dLat = toRad(b[1] - a[1])
  const dLon = toRad(b[0] - a[0])
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(s)))
}

/**
 * Strategic distance between two territories: neighbours share a
 * border (nominal 80 km — every tier reaches), otherwise the
 * closest approach of the two outlines. Centroids are unusable for
 * transcontinental shapes (Russia's crosses the antimeridian).
 * @param {string} from territory name
 * @param {string} to territory name
 * @returns {number} distance in kilometres
 */
export function distanceKm(from, to) {
  if (ADJACENCY[from]?.includes(to) || ADJACENCY[to]?.includes(from)) return BORDER_KM
  const A = outline(from)
  const B = outline(to)
  if (!A.length || !B.length) {
    // fallback: raw map-unit distance between centroids (~18 km/unit)
    const a = centroidFor(from)
    const b = centroidFor(to)
    return Math.hypot(a[0] - b[0], a[1] - b[1]) * 18
  }
  let min = Infinity
  for (const a of A) {
    for (const b of B) {
      const d = haversineKm(a, b)
      if (d < min) min = d
      if (min === 0) return 0
    }
  }
  return min
}

/**
 * Can a tier reach between two territories?
 * @param {MissileTier} tier
 * @param {string} from launcher territory
 * @param {string} to target territory
 * @returns {boolean}
 */
export function inRange(tier, from, to) {
  return distanceKm(from, to) <= MISSILE_TIERS[tier].rangeKm
}

/**
 * Interception probability of the target's BMD against a tier.
 * Better systems stop more; longer-range (faster, exoatmospheric)
 * missiles are harder to stop.
 * @param {number} bmdLevel defender's bmd_level (0–5)
 * @param {MissileTier} tier incoming tier
 * @returns {number} probability 0–0.9
 */
export function interceptChance(bmdLevel, tier) {
  const level = Math.max(0, Math.min(5, bmdLevel || 0))
  if (level === 0) return 0
  const tierFactor = { srbm: 1.0, cruise: 1.1, mrbm: 0.75, icbm: 0.5 }[tier]
  return Math.min(0.9, 0.14 * level * tierFactor + 0.06)
}

/**
 * Fraction of the garrison a landed strike destroys.
 * @param {MissileTier} tier
 * @returns {number} 0–1
 */
export function strikePower(tier) {
  return MISSILE_TIERS[tier].power
}

// ------------------------------------------------------------
// Production — build missiles & air defence like any unit
// ------------------------------------------------------------

/**
 * Resource cost to PRODUCE one missile of each tier (paid upfront,
 * delivered after MISSILE_BUILD_DAYS).
 * @type {Record<MissileTier, Record<string, number>>}
 */
export const MISSILE_BUILD_COST = {
  srbm: { steel: 10, oil: 5, credits: 20 },
  cruise: { steel: 10, oil: 8, gas: 5, credits: 30 },
  mrbm: { steel: 20, oil: 15, gas: 10, credits: 50 },
  icbm: { steel: 30, oil: 25, gas: 20, minerals: 10, credits: 80 },
}

/** Production time (game-days) per tier. */
export const MISSILE_BUILD_DAYS = { srbm: 30, cruise: 40, mrbm: 50, icbm: 60 }

/** Maximum BMD level (matches the real0–5 scale). */
export const BMD_MAX = 5

/** Time to complete one BMD level. */
export const BMD_BUILD_DAYS = 60

/**
 * Cost to upgrade missile defence FROM `level` to `level + 1`
 * (escalating: each layer of the shield costs more).
 * @param {number} level current bmd_level (0–4)
 * @returns {Record<string, number>} resource cost
 */
export function bmdBuildCost(level) {
  const n = Math.max(1, Math.min(BMD_MAX, (level || 0) + 1))
  return { steel: 25 * n, minerals: 15 * n, credits: 60 * n }
}

/**
 * Which tiers does `player` have stock of, in range of `to`?
 * @param {object} s game state
 * @param {number} playerId potential attacker
 * @param {string} to target territory name
 * @returns {Array<{tier: MissileTier, stock: number, from: string}>} launch options
 */
export function strikeOptions(s, playerId, to) {
  const out = []
  const target = s.territories[to]
  if (!target || target.owner === null || target.owner === playerId) return out
  // only options that queueMissileFor would actually accept:
  // nuclear heartlands stay off-limits; treaties are BREAKABLE (the UI
  // warns) — same rule as a ground assault on an ally; same-side strikes
  // are refused in battle mode (mirrors engine sameSide without an import
  // cycle — engine already imports this module)
  const targetHome = s.players[target.owner]?.home
  if (isNuclear(to) && targetHome === to) return out
  if (s.mode === 'battle') {
    const pa = s.players[playerId]
    const pb = s.players[target.owner]
    if (pa && pb && pa.side && pa.side === pb.side) return out
  }
  if (areAllied(s, playerId, target.owner)) return out // B4: pact is active
  for (const t of Object.values(s.territories)) {
    if (t.owner !== playerId || !t.arsenal) continue
    for (const tier of MISSILE_TIERS_LIST) {
      const stock = t.arsenal[tier] || 0
      if (stock > 0 && inRange(tier, t.name, to)) out.push({ tier, stock, from: t.name })
    }
  }
  return out
}
