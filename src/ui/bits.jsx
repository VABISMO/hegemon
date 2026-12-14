import { useState } from 'react'
import { Icon } from './Icons.jsx'
import { RESOURCE_MAP } from '../game/formulas.js'
import { UNITS, armyCount } from '../game/units.js'

export function ResIcon({ k, size = 14 }) {
  const r = RESOURCE_MAP[k]
  return <Icon name={r ? r.icon : 'dot'} size={size} />
}

export function ResLabel({ k }) {
  const r = RESOURCE_MAP[k]
  return r ? r.name : k
}

/** Cost list with red highlight for resources you cannot pay. */
export function CostList({ cost, res, size = 12 }) {
  return (
    <div className="costs">
      {Object.entries(cost).map(([k, v]) => {
        const short = res && (res[k] || 0) < v
        return (
          <span key={k} className={`cost ${short ? 'cost--short' : ''}`} title={`${RESOURCE_MAP[k]?.name || k}: ${v}`}>
            <ResIcon k={k} size={size} />
            {v}
          </span>
        )
      })}
    </div>
  )
}

export function UnitGlyph({ k, size = 16, className = '' }) {
  const u = UNITS[k]
  return <Icon name={u ? u.icon : 'dot'} size={size} className={className} />
}

export function unitLine(army) {
  const parts = Object.keys(UNITS).filter((k) => army[k] > 0)
  if (!parts.length) return 'empty'
  return parts.map((k) => `${army[k]} ${UNITS[k].name.toLowerCase()}`).join(' · ')
}

export function totalUnits(army) {
  return armyCount(army)
}

/**
 * Compact spend line: { cereal: 12, credits: 3 } → "12 Cereal · 3 cr".
 * @param {Record<string, number>|null|undefined} sp resource amounts
 * @returns {string}
 */
export function fmtSpend(sp) {
  if (!sp) return '—'
  const parts = Object.entries(sp)
    .filter(([, v]) => v >= 1)
    .map(([k, v]) => `${Math.round(v)} ${k === 'credits' ? 'cr' : RESOURCE_MAP[k]?.name || k}`)
  return parts.length ? parts.join(' · ') : '—'
}

export function fmt(n) {
  const v = Math.round(n)
  if (v >= 10000) return `${(v / 1000).toFixed(1)}k`
  return String(v)
}

/**
 * Collapsible sidebar section: a clickable title bar with a chevron.
 * Keeps long panels (Country tab) manageable without hiding info.
 * @param {{title: string, defaultOpen?: boolean, children?: any, right?: any}} props
 * @returns {JSX.Element}
 */
export function Section({ title, defaultOpen = true, children, right = null }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className={`section ${open ? 'section--open' : ''}`}>
      <button
        type="button"
        className="panel-title section__head"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="chevronD" size={13} className={`section__chev ${open ? 'section__chev--open' : ''}`} />
        <span>{title}</span>
        <span className="grow" />
        {right}
      </button>
      {open && children}
    </section>
  )
}
