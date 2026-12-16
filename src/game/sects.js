// ============================================================
// Sects / factions — game rules (B2).
//
// A player may choose a real organisation at game start (SP setup,
// MP create, MP join). Whoever holds a faction gets ONE bonus by
// type, and only in territories where that faction actually
// operates (footprint comes from src/data/factions.js):
//
//   religious → +15 % output in matching territories
//   esoteric  → −10 % upgrade costs in matching territories
//   political → −10 % recruitment costs in matching territories
//
// AI powers receive a deterministic footprint faction at creation
// (a real organisation present in their home country), so the
// same rules — and later the B4 same-sect alliance path — apply
// to everyone. Pure leaf module: depends only on the data file.
// ============================================================
import { FACTIONS, FACTION_BY_KEY, FACTION_KEYS, FACTION_TYPES } from '../data/factions.js'

/** @typedef {'esoteric'|'religious'|'political'} FactionType */

/** The one bonus per type (numbers live here, footprints in the data file). */
export const SECT_BONUS = {
  religious: { kind: 'income', pct: 15, label: '+15 % output in matching territories', short: '+15% output' },
  esoteric: { kind: 'upgrade', pct: 10, label: '−10 % upgrade costs in matching territories', short: '−10% upgrades' },
  political: { kind: 'recruit', pct: 10, label: '−10 % recruitment costs in matching territories', short: '−10% recruiting' },
}

/**
 * Look a faction up by key.
 * @param {string} key faction key (e.g. 'freemasonry')
 * @returns {object|null} the faction row or null when unknown
 */
export function factionFor(key) {
  return FACTION_BY_KEY[key] || null
}

/**
 * Validate a sect key coming from a form/API.
 * @param {string} [key] candidate (absent/empty allowed)
 * @returns {string|null} a real faction key or null (no faction)
 */
export function normalizeSect(key) {
  return FACTION_KEYS.includes(key) ? key : null
}

/**
 * Does this faction operate in that territory?
 * @param {string} sect faction key (or null)
 * @param {string} territory country name
 * @returns {boolean}
 */
export function operatesIn(sect, territory) {
  const f = factionFor(sect)
  return !!f && f.territories.includes(territory)
}

/**
 * The bonus object for a sect (by its type), or null without one.
 * @param {string} sect faction key (or null)
 * @returns {{kind: string, pct: number, label: string}|null}
 */
export function bonusFor(sect) {
  const f = factionFor(sect)
  return f ? SECT_BONUS[f.type] : null
}

/**
 * How much of a bonus kind applies here (0 = nothing): the sect's
 * type must own that kind AND the faction must operate locally.
 * @param {string} sect faction key (or null)
 * @param {string} territory country name
 * @param {'income'|'upgrade'|'recruit'} kind bonus kind
 * @returns {number} percent (0 or the bonus pct)
 */
export function bonusPct(sect, territory, kind) {
  const b = bonusFor(sect)
  return b && b.kind === kind && operatesIn(sect, territory) ? b.pct : 0
}

/**
 * Apply a percent discount to a cost object. pct ≤ 0 returns the
 * SAME cost object (byte-identical behaviour without a faction);
 * otherwise each resource rounds to a whole unit, never below 1.
 * @param {Record<string, number>} cost base cost
 * @param {number} [pct] discount percent (0–100)
 * @returns {Record<string, number>} payable cost
 */
export function discountedCost(cost, pct = 0) {
  if (!pct || pct <= 0 || !cost) return cost
  const out = {}
  for (const [k, v] of Object.entries(cost)) {
    out[k] = Math.max(1, Math.round(v * (1 - pct / 100)))
  }
  return out
}

/**
 * Deterministic AI faction: a real organisation that operates in
 * `name`, picked by a stable string hash — varied but reproducible
 * on client and server (no Math.random).
 * @param {string} name country name
 * @returns {string|null} faction key or null when nobody operates there
 */
export function factionForTerritory(name) {
  const list = FACTIONS.filter((f) => f.territories.includes(name))
  if (!list.length) return null
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return list[h % list.length].key
}

export { FACTION_TYPES }
