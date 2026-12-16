// ============================================================
// B1 balanced starts — super-power tier assignment, garrison
// scaling and the create/addHuman hooks, through the exact
// engine bundle the server runs. Fast, no server needed.
//
// Run: node scripts/balance-tests.mjs
// ============================================================
import esbuild from 'esbuild'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const BUNDLE = path.join(ROOT, '.data', '.balance-tests.bundle.mjs')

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
    console.log(`  ✗ ${label}${extra ? ` — ${extra}` : ''}`)
  }
}

const {
  createGame, addHuman, handicapFor, scaleArmy, strengthScore,
  realGarrison, PLAYABLE_NAMES, SUPERPOWER_TOP, SUPERPOWER,
} = E

console.log('== B1 balanced-starts test ==')

// ----------1. scoring & tier assignment ----------
console.log('\n— strength score & tiers —')
check(
  strengthScore(SNAPSHOT.find((d) => d.name === 'United States of America')) >
    strengthScore(SNAPSHOT.find((d) => d.name === 'Russia')) &&
    strengthScore(SNAPSHOT.find((d) => d.name === 'Russia')) >
      strengthScore(SNAPSHOT.find((d) => d.name === 'France')) &&
    strengthScore(SNAPSHOT.find((d) => d.name === 'France')) >
      strengthScore(SNAPSHOT.find((d) => d.name === 'Fiji')),
  'score orders USA > Russia > France > Fiji'
)
check(SUPERPOWER_TOP === 4 && SUPERPOWER.factor === 0.85 && SUPERPOWER.pct === 15, 'tier constants: top4, ×0.85, −15%')

const SUPERS = ['United States of America', 'China', 'Russia', 'India']
for (const name of SUPERS) {
  const h = handicapFor(name, SNAPSHOT)
  check(!!h && h.tier === 'S' && h.factor === 0.85 && h.rank >= 1 && h.rank <= 4, `${name} → tier S (rank ${h?.rank})`)
}
for (const name of ['France', 'Germany', 'Japan', 'Spain', 'Italy', 'United Kingdom', 'Fiji', 'Albania']) {
  check(handicapFor(name, SNAPSHOT) === null, `${name} → no handicap`)
}
const tiered = PLAYABLE_NAMES.filter((n) => handicapFor(n, SNAPSHOT))
check(tiered.length === SUPERPOWER_TOP, `exactly ${SUPERPOWER_TOP} of ${PLAYABLE_NAMES.length} nations are tiered (${tiered.length})`)
check(handicapFor('Nowhere', SNAPSHOT) === null, 'unknown country → null')
check(handicapFor('', SNAPSHOT) === null && handicapFor('France', null) === null, 'defensive nulls')

// ----------2. scaleArmy maths ----------
console.log('\n— scaleArmy —')
const sample = { inf: 20, art: 10, tank: 12, air: 14, naval: 8 }
const scaled = scaleArmy(sample, 0.85)
check(scaled.inf === 17 && scaled.art === 9 && scaled.tank === 10 && scaled.air === 12 && scaled.naval === 7,
  `×0.85 rounds per key (${JSON.stringify(scaled)})`)
check(scaleArmy(sample, 1).inf === 20 && scaleArmy(sample).naval === 8, 'factor 1 / omitted → unchanged')
check(scaleArmy(sample, 1) !== sample, 'scaleArmy returns a copy, never the same object')
const edge = scaleArmy({ inf: 1, art: 0, tank: 0.4, air: NaN, naval: 8 }, 0.85)
check(edge.inf === 1 && edge.art === 0 && edge.tank === 1 && edge.air === 0 && edge.naval === 7,
  `zeros stay0, single unit survives, junk →0/1 (${JSON.stringify(edge)})`)

// ----------3. createGame with a super-power pick ----------
console.log('\n— createGame: super-power pick —')
const usaRow = SNAPSHOT.find((d) => d.name === 'United States of America')
const chinaRow = SNAPSHOT.find((d) => d.name === 'China')
const g = createGame({ country: 'United States of America', difficulty: 'normal', data: SNAPSHOT })
const human = g.players[g.humanId]
check(human.name === 'United States of America' && human.handicap?.tier === 'S', 'human seat carries the handicap')
const usaArmy = g.territories['United States of America'].army
const expected = scaleArmy(realGarrison(usaRow), 0.85)
check(Object.keys(expected).every((k) => usaArmy[k] === expected[k]),
  `USA garrison is exactly real ×0.85 (${JSON.stringify(usaArmy)})`)
check(JSON.stringify(usaArmy) !== JSON.stringify(realGarrison(usaRow)), '…and differs from the raw real garrison')
const chinaArmy = g.territories['China'].army
check(JSON.stringify(chinaArmy) === JSON.stringify(realGarrison(chinaRow)), 'AI China keeps its full real garrison')
check(g.players.filter((p) => p.handicap).length === 1, 'only the human seat is handicapped')
check(Object.values(usaArmy).every((v) => Number.isInteger(v) && v >= 0) &&
  Object.values(usaArmy).reduce((a, b) => a + b, 0) >= 1,
  'handicapped garrison: integers ≥ 0 and never empty')
check(g.log.some((l) => /Balanced start/.test(l.text)), 'start log announces the balance rule')

// ----------4. createGame with an ordinary pick (contract) ----------
console.log('\n— createGame: ordinary pick stays byte-identical —')
const g2 = createGame({ country: 'Spain', difficulty: 'normal', data: SNAPSHOT })
check(g2.players[g2.humanId].handicap === undefined, 'Spain carries no handicap field')
let untouched = true
for (const name of PLAYABLE_NAMES) {
  const row = SNAPSHOT.find((d) => d.name === name)
  if (!row) continue
  if (JSON.stringify(g2.territories[name].army) !== JSON.stringify(realGarrison(row))) untouched = false
}
check(untouched, 'every territory starts at exactly its real garrison')
check(!g2.log.some((l) => /Balanced start/.test(l.text)), 'no balance line for a normal pick')
const g3 = createGame({ country: 'Fiji', difficulty: 'normal', data: SNAPSHOT })
check(g3.players[g3.humanId].handicap === undefined, 'Fiji (rank bottom) carries no handicap')

// ----------5. battle mode keeps the same rule ----------
console.log('\n— battle mode —')
const { autoBalance } = E
const sides = autoBalance(SNAPSHOT)
const g4 = createGame({ country: 'United States of America', data: SNAPSHOT, mode: 'battle', sides })
check(g4.mode === 'battle' && g4.players[g4.humanId].handicap?.tier === 'S',
  'battle mode applies the same handicap to the human pick')

// ----------6. addHuman (multiplayer join) ----------
console.log('\n— addHuman: joining as a super-power —')
const before = g2.territories['United States of America'].army
const n = addHuman(g2, 'United States of America')
check(n !== g2, 'join flips the seat')
const seat = n.players.find((p) => p.name === 'United States of America')
check(!seat.isAI && seat.handicap?.tier === 'S', 'joined super-power seat carries the handicap')
const after = n.territories['United States of America'].army
const expectedJoin = scaleArmy(before, 0.85)
check(Object.keys(expectedJoin).every((k) => after[k] === expectedJoin[k]),
  `joined garrison scaled ×0.85 (${JSON.stringify(after)})`)
check(n.log.some((l) => /Balanced start/.test(l.text) && l.player === null), 'join balance line is public')
check(addHuman(n, 'United States of America') === n, 'second join of the same country is refused')
const fr0 = g2.territories['France'].army
const n2 = addHuman(g2, 'France')
check(n2.players.find((p) => p.name === 'France').handicap === undefined &&
  JSON.stringify(n2.territories['France'].army) === JSON.stringify(fr0),
  'joining a normal country changes nothing')

// ----------7. server bundle parity ----------
console.log('\n— engine bundle exports —')
check(typeof E.handicapFor === 'function' && typeof E.scaleArmy === 'function' &&
  typeof E.strengthScore === 'function' && E.SUPERPOWER_TOP === 4,
  'engine-entry exposes the balance API (server parity)')

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
if (fail) {
  console.log('Failures:')
  for (const f of failures) console.log(`  · ${f}`)
  process.exit(1)
}
