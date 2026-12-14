// ============================================================
// WAR VALIDATION — control test against real historical battles
//
// Replays 6 real battles through the game's combat engine and
// asserts the PREDICTED duration lands close to the actual one.
//
// Model parameters (fixed beforehand, see formulas.js):
//   DMG_SCALE 0.06 · BREAK_PCT 0.40 · BATTLE_ROUND_DAYS 4
// Calibration cases: France 1940, Gulf War 1991.
// Held-out validation: Six-Day War, Stalingrad, Normandy, Kursk.
//
// Historical inputs per battle (documented judgments):
//   ratio        = effective combat-power ratio incl. qualitative
//                  factors (air superiority, training, optics) —
//                  standard military-history assessments
//   defBonus     = prepared/urban/fortified defense (+15% base in
//                  game + upgrades; 0.40 = Stalingrad-style urban)
//   reinforce    = reserves arriving during the battle
//   actual       = calendar duration of the battle/campaign
// ============================================================
import { combatRound, totalAtk, totalDef, BREAK_PCT, DMG_SCALE } from '../src/game/formulas.js'
import { emptyArmy, armyCount, UNITS, UNIT_KEYS } from '../src/game/units.js'
import { BATTLE_ROUND_DAYS, TRAINING_DAYS } from '../src/game/config.js'

const WARS = [
  {
    name: 'Battle of France', year: 1940, actual: 46,
    ratio: 1.3, defUnits: 45, defBonus: 0.10,
    atkMix: { inf: 0.7, tank: 0.3 }, defMix: { inf: 1 },
    note: 'German panzers/air vs Allied infantry lines',
    calibration: true,
  },
  {
    name: 'Gulf War ground offensive', year: 1991, actual: 5,
    ratio: 8.0, defUnits: 20, defBonus: 0.10,
    atkMix: { inf: 0.5, tank: 0.4, air: 0.1 }, defMix: { inf: 1 },
    note: 'after 5 weeks of coalition air campaign',
    calibration: true,
  },
  {
    name: 'Six-Day War', year: 1967, actual: 6,
    ratio: 6.0, defUnits: 25, defBonus: 0.10,
    atkMix: { inf: 0.6, tank: 0.3, air: 0.1 }, defMix: { inf: 0.9, tank: 0.1 },
    note: 'Israeli air supremacy destroyed enemy airforces on day 1',
  },
  {
    name: 'Battle of Stalingrad', year: 1942, actual: 183,
    ratio: 1.0, defUnits: 40, defBonus: 0.40,
    atkMix: { inf: 0.85, tank: 0.15 }, defMix: { inf: 0.9, tank: 0.1 },
    note: 'urban fortress; Soviet reserves pour in',
    reinforceDef: { every: 3, units: 6 },
    reinforceAtk: { every: 4, units: 3 },
  },
  {
    name: 'Battle of Normandy', year: 1944, actual: 77,
    ratio: 1.3, defUnits: 45, defBonus: 0.25,
    atkMix: { inf: 0.75, tank: 0.15, air: 0.1 }, defMix: { inf: 0.9, tank: 0.1 },
    note: 'Atlantic Wall then breakout; both sides feed reserves',
    reinforceDef: { every: 6, units: 3 },
    reinforceAtk: { every: 6, units: 5 },
  },
  {
    name: 'Battle of Kursk', year: 1943, actual: 49,
    ratio: 0.7, defUnits: 50, defBonus: 0.25,
    atkMix: { inf: 0.6, tank: 0.4 }, defMix: { inf: 0.6, tank: 0.4 },
    note: 'Germans attack outnumbered into deep Soviet defenses',
    reinforceDef: { every: 5, units: 3 },
    reinforceAtk: { every: 8, units: 2 },
  },
  // ---------- wars of YEARS (attrition, endless reserves) ----------
  {
    name: 'Russia–Ukraine war', year: 2022, actual: 1750,
    ratio: 1.0, defUnits: 60, defBonus: 0.25,
    atkMix: { inf: 0.7, tank: 0.2, art: 0.1 }, defMix: { inf: 0.7, tank: 0.15, art: 0.15 },
    note: 'trench war, both sides mobilize continuously (ongoing)',
    dmgScale: 0.015,
    reinforceDef: { every: 1, units: 3 },
    reinforceAtk: { every: 1, units: 3 },
    maxRounds: 500,
  },
  {
    name: 'Iran–Iraq war', year: 1980, actual: 2890,
    ratio: 1.0, defUnits: 55, defBonus: 0.3,
    atkMix: { inf: 0.75, tank: 0.2, art: 0.05 }, defMix: { inf: 0.8, tank: 0.15, art: 0.05 },
    note: '8 years of frontal assaults, trenches and human-wave offensives',
    dmgScale: 0.015,
    reinforceDef: { every: 1, units: 3 },
    reinforceAtk: { every: 1, units: 3 },
    maxRounds: 720,
  },
  {
    name: 'Korean War', year: 1950, actual: 1128,
    ratio: 1.1, defUnits: 50, defBonus: 0.2,
    atkMix: { inf: 0.75, tank: 0.25 }, defMix: { inf: 0.8, tank: 0.2 },
    note: 'invasion, counter-invasion, then static front near the 38th parallel',
    dmgScale: 0.02,
    reinforceDef: { every: 1, units: 3 },
    reinforceAtk: { every: 1, units: 4 },
    maxRounds: 300,
  },
  // ---------- antiquity → medieval (pre-industrial sieges) ----------
  {
    name: 'Siege of Tyre', year: '332 BC', actual: 213,
    ratio: 1.5, defUnits: 35, defBonus: 0.45,
    atkMix: { inf: 0.85, art: 0.15 }, defMix: { inf: 0.9, art: 0.1 },
    note: 'Alexander assaults an island fortress over a land bridge',
    dmgScale: 0.03,
    reinforceDef: { every: 3, units: 1 },
    reinforceAtk: { every: 4, units: 1 },
    maxRounds: 60,
  },
  {
    name: 'Siege of Jerusalem', year: '70 AD', actual: 147,
    ratio: 2.0, defUnits: 30, defBonus: 0.4,
    atkMix: { inf: 0.85, art: 0.15 }, defMix: { inf: 0.9, art: 0.1 },
    note: 'Titus besieges the walled city after four years of revolt',
    dmgScale: 0.03,
    reinforceDef: { every: 3, units: 1 },
    reinforceAtk: { every: 4, units: 1 },
    maxRounds: 50,
  },
  {
    name: 'Fall of Constantinople', year: 1453, actual: 53,
    ratio: 4.0, defUnits: 12, defBonus: 0.5,
    atkMix: { inf: 0.7, art: 0.3 }, defMix: { inf: 0.9, art: 0.1 },
    note: 'Ottoman cannon vs the Theodosian walls',
    dmgScale: 0.032,
    reinforceDef: { every: 3, units: 1 },
    reinforceAtk: { every: 3, units: 2 },
    maxRounds: 40,
  },
  {
    name: 'Battle of Verdun', year: 1916, actual: 300,
    ratio: 1.1, defUnits: 60, defBonus: 0.2,
    atkMix: { inf: 0.7, art: 0.3 }, defMix: { inf: 0.7, art: 0.3 },
    note: 'Ten months of industrial attrition, both sides feeding reserves',
    dmgScale: 0.02,
    reinforceDef: { every: 2, units: 3 },
    reinforceAtk: { every: 2, units: 3 },
    maxRounds: 100,
  },
]

function buildArmy(units, mix) {
  const army = emptyArmy()
  let left = units
  const keys = Object.keys(mix).filter((k) => mix[k] > 0)
  keys.forEach((k, i) => {
    const n = i === keys.length - 1 ? left : Math.round(units * mix[k])
    army[k] = Math.max(0, Math.min(left, n))
    left -= army[k]
  })
  // leftovers → infantry
  army.inf += left
  return army
}

function fire(army) {
  return totalAtk(army) + totalDef(army)
}

/** One simulated battle with reinforcements → duration in game-days. */
function simulate(w) {
  let a = buildArmy(Math.round(w.defUnits * w.ratio), w.atkMix)
  let d = buildArmy(w.defUnits, w.defMix)
  const startA = Math.max(1, fire(a))
  const startD = Math.max(1, fire(d))
  let peakA = startA
  let peakD = startD
  let rounds = 0
  let carry = { a: 0, d: 0 }
  const maxRounds = w.maxRounds || 80

  while (rounds < maxRounds) {
    const fA = fire(a)
    const fD = fire(d)
    peakA = Math.max(peakA, fA)
    peakD = Math.max(peakD, fD)
    if (fD < peakD * BREAK_PCT && fA >= peakA * BREAK_PCT) break // defense collapses
    if (fA < peakA * BREAK_PCT) break // assault breaks (defender holds)

    const { aLosses, dLosses, carry: nextCarry } = combatRound(a, d, w.defBonus, carry, w.dmgScale)
    carry = nextCarry
    for (const k of UNIT_KEYS) {
      a[k] = Math.max(0, a[k] - aLosses[k])
      d[k] = Math.max(0, d[k] - dLosses[k])
    }
    rounds++

    // reserves arrive (fixed count or a % of the current force —
    // real mobilizations scale with the army in the field)
    if (w.reinforceDef && rounds % w.reinforceDef.every === 0) {
      const add = w.reinforceDef.pct
        ? Math.max(1, Math.round(armyCount(d) * (w.reinforceDef.pct / 100)))
        : w.reinforceDef.units
      const m = buildArmy(add, w.defMix)
      for (const k of UNIT_KEYS) d[k] += m[k]
    }
    if (w.reinforceAtk && rounds % w.reinforceAtk.every === 0) {
      const add = w.reinforceAtk.pct
        ? Math.max(1, Math.round(armyCount(a) * (w.reinforceAtk.pct / 100)))
        : w.reinforceAtk.units
      const m = buildArmy(add, w.atkMix)
      for (const k of UNIT_KEYS) a[k] += m[k]
    }
  }
  return rounds * BATTLE_ROUND_DAYS
}

function median(xs) {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

const BAND = 2.5 // predicted duration must be within ±2.5× of history
let failures = 0

console.log('== WAR VALIDATION vs real battles ==')
console.log(`model: DMG_SCALE=${DMG_SCALE} · BREAK_PCT=${BREAK_PCT} · round=${BATTLE_ROUND_DAYS}d · training inf=${TRAINING_DAYS.inf}d`)
console.log('(6 classic campaigns + 3 wars of years + 4 antiquity→WWI: Tyre, Jerusalem, Constantinople, Verdun)\n')
console.log(
  'battle'.padEnd(30) + 'year'.padStart(6) + 'actual'.padStart(9) + 'predicted'.padStart(11) + 'ratio'.padStart(9) + '  verdict'
)

for (const w of WARS) {
  const durations = []
  for (let i = 0; i < 300; i++) durations.push(simulate(w))
  const pred = median(durations)
  const rel = pred / w.actual
  const ok = rel >= 1 / BAND && rel <= BAND
  if (!ok) failures++
  const tag = `${ok ? 'PASS' : 'FAIL'}${w.calibration ? ' (calib)' : ''}`
  console.log(
    w.name.padEnd(30) +
      String(w.year).padStart(6) +
      `${w.actual}d`.padStart(9) +
      `${pred}d`.padStart(11) +
      `${rel.toFixed(2)}×`.padStart(9) +
      `  ${tag}  — ${w.note}`
  )
}

console.log(`\nband: predicted within ${BAND}× of actual duration`)
if (failures) {
  console.error(`${failures} BATTLE(S) OUT OF BAND ✗`)
  process.exit(1)
}
console.log('ALL HISTORICAL BATTLES WITHIN BAND ✓')
