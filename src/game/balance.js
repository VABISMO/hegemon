// ============================================================
// Balanced starts (B1) — picking a super-power is compensated.
//
// Every playable country gets a strength score built ONLY from
// real figures (military index: personnel/tanks/aircraft/naval,
// plus GDP in $B). The top of that ranking is a super-power, and
// commanding one starts with reduced garrisons (×0.85), so the
// choice is a handicap instead of a free win. Everyone else —
// AI included, and every human pick outside the top — plays
// exactly as before.
//
// Pure leaf module: imports only formulas (no engine, no cycles).
// Shared by the engine (create/join), the setup dossier, the MP
// create form, the join screen and the test suites.
// ============================================================
import { milPower } from './formulas.js'

/** How many top-ranked nations count as super-powers. */
export const SUPERPOWER_TOP = 4

/** The single compensation tier (kept to one so the rule is legible). */
export const SUPERPOWER = {
  tier: 'S',
  label: 'Super-power',
  factor: 0.85, // starting-garrison multiplier
  pct: 15, // displayed to the player as "-15% garrisons"
}

/**
 * Composite strength score for one country row: the real military
 * index (personnel + tanks + aircraft + naval) plus GDP in $B.
 * A pure ordering aid — units are combined, not absolute.
 * @param {object} d country data row
 * @returns {number} score (0 for empty rows)
 */
export function strengthScore(d) {
  return milPower(d) + (Number(d?.gdp) || 0)
}

/**
 * Balance compensation for a picked country (B1).
 * @param {string} name country name
 * @param {object[]} rows full country dataset
 * @returns {{tier: string, label: string, factor: number, pct: number, rank: number}|null}
 *   the handicap for a top-ranked super-power, or null for everyone else
 */
export function handicapFor(name, rows) {
  if (!name || !Array.isArray(rows)) return null
  const idx = rows.findIndex((d) => d?.name === name)
  if (idx < 0) return null
  const score = strengthScore(rows[idx])
  let rank = 1 //1-based rank (stable sort keeps dataset order on ties)
  for (let i = 0; i < rows.length; i++) {
    if (i === idx) continue
    if (strengthScore(rows[i]) > score) rank++
  }
  if (rank > SUPERPOWER_TOP) return null
  return { ...SUPERPOWER, rank }
}

/**
 * Apply a balance factor to a garrison: per-key rounding, zeros stay
 * zeros, and a unit type that exists never drops below 1 so a
 * territory always keeps a token defence.
 * @param {object} army unit counts per type
 * @param {number} [factor] multiplier (≥ 1 or invalid → unchanged copy)
 * @returns {object} new garrison object (integer counts ≥ 0)
 */
export function scaleArmy(army, factor = 1) {
  if (!army || !(factor > 0) || factor >= 1) return { ...army }
  const out = {}
  for (const [k, v] of Object.entries(army)) {
    const n = Number(v) || 0
    out[k] = n > 0 ? Math.max(1, Math.round(n * factor)) : 0
  }
  return out
}
