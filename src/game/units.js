// ============================================================
// Units — combat stats and costs paid in real resources
//
//   hp  = hit points (damage needed to destroy one unit)
//   atk = firepower contributed when attacking
//   def = firepower contributed when defending
//
// Costs mirror real logistics: infantry feeds on grain, meat, fish
// and water (FAO rations); armor and aircraft need oil and steel;
// artillery burns propellant (gas). Every one of the ten game
// resources is consumed by at least one unit type.
// ============================================================

/** @typedef {'inf'|'art'|'tank'|'air'|'naval'} UnitKey */

/** @type {Array<{key: UnitKey, name: string, icon: string, hp: number, atk: number, def: number, cost: Record<string, number>, desc: string}>} */
export const UNIT_LIST = [
  {
    key: 'inf',
    name: 'Infantry',
    icon: 'inf',
    hp: 4,
    atk: 2,
    def: 2,
    cost: { labor: 30, cereal: 10, livestock: 8, fisheries: 4, water: 8, credits: 15 },
    desc: 'Cheap and versatile. Feeds on grain, meat, fish and water: the backbone of any army.',
  },
  {
    key: 'art',
    name: 'Artillery',
    icon: 'art',
    hp: 5,
    atk: 7,
    def: 1,
    cost: { steel: 20, gas: 15, credits: 25 },
    desc: 'Devastating support fire but fragile. Best behind infantry; dies fast if reached.',
  },
  {
    key: 'tank',
    name: 'Armor',
    icon: 'tank',
    hp: 8,
    atk: 5,
    def: 3,
    cost: { oil: 25, steel: 15, minerals: 20, credits: 35 },
    desc: 'Hard hitter that soaks damage. Needs oil, steel and minerals: no industry, no armor.',
  },
  {
    key: 'air',
    name: 'Air Force',
    icon: 'air',
    hp: 6,
    atk: 8,
    def: 3,
    cost: { oil: 30, gas: 20, steel: 15, credits: 50 },
    desc: 'The strongest attack in the game. Expensive: demands oil, gas and steel at once.',
  },
  {
    key: 'naval',
    name: 'Fleet',
    icon: 'ship',
    hp: 7,
    atk: 6,
    def: 4,
    cost: { steel: 25, oil: 20, gas: 10, credits: 40 },
    desc: 'Sea power: bombards coasts and shreds infrastructure. Slow to build, fuel-hungry on the march.',
  },
]

/** @type {Record<UnitKey, typeof UNIT_LIST[number]>} */
export const UNITS = Object.fromEntries(UNIT_LIST.map((u) => [u.key, u]))

/** @type {UnitKey[]} — display / iteration order */
export const UNIT_KEYS = UNIT_LIST.map((u) => u.key)

/**
 * An army with every unit type zeroed.
 * @returns {{inf: number, art: number, tank: number, air: number, naval: number}}
 */
export function emptyArmy() {
  return { inf: 0, art: 0, tank: 0, air: 0, naval: 0 }
}

/**
 * Total number of units in an army.
 * @param {Record<string, number>|null|undefined} army
 * @returns {number}
 */
export function armyCount(army) {
  return UNIT_KEYS.reduce((sum, k) => sum + (army?.[k] || 0), 0)
}

/**
 * Approximate combat value used by the AI for odds heuristics:
 * sum over units of (atk + def + hp/2).
 * @param {Record<string, number>|null|undefined} army
 * @returns {number}
 */
export function armyValue(army) {
  let v = 0
  for (const k of UNIT_KEYS) v += (army?.[k] || 0) * (UNITS[k].atk + UNITS[k].def + UNITS[k].hp / 2)
  return v
}

/**
 * Element-wise sum of two armies.
 * @param {Record<string, number>} a
 * @param {Record<string, number>} b
 * @returns {Record<string, number>}
 */
export function addArmy(a, b) {
  const out = { ...emptyArmy() }
  for (const k of UNIT_KEYS) out[k] = (a?.[k] || 0) + (b?.[k] || 0)
  return out
}

/**
 * Element-wise subtraction clamped at zero.
 * @param {Record<string, number>} a
 * @param {Record<string, number>} b
 * @returns {Record<string, number>}
 */
export function subArmy(a, b) {
  const out = { ...emptyArmy() }
  for (const k of UNIT_KEYS) out[k] = Math.max(0, (a?.[k] || 0) - (b?.[k] || 0))
  return out
}

/**
 * Does an army contain zero units of every type?
 * @param {Record<string, number>|null|undefined} a army (or nullish)
 * @returns {boolean} true when the army has no units
 */
export function isEmptyArmy(a) {
  return armyCount(a) === 0
}
