// ============================================================
// Multiplayer join screen — shown for an invite link before you
// have a seat: game info, who is already in, and a country picker
// where occupied nations are disabled. Picking a country chooses
// your side of the war (in Battle mode, your side).
// ============================================================
import { useMemo, useState } from 'react'
import { Logo } from '../ui/Logo.jsx'
import { Icon } from '../ui/Icons.jsx'
import { playerColor } from '../ui/colors.js'
import { mpJoinGame } from '../mp/api.js'
import { totalsFromData, strengthPct } from '../game/sides.js'
import BalanceBadge from './BalanceBadge.jsx'
import SectCard from './SectCard.jsx'
import { FACTIONS, FACTION_TYPES } from '../data/factions.js'

export default function JoinScreen({ meta, data, auth, onOpenAuth, onJoined, onLeave }) {
  const countries = data?.countries || []
  const taken = useMemo(() => new Set(meta.taken || []), [meta])
  const [pick, setPick] = useState('')
  const [pickSect, setPickSect] = useState('') // B2 faction ('' = none)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const options = useMemo(
    () => [...countries].sort((a, b) => a.name.localeCompare(b.name)),
    [countries]
  )

  const seated = meta.players || []
  const full = seated.length >= 175
  const ready = !!pick && !taken.has(pick) && !busy && !meta.winner

  const join = async () => {
    if (!auth.user) {
      onOpenAuth()
      return
    }
    setBusy(true)
    setError(null)
    try {
      const r = await mpJoinGame(meta.token, pick, pickSect)
      onJoined(r)
    } catch (e) {
      setError(e?.message || 'Could not join the game.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Join multiplayer game">
      <div className="modal">
        <div className="modal__head">
          <Logo size={26} idPrefix="join" />
          <h2 className="modal__title">{meta.name}</h2>
          <span className="grow" />
          <button className="btn btn--icon btn--ghost" onClick={onLeave} title="Back to the home screen">
            <Icon name="x" size={16} />
          </button>
        </div>

        <div className="modal__body">
          <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
            <span className="chip" title="Difficulty">
              <Icon name="sword" size={13} /> {meta.difficulty}
            </span>
            <span className="chip" title="Current day">
              <Icon name="clock" size={13} /> day {meta.day}
            </span>
            <span className="chip" title="Players seated">
              <Icon name="users" size={13} /> {seated.length} joined
            </span>
            <span className="chip" title="Host">
              <Icon name="flag" size={13} /> {meta.host}
            </span>
          </div>

          {meta.mode === 'battle' && meta.sides && (data?.countries?.length || 0) > 0 && (
            <div className="join-sides mt8">
              {(() => {
                const tA = totalsFromData(data.countries, meta.sides.A)
                const tB = totalsFromData(data.countries, meta.sides.B)
                const pct = strengthPct(tA, tB)
                return ['A', 'B'].map((sd) => {
                  const t = sd === 'A' ? tA : tB
                  const color = sd === 'A' ? 'var(--info)' : 'var(--danger)'
                  const seatedHere = (meta.players || []).filter((p) => p.side === sd)
                  return (
                    <div className="side-panel" key={sd} style={{ padding: '9px 11px' }}>
                      <div className="side-panel__head" style={{ fontSize: 13.5 }}>
                        <span className="side-panel__badge" style={{ background: color }}>
                          {sd}
                        </span>
                        <b>Side {sd}</b>
                        <span className="grow" />
                        <b className="num" style={{ color }}>
                          {pct[sd]}%
                        </b>
                      </div>
                      <div className="strength-bar">
                        <div
                          style={{
                            width: `${pct[sd]}%`,
                            background: sd === 'A' ? 'linear-gradient(90deg,#38bdf8,#2f7fe8)' : 'linear-gradient(90deg,#ff6369,#e5484d)',
                          }}
                        />
                      </div>
                      <div className="small dim">
                        {t.countries} countries · {t.units.toLocaleString()} units · {t.missiles.toLocaleString()} missiles
                      </div>
                      <div className="row row--wrap" style={{ gap: 4 }}>
                        {seatedHere.length === 0 && <span className="small muted">no commander yet</span>}
                        {seatedHere.map((p) => (
                          <span className="chip" key={p.country} style={{ fontSize: 10.5 }}>
                            <span className="owner-dot" style={{ background: playerColor({ colorIdx: p.colorIdx }) }} />
                            {p.country}
                          </span>
                        ))}
                      </div>
                    </div>
                  )
                })
              })()}
            </div>
          )}

          {meta.winner ? (
            <p className="small muted mt8">That war is already over — nothing left to join.</p>
          ) : (
            <>
              <div className="form-field mt8">
                <label htmlFor="join-country">Command this country</label>
                <select
                  id="join-country"
                  className="select"
                  value={pick}
                  onChange={(e) => setPick(e.target.value)}
                  disabled={full}
                >
                  <option value="">{full ? 'Every nation is taken' : 'Choose a free country…'}</option>
                  {options.map((c) => (
                    <option key={c.name} value={c.name} disabled={taken.has(c.name)}>
                      {c.name}
                      {taken.has(c.name) ? ' — taken' : ''}
                    </option>
                  ))}
                </select>
                {/* B1: fair-play handicap notice for super-power picks */}
                <BalanceBadge country={pick} rows={countries} />
                <span className="form-hint">
                  Occupied nations are disabled — whoever holds a country commands it until the
                  end of the war.
                </span>
              </div>

              {/* B2 faction: optional, bonus only where the network operates */}
              <div className="form-field mt8">
                <label htmlFor="join-faction">Your faction (optional)</label>
                <select
                  id="join-faction"
                  className="select"
                  value={pickSect}
                  onChange={(e) => setPickSect(e.target.value)}
                  disabled={full}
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
                <SectCard sect={pickSect} country={pick} />
              </div>

              {seated.length > 0 && (
                <div className="mt8">
                  <div className="panel-title">
                    <Icon name="users" size={13} /> Already at war
                  </div>
                  <div className="row mt4" style={{ gap: 6, flexWrap: 'wrap' }}>
                    {seated.map((p) => (
                      <span className="chip" key={p.country}>
                        <span
                          style={{
                            width: 9,
                            height: 9,
                            borderRadius: 3,
                            background: playerColor({ colorIdx: p.colorIdx }),
                            display: 'inline-block',
                          }}
                        />
                        {p.country} · {p.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {error && <div className="banner-error mt8">{error}</div>}
            </>
          )}
        </div>

        <div className="modal__foot">
          <button className="btn" onClick={onLeave}>
            Leave
          </button>
          <span className="grow" />
          {meta.winner ? (
            <button className="btn btn--primary" onClick={onLeave}>
              Back home
            </button>
          ) : auth.user ? (
            <button className="btn btn--primary" onClick={join} disabled={!ready}>
              <Icon name="sword" size={15} />
              {busy ? 'Joining…' : pick ? `Join as ${pick}` : 'Join the war'}
            </button>
          ) : (
            <button className="btn btn--primary" onClick={onOpenAuth}>
              <Icon name="users" size={15} /> Sign in to join
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
