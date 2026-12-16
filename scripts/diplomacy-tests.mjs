// ============================================================
// B4 interactive alliances — paths (trade/sect), proposal rules,
// AI parity, non-aggression gates (ground + missiles + AI), the
// monthly exchange, breaking with reparations, shared battle
// reports, the action whitelist and save migration. Runs through
// the exact engine bundle the server ships.
//
// Run: node scripts/diplomacy-tests.mjs
// ============================================================
import esbuild from 'esbuild'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const BUNDLE = path.join(ROOT, '.data', '.diplomacy-tests.bundle.mjs')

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
const { pushReport, areAllied } = E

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

const mk = (opts = {}) => E.createGame({ country: 'France', difficulty: 'normal', data: SNAPSHOT, ...opts })
const byHome = (g, home) => g.players.find((p) => p.home === home)
const pid = (g, home) => byHome(g, home)?.id
const livePacts = (g, id) =>
  g.diplomacy.alliances.filter((al) => al.status === 'active' && g.clock.day < al.untilDay && (al.a === id || al.b === id))

console.log('== B4 diplomacy test ==')

// ----------1. paths ----------
console.log('\n— paths —')
{
  const g = mk({ sect: 'freemasonry' })
  const fr = pid(g, 'France')
  const de = pid(g, 'Germany')
  // same sect beats trade (Germany + France share trade AND sect here)
  g.players[de].sect = 'freemasonry'
  const p1 = E.alliancePathFor(g, fr, de)
  check(p1.ok && p1.path === 'sect', `same sect → sect path (${p1.path})`)

  const g2 = mk() // human: no sect
  const fr2 = pid(g2, 'France')
  const de2 = pid(g2, 'Germany')
  g2.players[fr2].sect = null
  g2.players[de2].sect = null
  const p2 = E.alliancePathFor(g2, fr2, de2)
  check(p2.ok && p2.path === 'trade' && /Direct trade/.test(p2.reason), `France↔Germany direct trade → trade path (${p2.reason})`)

  // shared partner only: two countries whose partner lists overlap exclusively
  const g3 = mk()
  g3.territories['Fiji'].data.trade = { exp: [{ name: 'Xanadu', share: 10 }], imp: [], pct: 50 }
  g3.territories['Tanzania'].data.trade = { exp: [{ name: 'Xanadu', share: 7 }], imp: [], pct: 40 }
  g3.players[pid(g3, 'Fiji')].sect = null
  g3.players[pid(g3, 'Tanzania')].sect = null
  const p3 = E.alliancePathFor(g3, pid(g3, 'Fiji'), pid(g3, 'Tanzania'))
  check(p3.ok && p3.path === 'trade' && /Shared trade partner/.test(p3.reason), `shared partner → trade path (${p3.reason})`)

  // different sects + no trade → blocked with the cross-sect reason
  g3.territories['Fiji'].data.trade = { exp: [{ name: 'Nowhere-1', share: 10 }], imp: [], pct: 50 }
  g3.territories['Tanzania'].data.trade = { exp: [{ name: 'Nowhere-2', share: 7 }], imp: [], pct: 40 }
  g3.players[pid(g3, 'Fiji')].sect = 'catholic-orders'
  g3.players[pid(g3, 'Tanzania')].sect = 'freemasonry'
  const p4 = E.alliancePathFor(g3, pid(g3, 'Fiji'), pid(g3, 'Tanzania'))
  check(!p4.ok && /Different sects and no trade route/.test(p4.reason), `cross-sect without trade blocked (${p4.reason})`)

  // no sects at all + no trade
  g3.players[pid(g3, 'Fiji')].sect = null
  g3.players[pid(g3, 'Tanzania')].sect = null
  const p5 = E.alliancePathFor(g3, pid(g3, 'Fiji'), pid(g3, 'Tanzania'))
  check(!p5.ok && /No trade route and no shared sect/.test(p5.reason), `no path at all (${p5.reason})`)

  // battle mode: no pacts, self-pair invalid
  const gb = mk({ mode: 'battle', sides: E.autoBalance(SNAPSHOT) })
  const pb = E.alliancePathFor(gb, pid(gb, 'France'), pid(gb, 'Germany'))
  check(!pb.ok && /Battle mode/.test(pb.reason), `battle mode refuses pacts (${pb.reason})`)
  check(!E.alliancePathFor(g, fr, fr).ok, 'self → no path')
}

// ----------2. terms ----------
console.log('\n— terms —')
check(E.normalizeTerms({ res: 'credits', perTurn: 15, days: 180 })?.perTurn === 15, 'valid terms normalise')
check(E.normalizeTerms({ res: 'uranium', perTurn: 5, days: 30 }) === null, 'unknown resource rejected')
check(E.normalizeTerms({ res: 'credits', perTurn: 5, days: 31 }) === null, 'duration must be a choice (30/90/180/360)')
check(E.normalizeTerms({ res: 'credits', perTurn: -2, days: 30 }) === null && E.normalizeTerms({ res: 'credits', perTurn: NaN, days: 30 }) === null,
  'negative / NaN offers rejected')
check(E.minOfferFor('sect') === 0 && E.minOfferFor('trade') === 1, 'minimum offer: sect free, trade needs ≥1')

// ----------3. propose → AI decides by the same rules ----------
console.log('\n— propose & verdicts —')
{
  // same sect, free offer → accepted instantly
  const g = mk({ sect: 'freemasonry' })
  const fr = pid(g, 'France')
  const de = pid(g, 'Germany')
  g.players[de].sect = 'freemasonry'
  const after = E.proposeAllianceFor(g, de, { res: 'credits', perTurn: 0, days: 90 }, fr)
  check(after !== g && after.diplomacy.alliances.length === 1, 'same-sect free proposal → alliance')
  const al = after.diplomacy.alliances[0]
  check(al.path === 'sect' && al.perTurn === 0 && al.status === 'active' && al.untilDay === 90,
    `alliance record: sect, free,90 days (${al.untilDay})`)
  check(after.log.some((l) => l.kind === 'diplomacy' && /allied via the sect path/.test(l.text)), 'log announces the pact')
  check(E.proposeAllianceFor(after, de, { res: 'credits', perTurn: 10, days: 30 }, fr) === after,
    'already allied → state unchanged (idempotent)')
}
{
  // trade path with a zero offer → rejected WITH reason, no pact
  const g = mk()
  const fr = pid(g, 'France')
  const de = pid(g, 'Germany')
  g.players[fr].sect = null
  const r = E.proposeAllianceFor(g, de, { res: 'credits', perTurn: 0, days: 90 }, fr)
  check(r !== g && r.diplomacy.alliances.length === 0, 'trade path + zero offer → no pact')
  check(r.diplomacy.log.some((l) => l.kind === 'rejected' && /needs a real offer/.test(l.text)),
    'rejection reason logged: trade needs a real offer')
  check(r.log.some((l) => l.kind === 'diplomacy' && /rejected your proposal/.test(l.text)), 'rejection reaches the game log')
}
{
  // no path → rejected with the path reason
  const g = mk()
  g.territories['France'].data.trade = { exp: [{ name: 'No-where', share: 10 }], imp: [], pct: 40 }
  g.territories['Germany'].data.trade = { exp: [{ name: 'Other-land', share: 9 }], imp: [], pct: 40 }
  const fr = pid(g, 'France')
  const de = pid(g, 'Germany')
  const r = E.proposeAllianceFor(g, de, { res: 'credits', perTurn: 5, days: 90 }, fr)
  check(r !== g && r.diplomacy.alliances.length === 0, 'no path → no pact')
  check(r.diplomacy.log.some((l) => /No trade route and no shared sect/.test(l.text)), 'path reason logged')
}
{
  // human target → pending proposal, answered by respondProposalFor
  const g = mk({ sect: 'orthodox-brotherhoods' })
  const fr = pid(g, 'France')
  const de = pid(g, 'Germany')
  g.players[de].sect = 'orthodox-brotherhoods'
  g.players[de].isAI = false // second human seat
  const r = E.proposeAllianceFor(g, de, { res: 'credits', perTurn: 0, days: 180 }, fr)
  check(r.diplomacy.proposals.filter((p) => p.status === 'pending').length === 1 && r.diplomacy.alliances.length === 0,
    'human target → pending proposal, no pact yet')
  const pid1 = r.diplomacy.proposals[0].id
  check(E.respondProposalFor(r, pid1, true, fr) === r, 'only the target may answer')
  const accepted = E.respondProposalFor(r, pid1, true, de)
  check(accepted !== r && accepted.diplomacy.alliances.length === 1 && accepted.diplomacy.proposals.length === 0,
    'target accepts → pact formed, proposal consumed')
  // fresh proposal → reject path
  const g2 = mk({ sect: 'orthodox-brotherhoods' })
  g2.players[pid(g2, 'Germany')].sect = 'orthodox-brotherhoods'
  g2.players[pid(g2, 'Germany')].isAI = false
  const sent = E.proposeAllianceFor(g2, pid(g2, 'Germany'), { res: 'credits', perTurn: 0, days: 180 }, pid(g2, 'France'))
  const id2 = sent.diplomacy.proposals[0].id
  const declined = E.respondProposalFor(sent, id2, false, pid(g2, 'Germany'))
  check(declined.diplomacy.alliances.length === 0 && declined.diplomacy.proposals.length === 0 &&
    declined.diplomacy.log.some((l) => l.kind === 'rejected'),
    'decline → no pact, proposal consumed, logged')
}
{
  // AI capacity: target at3 pacts refuses
  const g = mk({ sect: 'freemasonry' })
  const fr = pid(g, 'France')
  const de = pid(g, 'Germany')
  g.players[de].sect = 'freemasonry'
  for (let i = 0; i < 3; i++) {
    g.diplomacy.alliances.push({ id: 900 + i, a: de, b: pid(g, 'Spain'), path: 'sect', res: 'credits', perTurn: 0, days: 360, since: 0, untilDay: 9999, status: 'active' })
  }
  const r = E.proposeAllianceFor(g, de, { res: 'credits', perTurn: 0, days: 30 }, fr)
  check(r !== g && r.diplomacy.alliances.filter((a) => a.status === 'active' && a.id < 900).length === 0 &&
    r.diplomacy.log.some((l) => /at capacity/.test(l.text)),
    'AI at capacity rejects (same rule everywhere)')
}
{
  // can't offer what you don't have → silent refusal (state unchanged)
  const g = mk()
  g.players[pid(g, 'France')].res.credits = 0
  const r = E.proposeAllianceFor(g, pid(g, 'Germany'), { res: 'credits', perTurn: 10, days: 90 }, pid(g, 'France'))
  check(r === g, 'unaffordable offer → silent refusal (unchanged)')
}

// ----------4. non-aggression gates ----------
console.log('\n— non-aggression gates —')
const pack = mk()
const me = pack.humanId
const deId = pid(pack, 'Germany')
pack.diplomacy.alliances.push({ id: 77, a: me, b: deId, path: 'trade', res: 'credits', perTurn: 0, days: 360, since: 0, untilDay: 9999, status: 'active' })
{
  const before = pack
  const atk = E.startAttackFor(before, 'France', 'Germany', { inf: 2, art: 0, tank: 0, air: 0, naval: 0 }, me)
  check(atk === before, 'ground attack on an ally is refused')
  const msl = E.queueMissileFor(before, 'France', 'Germany', 'srbm', me)
  check(msl === before, 'missile strike on an ally is refused')
  pack.territories['France'].arsenal = { srbm: 50, mrbm: 0, icbm: 0, cruise: 10 }
  check(E.strikeOptions(pack, me, 'Germany').length === 0, 'strike options are empty against an ally')
  check(E.strikeOptions(pack, me, 'Spain').length > 0, '…and non-empty against a stranger (arsenal stocked)')
  check(areAllied(pack, me, deId) && areAllied(pack, deId, me) && !areAllied(pack, me, me), 'areAllied symmetrical, never self')
}
{
  // breaking reopens the door
  const broken = E.breakAllianceFor(pack, 77, me)
  check(broken.diplomacy.alliances[0].status === 'broken' && !areAllied(broken, me, deId), 'break → pact dead at once')
  check(broken.players[me].res.credits === pack.players[me].res.credits - E.BREAK_FEE &&
    broken.players[deId].res.credits === pack.players[deId].res.credits + E.BREAK_FEE,
    `reparations paid to the former ally (−${E.BREAK_FEE} / +${E.BREAK_FEE})`)
  const atk2 = E.startAttackFor(broken, 'France', 'Germany', { inf: 2, art: 0, tank: 0, air: 0, naval: 0 }, me)
  check(atk2 !== broken, 'after breaking: attacks allowed again')
  check(E.breakAllianceFor(broken, 77, me) === broken, 'double-break → unchanged')
  const gP = mk()
  gP.diplomacy.alliances.push({ id: 78, a: me, b: pid(gP, 'Germany'), path: 'trade', res: 'credits', perTurn: 0, days: 360, since: 0, untilDay: 9999, status: 'active' })
  check(E.breakAllianceFor(gP, 78, pid(gP, 'Spain')) === gP, 'a stranger cannot break your pact')
  // broke with almost nothing → pays what they hold
  const poor = mk()
  poor.diplomacy.alliances.push({ id: 79, a: me, b: pid(poor, 'Germany'), path: 'trade', res: 'credits', perTurn: 0, days: 360, since: 0, untilDay: 9999, status: 'active' })
  poor.players[me].res.credits = 20
  const deBefore = poor.players[pid(poor, 'Germany')].res.credits
  const brokePoor = E.breakAllianceFor(poor, 79, me)
  check(brokePoor.players[me].res.credits === 0 && brokePoor.players[pid(poor, 'Germany')].res.credits === deBefore + 20,
    'reparations capped by what the breaker holds (20 → all of it)')
}

// ----------5. the AI obeys the same rule (paired control) ----------
console.log('\n— AI obeys —')
// Serbia (hard AI, huge border army), every neighbour a sitting duck.
// Day starts at20 (the AI diplomacy window opens at30) and the allied
// leg pacts EVERY neighbour, so the attack decision under test can
// only hinge on areAllied — target choice is the AI's (weakest first).
const makeScenario = (pactAll) => {
  const g = mk({ difficulty: 'hard' })
  g.clock.day = 20
  const ser = pid(g, 'Serbia')
  g.territories['Serbia'].army = { inf: 40, art: 10, tank: 10, air: 5, naval: 0 }
  const adj = E.neighborsOf('Serbia') || []
  for (const t of Object.values(g.territories)) {
    if (t.name === 'Serbia') continue
    if (adj.includes(t.name)) t.army = { inf: 1, art: 0, tank: 0, air: 0, naval: 0 }
  }
  if (pactAll) {
    adj.forEach((nm, i) => {
      const other = pid(g, nm)
      if (other == null) return
      g.diplomacy.alliances.push({ id: 500 + i, a: ser, b: other, path: 'sect', res: 'credits', perTurn: 0, days: 360, since: 0, untilDay: 9999, status: 'active' })
    })
  }
  return { g, ser }
}
{
  const ctrl = makeScenario(false)
  let s = ctrl.g
  for (let i = 0; i < 6; i++) {
    s = E.aiCycle(s, ctrl.ser)
    s.clock.day += 4
  }
  const battles = Object.values(s.battles).filter((b) => b.attacker === ctrl.ser)
  check(battles.length >= 1, `CONTROL: unhindered Serbia launches an invasion (${battles.map((b) => b.to).join(', ') || 'none'})`)

  const al = makeScenario(true)
  let s2 = al.g
  for (let i = 0; i < 6; i++) {
    s2 = E.aiCycle(s2, al.ser)
    s2.clock.day += 4
  }
  const battles2 = Object.values(s2.battles).filter((b) => b.attacker === al.ser)
  check(battles2.length === 0, 'ALLIED: pacts stop every Serbian war')
}

// ----------6. monthly exchange ----------
console.log('\n— exchange —')
{
  const g = mk()
  const fr = g.humanId
  const de = pid(g, 'Germany')
  g.diplomacy.alliances.push({ id: 600, a: fr, b: de, path: 'trade', res: 'credits', perTurn: 10, days: 360, since: 0, untilDay: 360, paidThrough: 0, status: 'active' })
  const before = { payer: g.players[fr].res.credits, payee: g.players[de].res.credits }
  g.clock.day = 30
  E.applyDiplomacyMonth(g, 0)
  check(g.players[fr].res.credits === before.payer - 10 && g.players[de].res.credits === before.payee + 10,
    'month boundary pays exactly one installment (−10 / +10)')
  check(g.diplomacy.alliances[0].paidThrough === 1, 'paidThrough advances')
  const snap = JSON.stringify(g.players[fr].res)
  E.applyDiplomacyMonth(g, 30) // same month → early return
  check(JSON.stringify(g.players[fr].res) === snap, 'same month → no double payment')
  g.clock.day = 95
  E.applyDiplomacyMonth(g, 0) // three boundaries crossed, one already paid
  check(g.players[fr].res.credits === before.payer - 10 - 20, 'multi-month jump pays every due installment')
}
{
  const g = mk()
  const fr = g.humanId
  const de = pid(g, 'Germany')
  g.diplomacy.alliances.push({ id: 601, a: fr, b: de, path: 'trade', res: 'credits', perTurn: 999, days: 360, since: 0, untilDay: 360, paidThrough: 0, status: 'active' })
  const before = g.players[fr].res.credits
  g.clock.day = 30
  E.applyDiplomacyMonth(g, 0)
  check(g.players[fr].res.credits === 0 && g.players[de].res.credits > 0 &&
    g.diplomacy.log.some((l) => l.kind === 'transfer' && /could not cover/.test(l.text)),
    'broke payer transfers everything it holds + notes the shortfall')
}
{
  const g = mk()
  const fr = g.humanId
  const de = pid(g, 'Germany')
  g.diplomacy.alliances.push({ id: 602, a: fr, b: de, path: 'sect', res: 'oil', perTurn: 5, days: 28, since: 0, untilDay: 29, paidThrough: 0, status: 'active' })
  g.clock.day = 30
  E.applyDiplomacyMonth(g, 0)
  check(g.diplomacy.alliances[0].status === 'expired' && g.diplomacy.log.some((l) => /ran its course/.test(l.text)),
    'expiry swept on the boundary with a log line')
  check(!areAllied(g, fr, de), 'expired pact no longer protects')
}

// ----------7. shared battle reports (vision) ----------
console.log('\n— shared reports —')
{
  const g = mk()
  const human = g.humanId
  const ai1 = g.players.find((p) => p.isAI && p.id !== human).id
  const ai2 = g.players.find((p) => p.isAI && p.id !== ai1).id
  // plain AI-vs-AI → nobody sees it (v1 contract)
  const s0 = { ...g, reportQueue: [] }
  pushReport(s0, { attacker: ai1, defender: ai2 })
  check(s0.reportQueue.length === 0 && s0.clock.speed === g.clock.speed, 'AI-vs-AI without a human ally stays invisible')
  // same battle, but defender is MY ally → reaches my queue (no forced pause)
  const s1 = { ...g, reportQueue: [] }
  s1.diplomacy = { ...g.diplomacy, alliances: [{ id: 700, a: human, b: ai2, path: 'sect', res: 'credits', perTurn: 0, days: 360, since: 0, untilDay: 9999, status: 'active' }] }
  pushReport(s1, { attacker: ai1, defender: ai2 })
  check(s1.reportQueue.length === 1 && s1.reportQueue[0].viewers?.includes(human),
    'my ally’s battle reaches my report queue (shared vision)')
  check(s1.clock.speed === g.clock.speed && s1.clock.holds.length === g.clock.holds.length,
    '…but never pauses me for someone else’s war')
  // a battle I fight still pauses me (contract preserved)
  const s2 = { ...g, reportQueue: [] }
  pushReport(s2, { attacker: human, defender: ai1 })
  check(s2.reportQueue.length === 1 && s2.clock.holds.some((h) => h.by === human && h.reason === 'report'),
    'my own battle still queues AND pauses me')
  // hold release follows OWN participation: queue my report FIRST, an
  // allied one behind it — one advance pops mine, releases my hold and
  // leaves the allied report readable
  const s3 = { ...g, reportQueue: [{ attacker: human, defender: ai1 }, { attacker: ai1, defender: ai2 }] }
  s3.diplomacy = s1.diplomacy
  s3.clock.holds = [{ by: human, reason: 'report' }]
  const adv = E.advanceReportFor(s3, false, human)
  check(adv.reportQueue.length === 1 && adv.clock.holds.length === 0,
    'advancing my report releases MY hold while the allied report stays readable')
  const adv2 = E.advanceReportFor(adv, false, human)
  check(adv2.reportQueue.length === 0, 'advancing again clears the allied report too')
}

// ----------8. action whitelist & migration ----------
console.log('\n— actions & saves —')
check(['propose', 'respond', 'breakAlliance'].every((t) => E.ACTION_TYPES.includes(t)),
  'propose/respond/breakAlliance whitelisted')
{
  const g = mk({ sect: 'freemasonry' })
  g.players[pid(g, 'Germany')].sect = 'freemasonry'
  const r = E.applyAction(g, g.humanId, { type: 'propose', target: pid(g, 'Germany'), terms: { res: 'credits', perTurn: 0, days: 90 } })
  check(!r.error && r.state.diplomacy.alliances.length === 1, 'applyAction(propose) end-to-end forms the pact')
  const bad = E.applyAction(g, g.humanId, { type: 'propose', target: pid(g, 'Germany') })
  check(bad.error === 'bad-args', 'propose without terms → bad-args')
  const unk = E.applyAction(g, g.humanId, { type: 'bribe', target: 1 })
  check(unk.error === 'unknown', 'unknown action still rejected')
}
{
  const old = E.migrateSave({ territories: { France: { name: 'France', army: { inf: 1 } } }, players: [{ home: 'France' }] }, SNAPSHOT)
  check(old.diplomacy && Array.isArray(old.diplomacy.alliances) && old.diplomacy.alliances.length === 0,
    'old saves gain an empty diplomacy container')
  const carried = E.migrateSave({ diplomacy: { alliances: [{ id: 1, status: 'active' }], proposals: [], log: [], seq: 2 }, territories: { France: { name: 'France', army: { inf: 1 } } }, players: [] }, SNAPSHOT)
  check(carried.diplomacy.alliances.length === 1, 'existing diplomacy survives migration')
}

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
if (fail) {
  console.log('Failures:')
  for (const f of failures) console.log(`  · ${f}`)
  process.exit(1)
}
