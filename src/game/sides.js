// ============================================================
// Battle mode helpers (B8): side assignment, force totals and
// balancing. Pure functions — used by the SP editor, the MP
// create form, the join screen and the in-game HUD, so every
// surface shows the exact same numbers.
// ============================================================
import { realGarrison } from './engine.js'
import { armyValue } from './units.js'
import { milPower } from './formulas.js'
import { MISSILE_TIERS_LIST } from './missiles.js'

/**
 * Which side a country belongs to.
 * @param {string} name country name
 * @param {{A: string[], B: string[]}|null} sides side rosters
 * @returns {'A'|'B'|null} the side, or null when unassigned / conquest
 */
export function sideOfCountry(name, sides) {
  if (!sides) return null
  if (sides.A?.includes(name)) return 'A'
  if (sides.B?.includes(name)) return 'B'
  return null
}

/**
 * Force totals for a set of country rows (pre-create editors).
 * @param {object[]} rows country dataset rows
 * @returns {object} {army, units, missiles, gdp, countries, strength}
 */
function totalsOfRows(rows) {
  const army = { inf: 0, art: 0, tank: 0, air: 0, naval: 0 }
  let missiles = 0
  let gdp = 0
  for (const d of rows) {
    const g = realGarrison(d)
    for (const k of Object.keys(army)) army[k] += g[k] || 0
    if (d.missiles) {
      for (const t of MISSILE_TIERS_LIST) missiles += d.missiles[t] || 0
    }
    gdp += d.gdp || 0
  }
  return finishTotals(army, missiles, gdp, rows.length)
}

/**
 * Force totals for one side from the LIVE game state (in-game HUD,
 * join screen preview of a running room).
 * @param {object} state game state
 * @param {'A'|'B'} side side id
 * @returns {object} {army, units, missiles, gdp, countries, strength}
 */
export function totalsFromState(state, side) {
  const army = { inf: 0, art: 0, tank: 0, air: 0, naval: 0 }
  let missiles = 0
  let gdp = 0
  let countries = 0
  for (const t of Object.values(state.territories)) {
    if (state.players[t.owner]?.side !== side) continue
    countries++
    for (const k of Object.keys(army)) army[k] += t.army?.[k] || 0
    if (t.arsenal) for (const k of MISSILE_TIERS_LIST) missiles += t.arsenal[k] || 0
    gdp += t.data?.gdp || 0
  }
  return finishTotals(army, missiles, gdp, countries)
}

/**
 * Force totals for named countries from the dataset (editors).
 * @param {object[]} rows full country dataset
 * @param {string[]} names countries on the side
 * @returns {object} {army, units, missiles, gdp, countries, strength}
 */
export function totalsFromData(rows, names) {
  const set = new Set(names)
  return totalsOfRows(rows.filter((r) => set.has(r.name)))
}

function finishTotals(army, missiles, gdp, countries) {
  const units = Object.values(army).reduce((a, b) => a + b, 0)
  // balance indicator: unit value + missiles priced at100 units each
  const strength = armyValue(army) + missiles * 100
  return { army, units, missiles, gdp, countries, strength }
}

/**
 * Share of combined strength per side (for the balance bar).
 * @param {{strength: number}} totalsA side A totals
 * @param {{strength: number}} totalsB side B totals
 * @returns {{A: number, B: number}} percentages0–100 (50/50 when empty)
 */
export function strengthPct(totalsA, totalsB) {
  const sum = (totalsA?.strength || 0) + (totalsB?.strength || 0)
  if (sum <= 0) return { A: 50, B: 50 }
  const a = (totalsA.strength / sum) * 100
  return { A: Math.round(a * 10) / 10, B: Math.round((100 - a) * 10) / 10 }
}

/**
 * Greedy balance: strongest countries first, each goes to whichever
 * side is currently weaker — fair by construction, no randomness.
 * @param {object[]} rows country dataset
 * @returns {{A: string[], B: string[]}} both sides non-empty (len ≥1)
 */
export function autoBalance(rows) {
  const sorted = [...rows].sort((a, b) => milPower(b) - milPower(a))
  const sides = { A: [], B: [] }
  const load = { A: 0, B: 0 }
  for (const d of sorted) {
    const w = armyValue(realGarrison(d))
    const target = load.A <= load.B ? 'A' : 'B'
    sides[target].push(d.name)
    load[target] += w
  }
  return sides
}

/**
 * Random split with equal sizes (the "Reshuffle" button) — the user
 * calibrates afterwards with the live totals in front of them.
 * @param {object[]} rows country dataset
 * @returns {{A: string[], B: string[]}} shuffled, size-balanced split
 */
export function randomSplit(rows) {
  const shuffled = [...rows].sort(() => Math.random() - 0.5)
  const sides = { A: [], B: [] }
  shuffled.forEach((d, i) => sides[i % 2 === 0 ? 'A' : 'B'].push(d.name))
  return sides
}

/**
 * Validate a battle-mode split: covers every name exactly once, both
 * sides non-empty.
 * @param {{A: string[], B: string[]}|null} sides proposed rosters
 * @param {string[]} allNames every playable country
 * @returns {string|null} error message, or null when valid
 */
export function validateSides(sides, allNames) {
  if (!sides || !Array.isArray(sides.A) || !Array.isArray(sides.B)) return 'Missing side rosters.'
  if (sides.A.length === 0 || sides.B.length === 0) return 'Both sides need at least one country.'
  const seen = new Set()
  for (const n of [...sides.A, ...sides.B]) {
    if (!allNames.includes(n)) return `Unknown country: ${n}.`
    if (seen.has(n)) return `Country listed twice: ${n}.`
    seen.add(n)
  }
  if (seen.size !== allNames.length) return `Every country must be assigned (${seen.size}/${allNames.length}).`
  return null
}
