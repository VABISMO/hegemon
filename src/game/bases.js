// ============================================================
// Foreign military bases (B6b) — forward presence abroad
//
// Curated from the US DoD Base Structure Report, CSIS military-
// bases database and IISS Military Balance 2024 (see
// src/data/bases.js for the raw list).
//
// Game effects:
//   • RANGE    a base is a forward missile launch site — you can
//              strike from foreign soil, drawing on the national
//              stockpile at home (power projection).
//   • INCOME   the host pays rent (host-nation support), scaled
//              by the host's GDP — big allies are worth keeping.
//   • DOSSIER  every dossier shows who is based where.
// ============================================================

import BASES from '../data/bases.js'

/** @typedef {{owner: string, host: string, loc: string}} ForeignBase */

const BY_OWNER = new Map()
const BY_HOST = new Map()

for (const [owner, host, loc] of BASES) {
  if (!BY_OWNER.has(owner)) BY_OWNER.set(owner, [])
  BY_OWNER.get(owner).push({ owner, host, loc })
  if (!BY_HOST.has(host)) BY_HOST.set(host, [])
  BY_HOST.get(host).push({ owner, host, loc })
}

/**
 * Bases a country operates ABROAD.
 * @param {string} country country name
 * @returns {ForeignBase[]}
 */
export function basesOf(country) {
  return BY_OWNER.get(country) || []
}

/**
 * Foreign bases located IN a country.
 * @param {string} country country name
 * @returns {ForeignBase[]}
 */
export function basesIn(country) {
  return BY_HOST.get(country) || []
}

/**
 * Does `owner` have a base in `host`? (forward launch sites)
 * @param {string} owner base-owning country
 * @param {string} host country hosting the base
 * @returns {boolean}
 */
export function hasBase(owner, host) {
  if (!owner || !host) return false
  return (BY_OWNER.get(owner) || []).some((b) => b.host === host)
}

/**
 * Monthly rent the base owner collects from its hosts
 * (host-nation support, scaled by host GDP in billions).
 * @param {string} country base-owning country
 * @param {(host: string) => number} gdpOf host GDP lookup
 * @returns {number} credits per month
 */
export function baseRent(country, gdpOf) {
  let sum = 0
  for (const b of basesOf(country)) {
    sum += Math.max(2, Math.round((gdpOf(b.host) || 0) * 0.001))
  }
  return sum
}

/** Total number of curated foreign bases (for docs/tests). */
export const BASE_COUNT = BASES.length
