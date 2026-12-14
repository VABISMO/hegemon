// ============================================================
// Sanctions regimes (curated from official lists: US OFAC,
// EU restrictive measures, UN Security Council).
//
// Effects in game:
//   • sanctioned nations pay worse market prices (difficult to trade)
//   • shown in dossiers so players understand the constraints
// ============================================================

const SANCTIONED_SET = new Set([
  'Iran',        // OFAC + EU + UN (nuclear programme)
  'North Korea', // UN + OFAC + EU (WMD programme)
  'Syria',       // OFAC + EU + UN
  'Cuba',        // OFAC (long-standing programme)
  'Russia',      // EU + OFAC + UK (since 2022)
  'Belarus',     // EU + OFAC (since 2022)
  'Venezuela',   // OFAC (sectoral programme)
  'Afghanistan', // OFAC (since 2021)
  'Somalia',     // UN (al-Shabaab/FSNSC)
  'Yemen',       // UN (arms embargo, Houthis)
])

/**
 * Is this nation under a comprehensive sanctions regime?
 * @param {string} name country name
 * @returns {boolean}
 */
export function isSanctioned(name) {
  return SANCTIONED_SET.has(name)
}

/** Market penalty multipliers applied to a sanctioned home nation. */
export const SANCTION_MARKET = { buy: 1.5, sell: 0.7 }

/** All sanctioned nations (for dossiers/displays). */
export const SANCTION_LIST = [...SANCTIONED_SET]
