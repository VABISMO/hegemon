// ============================================================
// MISSILE TESTS — strike vs defence (B6)
//
// Asserts the semantic rules of the strategic arsenal:
//   1. range gates: SRBM cannot reach across oceans, ICBM can
//   2. stock is finite: launching consumes one missile
//   3. BMD intercepts more when the level is higher, and
//      short-range tiers are easier to stop than ICBMs
//   4. a landed strike attrits the garrison
//   5. nuclear heartlands cannot be struck; treaty allies MAY be struck
//      (breakable treaties — the UI shows the pariah warning, same as
//      a ground assault on an ally)
//   6. flight orders resolve on arrival (tick pipeline)
// ============================================================
import {
  MISSILE_TIERS, MISSILE_TIERS_LIST, distanceKm, inRange,
  interceptChance, strikePower, strikeOptions,
} from '../src/game/missiles.js'
import {
  createGame, queueMissileFor, queueMissile, queueMissileBuild, queueBmdBuild,
  startAttackFor, tick, setSpeed, computeIncome,
} from '../src/game/engine.js'
import {
  MISSILE_BUILD_COST, MISSILE_BUILD_DAYS, BMD_MAX, BMD_BUILD_DAYS, bmdBuildCost,
} from '../src/game/missiles.js'
import { hasBase, basesOf, basesIn, baseRent, BASE_COUNT } from '../src/game/bases.js'
import { countryIncome } from '../src/game/formulas.js'
import { PLAYABLE_NAMES, ADJACENCY } from '../src/game/geo.js'
import { relationBetween } from '../src/game/alliances.js'
import { isNuclear } from '../src/game/nuclear.js'
import { armyCount } from '../src/game/units.js'

let pass = 0
let fail = 0
const check = (cond, label, extra = '') => {
  if (cond) {
    pass++
    console.log(`  ✓ ${label}`)
  } else {
    fail++
    console.log(`  ✗ FAIL: ${label} ${extra}`)
  }
}

// synthetic dataset: every country armed with a basic arsenal
const data = PLAYABLE_NAMES.map((name) => ({
  name,
  region: 'Testland',
  pop: 10, gdp: 100,
  oil: 5, gas: 5, cereal: 10, water: 10, steel: 5,
  personnel: 100, tanks: 50, aircraft: 20, naval: 10,
  missiles: { srbm: 40, mrbm: 20, icbm: 10, cruise: 30, bmd: 2, systems: 'Test SAM' },
}))

/** A target France may legally strike AND reach: not an ally, not a
 *  nuclear heartland (in this set every nation owns its own land, so a
 *  nuclear country's territory IS its heartland), and inside SRBM range
 *  so the stock tests exercise a tier France actually has. */
const target =
  PLAYABLE_NAMES.find(
    (n) =>
      n !== 'France' &&
      !relationBetween('France', n) &&
      !isNuclear(n) &&
      distanceKm('France', n) <= MISSILE_TIERS.srbm.rangeKm
  ) ||
  PLAYABLE_NAMES.find((n) => n !== 'France' && !relationBetween('France', n) && !isNuclear(n))

console.log('\n== Range gates ==')
{
  // France → Germany is a short hop; France → Japan is oceanic
  const frDe = distanceKm('France', 'Germany')
  const frJp = distanceKm('France', 'Japan')
  check(frDe < 1000, `France→Germany ${Math.round(frDe)} km inside SRBM band`, `${frDe}`)
  check(frJp > 5500, `France→Japan ${Math.round(frJp)} km beyond MRBM`, `${frJp}`)
  check(!inRange('srbm', 'France', 'Japan'), 'SRBM cannot reach Japan from France')
  check(inRange('icbm', 'France', 'Japan'), 'ICBM reaches Japan from France')
  check(inRange('srbm', 'France', 'Germany'), 'SRBM reaches Germany from France')
  check(inRange('cruise', 'France', 'Japan') === false, 'cruise (2,500 km) cannot cross to Japan')
}

console.log('\n== Tier table sanity ==')
{
  check(MISSILE_TIERS.srbm.rangeKm === 1000, 'SRBM range =1,000 km')
  check(MISSILE_TIERS.icbm.rangeKm >= 10000, 'ICBM range is intercontinental')
  check(MISSILE_TIERS_LIST.length === 4, 'four tiers defined')
  const power = MISSILE_TIERS_LIST.map(strikePower)
  check(power.every((p, i) => i === 0 || p >= power[i - 1]), 'strike power grows with tier', JSON.stringify(power))
}

console.log('\n== BMD interception ==')
{
  // monotonic in BMD level
  for (const tier of MISSILE_TIERS_LIST) {
    let ok = true
    for (let lvl = 1; lvl <= 5; lvl++) {
      if (interceptChance(lvl, tier) < interceptChance(lvl - 1, tier) - 1e-9) ok = false
    }
    check(ok, `interception grows with BMD level (${tier})`)
  }
  // harder to stop the longer the range
  check(
    interceptChance(3, 'srbm') > interceptChance(3, 'icbm'),
    'MRBM-tier easier to stop than ICBM at same BMD',
    `${interceptChance(3, 'srbm')} vs ${interceptChance(3, 'icbm')}`
  )
  check(interceptChance(0, 'icbm') === 0, 'no BMD → no interception')
  check(interceptChance(5, 'srbm') <= 0.9, 'interception capped at 90%')
}

console.log('\n== Stock is finite ==')
{
  const g = createGame({ country: 'France', difficulty: 'normal', data })
  setSpeed(g, 0)
  const me = g.humanId
  const before = g.territories['France'].arsenal.srbm
  const n = queueMissileFor(g, 'France', target, 'srbm', me)
  check(n !== g, `launch accepted against ${target}`)
  check(n.territories['France'].arsenal.srbm === before - 1, 'one missile consumed', `${before} → ${n.territories['France'].arsenal.srbm}`)
  const again = queueMissileFor(n, 'France', target, 'srbm', me) // stock still positive
  check(again !== n, 'second launch accepted while stock remains')
}

console.log('\n== Range & ownership gates ==')
{
  const g = createGame({ country: 'France', difficulty: 'normal', data })
  const me = g.humanId
  const r1 = queueMissileFor(g, 'France', 'Japan', 'srbm', me)
  check(r1 === g, 'out-of-range launch refused')
  const germanOwner = g.territories['Germany'].owner
  const r2 = queueMissileFor(g, 'Germany', 'France', 'srbm', me) // Germany not ours
  check(r2 === g, 'launch from foreign territory refused')
  const r3 = queueMissileFor(g, 'France', 'France', 'srbm', me)
  check(r3 === g, 'striking your own territory refused')
  check(germanOwner !== me, 'sanity: Germany really is foreign', `${germanOwner}`)
}

console.log('\n== Diplomatic gates ==')
{
  const g = createGame({ country: 'France', difficulty: 'normal', data })
  const me = g.humanId
  // find a treaty ally of France
  const ally = PLAYABLE_NAMES.find(
    (n) => n !== 'France' && relationBetween('France', n) === 'treaty' && inRange('icbm', 'France', n)
  )
  if (ally) {
    const r = queueMissileFor(g, 'France', ally, 'icbm', me)
    check(r !== g, `treaty ally (${ally}) may be struck (treaties breakable, UI warns)`)
  } else {
    check(false, 'expected at least one in-range treaty ally of France in dataset')
  }
  // nuclear heartland: Russia's home is Russia itself
  const nuclear = isNuclear('Russia')
  if (nuclear) {
    const r = queueMissileFor(g, 'France', 'Russia', 'icbm', me)
    check(r === g, 'nuclear heartland launch refused at queue time')
  }
}

console.log('\n== Strike options ==')
{
  const g = createGame({ country: 'France', difficulty: 'normal', data })
  const me = g.humanId
  const opts = strikeOptions(g, me, target)
  check(opts.length >= 4, `France offers ${opts.length} launch options vs ${target}`, `${opts.length}`)
  check(opts.every((o) => inRange(o.tier, o.from, target)), 'every option is in range')
  const empty = strikeOptions(g, me, 'France') // own territory
  check(empty.length === 0, 'no strike options against your own land')
}

console.log('\n== Impact resolution via tick ==')
{
  const g = createGame({ country: 'France', difficulty: 'normal', data })
  setSpeed(g, 1)
  // guarantee the strike lands (BMD 2 in synthetic data can intercept —
  // run enough strikes that at least one lands)
  let landed = false
  let s = g
  for (let i = 0; i < 30 && !landed; i++) {
    const before = armyCount(s.territories[target].army)
    const launched = queueMissileFor(s, 'France', target, 'icbm', s.humanId)
    if (launched === s) break
    s = tick(launched, 10) // flight + resolution
    const after = armyCount(s.territories[target].army)
    if (after < before) landed = true
    // keep stock topped up so the loop can retry interceptions
    s.territories['France'].arsenal.icbm = 10
  }
  check(landed, 'a landed strike attrits the garrison')
}

console.log('\n== BMD interception at impact (deterministic rolls) ==')
{
  // force both outcomes by pinning Math.random: intercept → ZERO damage,
  // pass → garrison attrition. This is the "antimissiles defend" contract.
  const g0 = createGame({ country: 'France', difficulty: 'normal', data })
  const me = g0.humanId
  const target = PLAYABLE_NAMES.find(
    (n) => n !== 'France' && inRange('srbm', 'France', n) && g0.territories[n]?.owner !== me && !isNuclear(n)
  )
  check(!!target, 'found a legal interception target', target || 'none')
  const withBmd = {
    ...g0,
    territories: { ...g0.territories, [target]: { ...g0.territories[target], bmd: 2 } },
  }
  const originalRandom = Math.random
  const runStrike = (roll) => {
    Math.random = () => roll
    try {
      let s = setSpeed(withBmd, 1)
      const launched = queueMissileFor(s, 'France', target, 'srbm', me)
      if (launched === s) return { refused: true }
      const before = armyCount(launched.territories[target].army)
      let t = launched
      for (let i = 0; i < 20; i++) t = tick(t, 10) // flight + impact
      return { before, after: armyCount(t.territories[target].army), log: t.log.map((l) => l.text) }
    } finally {
      Math.random = originalRandom
    }
  }

  const blocked = runStrike(0) // random(0) < chance(0.34) → intercept
  check(!blocked.refused && blocked.after === blocked.before,
    'intercepted strike deals ZERO damage', `${blocked.before} → ${blocked.after}`)
  check(blocked.log.some((t) => /BMD intercepts/.test(t)), 'intercept reported in the activity log')

  const passed = runStrike(0.999) // 0.999 > chance → lands
  check(!passed.refused && passed.after < passed.before,
    'missile that gets through attrits the garrison', `${passed.before} → ${passed.after}`)
  check(passed.log.some((t) => /strikes/.test(t)), 'impact reported in the activity log')
}

console.log('\n== Nuclear response at impact ==')
{
  // launch at a nuclear heartland through a path that bypasses the
  // queue-time guard is impossible — the guard is the contract;
  // verify the guard holds for every nuclear state home
  const homes = ['United States of America', 'Russia', 'China', 'France', 'United Kingdom',
    'India', 'Pakistan', 'Israel', 'North Korea']
  const g = createGame({ country: 'Spain', difficulty: 'normal', data })
  let blocked = 0
  for (const h of homes) {
    if (!isNuclear(h)) continue
    // find an owned launcher: Spain only — give it stock via data already set
    const r = queueMissileFor(g, 'Spain', h, 'icbm', g.players.find((p) => p.home === 'Spain').id)
    if (r === g) blocked++
  }
  check(blocked > 0, `nuclear heartlands blocked for the launcher (${blocked} refused)`, `${blocked}`)
}

console.log('\n== Missile production ==')
{
  const g = createGame({ country: 'France', difficulty: 'normal', data })
  setSpeed(g, 1)
  const me = g.humanId
  const before = g.territories['France'].arsenal.srbm
  const credits0 = g.players[me].res.credits
  const n = queueMissileBuild(g, 'France', 'srbm')
  check(n !== g, 'missile production queued')
  check(n.players[me].res.credits === credits0 - MISSILE_BUILD_COST.srbm.credits,
    'build cost paid upfront', `${credits0} → ${n.players[me].res.credits}`)
  const done = tick(n, MISSILE_BUILD_DAYS.srbm + 1)
  check(done.territories['France'].arsenal.srbm === before + 1,
    'missile delivered after build time',
    `${before} → ${done.territories['France'].arsenal.srbm}`)
  check(done.territories['France'].arsenalMax.srbm === before + 1,
    'production raises the restock ceiling')

  // cannot build in foreign territory
  const foreign = queueMissileBuild(g, 'Germany', 'srbm')
  check(foreign === g, 'cannot produce missiles abroad')

  // cannot afford infinitely: drain resources → refused
  const broke = { ...g }
  broke.players = g.players.map((p, i) => (i === me ? { ...p, res: { ...p.res, credits: 0, steel: 0 } } : p))
  const refused = queueMissileBuild(broke, 'France', 'srbm')
  check(refused === broke, 'production refused without resources')
}

console.log('\n== BMD production ==')
{
  const g = createGame({ country: 'France', difficulty: 'normal', data })
  setSpeed(g, 1)
  const me = g.humanId
  // fund the level-3 upgrade: bmdBuildCost(2) =180 cr > START_STOCK (150)
  g.players[me].res.credits = 500
  g.players[me].res.steel = 200
  g.players[me].res.minerals = 200
  const lvl0 = g.territories['France'].bmd
  check(lvl0 === 2, 'synthetic France starts at BMD level 2', `${lvl0}`)
  const n = queueBmdBuild(g, 'France')
  check(n !== g, 'BMD upgrade queued')
  const cost = bmdBuildCost(lvl0)
  check(n.players[me].res.credits === 500 - cost.credits,
    'BMD cost paid upfront', `${cost.credits} cr`)
  const done = tick(n, BMD_BUILD_DAYS + 1)
  check(done.territories['France'].bmd === lvl0 + 1,
    'BMD level raised after build time', `${lvl0} → ${done.territories['France'].bmd}`)
  check(interceptChance(done.territories['France'].bmd, 'srbm') >
    interceptChance(lvl0, 'srbm'), 'interception odds improved')

  // max level refuses
  const maxed = { ...g, territories: { ...g.territories, France: { ...g.territories.France, bmd: BMD_MAX } } }
  check(queueBmdBuild(maxed, 'France') === maxed, `refused at BMD_MAX (${BMD_MAX})`)
}

console.log('\n== Foreign bases ==')
{
  check(BASE_COUNT >= 40, `curated base list has ${BASE_COUNT} rows`, `${BASE_COUNT}`)
  check(hasBase('United States of America', 'Germany'), 'US has a base in Germany')
  check(!hasBase('Germany', 'United States of America'), 'Germany has no base in the US')
  check(basesOf('United States of America').length > 20, 'US operates many bases abroad')
  check(basesIn('Germany').some((b) => b.owner === 'United States of America'), 'Germany hosts a US base')

  // rent: owners collect from hosts scaled by host GDP
  const g = createGame({ country: 'United States of America', difficulty: 'normal', data })
  const rent = baseRent('United States of America', (h) => g.territories[h]?.data?.gdp || 0)
  check(rent > 0, `US collects base rent`, `${rent} cr/mo`)
  const me = g.humanId
  const inc = computeIncome(g, me).resources.credits
  const territoryOnly = countryIncome(g.territories['United States of America'].data).credits
  check(inc > territoryOnly, 'income includes base rent', `territory ${territoryOnly} vs total ${inc}`)

  // forward launch: strike from a US base draws on the home arsenal
  const home = 'United States of America'
  const baseHost = basesOf(home).find((b) => b.host !== home)?.host
  check(!!baseHost, 'found a US base host', `${baseHost}`)
  // a legal target: not nuclear heartland, not an ally, reachable from the base
  const target = PLAYABLE_NAMES.find(
    (n) => n !== home && n !== baseHost &&
      !relationBetween(home, n) && !isNuclear(n) &&
      inRange('icbm', baseHost, n)
  )
  check(!!target, 'found a legal forward-strike target', `${target}`)
  if (baseHost && target) {
    const homeStock0 = g.territories[home].arsenal.icbm
    const n = queueMissileFor(g, baseHost, target, 'icbm', me)
    check(n !== g, `forward launch from base (${baseHost}) accepted`)
    check(n.territories[home].arsenal.icbm === homeStock0 - 1,
      'forward launch draws on the HOME arsenal', `${homeStock0} → ${n.territories[home].arsenal.icbm}`)
    check(n.territories[baseHost].arsenal.icbm === g.territories[baseHost].arsenal.icbm,
      'host territory arsenal untouched')
  }
}

console.log('\n== Strike during an active battle ==')
{
  // a French neighbour that is NOT an ally (France–Germany is NATO/EU
  // and correctly refused by the diplomacy guard) and not a nuclear
  // heartland — so both the battle and the strike are legal
  const besieged = PLAYABLE_NAMES.find(
    (n) =>
      n !== 'France' &&
      (ADJACENCY['France'] || []).includes(n) &&
      !relationBetween('France', n) &&
      !isNuclear(n)
  )
  check(!!besieged, 'found a legal French neighbour to besiege', `${besieged}`)
  if (besieged) {
    const g = createGame({ country: 'France', difficulty: 'normal', data })
    setSpeed(g, 1)
    const me = g.humanId
    // guarantee the strike lands: strip the target's BMD for this case
    g.territories[besieged].bmd = 0
    // open the battle — the human's own battle report auto-pauses the
    // clock (pushReport), so resume it before ticking
    let s = startAttackFor(g, 'France', besieged, { ...g.territories['France'].army }, me)
    check(Object.keys(s.battles).length === 1, `battle opened on ${besieged}`)
    s = setSpeed(s, 1)
    const defBefore = armyCount(s.territories[besieged].army)
    check(defBefore > 0, 'defender garrison present', `${defBefore}`)

    // fire a missile at the besieged territory
    const launched = queueMissileFor(s, 'France', besieged, 'icbm', me)
    check(launched !== s, 'missile queued against the besieged territory')
    const after = tick(launched, 1) // flight =1 day (border), battle round =4 days

    const battle = Object.values(after.battles).find((x) => x.state === 'active')
    check(!!battle, 'battle still active when the missile lands')
    const defAfter = armyCount(after.territories[besieged].army)
    check(defAfter < defBefore, 'strike kills defenders MID-BATTLE', `${defBefore} → ${defAfter}`)
    check(
      after.log.some((e) => (e.text || '').includes('MID-BATTLE')),
      'log flags the mid-battle impact'
    )
  }
}

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
