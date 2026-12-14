// ============================================================
// BATTLE TESTS — does the combat system make sense?
//
// Asserts the semantic rules of every battle:
//   1. overwhelming force always wins, hopeless attacks never do
//   2. defenders hold a real home advantage (and fortifications more)
//   3. focus fire kills the dangerous units first
//   4. sides BREAK at 40% combat value (the loser keeps survivors)
//   5. durations: decisive fights are fast, peer fights are long
//   6. win-chance estimates are monotonic and bounded
//   7. auto-commit sends the minimum force, the rest stays home
//   8. logistics costs are charged correctly and never go negative
// ============================================================
import {
  resolveBattle, combatRound, estimateWin, totalAtk, totalDef,
  BREAK_PCT, DMG_SCALE,
} from '../src/game/formulas.js'
import { emptyArmy, armyCount } from '../src/game/units.js'
import { BATTLE_ROUND_DAYS } from '../src/game/config.js'
import {
  createGame, autoCommitForce, estimateAttack, startAttackFor,
  queueMoveFor, tick, setSpeed, travelDays, abandonAttack, withdrawDefense,
} from '../src/game/engine.js'
import { marchCost, battleRoundCost, payCapped, shortOf } from '../src/game/logistics.js'
import { PLAYABLE_NAMES, neighborsOf } from '../src/game/geo.js'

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

const army = (o) => ({ ...emptyArmy(), ...o })
const fire = (a) => totalAtk(a) + totalDef(a)
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

// ------------------------------------------------------------
console.log('\n[1] Supremacy & hopelessness (200 sims each)')
{
  let wins = 0
  for (let i = 0; i < 200; i++) if (resolveBattle(army({ inf: 100 }), army({ inf: 10 }), 0.15).winner === 'attacker') wins++
  check(wins === 200, `10:1 attack always wins (${wins}/200)`)

  wins = 0
  for (let i = 0; i < 200; i++) if (resolveBattle(army({ inf: 10 }), army({ inf: 100 }), 0.15).winner === 'attacker') wins++
  check(wins === 0, `10:1 suicide attack never wins (${wins}/200)`)
}

// ------------------------------------------------------------
console.log('\n[2] Home advantage & fortifications')
{
  const rate = (aUnits, bonus, n = 400) => {
    let d = 0
    for (let i = 0; i < n; i++) if (resolveBattle(army({ inf: aUnits }), army({ inf: 30 }), bonus).winner === 'defender') d++
    return d / n
  }
  const rEqual = rate(30, 0.15)
  check(rEqual > 0.6, `defender wins majority at equal strength (${(rEqual * 100).toFixed(0)}%)`)

  // close assault (1.2:1) — rate() = DEFENDER hold rate
  const rPlain = rate(36, 0.15)
  const rFort = rate(36, 0.4)
  check(rPlain < 0.5, `a modest 1.2:1 assault breaks the defense in the open (defender holds only ${(rPlain * 100).toFixed(0)}%)`)
  check(rFort > rPlain, `fortifications help the defense hold (${(rFort * 100).toFixed(0)}% vs ${(rPlain * 100).toFixed(0)}%)`)
}

// ------------------------------------------------------------
console.log('\n[3] Focus fire: the dangerous units die first')
{
  const r = resolveBattle(army({ inf: 200 }), army({ inf: 10, air: 10 }), 0.15, 40)
  const first = r.rounds[0]
  check(first.dLosses.air >= 3 && first.dLosses.inf === 0,
    `air losses before infantry (${JSON.stringify(first.dLosses)})`)
}

// ------------------------------------------------------------
console.log('\n[4] Break rule: losers break at 40%, they are not wiped')
{
  let ok = true
  let brokenButAlive = 0
  for (let i = 0; i < 500; i++) {
    const A = army({ inf: 20 + (i % 30), tank: i % 5 })
    const D = army({ inf: 20 + ((i * 7) % 30), art: i % 4 })
    const startA = fire(A)
    const startD = fire(D)
    const r = resolveBattle(A, D, 0.15 + (i % 3) * 0.125, 60)
    if (r.winner === 'attacker' && fire(r.defenderLeft) >= startD * BREAK_PCT) {
      ok = false
      console.error('    winner=attacker but defender not broken')
    }
    if (r.winner === 'defender' && r.rounds.length < 60 && fire(r.attackerLeft) >= startA * BREAK_PCT) {
      ok = false
      console.error('    winner=defender but attacker not broken and not stalemate')
    }
    if (armyCount(r.defenderLeft) > 0 && fire(r.defenderLeft) < startD * BREAK_PCT) brokenButAlive++
  }
  check(ok, 'every outcome respects the break rule')
  check(brokenButAlive > 100, `broken sides usually keep survivors (${brokenButAlive}/500)`)
}

// ------------------------------------------------------------
console.log('\n[5] Durations feel like real wars')
{
  const dur = (a, d, bonus, n = 300) =>
    median(Array.from({ length: n }, () => resolveBattle(a, d, bonus, 60).rounds.length)) * BATTLE_ROUND_DAYS

  const decisive = dur(army({ inf: 100 }), army({ inf: 10 }), 0.15)
  const peer = dur(army({ inf: 30 }), army({ inf: 30 }), 0.15)
  check(decisive <= 40, `decisive assault is fast (${decisive} days)`)
  check(peer >= 15, `peer battle is a campaign, not a stroll (${peer} days)`)
  check(peer > decisive, `peer battles outlast decisive ones (${peer}d > ${decisive}d)`)
}

// ------------------------------------------------------------
console.log('\n[6] Win-chance estimates behave')
{
  const target = army({ inf: 20 })
  const w1 = estimateWin(army({ inf: 8 }), target, 0.15)
  const w2 = estimateWin(army({ inf: 26 }), target, 0.15)
  const w3 = estimateWin(army({ inf: 72 }), target, 0.15)
  check(w1 <= w2 && w2 <= w3 && w3 - w1 >= 0.5,
    `monotonic with more troops (${w1.toFixed(2)} ≤ ${w2.toFixed(2)} ≤ ${w3.toFixed(2)})`)
  check(estimateWin(army({ inf: 5 }), army({}), 0.15) === 1, 'empty target = certain win')
  check(estimateWin(army({}), target, 0.15) === 0, 'no troops = no chance')
}

// ------------------------------------------------------------
console.log('\n[7] Auto-commit: minimum force, garrison stays home')
{
  const data = PLAYABLE_NAMES.map((name, i) => ({
    name, region: 'Europe', pop: 10, gdp: 100, oil: 10, gas: 10, cereal: 10,
    water: 10, steel: 10, livestock: 5, fisheries: 5, minerals: 10,
    personnel: 100, tanks: 100, aircraft: 100, naval: 5,
  }))
  const country = PLAYABLE_NAMES[0]
  let g = createGame({ country, difficulty: 'normal', data })

  const from = country
  const to = (g.territories[from] && Object.keys(g.territories).find((n) => n !== from)) || null
  g.territories[from].army = army({ inf: 200, art: 10, tank: 10, air: 5 })

  // weak target → small force
  g.territories[to].army = army({ inf: 2 })
  let commit = autoCommitForce(g, from, to)
  let committed = armyCount(commit)
  let remaining = armyCount(g.territories[from].army)
  check(committed > 0 && committed <= 10, `weak target: sends only ${committed} of ${remaining}`)
  check(committed < remaining, 'the rest of the army stays where it was')
  check(estimateAttack(g, from, to, commit) >= 0.85, 'chosen force still has ≥85% win chance')
  check(UNIT_KEYS_OK(commit, g.territories[from].army), 'never commits more than the garrison has')

  // strong target → big force (but still capped by the garrison)
  g.territories[to].army = army({ inf: 60, tank: 10, air: 10 })
  commit = autoCommitForce(g, from, to)
  committed = armyCount(commit)
  const odds = estimateAttack(g, from, to, commit)
  check(committed >= 40, `strong target: commits serious force (${committed})`)
  check(odds >= 0.85 || committed === remaining, `force is sufficient or everything is committed (odds ${(odds * 100).toFixed(0)}%)`)

  // empty target → single unit
  g.territories[to].army = army({})
  commit = autoCommitForce(g, from, to)
  check(armyCount(commit) === 1, `empty target: sends a single unit (${armyCount(commit)})`)
}

function UNIT_KEYS_OK(commit, garrison) {
  return Object.keys(commit).every((k) => commit[k] <= (garrison[k] || 0))
}

// ------------------------------------------------------------
console.log('\n[8] Logistics: correct costs, never negative')
{
  const infMarch = marchCost(army({ inf: 10 }), 5)
  check(infMarch.cereal > 0 && infMarch.water > 0 && !infMarch.oil, 'infantry march costs rations, no fuel')
  const tankMarch = marchCost(army({ tank: 5 }), 4)
  check(tankMarch.oil > 0, 'armor march burns fuel')

  const artRound = battleRoundCost(army({ art: 5 }))
  check(artRound.steel > 0 && artRound.gas > 0, 'artillery rounds burn shells and propellant')

  const res = { steel: 2, gas: 1, oil: 0 }
  const spent = payCapped(res, { steel: 10, gas: 5, oil: 4 })
  check(res.steel === 0 && res.gas === 0 && res.oil === 0, 'payCapped empties but never goes negative')
  check(spent.steel === 2 && spent.gas === 1 && spent.oil === 0, 'spends only what exists')
  check(shortOf({ steel: 1 }, { steel: 5, gas: 1 }).includes('steel'), 'shortOf reports missing resources')
}

// ------------------------------------------------------------
console.log('\n[9] Multi-front: two borders attack the same target')
{
  const data = PLAYABLE_NAMES.map((name) => ({
    name, region: 'Europe', pop: 10, gdp: 100, oil: 10, gas: 10, cereal: 10,
    water: 10, steel: 10, livestock: 5, fisheries: 5, minerals: 10,
    personnel: 100, tanks: 100, aircraft: 100, naval: 5,
  }))
  let g = createGame({ country: PLAYABLE_NAMES[0], difficulty: 'normal', data })

  // any territory with two borders → force the scenario
  let target = null
  let a1 = null
  let a2 = null
  for (const [n] of Object.entries(g.territories)) {
    const nb = neighborsOf(n)
    if (nb.length >= 2) {
      target = n
      a1 = nb[0]
      a2 = nb[1]
      break
    }
  }
  check(!!target && !!a1 && !!a2, `found a two-border scenario (${a1}, ${a2} → ${target})`)

  // enemy holds the target, the human holds BOTH borders
  g.territories[target].owner = 1
  g.territories[target].army = army({ inf: 10 })
  for (const o of [a1, a2]) {
    g.territories[o].owner = 0
    g.territories[o].army = army({ inf: 20 })
    g.territories[o].sentOut = false
  }
  for (const k of Object.keys(g.players[0].res)) g.players[0].res[k] = 9999

  // 1) first assault launches
  const g1 = startAttackFor(g, a1, target, army({ inf: 6 }), 0)
  check(Object.keys(g1.battles).length === 1, 'first assault starts from border A')

  // 2) a SECOND simultaneous assault on the same target is refused
  const g2 = startAttackFor(g1, a2, target, army({ inf: 12 }), 0)
  check(Object.keys(g2.battles).length === 1, 'second simultaneous assault on the same target is refused')

  // 3) but a reinforcement march from the second border IS accepted
  const g3 = queueMoveFor(g2, a2, target, army({ inf: 20 }), 0)
  check(
    g3 !== g2 && g3.orders.some((o) => o.kind === 'move' && o.to === target),
    'reinforcement march from the second border is accepted'
  )

  // 4) the march arrives and JOINS the ongoing assault
  let g4 = setSpeed(g3, 1) // battle auto-pause may have fired
  const need = travelDays(a2, target) + 3
  for (let i = 0; i < need + 4; i++) g4 = tick(g4, 1)
  const bt = Object.values(g4.battles).find((b) => b.state === 'active' && b.to === target)
  check(
    !!bt && armyCount(bt.a) >= 20,
    `reinforcements joined the live assault (${bt ? armyCount(bt.a) : 'battle ended early'})`
  )

  // 5) supplies were paid for the march (rations + water, not manpower)
  const mcost = marchCost(army({ inf: 20 }), travelDays(a2, target))
  check(mcost.cereal > 0 && mcost.water > 0 && !mcost.labor, 'reinforcement march paid rations upfront')
}

// ------------------------------------------------------------
console.log('\n[9b] Reinforce rules: origin reinforcement vs engaged garrison')
{
  const data = PLAYABLE_NAMES.map((name) => ({
    name, region: 'Europe', pop: 10, gdp: 100, oil: 10, gas: 10, cereal: 10,
    water: 10, steel: 10, livestock: 5, fisheries: 5, minerals: 10,
    personnel: 100, tanks: 100, aircraft: 100, naval: 5,
  }))
  let g = createGame({ country: PLAYABLE_NAMES[0], difficulty: 'normal', data })
  let target = null, a1 = null, a2 = null
  for (const [n] of Object.entries(g.territories)) {
    const nb = neighborsOf(n)
    if (nb.length >= 2) { target = n; a1 = nb[0]; a2 = nb[1]; break }
  }
  check(!!target && !!a1 && !!a2, `reinforce scenario (${a1},${a2} → ${target})`)

  // enemy(1) assaults from a1; human(0) defends target and holds a2
  const force = (st, name, owner, armyObj) => ({
    ...st,
    territories: { ...st.territories, [name]: { ...st.territories[name], owner, army: armyObj } },
  })
  g = force(g, target, 0, army({ inf: 10 }))
  g = force(g, a1, 1, army({ inf: 20 }))
  g = force(g, a2, 0, army({ inf: 5 }))

  const gb = startAttackFor(g, a1, target, army({ inf: 12 }), 1)
  check(Object.keys(gb.battles).length === 1, 'enemy assault starts')

  // THE BUG: the attacker reinforcing from the ASSAULT ORIGIN was
  // refused by an over-strict guard (the origin garrison is NOT engaged)
  const gOrigin = queueMoveFor(gb, a1, target, army({ inf: 5 }), 1)
  check(
    gOrigin !== gb && gOrigin.orders.some((o) => o.kind === 'move' && o.from === a1 && o.to === target),
    'attacker can reinforce from the assault origin'
  )

  // the besieged defender still cannot march the garrison OUT…
  const gFlee = queueMoveFor(gb, target, a2, army({ inf: 3 }), 0)
  check(gFlee === gb, 'besieged defender cannot march the garrison out')

  // …but CAN reinforce it from a second friendly border
  const gDefReinf = queueMoveFor(gb, a2, target, army({ inf: 2 }), 0)
  check(
    gDefReinf !== gb && gDefReinf.orders.some((o) => o.kind === 'move' && o.to === target && o.owner === 0),
    'defender can reinforce the besieged garrison from a friendly border'
  )

  // a third power cannot join someone else's assault
  const gThird = force(gb, a2, 2, army({ inf: 5 }))
  const gThirdMove = queueMoveFor(gThird, a2, target, army({ inf: 2 }), 2)
  check(gThirdMove === gThird, 'third party cannot join a foreign assault')
}

// ------------------------------------------------------------
console.log('\n[10] Fleets cannot reach landlocked nations')
{
  const data = PLAYABLE_NAMES.map((name) => ({
    name, region: 'Europe', pop: 10, gdp: 100, oil: 10, gas: 10, cereal: 10,
    water: 10, steel: 10, livestock: 5, fisheries: 5, minerals: 10,
    personnel: 100, tanks: 100, aircraft: 100, naval: 100,
  }))
  let g = createGame({ country: 'Spain', difficulty: 'normal', data })
  const human = g.humanId

  // (a) landlocked target: Algeria → Niger — fleets must be excluded
  g.territories['Algeria'].owner = human
  g.territories['Algeria'].army = army({ inf: 10, naval: 4 })
  g.territories['Niger'].owner = 1
  g.territories['Niger'].army = army({ inf: 5 })
  const g1 = startAttackFor(g, 'Algeria', 'Niger', army({ inf: 10, naval: 4 }), human)
  const b1 = Object.values(g1.battles).find((b) => b.to === 'Niger')
  check(!!b1, 'assault on landlocked Niger starts')
  check(b1 && b1.a.naval === 0, 'fleets are excluded from landlocked targets')
  check(b1 && b1.a.inf === 10, 'land forces commit normally')

  // (b) coastal target: Spain → France — fleets join
  g.territories['Spain'].army = army({ inf: 6, naval: 4 })
  g.territories['France'].owner = 1
  g.territories['France'].army = army({ inf: 5 })
  const g2 = startAttackFor(g, 'Spain', 'France', army({ inf: 6, naval: 4 }), human)
  const b2 = Object.values(g2.battles).find((b) => b.to === 'France')
  check(!!b2 && b2.a.naval === 4, `fleets join coastal assaults (${b2 ? b2.a.naval : 'none'})`)
}

// ------------------------------------------------------------
console.log('\n[11] Nuclear deterrence: the heartland cannot be taken')
{
  const data = PLAYABLE_NAMES.map((name) => ({
    name, region: 'Europe', pop: 10, gdp: 100, oil: 10, gas: 10, cereal: 10,
    water: 10, steel: 10, livestock: 5, fisheries: 5, minerals: 10,
    personnel: 100, tanks: 100, aircraft: 100, naval: 100,
  }))
  let g = createGame({ country: 'Finland', difficulty: 'normal', data }) // Finland borders Russia
  const human = g.humanId
  const russiaOwner = g.territories['Russia'].owner

  // overwhelming Finnish assault on the Russian heartland
  g.territories['Finland'].army = army({ inf: 500 })
  g.territories['Russia'].army = army({ inf: 50 })
  const g1 = startAttackFor(g, 'Finland', 'Russia', army({ inf: 500 }), human)
  check(!!Object.values(g1.battles).find((b) => b.to === 'Russia'), 'assault on Moscow begins')

  let g2 = setSpeed(g1, 1)
  for (let i = 0; i < 60 && Object.values(g2.battles).some((b) => b.to === 'Russia'); i++) {
    g2 = tick(g2, 1)
  }
  check(
    g2.territories['Russia'].owner === russiaOwner,
    'Russia keeps its heartland after the nuclear response'
  )
  const escaped = armyCount(g2.territories['Finland'].army)
  check(escaped > 0 && escaped <= 150, `a remnant of the assault escapes (~30%: ${escaped} units)`)
  check(
    g2.log.some((l) => l.text.includes('NUCLEAR RESPONSE')),
    'the nuclear response is logged'
  )
}

console.log('\n== Battle history (persistent record) ==')
{
  const data = PLAYABLE_NAMES.map((name) => ({
    name, region: 'Europe', pop: 10, gdp: 100, oil: 10, gas: 10, cereal: 10,
    water: 10, steel: 10, livestock: 5, fisheries: 5, minerals: 10,
    personnel: 100, tanks: 100, aircraft: 100, naval: 5,
  }))
  // scenario: player0 (human) holds a strong border, player1 a weak target
  const g0 = createGame({ country: PLAYABLE_NAMES[0], difficulty: 'normal', data })
  let target = null
  let from = null
  let flee = null
  for (const [n] of Object.entries(g0.territories)) {
    const nb = neighborsOf(n)
    if (nb.length >= 2) { target = n; from = nb[0]; flee = nb[1]; break }
  }
  check(!!target && !!from && !!flee, `history scenario (${from},${flee} → ${target})`)
  const setup = (g) => {
    const n = { ...g, territories: { ...g.territories } }
    n.territories[target] = { ...n.territories[target], owner: 1, army: army({ inf: 10 }) }
    n.territories[from] = { ...n.territories[from], owner: 0, army: army({ inf: 30 }) }
    n.territories[flee] = { ...n.territories[flee], owner: 1, army: army({ inf: 8 }) }
    n.players = n.players.map((p, i) => (i === 0 ? { ...p, res: { ...p.res, ...Object.fromEntries(Object.keys(p.res).map((k) => [k, 9999])) } } : p))
    return n
  }

  // --- A) full battle to completion → entry with winner/rounds/losses/spend
  let ga = setup(g0)
  ga = startAttackFor(ga, from, target, army({ inf: 25 }), 0)
  check(Object.keys(ga.battles).length === 1, 'history scenario: battle starts')
  ga = setSpeed(ga, 1) // the human's battle report auto-pauses the clock
  const preLen = ga.history.length
  let s = ga
  for (let i = 0; i < 40 && Object.keys(s.battles).length > 0; i++) s = tick(s, 20)
  check(Object.keys(s.battles).length === 0, 'battle ran to completion')
  check(s.history.length === preLen + 1, 'exactly one history entry recorded', `${s.history.length}`)
  check(ga.history.length === preLen, 'pre-tick state untouched (history array not shared)')
  const h = s.history[0]
  check(h && h.winner === 'attacker', 'winner recorded', h && h.winner)
  check(h && h.rounds > 0, 'round count recorded', h && `${h.rounds}`)
  check(h && h.aLost > 0, 'attacker losses recorded', h && `${h.aLost}`)
  check(h && h.dLost > 0, 'defender losses recorded', h && `${h.dLost}`)
  check(h && Object.values(h.spendA).some((v) => v > 0), 'attacker supply spend recorded', h && JSON.stringify(h.spendA))
  check(h && h.to === target && h.from === from, 'territories recorded')
  const rep = s.reportQueue[0]
  check(rep && 'lostD' in rep && 'spendA' in rep, 'report modal carries losses + spend')

  // --- B) attacker abandons → 'withdrawn'
  let gb = setup(g0)
  gb = startAttackFor(gb, from, target, army({ inf: 10 }), 0)
  const idB = Object.keys(gb.battles)[0]
  const gb2 = abandonAttack(gb, idB)
  check(Object.keys(gb2.battles).length === 0, 'abandoned battle removed')
  check(gb2.history.length === 1 && gb2.history[0].winner === 'withdrawn',
    'abandon recorded as withdrawn', gb2.history[0] && gb2.history[0].winner)

  // --- C) defender evacuates → 'fled' (garrison kept, territory lost)
  let gc = setup(g0)
  gc = startAttackFor(gc, from, target, army({ inf: 10 }), 0)
  const idC = Object.keys(gc.battles)[0]
  const beforeFlee = armyCount(gc.territories[target].army)
  const gc2 = withdrawDefense(gc, idC, flee)
  check(gc2.history.length === 1 && gc2.history[0].winner === 'fled',
    'evacuation recorded as fled', gc2.history[0] && gc2.history[0].winner)
  check(gc2.territories[target].owner === 0, 'attacker takes the evacuated territory')
  check(armyCount(gc2.territories[flee].army) === 8 + beforeFlee,
    'defender garrison survives the evacuation')
}

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)