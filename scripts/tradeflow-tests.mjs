// ============================================================
// B3 trade-relations model — the backlog schema
// ({seller, buyer, goods, value_usd, year, source}), partner
// valuations against World Bank totals, SIPRI arms slices and
// the tradeBetween helper B4's alliance paths will consume.
// Fast, pure — no server needed.
//
// Run: node scripts/tradeflow-tests.mjs
// ============================================================
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const { SNAPSHOT } = await import(path.join(ROOT, 'src', 'data', 'index.js'))
const {
  flowsFor, exportPartners, importPartners, tradeBetween, fmtUsd, flowTotals,
  buildTradeFlows, FLOW_YEAR, FLOW_SOURCES,
} = await import(path.join(ROOT, 'src', 'game', 'tradeflows.js'))
import fs from 'node:fs'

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

const byName = Object.fromEntries(SNAPSHOT.map((r) => [r.name, r]))
const us = byName['United States of America']
const russia = byName['Russia']
const india = byName['India']
const bahamas = byName['Bahamas']

console.log('== B3 trade-flows test ==')

// ----------1. schema (the backlog contract) ----------
console.log('\n— schema —')
const flows = flowsFor(us)
check(flows.length >= 6, `${flows.length} flows for the USA`)
const SCHEMA = ['seller', 'buyer', 'goods', 'value_usd', 'year', 'source']
check(flows.every((f) => SCHEMA.every((k) => k in f)) &&
  flows.every((f) => typeof f.seller === 'string' && typeof f.buyer === 'string' &&
    typeof f.goods === 'string' && Number.isFinite(f.value_usd) && f.value_usd >= 0),
  'every row: {seller, buyer, goods, value_usd} with correct types')
check(flows.every((f) => f.year === FLOW_YEAR), `every row dated ${FLOW_YEAR}`)
check(flows.every((f) => typeof f.source === 'string' && f.source.length > 10),
  'every row carries its source label')
check(flows.some((f) => f.source === FLOW_SOURCES.goodsEst) && flows.some((f) => f.source === FLOW_SOURCES.armsEst),
  'offline snapshot labels its estimates (no WB totals bundled)')

// ----------1b. totals: live WB preferred, offline estimate fallback ----------
console.log('\n— direction totals —')
const ft = flowTotals(us)
check(ft.estimated && ft.exportsB === (us.gdp * us.trade.pct) / 200 && ft.importsB === ft.exportsB,
  `offline estimate = GDP × openness ÷ 2 (${ft.exportsB} $B)`)
const ftLive = flowTotals({ ...us, exports: 3000, imports: 2500 })
check(!ftLive.estimated && ftLive.exportsB === 3000 && ftLive.importsB === 2500,
  'live World Bank totals preferred when present')
check(flowTotals(null).exportsB === 0 && !flowTotals({}).estimated && flowTotals({ name: 'X', gdp: 10 }).exportsB === 0,
  'junk rows → zero totals, no estimate without openness')
const liveFlows = flowsFor({ ...us, exports: 3000, imports: 2500 })
check(liveFlows.some((f) => f.source === FLOW_SOURCES.goods) &&
  liveFlows.every((f) => f.source === FLOW_SOURCES.goods || f.source === FLOW_SOURCES.arms),
  'live rows carry the World Bank label')

// ----------2. valuations ----------
console.log('\n— valuations —')
const isGoods = (f) => f.source === FLOW_SOURCES.goods || f.source === FLOW_SOURCES.goodsEst
const expRows = flows.filter((f) => f.seller === 'United States of America' && isGoods(f))
check(expRows.length === us.trade.exp.length, `one export flow per partner (${expRows.length}/${us.trade.exp.length})`)
check(expRows.every((f) => us.trade.exp.some((p) => p.name === f.buyer)), 'export buyers = trade partners')
const p0 = us.trade.exp[0]
const f0 = expRows.find((f) => f.buyer === p0.name)
check(f0 && f0.value_usd === Math.round(flowTotals(us).exportsB * 1e9 * p0.share / 100),
  `value = share × direction total (${f0?.value_usd} USD)`)
const impRows = flows.filter((f) => f.buyer === 'United States of America' && isGoods(f))
check(impRows.length === us.trade.imp.length && impRows.every((f) => us.trade.imp.some((p) => p.name === f.seller)),
  'import rows: partner sells, country buys')

// SIPRI arms slices (Russia exports, India imports)
const ruCust = flowsFor(russia).find((f) => f.goods === 'Major conventional arms' && f.seller === 'Russia')
const ruShare = russia.arms.customers.find((c) => c.name === ruCust?.buyer)?.share || 0
check(!!ruCust && ruCust.source === FLOW_SOURCES.armsEst, 'Russia → customer arms flow exists (SIPRI)')
check(ruCust && ruCust.value_usd === Math.round(flowTotals(russia).exportsB * 1e9 * (russia.arms.pct / 100) * (ruShare / 100)) &&
  ruCust.value_usd > 0,
  `Russia arms slice valued from exports total (${ruCust?.value_usd} USD)`)
const inSup = flowsFor(india).find((f) => f.goods === 'Major conventional arms' && f.buyer === 'India' && f.seller === 'Russia')
const inShare = india.arms.suppliers.find((c) => c.name === 'Russia')?.share || 0
check(inSup && inSup.value_usd === Math.round(flowTotals(india).importsB * 1e9 * (india.arms.pct / 100) * (inShare / 100)) &&
  inSup.value_usd > 0,
  `Russia → India arms flow valued (${inSup?.value_usd} USD)`)

// ----------3. partner helpers ----------
console.log('\n— partner lists —')
const exps = exportPartners(us)
check(exps.length === us.trade.exp.length, 'one row per export partner')
check(exps.every((p, i) => i === 0 || exps[i - 1].valueUsd >= p.valueUsd), 'sorted by value desc')
check(exps.every((p) => p.share > 0 && p.share <= 100) && exps.reduce((s, p) => s + p.share, 0) <= 100,
  `shares are sane (sum ${exps.reduce((s, p) => s + p.share, 0)}%)`)
check(exps.every((p) => p.valueUsd === Math.round(flowTotals(us).exportsB * 1e9 * p.share / 100)),
  'partner values match the flow rows')
const imps = importPartners(us)
check(imps.length === us.trade.imp.length && imps.every((p, i) => i === 0 || imps[i - 1].valueUsd >= p.valueUsd),
  'import list complete and sorted')
check(bahamas.trade.exp.every((p) => typeof p.name === 'string'),
  'partners may be non-playable (Puerto Rico) but stay strings')
check(exportPartners(null).length === 0 && importPartners({}).length === 0 &&
  flowsFor({}).length === 0 && flowsFor(null).length === 0,
  'defensive empties for missing data')

// ----------4. tradeBetween (B4 alliance pre-work) ----------
console.log('\n— tradeBetween —')
const a = { name: 'A', exports: 100, imports: 50, trade: { exp: [{ name: 'B', share: 10 }, { name: 'C', share: 5 }], imp: [{ name: 'C', share: 8 }] } }
// b both sells to A (B→A) and buys from A (A→B duplicate of a's export → dedupe path)
const b = { name: 'B', exports: 40, imports: 60, trade: { exp: [{ name: 'A', share: 20 }, { name: 'C', share: 20 }], imp: [{ name: 'A', share: 30 }] } }
const between = tradeBetween(a, b)
check(between.direct.length === 2, `direct flows found in both directions, deduped (${between.direct.length})`)
check(between.direct.some((f) => f.seller === 'A' && f.buyer === 'B') &&
  between.direct.some((f) => f.seller === 'B' && f.buyer === 'A'),
  'direct: A→B and B→A')
check(between.shared.length === 1 && between.shared[0] === 'C', 'shared trade partner C identified')
const noLink = tradeBetween(a, { name: 'Z', exports: 1, imports: 1, trade: { exp: [{ name: 'Y', share: 99 }], imp: [] } })
check(noLink.direct.length === 0 && noLink.shared.length === 0, 'no link → empty gates')

// ----------4b. DB seed shape + store roundtrip (B5) ----------
console.log('\n— buildTradeFlows & weekly seed —')
const all = buildTradeFlows(SNAPSHOT)
check(all.length >= SNAPSHOT.length * 2, `dataset seeds ${all.length} flow rows`)
check(all.every((f) => typeof f.seller === 'string' && typeof f.buyer === 'string' &&
  typeof f.goods === 'string' && Number.isFinite(f.value_usd) && f.value_usd >= 0 && f.year === FLOW_YEAR &&
  typeof f.source === 'string'),
  'every seed row is schema-clean')
check(buildTradeFlows(null).length === 0 && buildTradeFlows([]).length === 0, 'buildTradeFlows defensive empties')
{
  // isolated JSON store (DATA_DIR decides the location at module load)
  const dir = path.join(ROOT, '.data', `.flows-test-${Date.now()}`)
  process.env.DATA_DIR = dir
  process.env.DATA_STORE = 'file'
  const store = await import(path.join(ROOT, 'server', 'store.js'))
  const mode = await store.initStore()
  check(mode === 'file', `isolated JSON store for the seed test (${mode})`)
  await store.replaceAllOf('trade_flows', all.slice(0, 5))
  const back = await store.allOf('trade_flows')
  check(back.length === 5 && back[0].seller === all[0].seller, 'trade_flows round-trips through the store facade')
  // the real weekly sync seeds the collection (WB live or offline fallback)
  const { runSync } = await import(path.join(ROOT, 'server', 'sync.js'))
  await runSync({ verbose: false })
  const seeded = await store.allOf('trade_flows')
  const meta = await store.getMeta()
  check(seeded.length === all.length, `runSync seeds trade_flows (${seeded.length}/${all.length})`)
  check(meta.tradeFlows === all.length, 'meta records the seeded row count')
  await store.closeStore()
  fs.rmSync(dir, { recursive: true, force: true })
  delete process.env.DATA_DIR
  delete process.env.DATA_STORE
}

// ----------5. fmtUsd ----------
console.log('\n— fmtUsd —')
check(fmtUsd(2.5e9) === '$2.5B', `fmtUsd(2.5B) = ${fmtUsd(2.5e9)}`)
check(fmtUsd(150e9) === '$150B', `fmtUsd(150B) = ${fmtUsd(150e9)}`)
check(fmtUsd(340e6) === '$340M', `fmtUsd(340M) = ${fmtUsd(340e6)}`)
check(fmtUsd(12.4e3) === '$12k' && fmtUsd(999) === '$999' && fmtUsd(0) === '$0', 'k / plain / zero')
check(fmtUsd(NaN) === '—' && fmtUsd(-1) === '—', 'junk → em dash')

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
if (fail) {
  console.log('Failures:')
  for (const f of failures) console.log(`  · ${f}`)
  process.exit(1)
}
