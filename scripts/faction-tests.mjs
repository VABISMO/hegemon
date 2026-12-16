// ============================================================
// B2 factions/sects — data integrity (real footprints), rule
// helpers, createGame/addHuman assignment and the three type
// bonuses (income / upgrades / recruiting) through the exact
// engine bundle the server runs. Fast, no server needed.
//
// Run: node scripts/faction-tests.mjs
// ============================================================
import esbuild from 'esbuild'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { UNITS } from '../src/game/units.js' // pure leaf: safe to import raw
import { UPGRADES } from '../src/game/config.js'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const BUNDLE = path.join(ROOT, '.data', '.faction-tests.bundle.mjs')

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
const { FACTIONS, FACTION_TYPES, FACTION_KEYS } = await import(path.join(ROOT, 'src', 'data', 'factions.js'))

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

const playable = new Set(E.PLAYABLE_NAMES)

console.log('== B2 factions test ==')

// ----------1. data integrity (grounded, real) ----------
console.log('\n— data —')
check(FACTIONS.length >= 12, `${FACTIONS.length} factions curated`)
check(new Set(FACTION_KEYS).size === FACTION_KEYS.length, 'faction keys unique')
check(new Set(FACTIONS.map((f) => f.name)).size === FACTIONS.length, 'faction names unique')
let structural = true
for (const f of FACTIONS) {
  if (!FACTION_TYPES[f.type]) structural = false
  if (!/^#[0-9a-f]{6}$/i.test(f.color || '')) structural = false
  if (!f.blurb || f.blurb.length < 20) structural = false
  if (!Array.isArray(f.territories) || f.territories.length < 3) structural = false
}
check(structural, 'every faction: valid type, colour, blurb, footprint ≥3')
let grounded = true
const groundingMiss = []
for (const f of FACTIONS) {
  const miss = f.territories.filter((t) => !playable.has(t))
  if (miss.length) groundingMiss.push(`${f.key}: ${miss.join('/')}`)
  if (new Set(f.territories).size !== f.territories.length) groundingMiss.push(`${f.key}: dupes`)
  if (miss.length || new Set(f.territories).size !== f.territories.length) grounded = false
}
check(grounded, `every territory is a real playable country, no dupes (${groundingMiss.join(' | ') || 'all clean'})`)
for (const type of ['esoteric', 'religious', 'political']) {
  const n = FACTIONS.filter((f) => f.type === type).length
  check(n >= 2, `type "${type}" has ${n} factions (≥2)`)
}

// ----------2. rule helpers ----------
console.log('\n— helpers —')
check(E.factionFor('freemasonry')?.name === 'Freemasonry', 'factionFor resolves a key')
check(E.factionFor('illuminati') === null, 'factionFor unknown → null')
check(E.normalizeSect('sufi-tariqas') === 'sufi-tariqas', 'normalizeSect keeps real keys')
check(E.normalizeSect('illuminati') === null && E.normalizeSect('') === null && E.normalizeSect(undefined) === null,
  'normalizeSect rejects unknown / empty / absent')
check(E.operatesIn('freemasonry', 'France') === true, 'freemasonry operates in France')
check(E.operatesIn('freemasonry', 'Thailand') === false && E.operatesIn(null, 'France') === false,
  'operatesIn false for absent footprint / no sect')
check(E.bonusPct('catholic-orders', 'Spain', 'income') === 15, 'religious: +15% income where it operates')
check(E.bonusPct('catholic-orders', 'Thailand', 'income') === 0, 'religious: no income bonus outside footprint')
check(E.bonusPct('freemasonry', 'France', 'upgrade') === 10 && E.bonusPct('freemasonry', 'France', 'income') === 0,
  'esoteric: upgrades only (kind gate)')
check(E.bonusPct('baathist-nationalism', 'Syria', 'recruit') === 10, 'political: recruiting where it operates')
check(E.bonusPct(null, 'France', 'recruit') === 0, 'no sect → no bonus')

const cost = { credits: 150, steel: 40, oil: 30 }
check(E.discountedCost(cost, 0) === cost, 'discountedCost pct0 returns the SAME object (byte-identical)')
const disc = E.discountedCost(cost, 10)
check(disc.credits === 135 && disc.steel === 36 && disc.oil === 27, `×0.9 exact (${JSON.stringify(disc)})`)
const tiny = E.discountedCost({ credits: 4, oil: 1 }, 10)
check(tiny.credits === 4 && tiny.oil === 1, `tiny costs never fall below 1 and never go negative (${JSON.stringify(tiny)})`)

// ----------3. assignment ----------
console.log('\n— createGame assignment —')
const g0 = E.createGame({ country: 'France', difficulty: 'normal', data: SNAPSHOT })
check(g0.players[g0.humanId].sect === null, 'default pick: human has NO faction (byte-identical contract)')
const aiSects = g0.players.filter((p) => p.isAI)
check(aiSects.every((p) => p.sect === null || FACTION_KEYS.includes(p.sect)),
  'every AI seat carries a real faction key or none')
check(aiSects.filter((p) => p.sect !== null).length >= 100,
  `AI seats are auto-assigned by footprint (${aiSects.filter((p) => p.sect !== null).length}/${aiSects.length})`)
// the AI assignment is grounded: a faction that really operates at home
let groundedAI = true
for (const p of aiSects) {
  if (!p.sect) continue
  const f = FACTIONS.find((x) => x.key === p.sect)
  if (!f || !f.territories.includes(p.home)) groundedAI = false
}
check(groundedAI, 'AI faction always operates in its home country')
check(E.factionForTerritory('France') === E.factionForTerritory('France'), 'AI assignment is deterministic')
const g1 = E.createGame({ country: 'France', difficulty: 'normal', data: SNAPSHOT, sect: 'freemasonry' })
check(g1.players[g1.humanId].sect === 'freemasonry', 'chosen faction reaches the human seat')
check(g1.log.some((l) => /⚜ You join the Freemasonry/.test(l.text)), 'start log announces the faction')
const g2 = E.createGame({ country: 'France', difficulty: 'normal', data: SNAPSHOT, sect: 'illuminati' })
check(g2.players[g2.humanId].sect === null, 'unknown faction degrades to none (server rejects with 400)')

// ----------4. income bonus (religious, matching) ----------
console.log('\n— income bonus —')
const spainFaith = E.createGame({ country: 'Spain', data: SNAPSHOT, sect: 'catholic-orders' })
const spainNone = E.createGame({ country: 'Spain', data: SNAPSHOT })
const incA = E.computeIncome(spainFaith, spainFaith.humanId).resources
const incB = E.computeIncome(spainNone, spainNone.humanId).resources
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0)
check(incA.credits > incB.credits, `matching faith faction pays more credits (${incB.credits} → ${incA.credits})`)
check(sum(incA) > sum(incB) && sum(incA) <= sum(incB) * 1.2,
  `gain is bounded (~+15%, total ${sum(incB)} → ${sum(incA)})`)
const thaiFaith = E.createGame({ country: 'Thailand', data: SNAPSHOT, sect: 'catholic-orders' })
const thaiNone = E.createGame({ country: 'Thailand', data: SNAPSHOT })
check(JSON.stringify(E.computeIncome(thaiFaith, thaiFaith.humanId)) ===
  JSON.stringify(E.computeIncome(thaiNone, thaiNone.humanId)),
  'religious faction OUTSIDE its footprint changes nothing')
const franceEsot = E.createGame({ country: 'France', data: SNAPSHOT, sect: 'freemasonry' })
const francePlain = E.createGame({ country: 'France', data: SNAPSHOT })
check(JSON.stringify(E.computeIncome(franceEsot, franceEsot.humanId)) ===
  JSON.stringify(E.computeIncome(francePlain, francePlain.humanId)),
  'esoteric faction grants no income (kind gate)')

// ----------5. recruitment bonus (political, matching) ----------
console.log('\n— recruitment bonus —')
const rich = (game) => {
  // top up so affordability never masks the discount maths
  game.players[game.humanId].res = { ...game.players[game.humanId].res, credits: 9999, steel: 9999, oil: 9999, cereal: 9999, livestock: 9999, fisheries: 9999 }
  return game
}
const paidRecruit = (game0, unit) => {
  const game = rich(game0)
  const before = { ...game.players[game.humanId].res }
  const next = E.queueRecruitFor(game, game.players[game.humanId].home, unit, game.humanId)
  if (next === game) return null
  const after = next.players[game.humanId].res
  const diff = {}
  for (const k of Object.keys(before)) if (after[k] !== before[k]) diff[k] = Math.round((before[k] - after[k]) * 1000) / 1000
  return diff
}
const syriaPol = E.createGame({ country: 'Syria', data: SNAPSHOT, sect: 'baathist-nationalism' })
const paid = paidRecruit(syriaPol, 'inf')
const full = UNITS.inf.cost
check(paid && Object.entries(full).every(([k, v]) => paid[k] === Math.round(v * 0.9)),
  `political faction recruits inf at −10% (${JSON.stringify(paid)} vs full ${JSON.stringify(full)})`)
const syriaNone = E.createGame({ country: 'Syria', data: SNAPSHOT })
const paidFull = paidRecruit(syriaNone, 'inf')
check(paidFull && Object.keys(full).every((k) => paidFull[k] === full[k]),
  'without a faction the exact real cost is paid')
const syriaOther = E.createGame({ country: 'Syria', data: SNAPSHOT, sect: 'communist-parties' })
const paidOther = paidRecruit(syriaOther, 'inf')
check(paidOther && Object.keys(full).every((k) => paidOther[k] === full[k]),
  'political faction outside its footprint pays full price')
const spainRel = E.createGame({ country: 'Spain', data: SNAPSHOT, sect: 'catholic-orders' })
const paidRel = paidRecruit(spainRel, 'inf')
check(paidRel && Object.keys(full).every((k) => paidRel[k] === full[k]),
  'religious faction does NOT discount recruiting (kind gate)')

// ----------6. upgrade bonus (esoteric, matching) ----------
console.log('\n— upgrade bonus —')
const paidUpgrade = (game0, up) => {
  const game = rich(game0)
  const before = { ...game.players[game.humanId].res }
  const next = E.queueUpgradeFor(game, game.players[game.humanId].home, up, game.humanId)
  if (next === game) return null
  const after = next.players[game.humanId].res
  const diff = {}
  for (const k of Object.keys(before)) if (after[k] !== before[k]) diff[k] = Math.round((before[k] - after[k]) * 1000) / 1000
  return diff
}
const franceEs = E.createGame({ country: 'France', data: SNAPSHOT, sect: 'freemasonry' })
const upPaid = paidUpgrade(franceEs, 'fort')
const upFull = UPGRADES.fort.cost
check(upPaid && Object.entries(upFull).every(([k, v]) => upPaid[k] === Math.round(v * 0.9)),
  `esoteric faction builds fort at −10% (${JSON.stringify(upPaid)} vs full ${JSON.stringify(upFull)})`)
const franceNone = E.createGame({ country: 'France', data: SNAPSHOT })
const upNone = paidUpgrade(franceNone, 'fort')
check(upNone && Object.keys(upFull).every((k) => upNone[k] === upFull[k]),
  'without a faction the exact real upgrade cost is paid')
const upFaith = paidUpgrade(spainFaith, 'fort')
check(upFaith && Object.keys(upFull).every((k) => upFaith[k] === upFull[k]),
  'religious faction does NOT discount upgrades (kind gate)')

// ----------7. addHuman (MP join) + saves ----------
console.log('\n— addHuman & saves —')
const joined = E.addHuman(syriaNone, 'United States of America', 'orthodox-brotherhoods')
const seat = joined.players.find((p) => p.name === 'United States of America')
check(!seat.isAI && seat.sect === 'orthodox-brotherhoods', 'joiner seat carries the chosen faction')
check(joined.log.some((l) => /⚜ United States of America joins as the Orthodox brotherhoods/.test(l.text)),
  'join log announces the faction (public)')
const joinedNone = E.addHuman(syriaNone, 'United States of America')
check(joinedNone.players.find((p) => p.name === 'United States of America').sect === null,
  'joining without a faction clears the seat (default none)')
const joinedBogus = E.addHuman(syriaNone, 'United States of America', 'illuminati')
check(joinedBogus.players.find((p) => p.name === 'United States of America').sect === null,
  'unknown faction on join degrades to none')
const legacy = E.migrateSave(
  { territories: { France: { name: 'France', army: { inf: 1 } } }, players: [{ home: 'France' }] },
  SNAPSHOT
)
check(legacy.players[0].sect === null && legacy.players[0].side === null,
  'old saves gain sect: null (played without factions)')
const carried = E.migrateSave(
  { territories: { France: { name: 'France', army: { inf: 1 } } }, players: [{ home: 'France', sect: 'freemasonry' }] },
  SNAPSHOT
)
check(carried.players[0].sect === 'freemasonry', 'existing factions survive save migration')

// ----------8. bundle parity ----------
console.log('\n— engine bundle exports —')
check(typeof E.SECT_BONUS === 'object' && typeof E.factionForTerritory === 'function' &&
  typeof E.normalizeSect === 'function' && typeof E.discountedCost === 'function' &&
  Array.isArray(E.FACTIONS) && E.FACTIONS.length === FACTIONS.length,
  'engine-entry exposes the faction API (server parity)')

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
if (fail) {
  console.log('Failures:')
  for (const f of failures) console.log(`  · ${f}`)
  process.exit(1)
}
