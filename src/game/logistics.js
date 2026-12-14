// ============================================================
// LOGISTICS — what war actually costs
//
// Every order burns supplies. Ratios are anchored to official
// figures and then abstracted to game "points":
//
//   RATIONS  A field ration is ~1 kg grain-equivalent + protein
//            and ~3–5 L water per soldier per day
//            (FAO food-security baskets; NATO/US Army field-ration
//            standards ≈ 3,200 kcal/day).
//   FUEL     Main battle tank ≈ 300 L/km → ~400–600 L/day on the
//            march; fighter sortie ≈ 1,500 L/hour
//            (US DoD/EIA petroleum consumption reports).
//   AMMO     Small-arms + artillery shell expenditure scales with
//            steel output (World Steel Association); propellant
//            and jet fuel track gas/oil production (EIA).
//
// Costs are charged:
//   • when a march order is issued  → pay the whole trip upfront
//   • every battle round             → both sides burn supplies
//     (capped at what they actually have — you fight with what
//     is left in the arsenal)
// ============================================================

// per unit, per march-day
export const MARCH_PER_DAY = {
  inf: { cereal: 0.4, livestock: 0.25, fisheries: 0.12, water: 0.25 },
  art: { oil: 0.6, cereal: 0.2, livestock: 0.12, water: 0.15 },
  tank: { oil: 1.6, steel: 0.1 },
  air: { oil: 2.2 },
  naval: { oil: 1.2 },
}

// per unit, per battle round (a round ≈ 4 days of intense fighting,
// so the daily burn rates above are applied ×2 per round)
export const BATTLE_PER_ROUND = {
  inf: { cereal: 0.6, livestock: 0.4, fisheries: 0.2, water: 0.4, steel: 0.6 },
  art: { steel: 3.0, gas: 2.0, oil: 0.4 },
  tank: { oil: 2.4, steel: 1.0 },
  air: { oil: 4.0, steel: 1.0 },
  naval: { oil: 2.4, steel: 1.0 },
}

/** Upfront supply cost of marching `army` for `days` game-days. */
export function marchCost(army, days) {
  const total = {}
  for (const [unit, perDay] of Object.entries(MARCH_PER_DAY)) {
    const n = army?.[unit] || 0
    if (!n) continue
    for (const [res, v] of Object.entries(perDay)) {
      total[res] = (total[res] || 0) + v * n * days
    }
  }
  return total
}

/** Supplies burnt by one side during one battle round. */
export function battleRoundCost(army) {
  const total = {}
  for (const [unit, perRound] of Object.entries(BATTLE_PER_ROUND)) {
    const n = army?.[unit] || 0
    if (!n) continue
    for (const [res, v] of Object.entries(perRound)) {
      total[res] = (total[res] || 0) + v * n
    }
  }
  return total
}

/** Does the stock cover the full cost? Returns list of short resources. */
export function shortOf(res, cost) {
  return Object.entries(cost)
    .filter(([k, v]) => (res[k] || 0) < v)
    .map(([k]) => k)
}

/**
 * Pay supplies from `res`, spending at most what is available
 * (used for battle rounds: you fight until the arsenal runs dry).
 * Returns the amount actually spent per resource.
 */
export function payCapped(res, cost) {
  const spent = {}
  for (const [k, v] of Object.entries(cost)) {
    const have = Math.max(0, res[k] || 0)
    const pay = Math.min(have, v)
    res[k] = have - pay
    spent[k] = pay
  }
  return spent
}

/**
 * Add every value of `src` into `target`, accumulating totals by key (mutates `target`).
 * @param {object} target object the values are summed into
 * @param {object} src object whose numeric values are added
 * @returns {object} the same `target` object
 */
/**
 * Accumulate `src` into `target` IN PLACE (hot-path convention: spend
 * trackers build on one object instead of allocating copies).
 * @param {Record<string, number>} target mutated accumulator (returned)
 * @param {Record<string, number>} src values to add
 * @returns {Record<string, number>} the same `target` object
 */
export function addInto(target, src) {
  for (const [k, v] of Object.entries(src)) target[k] = (target[k] || 0) + v
  return target
}
