// ============================================================
// Weekly data refresh — pulls live figures from the World Bank
// open API (no key required) and merges them into the store.
// Indicators the API does not expose (oil, gas, steel, livestock,
// minerals) keep their curated EIA/FAO/USGS snapshot values.
//
//   npm run data:sync
// ============================================================
import { initStore, getAllCountries, upsertCountries, getMeta, setMeta, storeMode, replaceAllOf } from './store.js'
import { buildTradeFlows } from '../src/game/tradeflows.js'
import { SNAPSHOT } from '../src/data/index.js'

const WB_BASE = 'https://api.worldbank.org/v2'

// our field -> World Bank indicator code (+ unit conversion)
const WB_INDICATORS = [
  { field: 'pop', code: 'SP.POP.TOTL', div: 1e6, label: 'UN/World Bank population', unit: 'millions' },
  { field: 'gdp', code: 'NY.GDP.MKTP.CD', div: 1e9, label: 'World Bank GDP', unit: 'billion USD' },
  { field: 'cereal', code: 'AG.PRD.CREL.MT', div: 1e6, label: 'FAO/World Bank cereal production', unit: 'million t' },
  { field: 'fisheries', code: 'ER.FSH.PROD.MT', div: 1e6, label: 'FAO/World Bank fisheries', unit: 'million t' },
  { field: 'water', code: 'ER.H2O.INTR.K3', div: 1, label: 'World Bank renewable water', unit: 'km³' },
  { field: 'personnel', code: 'MS.MIL.TOTL.P1', div: 1000, label: 'World Bank/IISS armed forces', unit: 'thousands' },
  { field: 'milGdp', code: 'MS.MIL.XPND.GD.ZS', div: 1, label: 'World Bank/SIPRI military spending', unit: '% of GDP' },
  { field: 'livestockIdx', code: 'AG.PRD.LVSK.XD', div: 1, label: 'FAO/World Bank livestock index', unit: 'index 2014-16=100' },
  { field: 'exports', code: 'NE.EXP.GNFS.CD', div: 1e9, label: 'World Bank exports of goods & services', unit: 'billion USD' },
  { field: 'imports', code: 'NE.IMP.GNFS.CD', div: 1e9, label: 'World Bank imports of goods & services', unit: 'billion USD' },
  { field: 'youthPct', code: 'SP.POP.0014.TO.ZS', div: 1, label: 'World Bank population aged 0-14', unit: '% of population' },
]

// our country name -> World Bank country name (only mismatches)
const WB_ALIAS = {
  'United States of America': 'United States',
  'Dem. Rep. Congo': 'Congo, Dem. Rep.',
  'Congo': 'Congo, Rep.',
  'Central African Rep.': 'Central African Republic',
  'Dominican Rep.': 'Dominican Republic',
  'Eq. Guinea': 'Equatorial Guinea',
  'S. Sudan': 'South Sudan',
  'W. Sahara': 'Western Sahara',
  'Bosnia and Herz.': 'Bosnia and Herzegovina',
  'Macedonia': 'North Macedonia',
  'Russia': 'Russian Federation',
  'Egypt': 'Egypt, Arab Rep.',
  'Iran': 'Iran, Islamic Rep.',
  'Syria': 'Syrian Arab Republic',
  'Venezuela': 'Venezuela, RB',
  'Yemen': 'Yemen, Rep.',
  'Kyrgyzstan': 'Kyrgyz Republic',
  'Slovakia': 'Slovak Republic',
  'Turkey': 'Türkiye',
  'Laos': 'Lao PDR',
  'South Korea': 'Korea, Rep.',
  'North Korea': "Korea, Dem. People's Rep.",
  'Brunei': 'Brunei Darussalam',
  'Bahamas': 'Bahamas, The',
  'Gambia': 'Gambia, The',
  'Palestine': 'West Bank and Gaza',
  'eSwatini': 'Eswatini',
  'Solomon Is.': 'Solomon Islands',
  'Tanzania': 'Tanzania, United Republic of',
  'Czechia': 'Czechia',
  'Vietnam': 'Viet Nam',
  'Venezuela, RB': 'Venezuela, RB',
}

/**
 * Fetch a World Bank API path and return its data rows, retrying with backoff when a request fails.
 * @param {string} pathname path appended to the World Bank API base URL
 * @param {number} tries attempts before giving up (optional, defaults to 3)
 * @returns {Promise<Array>} the `data` array of the World Bank JSON payload (throws the last error if every attempt fails)
 */
export async function fetchWB(pathname, tries = 3, deadline = 0) {
  let lastErr
  for (let attempt = 0; attempt < tries; attempt++) {
    // hard budget: a blackholed upstream must never hang the sync
    // (61 requests × 3 tries × long timeouts = a30-minute CI job once)
    if (deadline && Date.now() > deadline) {
      throw lastErr || new Error(`World Bank sync budget exceeded for ${pathname}`)
    }
    try {
      const res = await fetch(`${WB_BASE}${pathname}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(20000),
      })
      if (!res.ok) throw new Error(`World Bank HTTP ${res.status} for ${pathname}`)
      const json = await res.json()
      if (!Array.isArray(json) || !Array.isArray(json[1])) throw new Error(`World Bank bad payload for ${pathname}`)
      return json[1]
    } catch (e) {
      lastErr = e
      if (attempt < tries - 1) await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)))
    }
  }
  throw lastErr
}

/**
 * Pull live World Bank indicators and build per-country update documents, keeping the store's previous values when a batch fails.
 * @param {Array<object>} countries current country records, used to map our names to ISO3 codes
 * @param {Array<string>} log progress and warning messages are appended here
 * @returns {Promise<Array<object>>} partial documents with the newest value per field, full year histories and `_sources` provenance
 */
export async function syncWorldBank(countries, log, deadline = 0) {
  // 1. WB country catalogue -> name/iso3 lookup
  const catalogue = await fetchWB('/country?format=json&per_page=400', 3, deadline)
  const byWbName = {}
  const byIso3 = {}
  for (const c of catalogue) {
    if (c.region?.value === 'Aggregates') continue
    byWbName[c.name] = c.id // id is the ISO3 code
    byIso3[c.id] = c.name
  }

  // 2. map our names to ISO3 codes
  const isoByOurName = {}
  const unmatched = []
  for (const c of countries) {
    const wbName = WB_ALIAS[c.name] || c.name
    let iso = byWbName[wbName]
    if (!iso) {
      // fuzzy: case-insensitive or prefix match
      const key = wbName.toLowerCase()
      const hit = Object.keys(byWbName).find((n) => n.toLowerCase() === key || n.toLowerCase().startsWith(key.split(',')[0]))
      if (hit) iso = byWbName[hit]
    }
    if (iso) isoByOurName[c.name] = iso
    else unmatched.push(c.name)
  }
  if (unmatched.length) log.push(`no World Bank match: ${unmatched.length} territories (curated data kept)`)

  const isoToOur = Object.fromEntries(Object.entries(isoByOurName).map(([our, iso]) => [iso, our]))
  const isos = Object.keys(isoToOur)
  if (!isos.length) throw new Error('no ISO3 mapping possible')

  // 3. fetch each indicator in batches of 40 countries — a slow or
  // failing batch must NOT kill the whole sync (partial updates stay)
  const updates = {}
  for (const ind of WB_INDICATORS) {
    for (let i = 0; i < isos.length; i += 40) {
      const batch = isos.slice(i, i + 40)
      try {
        const rows = await fetchWB(
          `/country/${batch.join(';')}/indicator/${ind.code}?format=json&date=2019:2026&per_page=20000`,
          3,
          deadline
        )
        for (const row of rows) {
          const our = isoToOur[row.countryiso3code]
          if (!our || row.value == null) continue
          const year = Number(row.date)
          const cur = updates[our]?.[ind.field]
          if (!cur || year > cur.year) {
            updates[our] = updates[our] || {}
            updates[our][ind.field] = { value: row.value / ind.div, year }
          }
          // keep the full year series for the Intel trend charts
          updates[our] = updates[our] || {}
          const h = (updates[our].hist = updates[our].hist || {})
          const series = (h[ind.field] = h[ind.field] || [])
          series.push([year, Math.round((row.value / ind.div) * 1000) / 1000])
        }
      } catch (e) {
        log.push(`WARN ${ind.code}: batch ${i / 40 + 1} failed (${e.message}) — keeping previous values`)
      }
      await new Promise((r) => setTimeout(r, 150)) // be polite to the API
    }
    log.push(`World Bank ${ind.code}: ${Object.keys(updates).filter((k) => updates[k][ind.field]).length} countries`)
  }

  // 4. merge into documents
  const docs = []
  const now = new Date().toISOString()
  for (const [our, fields] of Object.entries(updates)) {
    const doc = { name: our }
    const sources = {}
    for (const [field, entry] of Object.entries(fields)) {
      if (field === 'hist') continue // year-series handled below
      const { value, year } = entry
      const ind = WB_INDICATORS.find((i) => i.field === field)
      doc[field] = Math.round(value * 1000) / 1000
      sources[field] = { source: ind.label, year, fetchedAt: now, live: true }
    }
    // normalise the trend series: sorted, one value per year
    if (fields.hist) {
      doc.hist = {}
      for (const [f, series] of Object.entries(fields.hist)) {
        const byYear = {}
        for (const [y, v] of series) byYear[y] = v
        doc.hist[f] = Object.keys(byYear)
          .sort((a, b) => Number(a) - Number(b))
          .map((y) => [Number(y), byYear[y]])
      }
    }
    doc._sources = sources
    docs.push(doc)
  }
  return docs
}

/**
 * Run a full data sync: seed the store from the bundled snapshot when empty, merge live World Bank figures, and record run metadata.
 * @param {object} opts options (defaults to `{}`); `verbose` prints the run log to the console
 * @returns {Promise<object>} metadata (`syncedAt`, `durationMs`, `store`, `liveSources`, `countries`, `providers`) plus the `log` messages; a failed live merge is logged rather than thrown
 */
export async function runSync({ verbose = true } = {}) {
  const log = []
  const t0 = Date.now()
  const mode = await initStore()
  let countries = await getAllCountries()
  if (!countries.length) {
    countries = SNAPSHOT.map((c) => ({ ...c }))
    await upsertCountries(countries)
    log.push(`seed data loaded: ${countries.length} territories (curated snapshot)`)
  }

  let liveOk = false
  try {
    // hard budget for the WHOLE upstream pull (default60s, env-tunable):
    // the sync degrades to "keep previous values" instead of hanging
    const deadline = Date.now() + Number(process.env.SYNC_BUDGET_MS || 60000)
    const docs = await syncWorldBank(countries, log, deadline)
    await upsertCountries(docs)
    liveOk = true
    log.push(`live data merged: ${docs.length} territories updated`)
  } catch (e) {
    log.push(`WARN: sincronización WB falló (${e.message}) — se conservan valores previos`)
  }

  const meta = {
    syncedAt: new Date().toISOString(),
    durationMs: Date.now() - t0,
    store: storeMode(),
    liveSources: liveOk,
    countries: countries.length,
    providers: [
      ...WB_INDICATORS.map((i) => ({ field: i.field, source: i.label, unit: i.unit, live: true })),
      { field: 'oil', source: 'EIA / OPEC snapshot', unit: 'thousand bbl/day', live: false },
      { field: 'gas', source: 'EIA snapshot', unit: 'bcm/year', live: false },
      { field: 'steel', source: 'World Steel Association snapshot', unit: 'million t', live: false },
      { field: 'livestock', source: 'FAO meat production snapshot', unit: 'million t', live: false },
      { field: 'minerals', source: 'USGS mineral survey snapshot', unit: 'million t', live: false },
      { field: 'tanks', source: 'IISS Military Balance snapshot', unit: 'units', live: false },
      { field: 'aircraft', source: 'IISS Military Balance snapshot', unit: 'units', live: false },
      { field: 'naval', source: 'IISS Military Balance snapshot', unit: 'ships', live: false },
    ],
  }
  // B5: regenerate the trade_flows collection with the same weekly
  // cadence (Comtrade/DOTS shares × direction totals, SIPRI arms)
  const flowRows = buildTradeFlows(await getAllCountries())
  await replaceAllOf('trade_flows', flowRows)
  meta.tradeFlows = flowRows.length
  log.push(`trade flows seeded: ${flowRows.length} rows (trade_flows)`)

  const prev = await getMeta()
  await setMeta({ ...meta, history: [...(prev.history || []).slice(-19), { at: meta.syncedAt, live: liveOk }] })

  if (verbose) {
    console.log(`[sync] store=${meta.store} en ${meta.durationMs}ms`)
    for (const l of log) console.log('  ·', l)
  }
  return { ...meta, log }
}

// allow `npm run data:sync` directly
if (import.meta.url === `file://${process.argv[1]}`) {
  runSync()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error('[sync] fatal:', e)
      process.exit(1)
    })
}
