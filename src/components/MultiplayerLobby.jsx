// ============================================================
// Multiplayer section of the landing page: create a game (invite
// link generated on the spot) and browse the public lobby.
// Private games never appear in the list — only their link works.
// ============================================================
import { useCallback, useEffect, useState } from 'react'
import { Icon } from '../ui/Icons.jsx'
import { mpListGames, mpCreateGame, inviteUrl } from '../mp/api.js'
import GameModeFields from './GameModeFields.jsx'
import BalanceBadge from './BalanceBadge.jsx'
import SectCard from './SectCard.jsx'
import { FACTIONS, FACTION_TYPES } from '../data/factions.js'

const DIFFICULTIES = [
  { key: 'easy', label: 'Easy — passive neighbours' },
  { key: 'normal', label: 'Normal — they react to you' },
  { key: 'hard', label: 'Hard — aggressive, coalitions' },
]

// Hand-drawn scene: one host sharing a link that reaches other players.
const LOBBY_ART = (
  <svg viewBox="0 0 360 74" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <radialGradient id="lbGlow" cx="26%" cy="55%" r="70%">
        <stop offset="0%" stopColor="#38bdf8" stopOpacity=".3" />
        <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
      </radialGradient>
    </defs>
    <rect width="360" height="74" fill="url(#lbGlow)" />
    <g stroke="#1e3a5f" strokeWidth="1" opacity=".7">
      {Array.from({ length: 10 }, (_, i) => (
        <line key={i} x1={i * 40} y1="0" x2={i * 40} y2="74" />
      ))}
    </g>
    <g stroke="#38bdf8" strokeWidth="1.6" strokeDasharray="4 6" fill="none" opacity=".9">
      <path d="M78 37h84M216 37h58" />
    </g>
    <circle cx="52" cy="37" r="16" fill="#0d1524" stroke="#f5a524" strokeWidth="2.4" />
    <circle cx="52" cy="37" r="5" fill="#f5a524" />
    <g>
      <rect x="166" y="22" width="42" height="30" rx="7" fill="#0d1524" stroke="#7d90b2" strokeWidth="1.8" />
      <path d="M176 37h22M176 43h15" stroke="#7d90b2" strokeWidth="2" strokeLinecap="round" />
      <path d="M180 30h14" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
    </g>
    {[
      { x: 296, y: 18, c: '#3dd68c' },
      { x: 316, y: 54, c: '#ff6369' },
      { x: 274, y: 58, c: '#4d8dff' },
    ].map((n, i) => (
      <g key={i}>
        <circle cx={n.x} cy={n.y} r="11" fill="#0d1524" stroke={n.c} strokeWidth="2.2" />
        <circle cx={n.x} cy={n.y} r="3.5" fill={n.c} />
      </g>
    ))}
  </svg>
)

export default function MultiplayerLobby({ countries, auth, onOpenAuth }) {
  const [games, setGames] = useState(null) // null = loading
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState('conquest')
  const [victoryShare, setVictoryShare] = useState(0.5)
  const [sides, setSides] = useState(null)
  const [form, setForm] = useState({ name: '', isPublic: true, difficulty: 'normal', country: '', sect: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [created, setCreated] = useState(null) // { token } → invite modal
  const [copied, setCopied] = useState(false)

  const refresh = useCallback(() => {
    mpListGames()
      .then((r) => setGames(r.games || []))
      .catch(() => setGames([]))
  }, [])

  useEffect(() => {
    refresh()
    const id = setInterval(refresh, 15000) // keep the lobby fresh while browsing
    return () => clearInterval(id)
  }, [refresh])

  const create = async () => {
    if (!auth.user) {
      onOpenAuth()
      return
    }
    setBusy(true)
    setError(null)
    try {
      const r = await mpCreateGame({
        ...form,
        name: form.name.trim(),
        mode,
        sides: mode === 'battle' ? sides : null,
        victoryShare,
      })
      setCreated(r)
      refresh()
    } catch (e) {
      setError(e?.message || 'Could not create the game.')
    } finally {
      setBusy(false)
    }
  }

  const copyInvite = async () => {
    const url = inviteUrl(created.token)
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* clipboard blocked: the input below stays selectable */
    }
  }

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  // client-side filter over the (max 50) lobby entries
  const q = query.trim().toLowerCase()
  const filtered = !q
    ? games || []
    : (games || []).filter(
        (g) => g.name.toLowerCase().includes(q) || String(g.host).toLowerCase().includes(q)
      )

  return (
    <>
      <div className="setup__grid mt8">
        {/* ---------------- create ---------------- */}
        <section className="card card--flush">
          <div className="lobby-art" aria-hidden="true">
            {LOBBY_ART}
          </div>
          <div className="card__head" style={{ padding: '12px 16px 0' }}>
            <h2 className="panel-title" style={{ flex: 1 }}>
              <Icon name="users" size={14} /> Create a multiplayer game
            </h2>
          </div>

          <div className="form-field" style={{ padding: '0 16px' }}>
            <label htmlFor="mp-name">
              <span className="step-n">1</span> Game name
            </label>
            <input
              id="mp-name"
              className="input"
              type="text"
              maxLength={60}
              placeholder="Weekend war"
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
            />
          </div>

          <div className="form-field" style={{ padding: '0 16px' }}>
            <label>
              <span className="step-n">2</span> Visibility
            </label>
            <div className="row" style={{ gap: 6 }}>
              <button
                type="button"
                className={`btn ${form.isPublic ? 'btn--active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => set('isPublic', true)}
                title="Listed on this page — anyone can join"
              >
                <Icon name="globe" size={14} /> Public
              </button>
              <button
                type="button"
                className={`btn ${!form.isPublic ? 'btn--active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => set('isPublic', false)}
                title="Only people with the invite link can join"
              >
                <Icon name="link" size={14} /> Private
              </button>
            </div>
            <span className="form-hint">
              {form.isPublic
                ? 'Listed in the lobby below — anyone signed in can jump in.'
                : 'Hidden from the lobby — share the invite link instead.'}
            </span>
          </div>

          <div className="form-field" style={{ padding: '0 16px' }}>
            <label htmlFor="mp-difficulty">
              <span className="step-n">3</span> AI difficulty
            </label>
            <select
              id="mp-difficulty"
              className="select"
              value={form.difficulty}
              onChange={(e) => set('difficulty', e.target.value)}
            >
              {DIFFICULTIES.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field" style={{ padding: '0 16px' }}>
            <label htmlFor="mp-country">
              <span className="step-n">4</span> Your country
            </label>
            <select id="mp-country" className="select" value={form.country} onChange={(e) => set('country', e.target.value)}>
              <option value="">Choose your nation…</option>
              {[...countries]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
            </select>
            {/* B1: fair-play handicap notice for super-power picks */}
            <BalanceBadge country={form.country} rows={countries} />
          </div>

          {/* B2 faction: real organisations, one bonus where they operate */}
          <div className="form-field" style={{ padding: '0 16px' }}>
            <label htmlFor="mp-faction">
              <span className="step-n">5</span> Your faction (optional)
            </label>
            <select
              id="mp-faction"
              className="select"
              value={form.sect}
              onChange={(e) => set('sect', e.target.value)}
            >
              <option value="">None — you stand alone</option>
              {Object.entries(FACTION_TYPES).map(([type, meta]) => (
                <optgroup key={type} label={meta.name}>
                  {FACTIONS.filter((f) => f.type === type).map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <SectCard sect={form.sect} country={form.country} />
          </div>

          {error && <div className="banner-error" style={{ margin: '0 16px' }}>{error}</div>}

          <div className="form-field" style={{ padding: '0 16px' }}>
            <GameModeFields
              countries={countries}
              homeCountry={form.country}
              mode={mode}
              setMode={setMode}
              victoryShare={victoryShare}
              setVictoryShare={setVictoryShare}
              sides={sides}
              setSides={setSides}
            />
          </div>

          <div style={{ padding: '4px 16px 16px' }}>
            <button
              className="btn btn--primary btn--block"
              onClick={create}
              disabled={busy || !form.country}
              title={form.country ? 'Create the game and get an invite link' : 'Pick your country first'}
            >
              <Icon name="link" size={15} />
              {busy ? 'Creating…' : auth.user ? 'Create game & get invite link' : 'Sign in to create a game'}
            </button>
          </div>
        </section>

        {/* ---------------- public lobby ---------------- */}
        <section className="card">
          <div className="card__head">
            <h2 className="panel-title" style={{ flex: 1 }}>
              <Icon name="globe" size={14} /> Open games
            </h2>
            <button className="btn btn--icon btn--ghost" onClick={refresh} title="Refresh the list">
              <Icon name="refresh" size={15} />
            </button>
          </div>

          <div className="lobby-search">
            <Icon name="eye" size={14} />
            <input
              type="search"
              className="input"
              placeholder="Search by game or host…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search open games"
            />
          </div>

          {games === null ? (
            <span className="small muted">Loading the lobby…</span>
          ) : games.length === 0 ? (
            <div className="lobby-empty">
              <svg viewBox="0 0 72 56" width="76" height="60" aria-hidden="true" fill="none">
                <rect x="8" y="10" width="34" height="26" rx="6" stroke="#2c3d61" strokeWidth="2" />
                <path d="M17 22h16M17 28h10" stroke="#7d90b2" strokeWidth="2.4" strokeLinecap="round" />
                <path d="M56 14a10 10 0 0 1 0 20M56 20a4 4 0 0 1 0 8" stroke="#38bdf8" strokeWidth="2.4" strokeLinecap="round" />
                <circle cx="56" cy="24" r="2.4" fill="#f5a524" />
              </svg>
              <b>No open games yet</b>
              <span>Create the first one — your invite link works even for private games.</span>
            </div>
          ) : (
            <div className="lobby-list">
              {filtered.map((g) => (
                <div className="player-row" key={g.token}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}>{g.name}</b>
                    <span className="small muted">
                      {g.host} · {g.difficulty} · {g.players} joined · day {g.day}
                      {g.winner ? ' · finished' : ''}
                    </span>
                  </div>
                  <button
                    className="btn btn--sm"
                    disabled={g.winner}
                    onClick={() => {
                      window.location.href = `/g/${g.token}`
                    }}
                  >
                    {g.winner ? 'Over' : 'Join'}
                    {!g.winner && <Icon name="chevronR" size={13} />}
                  </button>
                </div>
              ))}
              {filtered.length === 0 && (
                <div className="small muted" style={{ textAlign: 'center', padding: '14px 0' }}>
                  No games match “{query}”.
                </div>
              )}
            </div>
          )}
          <div className="form-hint" style={{ padding: '8px 16px 14px' }}>
            Only games with someone connected are listed — invite links work anytime.
          </div>
        </section>
      </div>

      {/* ---------------- invite modal ---------------- */}
      {created && (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setCreated(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="Invite link">
            <div className="modal__head">
              <Icon name="link" size={19} className="info" />
              <h2 className="modal__title">Your game is ready</h2>
              <span className="grow" />
              <button className="btn btn--icon btn--ghost" onClick={() => setCreated(null)} title="Close (Esc)">
                <Icon name="x" size={16} />
              </button>
            </div>
            <div className="modal__body">
              <p className="small muted" style={{ marginTop: 0 }}>
                {form.isPublic
                  ? 'It is also listed in the lobby. Share this link for a direct invite:'
                  : 'It is private — only people with this link can join:'}
              </p>
              <div className="row" style={{ gap: 8 }}>
                <input
                  className="input"
                  readOnly
                  value={inviteUrl(created.token)}
                  onFocus={(e) => e.target.select()}
                  aria-label="Invite link"
                  style={{ flex: 1, fontFamily: 'var(--mono, monospace)', fontSize: 12.5 }}
                />
                <button className="btn" onClick={copyInvite}>
                  <Icon name={copied ? 'check' : 'list'} size={14} /> {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
            <div className="modal__foot">
              <button className="btn" onClick={() => setCreated(null)}>
                Close
              </button>
              <span className="grow" />
              <button
                className="btn btn--primary"
                onClick={() => {
                  window.location.href = `/g/${created.token}`
                }}
              >
                Enter the war <Icon name="chevronR" size={14} />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
