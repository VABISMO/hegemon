// ============================================================
// Country dataset: bundled snapshot (offline fallback) + live API
//
// The live API is fed by a weekly sync from open sources:
//   World Bank (population, GDP, cereal, fisheries, water)
//   EIA/FAO/USGS/World Steel (curated snapshot: oil, gas,
//   steel, livestock, minerals)
// ============================================================
import americasEurope from './americas_europe.js'
import africa from './africa.js'
import asiaOceania from './asia_oceania.js'
import extended from './extended.js'
import military from './military.js'
import trade from './trade.js'
import arms from './arms.js'
import reserves from './reserves.js'
import missiles from './missiles.js'

// base rows: [name, region, pop, gdp, oil, gas, cereal, water, steel]
// ext rows:  [name, livestock, fisheries, minerals]
// mil rows:  [name, personnel_k, tanks, aircraft, naval]
// trade rows: [name, "exp:share,exp:share", "imp:share,imp:share", trade_pct_gdp]

// partner names as they appear in trade tables → our country names
const PARTNER_ALIAS = {
  'United States': 'United States of America',
  US: 'United States of America',
  'U.S.': 'United States of America',
  UK: 'United Kingdom',
  'S. Korea': 'South Korea',
  'Korea, Rep.': 'South Korea',
  'Russia (Russian Federation)': 'Russia',
  'Czech Republic': 'Czechia',
  'Türkiye': 'Turkey',
}

/** Parse "Country:12,Country:7" into [{ name, share }] with name normalisation. */
function parsePartners(str) {
  return String(str || '')
    .split(',')
    .map((pair) => {
      const [name, share] = pair.split(':')
      const raw = (name || '').trim()
      return { name: PARTNER_ALIAS[raw] || raw, share: Number(share) || 0 }
    })
    .filter((p) => p.name)
}

function buildSnapshot() {
  const byName = {}
  for (const row of [...americasEurope, ...africa, ...asiaOceania]) {
    const [name, region, pop, gdp, oil, gas, cereal, water, steel] = row
    byName[name] = {
      name, region, pop, gdp, oil, gas, cereal, water, steel,
      livestock: 0, fisheries: 0, minerals: 0,
      personnel: 0, tanks: 0, aircraft: 0, naval: 0, milGdp: 0,
      trade: null,
    }
  }
  for (const [name, livestock, fisheries, minerals] of extended) {
    if (byName[name]) Object.assign(byName[name], { livestock, fisheries, minerals })
  }
  for (const [name, personnel, tanks, aircraft, naval] of military) {
    if (byName[name]) Object.assign(byName[name], { personnel, tanks, aircraft, naval })
  }
  for (const [name, expStr, impStr, pct] of trade) {
    if (byName[name]) {
      byName[name].trade = { exp: parsePartners(expStr), imp: parsePartners(impStr), pct: Number(pct) || 0 }
    }
  }
  for (const [name, supStr, custStr, pct] of arms) {
    if (byName[name]) {
      byName[name].arms = {
        suppliers: parsePartners(supStr),
        customers: parsePartners(custStr),
        pct: Number(pct) || 0,
      }
    }
  }
  for (const [name, oilB, gasT] of reserves) {
    if (byName[name]) byName[name].reserves = { oil: Number(oilB) || 0, gas: Number(gasT) || 0 }
  }
  for (const [name, srbm, mrbm, icbm, cruise, bmd, systems] of missiles) {
    if (byName[name]) {
      byName[name].missiles = {
        srbm: Number(srbm) || 0, mrbm: Number(mrbm) || 0,
        icbm: Number(icbm) || 0, cruise: Number(cruise) || 0,
        bmd: Number(bmd) || 0, systems: systems || '',
      }
    }
  }
  return Object.values(byName)
}

export const SNAPSHOT = buildSnapshot()

/**
 * Load country data: live database first, bundled snapshot as fallback.
 * Returns { countries: [...], meta: { source, syncedAt, sources } }
 */
export async function loadCountries() {
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 4000)
    const res = await fetch('/api/countries', { signal: ctrl.signal, headers: { accept: 'application/json' } })
    clearTimeout(timer)
    if (res.ok) {
      const json = await res.json()
      if (Array.isArray(json.countries) && json.countries.length >= 150) {
        return { countries: json.countries, meta: json }
      }
    }
  } catch {
    /* API not running: fall back to snapshot */
  }
  return {
    countries: SNAPSHOT,
    meta: { source: 'snapshot', syncedAt: null, store: 'bundled' },
  }
}
