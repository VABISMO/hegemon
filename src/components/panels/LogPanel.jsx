import { useState } from 'react'
import { Icon } from '../../ui/Icons.jsx'

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'war', label: 'War', kinds: ['battle', 'conquest'] },
  { key: 'economy', label: 'Economy', kinds: ['economy', 'recruit', 'move'] },
  { key: 'diplomacy', label: 'Diplomacy', kinds: ['diplomacy'] },
  { key: 'system', label: 'System', kinds: ['system'] },
]

export default function LogPanel({ game }) {
  const [filter, setFilter] = useState('all')
  const f = FILTERS.find((x) => x.key === filter)

  const rows = game.log.filter((l) => !f.kinds || f.kinds.includes(l.kind))

  return (
    <>
      <div className="row row--wrap">
        {FILTERS.map((x) => (
          <button
            key={x.key}
            className={`btn btn--sm ${filter === x.key ? 'btn--active' : ''}`}
            onClick={() => setFilter(x.key)}
          >
            {x.label}
          </button>
        ))}
        <span className="grow" />
        <span className="small muted num">{rows.length} entries</span>
      </div>

      <div>
        {rows.length === 0 && <div className="empty">Nothing here yet.</div>}
        {rows.map((l) => (
          <div key={l.id} className={`log-line log-line--${l.kind}`}>
            <span className="log-line__day">D{Math.floor(l.day) + 1}</span>
            <span>{l.text}</span>
          </div>
        ))}
      </div>

      <div className="small muted">
        <Icon name="info" size={12} /> Newest first. Log keeps the last 300 events.
      </div>
    </>
  )
}
