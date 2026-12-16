// ============================================================
// Trade-relations model (B3) — "who sells what to whom".
//
// Rows follow the backlog schema exactly:
//   { seller, buyer, goods, value_usd, year, source }
//
// Sources are the curated snapshots the dataset already ships:
//   goods  → UN Comtrade / IMF DOTS top-partners shares (trade.js)
//            valued against World Bank export/import totals
//   arms   → SIPRI-style supplier/customer shares (arms.js) valued
//            as `arms pct %` of the country's relevant total,
//            split by the partner share (documented approximation)
//
// Pure leaf module — no engine imports. The INTEL dossier renders
// the partner lists through the same helpers, and B4's trade path
// for alliances reads these flows.
// ============================================================

/** Vintage of the curated partner snapshots (dataset header years). */
export const FLOW_YEAR = 2023

/** Human-readable source labels (also shown in the dossier). */
export const FLOW_SOURCES = {
  goods: 'UN Comtrade / IMF DOTS — top-partners snapshot · values = share × World Bank totals',
  goodsEst:
    'UN Comtrade / IMF DOTS — top-partners snapshot · values = share × (GDP × trade openness ÷ 2, offline estimate)',
  arms: 'SIPRI — major conventional arms (2020–24 averages), valued as share of total trade',
  armsEst:
    'SIPRI — major conventional arms (2020–24 averages), valued as share of estimated total trade',
}

/**
 * Direction totals for valuing partners: live World Bank exports /
 * imports when the store has them (weekly sync), otherwise the
 * standard estimate from GDP × trade openness (÷ 2 per direction —
 * the bundled offline snapshot carries no WB trade totals).
 * @param {object} row country data row
 * @returns {{exportsB: number, importsB: number, estimated: boolean}} $B per direction
 */
export function flowTotals(row) {
  const gdp = Number(row?.gdp) || 0
  const pct = Number(row?.trade?.pct) || 0
  const est = gdp > 0 && pct > 0 ? (gdp * pct) / 200 : 0
  const ex = Number(row?.exports) || 0
  const im = Number(row?.imports) || 0
  return {
    exportsB: ex > 0 ? ex : est,
    importsB: im > 0 ? im : est,
    estimated: !(ex > 0 && im > 0) && est > 0,
  }
}

const GOODS_LABEL = 'Merchandise & services'
const ARMS_LABEL = 'Major conventional arms'

/**
 * Money for the UI: compact USD ($1.2B / $340M / $12k).
 * @param {number} v value in USD
 * @returns {string} formatted value ('—' for junk)
 */
export function fmtUsd(v) {
  if (!Number.isFinite(v) || v < 0) return '—'
  if (v >= 1e9) return `$${(v / 1e9).toFixed(v < 100e9 ? 1 : 0)}B`
  if (v >= 1e6) return `$${Math.round(v / 1e6)}M`
  if (v >= 1e3) return `$${Math.round(v / 1e3)}k`
  return `$${Math.round(v)}`
}

/**
 * Export partners of a country as valued rows.
 * @param {object} row country data row (`exports` total in $B, `trade.exp` shares)
 * @returns {Array<{name: string, share: number, valueUsd: number}>} sorted by value desc
 */
export function exportPartners(row) {
  const partners = row?.trade?.exp
  if (!Array.isArray(partners)) return []
  const total = flowTotals(row).exportsB
  return partners
    .map((p) => ({ name: p.name, share: Number(p.share) || 0, valueUsd: Math.round((total * (Number(p.share) || 0)) / 100 * 1e9) }))
    .sort((a, b) => b.valueUsd - a.valueUsd || b.share - a.share)
}

/**
 * Import partners of a country as valued rows (the country buys from them).
 * @param {object} row country data row (`imports` total in $B, `trade.imp` shares)
 * @returns {Array<{name: string, share: number, valueUsd: number}>} sorted by value desc
 */
export function importPartners(row) {
  const partners = row?.trade?.imp
  if (!Array.isArray(partners)) return []
  const total = flowTotals(row).importsB
  return partners
    .map((p) => ({ name: p.name, share: Number(p.share) || 0, valueUsd: Math.round((total * (Number(p.share) || 0)) / 100 * 1e9) }))
    .sort((a, b) => b.valueUsd - a.valueUsd || b.share - a.share)
}

/**
 * Every flow touching a country, in the exact backlog schema:
 * exports (country sells), imports (partner sells) and arms.
 * @param {object} row country data row
 * @returns {Array<{seller: string, buyer: string, goods: string, value_usd: number, year: number, source: string}>}
 */
export function flowsFor(row) {
  if (!row?.name) return []
  const totals = flowTotals(row)
  const goodsSource = totals.estimated ? FLOW_SOURCES.goodsEst : FLOW_SOURCES.goods
  const armsSource = totals.estimated ? FLOW_SOURCES.armsEst : FLOW_SOURCES.arms
  const flows = []
  for (const p of exportPartners(row)) {
    flows.push({
      seller: row.name,
      buyer: p.name,
      goods: GOODS_LABEL,
      value_usd: p.valueUsd,
      year: FLOW_YEAR,
      source: goodsSource,
    })
  }
  for (const p of importPartners(row)) {
    flows.push({
      seller: p.name,
      buyer: row.name,
      goods: GOODS_LABEL,
      value_usd: p.valueUsd,
      year: FLOW_YEAR,
      source: goodsSource,
    })
  }
  // SIPRI arms: `arms.pct` is the trade weight of the country's arms
  // sector; each partner row takes its share of that slice
  const arms = row?.arms
  if (arms) {
    const pct = Number(arms.pct) || 0
    const val = (partners, baseB) =>
      partners.map((p) => ({
        name: p.name,
        share: Number(p.share) || 0,
        valueUsd: Math.round(baseB * 1e9 * (pct / 100) * ((Number(p.share) || 0) / 100)),
      }))
    for (const s of val(arms.suppliers || [], totals.importsB)) {
      flows.push({
        seller: s.name,
        buyer: row.name,
        goods: ARMS_LABEL,
        value_usd: s.valueUsd,
        year: FLOW_YEAR,
        source: armsSource,
      })
    }
    for (const c of val(arms.customers || [], totals.exportsB)) {
      flows.push({
        seller: row.name,
        buyer: c.name,
        goods: ARMS_LABEL,
        value_usd: c.valueUsd,
        year: FLOW_YEAR,
        source: armsSource,
      })
    }
  }
  return flows
}

/**
 * The DB seed shape (B5): every flow row for a whole dataset in one
 * flat list — what `data:sync` stores in the `trade_flows` collection
 * and what `GET /api/trade-flows` serves.
 * @param {object[]} rows country dataset
 * @returns {Array<{seller: string, buyer: string, goods: string, value_usd: number, year: number, source: string}>}
 */
export function buildTradeFlows(rows) {
  if (!Array.isArray(rows)) return []
  return rows.flatMap((r) => flowsFor(r))
}

/**
 * Direct trade relationship between two countries (either direction,
 * goods or arms) — one of the two gates for a B4 trade-path alliance.
 * @param {object} a country row
 * @param {object} b country row
 * @returns {{direct: Array<object>, shared: string[]}} flows touching both + common partners
 */
export function tradeBetween(a, b) {
  if (!a?.name || !b?.name) return { direct: [], shared: [] }
  const touches = (f) =>
    (f.seller === a.name && f.buyer === b.name) || (f.seller === b.name && f.buyer === a.name)
  const seen = new Set()
  const direct = [...flowsFor(a), ...flowsFor(b)]
    .filter(touches)
    .filter((f) => {
      const k = `${f.seller}>${f.buyer}|${f.goods}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
  const aPartners = new Set([
    ...(a.trade?.exp || []).map((p) => p.name),
    ...(a.trade?.imp || []).map((p) => p.name),
  ])
  const shared = [
    ...new Set(
      [...(b.trade?.exp || []), ...(b.trade?.imp || [])]
        .map((p) => p.name)
        .filter((n) => aPartners.has(n) && n !== a.name && n !== b.name)
    ),
  ]
  return { direct, shared }
}
