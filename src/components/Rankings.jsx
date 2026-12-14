// ============================================================
// Landing rankings — public leaderboard built from stored games.
// Three views behind one segmented control:
//   Top players · Top countries · Matches (cards → detail sheet)
// Data: GET /api/rankings (no auth — visitors see it too).
// ============================================================
import { useEffect, useState } from 'react'
import { Icon } from '../ui/Icons.jsx'
import { playerColor } from '../ui/colors.js'

const TABS = [
  { key: 'players', label: 'Top players', icon: 'users' },
  { key: 'countries', label: 'Top countries', icon: 'globe' },
  { key: 'matches', label: 'Matches', icon: 'list' },
]

const MEDALS = ['#f5a524', '#a3b4d1', '#cd7f4a'] // gold · silver · bronze

function rankRow(list, render, keyOf) {
  return list.slice(0, 10).map((row, i) => (
    <div className="rank-row" key={keyOf(row, i)}>
      <span className="rank-row__pos" style={i < 3 ? { color: MEDALS[i], borderColor: MEDALS[i] } : undefined}>
        {i + 1}
      </span>
      {render(row, i)}
      <span className="rank-row__rate">
        <span className="rank-row__bar">
          <span style={{ width: `${row.played ? Math.round((row.wins / row.played) * 100) : 0}%` }} />
        </span>
        <b>{row.played ? Math.round((row.wins / row.played) * 100) : 0}%</b>
      </span>
    </div>
  ))
}

export default function Rankings() {
  const [tab, setTab] = useState('players')
  const [data, setData] = useState(undefined) // undefined = loading
  const [sheet, setSheet] = useState(null) // match detail

  useEffect(() => {
    let alive = true
    fetch('/api/rankings', { headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => alive && setData(j))
      .catch(() => alive && setData({ players: [], countries: [], matches: [] }))
    return () => {
      alive = false
    }
  }, [])

  const loading = data === undefined
  const players = data?.players || []
  const countries = data?.countries || []
  const matches = data?.matches || []
  const empty = !loading && (tab === 'players' ? players : tab === 'countries' ? countries : matches).length === 0

  return (
    <>
      <div className="rank-tabs" role="tablist" aria-label="Rankings">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            className={`rank-tab ${tab === t.key ? 'is-on' : ''}`}
            onClick={() => setTab(t.key)}
          >
            <Icon name={t.icon} size={14} /> {t.label}
          </button>
        ))}
      </div>

      <div className="rank-panel">
        {loading && <span className="small muted">Loading rankings…</span>}

        {!loading && empty && (
          <div className="rank-empty">
            <Icon name="trophy" size={22} />
            <b>No wars recorded yet</b>
            <span>Leaderboards fill in as games are played — be the first commander on top.</span>
          </div>
        )}

        {!loading && !empty && tab === 'players' && (
          <>
          <div className="rank-list">
            {rankRow(
              players,
              (p, i) => (
                <span className="rank-row__name">
                  <span className="owner-dot" style={{ background: playerColor({ colorIdx: i + 1, id: -1 }) }} />
                  {p.name}
                  <span className="rank-row__meta">{p.played} played · {p.wins} wins</span>
                </span>
              ),
              (p, i) => `p${i}-${p.name}`
            )}
          </div>
          {players.length > 10 && (
            <div className="rank-more">showing the top10 of {players.length} commanders</div>
          )}
          </>
        )}

        {!loading && !empty && tab === 'countries' && (
          <>
          <div className="rank-list">
            {rankRow(
              countries,
              (c, i) => (
                <span className="rank-row__name">
                  <span className="owner-dot" style={{ background: playerColor({ colorIdx: i + 5, id: -1 }) }} />
                  {c.country}
                  <span className="rank-row__meta">{c.played} played · {c.wins} wins</span>
                </span>
              ),
              (c, i) => `c${i}-${c.country}`
            )}
          </div>
          {countries.length > 10 && (
            <div className="rank-more">showing the top10 of {countries.length} nations</div>
          )}
          </>
        )}

        {!loading && !empty && tab === 'matches' && (
          <div className="match-grid">
            {matches.map((m) => (
              <button className="match-card" key={m.token} onClick={() => setSheet(m)}>
                <span className="match-card__top">
                  <b>{m.name}</b>
                  <span className={`match-card__state ${m.finished ? 'is-done' : 'is-live'}`}>
                    {m.finished ? 'finished' : `day ${m.day}`}
                  </span>
                </span>
                <span className="match-card__meta">
                  <Icon name="users" size={12} /> {m.players.length} · {m.difficulty} ·{' '}
                  {m.battles} battles
                </span>
                <span className="match-card__foot">
                  {m.winner ? (
                    <>
                      <Icon name="trophy" size={12} /> <b>{m.winner}</b> won
                    </>
                  ) : (
                    <>
                      <Icon name="clock" size={12} /> in progress
                    </>
                  )}
                  <span className="grow" />
                  {m.createdAt ? new Date(m.createdAt).toLocaleDateString() : ''}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* match detail sheet */}
      {sheet && (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setSheet(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="Match details">
            <div className="modal__head">
              <Icon name="list" size={18} className="info" />
              <h2 className="modal__title">{sheet.name}</h2>
              <span className="grow" />
              <button className="btn btn--icon btn--ghost" onClick={() => setSheet(null)} title="Close (Esc)">
                <Icon name="x" size={16} />
              </button>
            </div>
            <div className="modal__body">
              <div className="row row--wrap" style={{ gap: 6 }}>
                <span className={`chip ${sheet.finished ? 'chip--ok' : 'chip--info'}`}>
                  <Icon name={sheet.finished ? 'trophy' : 'clock'} size={12} />
                  {sheet.finished ? `won by ${sheet.winner}` : `in progress · day ${sheet.day}`}
                </span>
                <span className="chip">{sheet.difficulty}</span>
                <span className="chip">
                  <Icon name="sword" size={12} /> {sheet.battles} battles
                </span>
                <span className="chip">
                  <Icon name="flag" size={12} /> host {sheet.host}
                </span>
                <span className="chip">
                  <Icon name={sheet.isPublic ? 'globe' : 'link'} size={12} /> {sheet.isPublic ? 'public' : 'private'}
                </span>
                {sheet.createdAt && (
                  <span className="chip">
                    <Icon name="clock" size={12} /> {new Date(sheet.createdAt).toLocaleDateString()}
                  </span>
                )}
              </div>

              <div className="panel-title mt12">
                <Icon name="users" size={13} /> Commanders
              </div>
              <div className="sheet-players">
                {sheet.players.map((p) => (
                  <span className="chip" key={p.country}>
                    <span className="owner-dot" style={{ background: playerColor({ colorIdx: p.colorIdx, id: -1 }) }} />
                    {p.country}
                    <span className="dim">· {p.name}</span>
                    {sheet.winner === p.country && <Icon name="trophy" size={12} style={{ color: '#f5a524' }} />}
                  </span>
                ))}
              </div>
            </div>
            <div className="modal__foot">
              <button className="btn btn--primary" onClick={() => setSheet(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
