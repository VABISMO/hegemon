// ============================================================
// Side editor (B8) — assigns every country to SIDE A / SIDE B
// with live force totals so the host can calibrate the war:
//   • two side panels: counts per unit type, missiles, GDP and a
//     strength bar (same numbers everywhere via src/game/sides.js)
//   • click a country chip to move it to the other side
//   • search-to-assign for the175-country list
//   • Auto-balance (greedy), Reshuffle (random), Reset buttons
// Used by the SP setup form (collapsible) and the MP create form.
// ============================================================
import { useMemo, useState } from 'react'
import { Icon } from '../ui/Icons.jsx'
import { fmt } from '../ui/bits.jsx'
import { totalsFromData, strengthPct, autoBalance, randomSplit } from '../game/sides.js'

const UNIT_LABELS = [
  ['inf', 'Infantry'],
  ['art', 'Artillery'],
  ['tank', 'Armor'],
  ['air', 'Air'],
  ['naval', 'Fleet'],
]

export default function SideEditor({ countries, sides, onChange, defaultSides }) {
  const [query, setQuery] = useState('')

  const tA = useMemo(() => totalsFromData(countries, sides.A), [countries, sides])
  const tB = useMemo(() => totalsFromData(countries, sides.B), [countries, sides])
  const pct = useMemo(() => strengthPct(tA, tB), [tA, tB])
  const sideOf = useMemo(() => {
    const map = {}
    for (const n of sides.A) map[n] = 'A'
    for (const n of sides.B) map[n] = 'B'
    return map
  }, [sides])

  const move = (name, to) => {
    const from = sideOf[name]
    if (!from || from === to) return
    onChange({ ...sides, [from]: sides[from].filter((n) => n !== name), [to]: [...sides[to], name] })
  }

  const q = query.trim().toLowerCase()
  const matches = useMemo(() => {
    if (!q) return []
    return countries
      .filter((c) => c.name.toLowerCase().includes(q))
      .sort((a, b) => (sideOf[a.name] === 'A' ? -1 : 1) - (sideOf[b.name] === 'A' ? -1 : 1) || a.name.localeCompare(b.name))
      .slice(0, 8)
  }, [q, countries, sideOf])

  const valid = sides.A.length > 0 && sides.B.length > 0

  return (
    <div className="side-editor">
      {/* toolbar */}
      <div className="side-editor__bar">
        <button
          type="button"
          className="btn btn--sm"
          onClick={() => onChange(autoBalance(countries))}
          title="Strongest nations first, each to the weaker side"
        >
          <Icon name="refresh" size={13} /> Auto-balance
        </button>
        <button type="button" className="btn btn--sm" onClick={() => onChange(randomSplit(countries))} title="Random equal-size split">
          <Icon name="flag" size={13} /> Reshuffle
        </button>
        <button
          type="button"
          className="btn btn--sm"
          onClick={() => onChange(defaultSides || autoBalance(countries))}
          title="Back to the balanced default"
        >
          <Icon name="chevronL" size={13} /> Reset
        </button>
        <span className="grow" />
        {!valid && <span className="small danger">Both sides need at least one country</span>}
      </div>

      {/* side panels */}
      <div className="side-editor__grid">
        <SidePanel side="A" totals={tA} pct={pct.A} names={sides.A} onMove={move} />
        <SidePanel side="B" totals={tB} pct={pct.B} names={sides.B} onMove={move} />
      </div>

      {/* search-to-assign */}
      <div className="side-editor__search">
        <span className="input-icon">
          <Icon name="eye" size={14} />
          <input
            className="input"
            type="search"
            placeholder="Find a country to move…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search country to move"
          />
        </span>
        {matches.length > 0 && (
          <div className="side-editor__matches">
            {matches.map((c) => (
              <span className="chip" key={c.name}>
                {c.name}
                <span className="dim">· {sideOf[c.name] === 'A' ? 'A' : 'B'}</span>
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => {
                    move(c.name, sideOf[c.name] === 'A' ? 'B' : 'A')
                    setQuery('')
                  }}
                  title={`Move to side ${sideOf[c.name] === 'A' ? 'B' : 'A'}`}
                >
                  → {sideOf[c.name] === 'A' ? 'B' : 'A'}
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function SidePanel({ side, totals, pct, names, onMove }) {
  const color = side === 'A' ? 'var(--info)' : 'var(--danger)'
  return (
    <div className="side-panel" style={{ borderColor: side === 'A' ? 'rgba(56,189,248,.4)' : 'rgba(255,99,105,.4)' }}>
      <div className="side-panel__head">
        <span className="side-panel__badge" style={{ background: color }}>
          {side}
        </span>
        <b>Side {side}</b>
        <span className="dim">{totals.countries} countries</span>
        <span className="grow" />
        <b className="num" style={{ color }}>
          {pct}%
        </b>
      </div>

      {/* strength bar */}
      <div className="strength-bar" title="Share of combined military strength">
        <div
          style={{
            width: `${pct}%`,
            background: side === 'A' ? 'linear-gradient(90deg,#38bdf8,#2f7fe8)' : 'linear-gradient(90deg,#ff6369,#e5484d)',
          }}
        />
      </div>

      {/* the numbers */}
      <div className="side-panel__nums">
        {UNIT_LABELS.map(([k, label]) => (
          <span key={k} title={`${label} on this side`}>
            {label} <b className="num">{fmt(totals.army[k])}</b>
          </span>
        ))}
        <span title="Missiles in stock">
          <Icon name="target" size={11} /> <b className="num">{fmt(totals.missiles)}</b>
        </span>
        <span title="Combined GDP (billions)">
          <Icon name="credits" size={11} /> <b className="num">${fmt(Math.round(totals.gdp))}B</b>
        </span>
      </div>

      {/* country chips — click to move away */}
      <div className="side-panel__chips">
        {names.map((n) => (
          <button
            type="button"
            key={n}
            className="side-chip"
            onClick={() => onMove(n, side === 'A' ? 'B' : 'A')}
            title={`Move ${n} to side ${side === 'A' ? 'B' : 'A'}`}
          >
            {n} <span className="side-chip__x">×</span>
          </button>
        ))}
        {names.length === 0 && <span className="small muted">No countries — assign some from the other side.</span>}
      </div>
    </div>
  )
}
