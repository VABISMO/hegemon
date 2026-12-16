import { useMemo, useState } from 'react'
import { Icon } from '../../ui/Icons.jsx'
import { ResIcon, fmt } from '../../ui/bits.jsx'
import { UNITS, UNIT_KEYS, armyCount, armyValue } from '../../game/units.js'
import { RESOURCES, RESOURCE_KEYS, countryIncome, milPower } from '../../game/formulas.js'
import { neighborsOf } from '../../game/geo.js'
import { estimateAttack, defenseBonus, bonusFor, alliancePathFor, areAllied, alliancesOf, proposalsFor } from '../../game/engine.js'
import { playerColor, territoryColor, NEUTRAL_COLOR } from '../../ui/colors.js'
import { Sparkline } from '../../ui/Sparkline.jsx'
import { blocsOf } from '../../game/alliances.js'
import { isNuclear } from '../../game/nuclear.js'
import { MISSILE_TIERS } from '../../game/missiles.js'
import { basesIn, basesOf, baseRent } from '../../game/bases.js'
import { isSanctioned } from '../../game/sanctions.js'
import { FACTIONS, FACTION_TYPES } from '../../data/factions.js'
import { exportPartners, importPartners, fmtUsd, flowTotals, FLOW_YEAR, FLOW_SOURCES } from '../../game/tradeflows.js'

export { milPower }

/** Indicator trends shown as sparklines (World Bank year-series). */
const TREND_FIELDS = [
  { key: 'gdp', label: 'Economy', icon: 'credits', color: '#f5a524' },
  { key: 'exports', label: 'Exports', icon: 'arrowR', color: '#4ade80' },
  { key: 'imports', label: 'Imports', icon: 'cart', color: '#fb923c' },
  { key: 'pop', label: 'Population', icon: 'labor', color: '#38bdf8' },
  { key: 'youthPct', label: 'Youth 0-14 (future manpower)', icon: 'labor', color: '#e879f9' },
  { key: 'cereal', label: 'Cereal', icon: 'cereal', color: '#3dd68c' },
  { key: 'water', label: 'Water', icon: 'water', color: '#4fd1c5' },
  { key: 'fisheries', label: 'Fisheries', icon: 'fish', color: '#2dd4bf' },
  { key: 'livestockIdx', label: 'Livestock', icon: 'livestock', color: '#f472b6' },
  { key: 'personnel', label: 'Personnel', icon: 'users', color: '#a78bfa' },
  { key: 'milGdp', label: 'Military % GDP', icon: 'target', color: '#ff6369' },
]

const SORTS = [
  { key: 'name', label: 'Name A–Z' },
  { key: 'military', label: 'Military power' },
  { key: 'economy', label: 'Economy' },
  { key: 'garrison', label: 'Field army' },
  { key: 'oil', label: 'Oil' },
  { key: 'cereal', label: 'Cereal' },
]

export default function IntelPanel({ game, human, ui, setUi, dispatch }) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState('military')

  const rows = useMemo(() => {
    const query = q.trim().toLowerCase()
    let list = Object.values(game.territories)
    if (query) {
      list = list.filter(
        (t) =>
          t.name.toLowerCase().includes(query) ||
          (t.region || '').toLowerCase().includes(query) ||
          (t.owner !== null && game.players[t.owner].name.toLowerCase().includes(query))
      )
    }
    const val = (t) => {
      switch (sort) {
        case 'military': return milPower(t.data)
        case 'economy': return t.data.gdp
        case 'garrison': return armyValue(t.army)
        case 'oil': return t.data.oil
        case 'cereal': return t.data.cereal
        default: return t.name
      }
    }
    return [...list].sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : val(b) - val(a)))
  }, [game, q, sort])

  const selected = game.selected ? game.territories[game.selected] : null

  return (
    <>
      <section>
        <div className="panel-title">
          <Icon name="eye" size={14} /> Intelligence — database lookup
        </div>
        <div className="row mt8" style={{ gap: 8 }}>
          <input
            className="input grow"
            placeholder="Search country, region, power…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search countries"
          />
          <select className="select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>
        </div>

        <div className="card mt8" style={{ maxHeight: 240, overflowY: 'auto', padding: 6 }}>
          {rows.slice(0, 60).map((t) => (
            <button
              key={t.name}
              className="btn btn--ghost"
              style={{ width: '100%', justifyContent: 'space-between' }}
              onClick={() => {
                dispatch({ type: 'select', name: t.name })
                setUi((u) => ({ ...u, tab: 'intel' }))
              }}
            >
              <span className="row" style={{ gap: 7, minWidth: 0 }}>
                <span className="owner-dot" style={{ background: territoryColor(game, t) }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.name}</span>
              </span>
              <span className="small muted num">{sort === 'garrison' ? armyValue(t.army).toFixed(0) : fmt(sort === 'name' ? 0 : sortVal(t, sort))}</span>
            </button>
          ))}
          {rows.length === 0 && <div className="small muted" style={{ padding: 10 }}>No match for “{q}”.</div>}
          {rows.length > 60 && <div className="small muted" style={{ padding: 8 }}>…{rows.length - 60} more, refine the search.</div>}
        </div>
      </section>

      {selected ? (
        <Dossier t={selected} game={game} human={human} dispatch={dispatch} setUi={setUi} />
      ) : (
        <div className="empty">
          <Icon name="eye" size={24} />
          <div>
            Pick a country above (or on the map) to open its dossier — with real trends,
            world-share charts, alliances and trade ties.
          </div>
        </div>
      )}

      <Rankings game={game} setUi={setUi} dispatch={dispatch} />
    </>
  )
}

function sortVal(t, sort) {
  switch (sort) {
    case 'military': return milPower(t.data)
    case 'economy': return t.data.gdp
    case 'oil': return t.data.oil
    case 'cereal': return t.data.cereal
    default: return 0
  }
}

// ------------------------------------------------------------
// Country dossier
// ------------------------------------------------------------
function Dossier({ t, game, human, dispatch, setUi }) {
  const owner = t.owner !== null ? game.players[t.owner] : null
  const inc = countryIncome(t.data)
  const adj = neighborsOf(t.name)
  const wars = Object.values(game.battles).filter((b) => b.state === 'active' && (b.to === t.name || b.from === t.name))
  // B4 diplomacy: proposals awaiting me, my live pacts, the log tail
  const pendingToMe = human ? proposalsFor(game, human.id) : []
  const myPacts = human
    ? alliancesOf(game, human.id).filter((al) => al.status === 'active' && game.clock.day < al.untilDay)
    : []
  const diploLog = game.diplomacy?.log || []
  const mil = milPower(t.data)
  const milUsd = ((t.data.gdp || 0) * (t.data.milGdp || 0)) / 100
  // this country's weight vs the world's biggest producer/top power
  const worldShares = useMemo(() => {
    const inc = countryIncome(t.data)
    const maxRes = {}
    const maxMil = { personnel: 0, tanks: 0, aircraft: 0, naval: 0 }
    for (const r of Object.values(game.territories)) {
      const ri = countryIncome(r.data)
      for (const k of RESOURCE_KEYS) maxRes[k] = Math.max(maxRes[k] || 0, ri[k])
      for (const k of Object.keys(maxMil)) maxMil[k] = Math.max(maxMil[k], r.data[k] || 0)
    }
    const top = Object.entries(inc)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k, v]) => {
        const R = RESOURCES.find((x) => x.key === k)
        return {
          label: R.name,
          icon: R.icon,
          value: fmt(v),
          unit: ' pts',
          pct: v / (maxRes[k] || 1),
        }
      })
    top.push(
      { label: 'Personnel', icon: 'users', value: fmt(t.data.personnel), unit: 'k', pct: (t.data.personnel || 0) / (maxMil.personnel || 1) },
      { label: 'Tanks', icon: 'tank', value: fmt(t.data.tanks), unit: '', pct: (t.data.tanks || 0) / (maxMil.tanks || 1) },
      { label: 'Aircraft', icon: 'air', value: fmt(t.data.aircraft), unit: '', pct: (t.data.aircraft || 0) / (maxMil.aircraft || 1) },
      { label: 'Fleets', icon: 'ship', value: fmt(t.data.naval), unit: '', pct: (t.data.naval || 0) / (maxMil.naval || 1) }
    )
    return top
  }, [t, game])

  const canFight = human && adj.some((n) => game.territories[n]?.owner === human.id && n !== t.name)
  const myAdjacent = adj.filter((n) => {
    const x = game.territories[n]
    return x && human && x.owner === human.id && armyCount(x.army) > 0
  })

  return (
    <>
      <section>
        <div className="panel-title">
          <Icon name="flag" size={14} /> Dossier — {t.name}
        </div>
        <div className="card mt8">
          <div className="row row--wrap" style={{ gap: 6, marginBottom: 8 }}>
            <span className="chip">{t.region || '—'}</span>
            <span className="chip" style={{ borderColor: owner ? playerColor(owner) : undefined }}>
              <span className="owner-dot" style={{ background: territoryColor(game, t) }} />
              {owner ? owner.name : 'Neutral'}
            </span>
            {t.fort ? <span className="chip chip--info"><Icon name="fort" size={12} /> Fort</span> : null}
            {t.dev ? <span className="chip chip--ok"><Icon name="factory" size={12} /> Infra</span> : null}
            {wars.length > 0 ? <span className="chip chip--danger"><Icon name="sword" size={12} /> At war</span> : null}
          </div>

          <div className="panel-title" style={{ fontSize: 11 }}>Field army (in game)</div>
          <div className="row row--wrap mt8" style={{ gap: 6 }}>
            {UNIT_KEYS.filter((k) => t.army[k] > 0).map((k) => (
              <span key={k} className="chip">
                <Icon name={UNITS[k].icon} size={13} /> {UNITS[k].name} <b className="num">{t.army[k]}</b>
              </span>
            ))}
            {armyCount(t.army) === 0 && <span className="small muted">No garrison</span>}
            <span className="chip chip--warn">power {armyValue(t.army).toFixed(0)}</span>
          </div>

          <div className="panel-title mt12" style={{ fontSize: 11 }}>Armed forces (real data)</div>
          <div className="row row--wrap mt8" style={{ gap: 6 }}>
            <span className="chip"><Icon name="labor" size={13} /> {fmt(t.data.personnel)}k personnel</span>
            {isNuclear(t.name) && (
              <span className="chip chip--danger" title="Invading this heartland triggers a nuclear response">
                ☢ Nuclear
              </span>
            )}
            {isSanctioned(t.name) && (
              <span className="chip chip--warn" title="Under OFAC/EU/UN sanctions — worse market prices">
                🏛 Sanctions
              </span>
            )}
            {t.data.arms &&
              (t.data.arms.suppliers.length > 0 || t.data.arms.customers.length > 0) && (
                <>
                  <span className="small dim" style={{ width: '100%', marginTop: 4 }}>
                    <Icon name="sword" size={12} /> Arms trade (SIPRI-style):
                  </span>
                  {t.data.arms.suppliers.map((x) => (
                    <span key={'s' + x.name} className="chip" title={`Buys weapons from ${x.name}`}>
                      ← {x.name} <b className="num">{x.share}%</b>
                    </span>
                  ))}
                  {t.data.arms.customers.map((x) => (
                    <span key={'c' + x.name} className="chip" title={`Sells weapons to ${x.name}`}>
                      → {x.name} <b className="num">{x.share}%</b>
                    </span>
                  ))}
                </>
              )}
            <span className="chip"><Icon name="tank" size={13} /> {fmt(t.data.tanks)} tanks</span>
            <span className="chip"><Icon name="air" size={13} /> {fmt(t.data.aircraft)} aircraft</span>
            <span className="chip"><Icon name="water" size={13} /> {fmt(t.data.naval)} ships</span>
            <span className="chip"><Icon name="credits" size={13} /> {t.data.milGdp ? `${t.data.milGdp.toFixed(1)}% GDP` : '—'}{milUsd > 0 ? ` · $${milUsd.toFixed(1)}B` : ''}</span>
            <span className="chip chip--warn">index {fmt(mil)}</span>
          </div>

          <div className="panel-title mt12" style={{ fontSize: 11 }}>Production / month</div>
          <div className="res-grid mt8" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
            {RESOURCE_KEYS.map((k) => (
              <div key={k} className="res-chip" title={RESOURCES.find((r) => r.key === k)?.source}>
                <div className="res-chip__top"><ResIcon k={k} size={12} /></div>
                <div className="res-chip__val">{inc[k]}</div>
              </div>
            ))}
          </div>

          <div className="panel-title mt12" style={{ fontSize: 11 }}>Real indicators</div>
          <div className="mt8">
            {RESOURCE_KEYS.map((k) => {
              const R = RESOURCES.find((r) => r.key === k)
              const src = t.data._sources?.[k]
              return (
                <div className="stat-line" key={k}>
                  <span className="stat-line__k"><ResIcon k={k} size={13} /> {R.name}</span>
                  <span className="stat-line__v">{fmt(t.data[R.field])} <small>{R.rawUnit}{src?.year ? ` · ${src.year}` : ''}</small></span>
                </div>
              )
            })}
          </div>

          {t.data.reserves && (t.data.reserves.oil > 0 || t.data.reserves.gas > 0) && (
            <>
              <div className="panel-title mt12" style={{ fontSize: 11 }}>
                Proved reserves (strategic depth · EIA)
              </div>
              {t.data.reserves.oil > 0 && (
                <div className="stat-line">
                  <span className="stat-line__k"><Icon name="oil" size={13} /> Oil reserves</span>
                  <span className="stat-line__v">
                    {fmt(t.data.reserves.oil)} B bbl{' '}
                    <small>
                      {t.data.oil > 0
                        ? `${Math.round(t.data.reserves.oil / (t.data.oil * 0.000365))} years at current output`
                        : 'not produced'}
                    </small>
                  </span>
                </div>
              )}
              {t.data.reserves.gas > 0 && (
                <div className="stat-line">
                  <span className="stat-line__k"><Icon name="gas" size={13} /> Gas reserves</span>
                  <span className="stat-line__v">
                    {fmt(t.data.reserves.gas)} Tcm{' '}
                    <small>
                      {t.data.gas > 0
                        ? `${Math.round(t.data.reserves.gas / (t.data.gas * 0.001))} years at current output`
                        : 'not produced'}
                    </small>
                  </span>
                </div>
              )}
            </>
          )}

          {t.data.missiles && (
            <>
              <div className="panel-title mt12" style={{ fontSize: 11 }}>
                Strategic arsenal (CSIS / IISS / SIPRI)
              </div>
              {(['srbm', 'mrbm', 'icbm', 'cruise']).map((tier) => {
                const n = t.data.missiles[tier] || 0
                if (!n) return null
                return (
                  <div className="stat-line" key={tier}>
                    <span className="stat-line__k">
                      <Icon name="target" size={13} /> {MISSILE_TIERS[tier].name}
                    </span>
                    <span className="stat-line__v">
                      {fmt(n)} <small>· reach {fmt(MISSILE_TIERS[tier].rangeKm)} km</small>
                    </span>
                  </div>
                )
              })}
              <div className="stat-line">
                <span className="stat-line__k"><Icon name="shield" size={13} /> Missile defence</span>
                <span className="stat-line__v">
                  {t.data.missiles.bmd > 0 ? `Level ${t.data.missiles.bmd}/5` : 'None'}{' '}
                  {t.data.missiles.systems && <small>· {t.data.missiles.systems}</small>}
                </span>
              </div>
            </>
          )}

          {(basesIn(t.name).length > 0 || basesOf(t.name).length > 0) && (
            <>
              <div className="panel-title mt12" style={{ fontSize: 11 }}>
                Foreign bases (DoD / CSIS / IISS)
              </div>
              {basesIn(t.name).map((b, i) => (
                <div className="stat-line" key={`in-${i}`}>
                  <span className="stat-line__k"><Icon name="flag" size={13} /> {b.owner} base here</span>
                  <span className="stat-line__v">{b.loc}</span>
                </div>
              ))}
              {basesOf(t.name).length > 0 && (
                <div className="stat-line">
                  <span className="stat-line__k"><Icon name="globe" size={13} /> Bases abroad</span>
                  <span className="stat-line__v">
                    {basesOf(t.name).length}{' '}
                    <small>
                      · +{baseRent(t.name, (h) => game.territories[h]?.data?.gdp || 0)} cr/mo rent
                    </small>
                  </span>
                </div>
              )}
              {basesOf(t.name).slice(0, 5).map((b, i) => (
                <div className="stat-line" key={`of-${i}`}>
                  <span className="stat-line__k"><Icon name="target" size={13} /> In {b.host}</span>
                  <span className="stat-line__v">{b.loc}</span>
                </div>
              ))}
              {basesOf(t.name).length > 5 && (
                <div className="small muted mt4">+{basesOf(t.name).length - 5} more…</div>
              )}
            </>
          )}

          <div className="panel-title mt12" style={{ fontSize: 11 }}>
            Trade flows &amp; people (World Bank, live)
          </div>
          <div className="stat-line">
            <span className="stat-line__k"><Icon name="arrowR" size={13} /> Exports of goods &amp; services</span>
            <span className="stat-line__v">{t.data.exports ? `$${fmt(t.data.exports)} B` : '—'} <small>per year</small></span>
          </div>
          <div className="stat-line">
            <span className="stat-line__k"><Icon name="cart" size={13} /> Imports of goods &amp; services</span>
            <span className="stat-line__v">{t.data.imports ? `$${fmt(t.data.imports)} B` : '—'} <small>per year</small></span>
          </div>
          <div className="stat-line">
            <span className="stat-line__k"><Icon name="chart" size={13} /> Trade balance</span>
            <span className="stat-line__v">
              {t.data.exports && t.data.imports ? (
                <>
                  <span className={t.data.exports >= t.data.imports ? 'ok' : 'danger'}>
                    {t.data.exports >= t.data.imports ? '+' : '\u2212'}${fmt(Math.abs(t.data.exports - t.data.imports))} B
                  </span>{' '}
                  <small>{t.data.exports >= t.data.imports ? 'surplus' : 'deficit'}</small>
                </>
              ) : '—'}
            </span>
          </div>
          <div className="stat-line">
            <span className="stat-line__k"><Icon name="labor" size={13} /> Population aged 0–14</span>
            <span className="stat-line__v">{t.data.youthPct ? `${t.data.youthPct}%` : '—'} <small>future manpower</small></span>
          </div>

          {/* B3: who buys from whom — valued top-partner flows */}
          <div className="panel-title mt12" style={{ fontSize: 11 }}>
            Exports to — top partners
          </div>
          <div className="card mt8" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {exportPartners(t.data).length === 0 && (
              <div className="small muted">No partner data for this territory.</div>
            )}
            {exportPartners(t.data).map((p) => (
              <div className="trade-flow" key={`e-${p.name}`}>
                <span className="trade-flow__name" title={`Sells to ${p.name}`}>{p.name}</span>
                <span className="trade-flow__bar" aria-hidden="true">
                  <span style={{ width: `${Math.min(100, Math.max(3, p.share))}%` }} />
                </span>
                <b className="trade-flow__val">{fmtUsd(p.valueUsd)}</b>
                <small className="dim num">{p.share}%</small>
              </div>
            ))}
          </div>
          <div className="panel-title mt12" style={{ fontSize: 11 }}>
            Imports from — top partners
          </div>
          <div className="card mt8" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {importPartners(t.data).length === 0 && (
              <div className="small muted">No partner data for this territory.</div>
            )}
            {importPartners(t.data).map((p) => (
              <div className="trade-flow" key={`i-${p.name}`}>
                <span className="trade-flow__name" title={`Buys from ${p.name}`}>{p.name}</span>
                <span className="trade-flow__bar" aria-hidden="true">
                  <span style={{ width: `${Math.min(100, Math.max(3, p.share))}%` }} />
                </span>
                <b className="trade-flow__val">{fmtUsd(p.valueUsd)}</b>
                <small className="dim num">{p.share}%</small>
              </div>
            ))}
          </div>
          <div className="small muted mt8">
            {FLOW_YEAR} — {flowTotals(t.data).estimated ? FLOW_SOURCES.goodsEst : FLOW_SOURCES.goods}
          </div>

          <div className="small muted mt8">
            Sources: World Bank · FAO · EIA · USGS (2023–24 estimates)
          </div>
        </div>
      </section>

      {/* B2: real organisations with documented presence here */}
      <section>
        <div className="panel-title mt12" style={{ fontSize: 11 }}>
          Factions operating here (real footprint)
        </div>
        <div className="card mt8" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {FACTIONS.filter((f) => f.territories.includes(t.name)).length === 0 && (
            <div className="small muted">No documented network operates from this territory.</div>
          )}
          {FACTIONS.filter((f) => f.territories.includes(t.name)).map((f) => (
            <div className="stat-line" key={f.key}>
              <span className="stat-line__k">
                <span className="sect-dot" style={{ background: f.color }} /> {f.name}
              </span>
              <span className="stat-line__v" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <small>{FACTION_TYPES[f.type].name}</small>
                {human?.sect === f.key && (
                  <span className="chip chip--ok" title={`${f.name}: ${bonusFor(f.key).label}`}>
                    yours · {bonusFor(f.key).short}
                  </span>
                )}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* B4: propose, answer and manage pacts */}
      {human && (
        <section>
          <div className="panel-title mt12" style={{ fontSize: 11 }}>
            Diplomacy
            {pendingToMe.length > 0 && (
              <span className="chip chip--warn" style={{ marginLeft: 6 }}>
                {pendingToMe.length} new
              </span>
            )}
          </div>
          <div className="card mt8" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {/* the selected country: its path & the propose button */}
            {t.owner !== null && t.owner !== human.id && (() => {
              const pact = areAllied(game, human.id, t.owner)
              const path = alliancePathFor(game, human.id, t.owner)
              return (
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  {pact ? (
                    <span className="chip chip--ok">
                      <Icon name="link" size={12} /> Allied with {game.players[t.owner].name}
                    </span>
                  ) : path.ok ? (
                    <span className={`chip ${path.path === 'sect' ? 'chip--ok' : 'chip--info'}`} title={path.reason}>
                      <Icon name={path.path === 'sect' ? 'globe' : 'cart'} size={12} /> {path.path} path open
                    </span>
                  ) : (
                    <span className="chip chip--warn" title={path.reason}>
                      <Icon name="lock" size={12} /> No alliance path
                    </span>
                  )}
                  <button
                    className="btn btn--sm btn--primary"
                    onClick={() => setUi((u) => ({ ...u, dialog: { type: 'alliance', to: t.name } }))}
                  >
                    <Icon name="link" size={13} /> {pact ? 'Manage pact…' : 'Propose alliance…'}
                  </button>
                </div>
              )
            })()}

            {/* proposals addressed to me */}
            {pendingToMe.map((p) => (
              <div className="row" key={p.id} style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="small grow" style={{ minWidth: 0 }}>
                  <b>{game.players[p.from]?.name}</b> proposes · {p.path} path ·{' '}
                  {p.terms.perTurn > 0
                    ? `${p.terms.perTurn} ${RESOURCES.find((r) => r.key === p.terms.res)?.name?.toLowerCase() || p.terms.res}/turn · `
                    : 'free · '}
                  {p.terms.days}d
                </span>
                <button
                  className="btn btn--sm btn--ok"
                  onClick={() => dispatch({ type: 'respond', id: p.id, accept: true })}
                >
                  <Icon name="check" size={12} /> Accept
                </button>
                <button
                  className="btn btn--sm btn--danger"
                  onClick={() => dispatch({ type: 'respond', id: p.id, accept: false })}
                >
                  <Icon name="x" size={12} /> Decline
                </button>
              </div>
            ))}
            {pendingToMe.length === 0 && myPacts.length === 0 && diploLog.length === 0 && (
              <div className="small muted">
                No pacts yet. Open one from any country dossier — a shared sect or a trade route
                is the gate.
              </div>
            )}

            {/* my active alliances */}
            {myPacts.map((al) => {
              const otherId = al.a === human.id ? al.b : al.a
              return (
                <div className="row" key={al.id} style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span className="small grow" style={{ minWidth: 0 }}>
                    <span className="chip chip--ok" style={{ marginRight: 6 }}>🤝</span>
                    <b>{game.players[otherId]?.name}</b> · {al.path} ·{' '}
                    {al.perTurn > 0
                      ? `${al.perTurn} ${RESOURCES.find((r) => r.key === al.res)?.name?.toLowerCase() || al.res}/turn · `
                      : 'free · '}
                    day {Math.floor(game.clock.day)}/{al.untilDay}
                  </span>
                  <button
                    className="btn btn--sm btn--danger"
                    onClick={() => dispatch({ type: 'breakAlliance', id: al.id })}
                    title="Ends now —50 credits in reparations to the former ally"
                  >
                    <Icon name="warn" size={12} /> Break (−50 cr)
                  </button>
                </div>
              )
            })}

            {/* recent diplomacy log */}
            {diploLog.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 2 }}>
                {diploLog.slice(0, 5).map((l) => (
                  <span key={l.id} className="small dim" style={{ lineHeight: 1.4 }}>
                    <span className="num" style={{ marginRight: 6 }}>D{Math.floor(l.day) + 1}</span>
                    {l.text}
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

            {/* trends: World Bank year-series */}
      {t.data.hist && Object.keys(t.data.hist).length > 0 && (
        <section>
          <div className="panel-title mt12" style={{ fontSize: 11 }}>
            Trends · World Bank series
          </div>
          <div className="card mt8" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {TREND_FIELDS.map(({ key, label, icon, color }) => {
              const series = t.data.hist[key]
              if (!Array.isArray(series) || series.length < 2) return null
              return (
                <div key={key} className="trend-row">
                  <span className="trend-row__label">
                    <Icon name={icon} size={13} /> {label}
                  </span>
                  <Sparkline data={series} color={color} />
                  <span className="trend-row__years num">
                    {series[0][0]} → {series[series.length - 1][0]}
                  </span>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* share of world output / military */}
      <section>
        <div className="panel-title mt12" style={{ fontSize: 11 }}>Share of world output</div>
        <div className="card mt8" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {worldShares.map((row) => (
            <div key={row.label} className="trend-row">
              <span className="trend-row__label">
                <Icon name={row.icon} size={13} /> {row.label}
              </span>
              <div className="progress grow">
                <div
                  className="progress__bar"
                  style={{ width: `${Math.max(1, Math.round(row.pct * 100))}%` }}
                />
              </div>
              <span className="trend-row__years num">
                {row.value}
                {row.unit} · {(row.pct * 100).toFixed(1)}%
              </span>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="panel-title">
          <Icon name="users" size={14} /> Relations
        </div>
        <div className="card mt8">
          <div className="small dim" style={{ marginBottom: 6 }}>
            Borders ({adj.length}):
          </div>
          <div className="row row--wrap" style={{ gap: 5 }}>
            {adj.map((n) => {
              const x = game.territories[n]
              const o = x.owner !== null ? game.players[x.owner] : null
              return (
                <button
                  key={n}
                  className="btn btn--sm"
                  onClick={() => dispatch({ type: 'select', name: n })}
                  title={`${n} — ${o ? o.name : 'Neutral'} · ${armyCount(x.army)} units`}
                >
                  <span className="owner-dot" style={{ background: o ? playerColor(o) : NEUTRAL_COLOR }} />
                  {n}
                </button>
              )
            })}
          </div>
          {(() => {
            const blocs = blocsOf(t.name)
            const tr = t.data.trade
            const humanHome = human?.home
            const tie =
              tr && humanHome
                ? Math.max(
                    tr.exp.find((x) => x.name === humanHome)?.share || 0,
                    tr.imp.find((x) => x.name === humanHome)?.share || 0
                  )
                : 0
            return (
              <>
                {blocs.length > 0 && (
                  <>
                    <div className="small dim" style={{ margin: '10px 0 6px' }}>
                      Alliances &amp; blocs:
                    </div>
                    <div className="row row--wrap" style={{ gap: 5 }}>
                      {blocs.map((b, i) => (
                        <span
                          key={i}
                          className={`chip ${b.tier === 'treaty' ? 'chip--ok' : 'chip--info'}`}
                          title={
                            b.tier === 'treaty'
                              ? 'Mutual defence — members never attack each other'
                              : 'Political bloc — attacking it is almost unthinkable'
                          }
                        >
                          <Icon name="shield" size={12} /> {b.name}
                        </span>
                      ))}
                    </div>
                  </>
                )}
                {tr && (tr.exp.length > 0 || tr.imp.length > 0) ? (
                  <>
                    <div className="small dim" style={{ margin: '10px 0 6px' }}>
                      Commercial ties{tr.pct ? ` · trade = ${tr.pct}% of GDP` : ''}:
                    </div>
                    <div className="row row--wrap" style={{ gap: 5 }}>
                      {tr.exp.slice(0, 3).map((x) => (
                        <span key={'e' + x.name} className="chip" title={`Exports to ${x.name}`}>
                          <Icon name="arrowR" size={12} /> {x.name} <b className="num">{x.share}%</b>
                        </span>
                      ))}
                      {tr.imp.slice(0, 3).map((x) => (
                        <span key={'i' + x.name} className="chip" title={`Imports from ${x.name}`}>
                          <Icon name="cart" size={12} /> {x.name} <b className="num">{x.share}%</b>
                        </span>
                      ))}
                    </div>
                    {tie > 0 && humanHome && (
                      <div className="chip chip--warn mt8">
                        <Icon name="warn" size={12} /> {humanHome} trades {tie}% with {t.name} — war
                        disrupts that flow
                      </div>
                    )}
                  </>
                ) : (
                  <div className="small muted mt8">
                    No trade data for this country yet — run <b>hegemon sync</b>.
                  </div>
                )}
              </>
            )
          })()}
        </div>
      </section>

      {(human && t.owner !== human.id) && (
        <div className="row" style={{ gap: 8 }}>
          {myAdjacent.slice(0, 3).map((n) => {
            const odds = estimateAttack(game, n, t.name, game.territories[n].army)
            return (
              <button
                key={n}
                className="btn btn--sm btn--danger grow"
                onClick={() => setUi((u) => ({ ...u, tab: 'territory', dialog: { type: 'attack', from: n, to: t.name } }))}
                title={`From ${n}: ${Math.round(odds * 100)}% win chance with the full garrison`}
              >
                <Icon name="sword" size={13} /> {n} → {Math.round(odds * 100)}%
              </button>
            )
          })}
          {!canFight && <span className="small muted">No friendly border reaches this country.</span>}
        </div>
      )}
    </>
  )
}

// ------------------------------------------------------------
// Rankings
// ------------------------------------------------------------
function Rankings({ game, setUi, dispatch }) {
  const mil = useMemo(
    () =>
      Object.values(game.territories)
        .sort((a, b) => milPower(b.data) - milPower(a.data))
        .slice(0, 8),
    [game]
  )
  const econ = useMemo(
    () =>
      Object.values(game.territories)
        .sort((a, b) => b.data.gdp - a.data.gdp)
        .slice(0, 8),
    [game]
  )

  const jump = (t) => {
    dispatch({ type: 'select', name: t.name })
    setUi((u) => ({ ...u, tab: 'intel' }))
  }

  return (
    <>
      <section>
        <div className="panel-title">
          <Icon name="chart" size={14} /> Top military powers
        </div>
        <div className="card mt8" style={{ padding: 6 }}>
          {mil.map((t, i) => (
            <button key={t.name} className="btn btn--ghost" style={{ width: '100%', justifyContent: 'space-between' }} onClick={() => jump(t)}>
              <span className="row" style={{ gap: 8 }}>
                <span className="num muted">{i + 1}</span>
                <span className="owner-dot" style={{ background: territoryColor(game, t) }} />
                {t.name}
              </span>
              <span className="small num warn">{fmt(milPower(t.data))}</span>
            </button>
          ))}
        </div>
      </section>

      <section>
        <div className="panel-title">
          <Icon name="credits" size={14} /> Top economies (GDP)
        </div>
        <div className="card mt8" style={{ padding: 6 }}>
          {econ.map((t, i) => (
            <button key={t.name} className="btn btn--ghost" style={{ width: '100%', justifyContent: 'space-between' }} onClick={() => jump(t)}>
              <span className="row" style={{ gap: 8 }}>
                <span className="num muted">{i + 1}</span>
                <span className="owner-dot" style={{ background: territoryColor(game, t) }} />
                {t.name}
              </span>
              <span className="small num ok">${fmt(t.data.gdp)}B</span>
            </button>
          ))}
        </div>
      </section>
    </>
  )
}
