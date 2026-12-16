// Headless simulation test: runs the engine + AI for thousands of
// game-days and checks invariants. Bundled with esbuild (JSON imports).
import {
  createGame, tick, aiDuePlayers, setSpeed, territoryCounts, checkVictory,
  queueRecruit, queueMove, startAttack, abandonAttack, trade, playerIncome,
  realGarrison, scaleArmy,
} from '../src/game/engine.js'
import { aiCycle } from '../src/game/ai.js'
import { PLAYABLE_NAMES } from '../src/game/geo.js'
import { RESOURCE_KEYS, estimateWin, defenseBonus } from '../src/game/formulas.js'
import { UNIT_KEYS, armyCount } from '../src/game/units.js'
import { neighborsOf } from '../src/game/geo.js'
import { TRAINING_DAYS, UPKEEP_PER_UNIT } from '../src/game/config.js'

// synthetic-but-plausible data for every playable country
const REGIONS = ['Europe', 'Africa', 'Asia', 'North America', 'South America']
const data = PLAYABLE_NAMES.map((name, i) => ({
  name,
  region: REGIONS[i % REGIONS.length],
  pop: 1 + ((i * 13) % 140),
  gdp: 5 + ((i * 97) % 2000),
  oil: (i * 7) % 900,
  gas: (i * 11) % 500,
  cereal: (i * 3) % 90,
  water: 5 + ((i * 29) % 3000),
  steel: (i * 5) % 60,
  livestock: (i * 2) % 40,
  fisheries: (i * 1.3) % 30,
  minerals: (i * 40) % 3000,
}))

let failures = 0
function check(cond, msg) {
  if (!cond) {
    failures++
    console.error('  ✗ FAIL:', msg)
  }
}

function assertInvariants(g, step) {
  for (const p of g.players) {
    for (const k of RESOURCE_KEYS) {
      const v = p.res[k]
      check(Number.isFinite(v), `step ${step}: player ${p.id} resource ${k} is ${v}`)
      if (k !== 'credits') check(v >= -0.001, `step ${step}: player ${p.id} resource ${k} negative: ${v}`)
    }
  }
  for (const t of Object.values(g.territories)) {
    for (const k of UNIT_KEYS) {
      check(Number.isInteger(t.army[k]) && t.army[k] >= 0, `step ${step}: ${t.name}.${k} = ${t.army[k]}`)
    }
  }
  check(g.orders.length < 12000, `step ${step}: orders stay bounded (${g.orders.length})`)
  check(Object.keys(g.battles).length < 60, `step ${step}: battles exploded (${Object.keys(g.battles).length})`)
  check(Number.isFinite(g.clock.day), `step ${step}: day is ${g.clock.day}`)
}

function humanActions(g) {
  const human = g.players.find((p) => !p.isAI)
  if (!human || human.eliminated || g.winner !== null) return g
  const mine = Object.values(g.territories).filter((t) => t.owner === human.id)
  if (!mine.length) return g
  let n = g
  const roll = Math.random()

  if (roll < 0.4) {
    // train something
    const t = mine[Math.floor(Math.random() * mine.length)]
    const unit = UNIT_KEYS[Math.floor(Math.random() * UNIT_KEYS.length)]
    n = queueRecruit(n, t.name, unit)
  } else if (roll < 0.55) {
    // market trade
    const key = RESOURCE_KEYS[Math.floor(Math.random() * (RESOURCE_KEYS.length - 1))]
    n = trade(n, key, Math.random() < 0.5 ? 'buy' : 'sell', 10)
  } else if (roll < 0.8) {
    // attack an adjacent enemy where odds look good
    for (const t of mine) {
      if (armyCount(t.army) < 6) continue
      for (const nb of neighborsOf(t.name)) {
        const x = n.territories[nb]
        if (!x || x.owner === human.id) continue
        const win = estimateWin(t.army, x.army, defenseBonus(x), 80)
        if (win > 0.65) {
          n = startAttack(n, t.name, nb, { ...t.army })
          break
        }
      }
      if (n !== g) break
    }
  } else {
    // march reserves toward the front
    for (const t of mine) {
      if (armyCount(t.army) < 8) continue
      for (const nb of neighborsOf(t.name)) {
        const x = n.territories[nb]
        if (x && x.owner === human.id) {
          const send = { ...t.army }
          for (const k of UNIT_KEYS) send[k] = Math.max(0, send[k] - 1)
          n = queueMove(n, t.name, nb, send)
          break
        }
      }
      if (n !== g) break
    }
  }

  // opportunistic retreats
  for (const b of Object.values(n.battles)) {
    if (b.state !== 'active') continue
    if (b.attacker === human.id && armyCount(b.a) < armyCount(b.aStart) * 0.35) {
      n = abandonAttack(n, b.id)
    }
  }
  return n
}

console.log('== HEGEMON smoke test ==')
console.log('countries:', PLAYABLE_NAMES.length)

// real-world mode: you command one existing nation, the other174 are AI
const HUMAN_COUNTRY = PLAYABLE_NAMES[0]
// known military values → exact garrison-formula check
data[0] = { ...data[0], personnel: 400, tanks: 300, aircraft: 600, naval: 12 }
// a synthetic superpower for the gradient check
data[1] = { ...data[1], personnel: 2000, tanks: 6000, aircraft: 13000, naval: 400 }

let g = createGame({ country: HUMAN_COUNTRY, difficulty: 'normal', data })
check(Object.keys(g.territories).length === PLAYABLE_NAMES.length, 'all territories created')
check(g.players.length === PLAYABLE_NAMES.length, `one player per nation (${g.players.length})`)
check(g.players.filter((p) => !p.isAI).length === 1, 'exactly one human player')
check(g.players[g.humanId].name === HUMAN_COUNTRY, `human commands ${HUMAN_COUNTRY}`)

// ---- real-world starting conditions ----
{
  let allOwn = true
  let allGarrisoned = true
  for (const t of Object.values(g.territories)) {
    const idx = PLAYABLE_NAMES.indexOf(t.name)
    if (t.owner !== idx) allOwn = false
    if (armyCount(t.army) < 1) allGarrisoned = false
  }
  check(allOwn, 'every nation starts owning its own country')
  check(allGarrisoned, 'every nation starts with at least a token garrison')

  const testT = g.territories[data[0].name]
  const raw = realGarrison(data[0])
  check(
    raw.inf === 11 && raw.art === 3 && raw.tank === 1 && raw.air === 2,
    `garrison derived from real armed-forces figures (${JSON.stringify(raw)})`
  )
  // B1: in this synthetic set the mutated human seat ranks as a
  // super-power (mil index + gdp), so its start is compensated ×0.85
  check(
    JSON.stringify(testT.army) === JSON.stringify(scaleArmy(raw, 0.85)),
    `super-power human seat starts compensated ×0.85 (${JSON.stringify(testT.army)})`
  )

  const counts = Object.values(g.territories).map((t) => armyCount(t.army))
  const max = Math.max(...counts)
  const min = Math.min(...counts)
  check(max >= 40 && min >= 1, `army gradient from real data (max ${max}, min ${min})`)
}

// ---- income accrual: 1 day must add exactly monthly/30 ----
{
  const wrap = g.income[0]
  const inc = wrap.resources
  const before = { ...g.players[0].res }
  const g2 = tick(g, 1)
  let ok = true
  for (const k of RESOURCE_KEYS) {
    const upkeep = k === 'credits' ? ((wrap.units || 0) * UPKEEP_PER_UNIT) / 30 : 0
    const expected = inc[k] / 30 - upkeep
    const actual = g2.players[0].res[k] - before[k]
    if (Math.abs(actual - expected) > 1e-6) {
      ok = false
      console.error(`    income ${k}: got ${actual.toFixed(4)}, expected ${expected.toFixed(4)}`)
    }
  }
  check(ok, 'income accrues at exactly monthly/30 per game-day')
}

// ---- purchase: cost deducted, order queued with the right training time ----
{
  const mine = Object.values(g.territories).find((t) => t.owner === 0)
  const before = { ...g.players[0].res }
  const g2 = queueRecruit(g, mine.name, 'inf')
  check(g2 !== g, 'recruitment queue accepts an order')
  const cost = { labor: 30, cereal: 10, livestock: 8, fisheries: 4, water: 8, credits: 15 }
  const paid = Object.entries(cost).every(([k, v]) => Math.abs(before[k] - g2.players[0].res[k] - v) < 1e-9)
  check(paid, 'recruitment deducts exactly the unit cost')
  const order = g2.orders.find((o) => o.kind === 'recruit')
  check(order && order.daysLeft === TRAINING_DAYS.inf, `order queued with ${order?.daysLeft} days training`)
  // training completes after enough time
  let g3 = g2
  for (let i = 0; i < 40 && g3.orders.length; i++) g3 = tick(g3, 1)
  const totalInf = Object.values(g3.territories).reduce((s, t) => s + t.army.inf, 0)
  check(totalInf > 0 && g3.orders.filter((o) => o.kind === 'recruit').length === 0, 'trained unit deploys after training time')
  g = setSpeed(g2, 1) // continue the simulation from the purchase state
}

// pause behaviour
const paused = setSpeed(g, 0)
const still = tick(paused, 1)
check(still.clock.day === paused.clock.day, 'paused clock does not advance')

g = setSpeed(g, 1)

const STEP = 0.1
const MAX_STEPS = 40000 // 4000 game-days
let humanActionCount = 0
let aiCycles = 0
let conquered = 0

const t0 = Date.now()
for (let i = 0; i < MAX_STEPS && g.winner === null; i++) {
  g = tick(g, STEP)
  for (const id of aiDuePlayers(g)) {
    const before = g
    g = aiCycle(g, id)
    if (g !== before) aiCycles++
  }
  if (i % 20 === 0) {
    const before = g
    g = humanActions(g)
    if (g !== before) humanActionCount++
  }
  // the player resumes whenever auto-pause kicks in
  if (g.clock.speed === 0 && g.winner === null) g = setSpeed(g, 1)
  if (i % 500 === 0) assertInvariants(g, i)
}
const elapsed = Date.now() - t0

assertInvariants(g, 'end')

const counts = territoryCounts(g)
// count CONQUESTS from the persistent battle history first (the game
// log is capped at300 and diplomacy traffic may evict old war lines)
const battlesSeen =
  g.history.filter((h) => h.outcome === 'conquered').length ||
  g.log.filter((l) => l.kind === 'conquest').length
conquered = battlesSeen

console.log(`-- simulated ${Math.floor(g.clock.day)} game-days in ${elapsed}ms`)
console.log(`-- AI cycles: ${aiCycles}, human action rounds: ${humanActionCount}`)
console.log(`-- log entries: ${g.log.length}, conquests: ${conquered}, orders active: ${g.orders.length}`)
console.log(`-- territories:`, JSON.stringify(counts))
console.log(`-- winner: ${g.winner !== null ? g.players[g.winner].name : 'none yet'}`)

check(elapsed < 180000, 'simulation finishes in reasonable time')
check(conquered > 0, 'at least some conquest happened')
check(Math.max(...Object.values(counts)) > 3, `some nation expanded beyond its start (${Math.max(...Object.values(counts))} territories)`)
check(g.log.length > 20, 'log has entries')
check(Object.values(g.territories).every((t) => t.owner !== null), 'no territory left ownerless')
{
  const perPlayer = {}
  for (const o of g.orders) if (o.kind === 'recruit') perPlayer[o.owner] = (perPlayer[o.owner] || 0) + 1
  const worst = Math.max(0, ...Object.values(perPlayer))
  check(worst <= 60, `training-slot cap respected per nation (max ${worst}/60)`
  )
}

// ---- victory detection ----
{
  const gv = { ...g, winner: null }
  const names = Object.keys(gv.territories)
  names.forEach((n, i) => {
    gv.territories[n] = { ...gv.territories[n], owner: i < 110 ? 0 : 1 }
  })
  checkVictory(gv)
  check(gv.winner === 0, `victory triggers at ≥60% control (winner=${gv.winner})`)
}

if (failures === 0) {
  console.log('\nALL CHECKS PASSED ✓')
} else {
  console.error(`\n${failures} CHECK(S) FAILED ✗`)
  process.exit(1)
}
