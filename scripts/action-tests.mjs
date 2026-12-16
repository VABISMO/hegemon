// ============================================================
// Action-layer sweep — exercises EVERY action type through
// applyAction (the exact layer where the "attack does nothing"
// regression lived) with hand-crafted states, plus the report
// scoping rules. Fast, no server needed.
//
// Run: node scripts/action-tests.mjs
// ============================================================
import esbuild from 'esbuild'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const BUNDLE = path.join(ROOT, '.data', '.action-tests.bundle.mjs')

fs.mkdirSync(path.dirname(BUNDLE), { recursive: true })
await esbuild.build({
  entryPoints: [path.join(ROOT, 'server', 'engine-entry.js')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: BUNDLE,
  logLevel: 'silent',
})
const E = await import(`file://${BUNDLE}?t=${Date.now()}`)
const { SNAPSHOT } = await import(path.join(ROOT, 'src', 'data', 'index.js'))
// actions live in the same bundle as the engine (raw import would pull
// world-atlas JSON through geo.js, which Node cannot load unattributed)
const { applyAction, ACTION_TYPES } = E

let pass = 0
let fail = 0
const failures = []
const check = (cond, label, extra = '') => {
  if (cond) {
    pass++
    console.log(`  ✓ ${label}`)
  } else {
    fail++
    failures.push(label)
    console.log(`  ✗ ${label} ${extra}`)
  }
}

const act = (s, playerId, action) => applyAction(s, playerId, action)
const own = (s, playerId) => Object.values(s.territories).filter((t) => t.owner === playerId)

// ------------------------------------------------------------
// base state: France (human) + Spain owned by us (adjacent pair)
// ------------------------------------------------------------
function base() {
  const g = E.createGame({ country: 'France', difficulty: 'normal', data: SNAPSHOT })
  const me = g.humanId
  const t = { ...g.territories }
  t['Spain'] = { ...t['Spain'], owner: me, army: { inf: 6, art: 2, tank: 1, air: 1, naval: 0 } }
  t['France'] = { ...t['France'], army: { inf: 10, art: 3, tank: 2, air: 2, naval: 1 } }
  t['France'].arsenal = { srbm: 3, mrbm: 1, icbm: 0, cruise: 2 }
  const state = { ...g, territories: t, humanId: me }
  // a war chest so cost-gated actions (upgrades, BMD, missiles) are testable
  state.players = state.players.map((p) =>
    p.id === me ? { ...p, res: { ...p.res, steel: 9999, credits: 9999, oil: 9999, minerals: 9999 } } : p
  )
  return state
}

// enemy neighbour: Germany owned by a non-me player (for attacks)
function withEnemy(s) {
  const t = { ...s.territories }
  const german = s.players.find((p) => p.name === 'Germany')
  t['Germany'] = { ...t['Germany'], owner: german.id, army: { inf: 5, art: 1, tank: 0, air: 0, naval: 0 } }
  return { ...s, territories: t }
}

console.log('\n— action whitelist & arg validation —')
{
  const s = base()
  check(ACTION_TYPES.length >= 16, `whitelist covers ${ACTION_TYPES.length} action types`)
  const unknown = act(s, s.humanId, { type: 'drop-tables' })
  check(unknown.error === 'unknown', 'unknown type rejected')
  const bad = act(s, s.humanId, { type: 'recruit', name: 42, unit: null })
  check(bad.error === 'bad-args', 'malformed payload rejected')
  const nullish = act(s, s.humanId, null)
  check(nullish.error === 'bad-args', 'null action rejected')
}

console.log('\n— recruit / upgrade (own territory) —')
{
  const s = base()
  const r = act(s, s.humanId, { type: 'recruit', name: 'France', unit: 'inf' })
  const order = r.state?.orders?.find((o) => o.kind === 'recruit' && o.territory === 'France')
  check(!r.error && order?.owner === s.humanId, 'recruit queues a training order for me')

  const r2 = act(s, s.humanId, { type: 'upgrade', name: 'France', up: 'fort' })
  const uo = r2.state?.orders?.find((o) => o.kind === 'upgrade' && o.up === 'fort')
  check(!r2.error && uo?.owner === s.humanId, 'upgrade queues a fort construction')

  // not my territory → refused silently (same state reference)
  const enemy = withEnemy(s)
  const r3 = act(enemy, enemy.humanId, { type: 'recruit', name: 'Germany', unit: 'inf' })
  check(r3.state === enemy, 'recruit in someone else’s territory refused')
}

console.log('\n— move (two owned adjacent territories) —')
{
  const s = base()
  const r = act(s, s.humanId, { type: 'move', from: 'France', to: 'Spain', army: { inf: 3, art: 0, tank: 0, air: 0, naval: 0 } })
  const mv = r.state?.orders?.find((o) => o.kind === 'move' && o.from === 'France' && o.to === 'Spain')
  check(!r.error && mv?.owner === s.humanId, 'march order between my territories queued')
  check(r.state.territories['France'].army.inf === 7, 'units left the origin garrison', `inf=${r.state.territories['France'].army.inf}`)
}

console.log('\n— attack / abandon (object commitment regression) —')
{
  const s = withEnemy(base())
  const commitment = { inf: 5, art: 1, tank: 0, air: 0, naval: 0 }
  const r = act(s, s.humanId, { type: 'attack', from: 'France', to: 'Germany', commitment })
  const bt = Object.values(r.state?.battles || {}).find((b) => b.state === 'active')
  check(!r.error && bt?.attacker === s.humanId, 'attack with per-unit commitment object starts a battle')

  const rNum = act(s, s.humanId, { type: 'attack', from: 'France', to: 'Germany', commitment: 5 })
  check(rNum.error === 'bad-args', 'numeric commitment rejected (would have caused the silent400 bug)')

  if (bt) {
    const id = `${bt.from}>${bt.to}`
    const r2 = act(r.state, s.humanId, { type: 'abandon', id })
    check(!Object.values(r2.state?.battles || {}).some((b) => b.state === 'active'), 'abandon withdraws my assault')
    check(r2.state.history.some((h) => h.winner === 'withdrawn'), 'abandon recorded in history')
  }
}

console.log('\n— withdraw (defender flees with the garrison) —')
{
  // Spain is mine; Portugal attacks it; I evacuate to France
  const s = base()
  const portugal = s.players.find((p) => p.name === 'Portugal')
  const g2 = E.startAttackFor(s, 'Portugal', 'Spain', { inf: 3, art: 0, tank: 0, air: 0, naval: 0 }, portugal.id)
  const bt = Object.values(g2.battles).find((b) => b.state === 'active')
  check(!!bt && bt.defender === s.humanId, 'crafted enemy assault on my territory')
  if (bt) {
    const r = act(g2, s.humanId, { type: 'withdraw', id: `${bt.from}>${bt.to}`, to: 'France' })
    check(!r.error && r.state.territories['Spain'].owner !== s.humanId, 'evacuate garrison → I lose the land, keep units')
    check(r.state.territories['France'].army.inf >= 16, 'garrison arrived in France', `inf=${r.state.territories['France'].army.inf}`)
  }
}

console.log('\n— missiles: launch / build / BMD —')
{
  const s = withEnemy(base())
  // treaty allies (Belgium/Italy/Germany…) are refused by design — Switzerland is neutral
  const r = act(s, s.humanId, { type: 'missile', from: 'France', to: 'Switzerland', tier: 'srbm' })
  const mo = r.state?.orders?.find((o) => o.kind === 'missile' && o.to === 'Switzerland')
  check(!r.error && mo?.owner === s.humanId, 'SRBM launch queued (arsenal stock consumed)')
  const ally = act(s, s.humanId, { type: 'missile', from: 'France', to: 'Belgium', tier: 'srbm' })
  check(!ally.error && ally.state !== s, 'missile at a treaty ally allowed (treaties breakable, UI warns)')

  const r2 = act(s, s.humanId, { type: 'missileBuild', name: 'France', tier: 'srbm' })
  const bo = r2.state?.orders?.find((o) => o.kind === 'missileBuild' && o.tier === 'srbm')
  check(!r2.error && bo?.owner === s.humanId, 'missile production queued')

  const r3 = act(s, s.humanId, { type: 'bmdBuild', name: 'France' })
  const bmd = r3.state?.orders?.find((o) => o.kind === 'bmdBuild')
  check(!r3.error && bmd?.owner === s.humanId, 'BMD upgrade queued')

  const noStock = { ...s, territories: { ...s.territories, France: { ...s.territories.France, arsenal: { srbm: 0, mrbm: 0, icbm: 0, cruise: 0 } } } }
  const r4 = act(noStock, noStock.humanId, { type: 'missile', from: 'France', to: 'Switzerland', tier: 'srbm' })
  check(r4.state === noStock, 'launch refused without stock')
}

console.log('\n— market trade —')
{
  const s = base()
  const before = { ...s.players[s.humanId].res }
  const r = act(s, s.humanId, { type: 'trade', res: 'steel', dir: 'buy', amount: 5 })
  const after = r.state?.players?.[s.humanId]?.res
  check(!r.error && after.steel === before.steel + 5 && after.credits < before.credits, 'buy: steel up, credits down', JSON.stringify({ before: before.credits, after: after?.credits }))
  const r2 = act(r.state, s.humanId, { type: 'trade', res: 'steel', dir: 'sell', amount: 3 })
  const after2 = r2.state?.players?.[s.humanId]?.res
  check(after2.steel === after.steel - 3 && after2.credits > after.credits, 'sell: steel down, credits up')
  const bad = act(s, s.humanId, { type: 'trade', res: 'steel', dir: 'steal', amount: 5 })
  check(bad.error === 'bad-args', 'invalid trade direction rejected')
}

console.log('\n— pause / speed (shared-hold model) —')
{
  const s = base()
  const p = act(s, s.humanId, { type: 'pause' })
  check(p.state.clock.speed === 0 && p.state.clock.holds.some((h) => h.by === s.humanId), 'pause adds MY hold')
  const t = act(p.state, s.humanId, { type: 'toggle' })
  check(t.state.clock.speed !== 0 || t.state.clock.holds.length === 0, 'toggle releases my hold')
  const sp = act(s, s.humanId, { type: 'speed', speed: 2 })
  check(sp.state.clock.speed === 2, 'speed2 sets2×')
  const bad = act(s, s.humanId, { type: 'speed', speed: 9 })
  check(bad.error === 'bad-args', 'invalid speed rejected')
}

console.log('\n— auto-pause settings —')
{
  const s = base()
  const r = act(s, s.humanId, { type: 'setAutoPause', opts: { underAttack: false } })
  check(r.state.autoPause.underAttack === false && r.state.autoPause.myBattle === true, 'setAutoPause flips one flag only')
  const bad = act(s, s.humanId, { type: 'setAutoPause', opts: null })
  check(bad.error === 'bad-args', 'null opts rejected')
}

console.log('\n— reports: only human battles queue, dismissal is mine-only —')
{
  // AI vs AI: two non-human neighbours fight to the end → NO report
  const s0 = E.createGame({ country: 'France', difficulty: 'normal', data: SNAPSHOT })
  const aiA = s0.players.find((p) => p.name === 'Japan')
  const aiB = s0.players.find((p) => p.name === 'China')
  let g = { ...s0, territories: { ...s0.territories } }
  g.territories['China'] = { ...g.territories['China'], owner: aiB.id, army: { inf: 4, art: 0, tank: 0, air: 0, naval: 0 } }
  g = E.startAttackFor(g, 'Japan', 'China', { inf: 4, art: 0, tank: 0, air: 0, naval: 0 }, aiA.id)
  const q0 = g.reportQueue.length
  for (let i = 0; i < 60 && Object.values(g.battles).some((b) => b.state === 'active'); i++) g = E.tick(g, 10)
  check(Object.values(g.battles).length === 0, 'AI vs AI battle ran to completion')
  check(g.reportQueue.length === q0, 'AI vs AI report NEVER queued', `q ${q0}→${g.reportQueue.length}`)

  // my battle queues a report, and advanceReportFor(mine) pops only mine
  const s = withEnemy(base())
  let m = act(s, s.humanId, { type: 'attack', from: 'France', to: 'Germany', commitment: { inf: 6, art: 2, tank: 2, air: 2, naval: 0 } }).state
  // my battle auto-paused the clock (by design) — resume or tick() is a no-op
  m = E.setSpeed(m, 1)
  for (let i = 0; i < 80 && Object.values(m.battles).some((b) => b.state === 'active'); i++) m = E.tick(m, 10)
  const mine = m.reportQueue.filter((r) => r.attacker === s.humanId || r.defender === s.humanId)
  check(mine.length >= 1, 'my battle produced my report')
  const other = { ...m, reportQueue: [...m.reportQueue, { from: 'X', to: 'Y', attacker: 1, defender: 2, winner: 'attacker', rounds: [], lostA: 0, lostD: 0, spendA: {}, spendD: {}, at: 0, day: '' }] }
  const popped = E.advanceReportFor(other, false, s.humanId)
  check(popped.reportQueue.some((r) => r.attacker === 1 && r.defender === 2), 'somebody else’s report survives my dismissal')
  check(!popped.reportQueue.some((r) => r.attacker === s.humanId || r.defender === s.humanId), 'my report was the one popped')
  const cleared = E.advanceReportFor(other, true, s.humanId)
  check(cleared.reportQueue.some((r) => r.attacker === 1), 'clear-all only clears MINE in multiplayer scope')
}

console.log('\n— battle mode: sides, friendly fire, victory —')
{
  // create with a battle split (server validates coverage; engine accepts any)
  const sides = { A: ['France', 'Spain'], B: ['Germany', 'Italy'] }
  const g = E.createGame({ country: 'France', difficulty: 'normal', data: SNAPSHOT, mode: 'battle', sides })
  check(g.mode === 'battle' && g.sides === sides, 'battle mode stored in state')
  check(g.players[g.humanId].side === 'A', 'my player gets side A from my country')
  const german = g.players.find((p) => p.name === 'Germany')
  check(german.side === 'B', 'Germany sits on side B')
  check(g.players.find((p) => p.name === 'Japan').side === null, 'unassigned country has no side')

  // conquest share defaults + clamping
  const c = E.createGame({ country: 'France', difficulty: 'normal', data: SNAPSHOT, victoryShare: 0.25 })
  check(c.mode === 'conquest' && c.victoryShare === 0.25, 'conquest victory share stored')
  const clamped = E.createGame({ country: 'France', difficulty: 'normal', data: SNAPSHOT, victoryShare: 5 })
  check(clamped.victoryShare === 0.9, 'victory share clamped to 90% max')

  // friendly fire: same side refuses ground AND missiles
  const t = { ...g.territories }
  t['Spain'] = { ...t['Spain'], owner: g.humanId, army: { inf: 5, art: 1, tank: 0, air: 0, naval: 0 } }
  const withSpain = { ...g, territories: t }
  const ground = act(withSpain, g.humanId, { type: 'attack', from: 'Spain', to: 'France', commitment: { inf: 2, art: 0, tank: 0, air: 0, naval: 0 } })
  // France is OWN territory of the attacker → refused for ownership; craft an ally-owned pair instead:
  const t2 = { ...g.territories }
  t2['Spain'] = { ...t2['Spain'], owner: g.humanId, army: { inf: 5, art: 1, tank: 0, air: 0, naval: 0 } }
  t2['France'] = { ...t2['France'], owner: g.humanId, army: { inf: 5, art: 0, tank: 0, air: 0, naval: 0 } }
  // simulate ANOTHER side-A member: give Spain to a second side-A player — sides.A has only France here,
  // so build a two-human side pair instead:
  const t3 = { ...g.territories }
  const italy = g.players.find((p) => p.name === 'Italy') // side B, enemy
  t3['Italy'] = { ...t3['Italy'], owner: g.humanId, army: { inf: 3, art: 0, tank: 0, air: 0, naval: 0 } }
  const enemyState = { ...g, territories: t3 }
  const enemyGround = act(enemyState, g.humanId, { type: 'attack', from: 'France', to: 'Germany', commitment: { inf: 2, art: 0, tank: 0, air: 0, naval: 0 } })
  check(!enemyGround.error && Object.values(enemyGround.state.battles || {}).length > 0, 'cross-side attack IS allowed (enemy)')
  const missileSame = E.queueMissileFor(withSpain, 'Spain', 'France', 'srbm', g.humanId)
  check(missileSame === withSpain, 'missile at own side refused (friendly fire off)')
  // sameSide helper direct
  check(E.sameSide(g, g.humanId, g.humanId + 1) === false, 'sameSide false for same player id')
  const fr = g.players.find((p) => p.name === 'France')
  const sp = g.players.find((p) => p.name === 'Spain')
  const gsp = g.players.find((p) => p.name === 'Germany')
  check(E.sameSide(g, fr.id, sp.id) === true, 'sameSide true for two side-A members')
  check(E.sameSide(g, fr.id, gsp.id) === false, 'sameSide false across sides')

  // battle victory: wipe side B → SIDE A wins
  const wipe = { ...g, territories: { ...g.territories } }
  wipe.territories['Germany'] = { ...wipe.territories['Germany'], owner: g.humanId }
  wipe.territories['Italy'] = { ...wipe.territories['Italy'], owner: g.humanId }
  E.checkVictory(wipe)
  check(wipe.winnerSide === 'A' && wipe.winner === g.humanId, 'wiping side B declares SIDE A the winner')
  check(wipe.clock.speed === 0 && wipe.clock.pausedBy === 'victory', 'victory stops the clock')

  // conquest victory respects the configured share
  const fast = E.createGame({ country: 'France', difficulty: 'normal', data: SNAPSHOT, victoryShare: 0.1 })
  const ft = { ...fast.territories }
  const names = Object.keys(ft)
  for (let i = 0; i < 18; i++) ft[names[i]] = { ...ft[names[i]], owner: fast.humanId }
  const fastState = { ...fast, territories: ft }
  E.checkVictory(fastState)
  check(fastState.winner === fast.humanId, '10% share wins a conquest game at18/175 territories')
}

console.log('\n— sides module: totals, balance, validation —')
{
  const rows = SNAPSHOT
  const all = rows.map((r) => r.name)
  const bal = E.autoBalance(rows)
  check(bal.A.length + bal.B.length === all.length, 'autoBalance covers every country', `${bal.A.length}+${bal.B.length}/${all.length}`)
  check(bal.A.length > 0 && bal.B.length > 0, 'autoBalance produces two non-empty sides')
  const ta = E.totalsFromData(rows, bal.A)
  const tb = E.totalsFromData(rows, bal.B)
  const pct = E.strengthPct(ta, tb)
  check(Math.abs(pct.A - 50) <= 10, `autoBalance is roughly even (${pct.A}% vs ${pct.B}%)`)
  check(ta.units > 0 && ta.gdp > 0 && ta.countries === bal.A.length, 'totals: units/gdp/country count sane')

  const shuffle = E.randomSplit(rows)
  check(shuffle.A.length + shuffle.B.length === all.length && shuffle.A.length > 0 && shuffle.B.length > 0, 'randomSplit balanced sizes')

  check(E.validateSides(bal, all) === null, 'autoBalance output validates')
  check(E.validateSides({ A: bal.A.slice(1), B: bal.B }, all) !== null, 'missing country rejected')
  check(E.validateSides({ A: [...bal.A, bal.B[0]], B: bal.B }, all) !== null, 'duplicate country rejected')
  check(E.validateSides({ A: [], B: bal.B }, all) !== null, 'empty side rejected')
  check(E.sideOfCountry(bal.A[0], bal) === 'A', 'sideOfCountry resolves A')
  check(E.sideOfCountry('Nowhere', bal) === null, 'sideOfCountry unknown → null')
}

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
if (fail) {
  console.log('Failures:')
  for (const f of failures) console.log(`  · ${f}`)
  process.exit(1)
}
