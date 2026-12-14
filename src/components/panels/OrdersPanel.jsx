import { useState } from 'react'
import { Icon } from '../../ui/Icons.jsx'
import { UNITS, UNIT_KEYS, armyCount } from '../../game/units.js'
import {
  abandonAttack, withdrawDefense, select, formatDate,
} from '../../game/engine.js'
import { fmtSpend } from '../../ui/bits.jsx'
import { playerColor } from '../../ui/colors.js'
import { totalAtk, totalDef } from '../../game/formulas.js'
import { neighborsOf } from '../../game/geo.js'
import { UPGRADES } from '../../game/config.js'
import { MISSILE_TIERS } from '../../game/missiles.js'

export default function OrdersPanel({ game, human, dispatch, setUi }) {
  const battles = Object.values(game.battles).filter((b) => b.state === 'active')
  const orders = game.orders
  const history = game.history || []

  return (
    <>
      <section>
        <div className="panel-title">
          <Icon name="sword" size={14} /> Live battles
          {battles.length > 0 && <span className="chip chip--danger" style={{ marginLeft: 6 }}>{battles.length}</span>}
        </div>
        {battles.length === 0 ? (
          <div className="empty mt8">
            <Icon name="shield" size={22} />
            <div>No battle raging right now.</div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
            {battles.map((b) => (
              <BattleCard key={b.id} b={b} game={game} human={human} dispatch={dispatch} setUi={setUi} />
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="panel-title">
          <Icon name="clock" size={14} /> Orders in progress
          {orders.length > 0 && <span className="chip chip--info" style={{ marginLeft: 6 }}>{orders.length}</span>}
        </div>
        {orders.length === 0 ? (
          <div className="empty mt8">
            <Icon name="list" size={22} />
            <div>Nothing queued. Recruit units, start works or march troops.</div>
          </div>
        ) : (
          <div className="card mt8" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {orders.map((o) => {
              const pct = Math.max(0, Math.min(100, (1 - o.daysLeft / o.totalDays) * 100))
              const label =
                o.kind === 'recruit'
                  ? `Recruit ${UNITS[o.unit].name} — ${o.territory}`
                  : o.kind === 'upgrade'
                    ? `${UPGRADES[o.up].name} — ${o.territory}`
                    : o.kind === 'missile'
                      ? `${MISSILE_TIERS[o.tier].name} in flight → ${o.to}`
                      : o.kind === 'missileBuild'
                        ? `Build ${MISSILE_TIERS[o.tier].name} — ${o.territory}`
                        : o.kind === 'bmdBuild'
                          ? `Missile defence → L${(game.territories[o.territory]?.bmd || 0) + 1} — ${o.territory}`
                          : `March ${o.from} → ${o.to} (${armyCount(o.army)} u.)`
              const icon =
                o.kind === 'recruit'
                  ? UNITS[o.unit].icon
                  : o.kind === 'upgrade'
                    ? UPGRADES[o.up].icon
                    : o.kind === 'missile'
                      ? 'target'
                      : o.kind === 'missileBuild'
                        ? 'bolt'
                        : o.kind === 'bmdBuild'
                          ? 'shield'
                          : 'move'
              return (
                <div key={o.id}>
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                    <span className="row small" style={{ gap: 6 }}>
                      <Icon name={icon} size={14} className={o.owner === human?.id ? 'info' : 'muted'} />
                      <span style={{ color: o.owner === human?.id ? undefined : playerColor(game.players[o.owner]) }}>
                        {game.players[o.owner].name}: {label}
                      </span>
                    </span>
                    <span className="small num warn">{Math.max(1, Math.ceil(o.daysLeft))}d</span>
                  </div>
                  <div className="progress">
                    <div className="progress__bar" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section>
        <div className="panel-title">
          <Icon name="book" size={14} /> Battle history
          {history.length > 0 && (
            <span className="chip chip--info" style={{ marginLeft: 6 }}>{history.length}</span>
          )}
        </div>
        {history.length === 0 ? (
          <div className="empty mt8">
            <Icon name="sword" size={22} />
            <div>No battles recorded yet — finished wars are kept here (last 50).</div>
          </div>
        ) : (
          <div className="card mt8" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {history.slice(0, 20).map((h, i) => {
              const atk = game.players[h.attacker]
              const def = game.players[h.defender]
              const OUTCOMES = {
                attacker: { label: '🚩 Conquered', cls: 'chip--ok' },
                defender: { label: '🏳️ Defense held', cls: 'chip--warn' },
                withdrawn: { label: '↩ Attacker withdrew', cls: '' },
                fled: { label: '🏃 Garrison evacuated', cls: 'chip--warn' },
                nuclear: { label: '☢ Nuclear response', cls: 'chip--danger' },
                annulled: { label: '⚔ Annulled', cls: '' },
              }
              const oc = OUTCOMES[h.winner] || { label: h.winner, cls: '' }
              return (
                <div key={`${h.id}-${h.day}-${i}`} style={{ borderTop: i > 0 ? '1px solid var(--line-soft)' : undefined, paddingTop: i > 0 ? 8 : 0 }}>
                  <div className="row row--wrap small" style={{ gap: 8 }}>
                    <span className="chip">{formatDate(h.day)}</span>
                    <span className="row" style={{ gap: 5, minWidth: 0 }}>
                      <span className="owner-dot" style={{ background: playerColor(atk) }} />
                      {atk.name}
                      <Icon name="arrowR" size={12} className="muted" />
                      <span className="owner-dot" style={{ background: playerColor(def) }} />
                      {def.name}
                    </span>
                    <b>{h.to}</b>
                    <span className={`chip ${oc.cls}`}>{oc.label}</span>
                    <span className="muted num">{h.rounds} rd</span>
                    <span className="danger">−{h.aLost ?? '?'} / −{h.dLost ?? '?'}</span>
                  </div>
                  <div className="small muted mt4" style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                    <span>⚔ {atk.name}: {fmtSpend(h.spendA)}</span>
                    <span>🛡 {def.name}: {fmtSpend(h.spendD)}</span>
                  </div>
                </div>
              )
            })}
            {history.length > 20 && (
              <div className="small muted">… {history.length - 20} older battles</div>
            )}
          </div>
        )}
      </section>
    </>
  )
}

function BattleCard({ b, game, human, dispatch, setUi }) {
  const defT = game.territories[b.to]
  const iAmAttacker = human && b.attacker === human.id
  const iAmDefender = human && b.defender === human.id
  const [dest, setDest] = useState('')

  const retreatOptions =
    iAmDefender
      ? neighborsOf(b.to).filter((n) => {
          const t = game.territories[n]
          return t && t.owner === b.defender && !Object.values(game.battles).some((x) => x.to === n)
        })
      : []

  const lastRound = b.rounds[b.rounds.length - 1]

  const goWatch = () => {
    dispatch((g) => select(g, b.to))
    setUi((u) => ({
      ...u,
      tab: 'territory',
      focus: { name: b.to, seq: (u.focus?.seq || 0) + 1 },
    }))
  }

  return (
    <div className="card" style={{ borderColor: iAmAttacker || iAmDefender ? '#f5a524' : undefined }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="row" style={{ gap: 6, fontWeight: 600 }}>
          <span className="owner-dot" style={{ background: playerColor(game.players[b.attacker]) }} />
          {game.players[b.attacker].name}
          <Icon name="arrowR" size={14} className="muted" />
          <span className="owner-dot" style={{ background: playerColor(game.players[b.defender]) }} />
          {game.players[b.defender].name}
        </span>
        <button className="btn btn--sm btn--ghost" onClick={goWatch}>
          <Icon name="target" size={13} /> {b.to}
        </button>
      </div>

      {(() => {
        const incoming = game.orders.filter((o) => o.kind === 'missile' && o.to === b.to)
        if (!incoming.length) return null
        const days = Math.min(...incoming.map((o) => Math.max(0, Math.ceil(o.daysLeft))))
        return (
          <div className="small row mt4" style={{ gap: 6, color: '#f5a524' }}>
            <Icon name="target" size={13} />
            {[...new Set(incoming.map((o) => MISSILE_TIERS[o.tier].name))].join(', ')}{' '}
            in flight → lands on {b.to} in {days === 0 ? 'this turn' : `${days}d`}
          </div>
        )
      })()}

      {(() => {
        const fireA = totalAtk(b.a) + totalDef(b.a)
        const fireD = totalAtk(defT.army) + totalDef(defT.army)
        const total = Math.max(1, fireA + fireD)
        const adv =
          fireA > fireD * 1.15
            ? { text: 'Attacker advantage', cls: 'ok' }
            : fireD > fireA * 1.15
              ? { text: 'Defender advantage', cls: 'danger' }
              : { text: 'Contested', cls: 'warn' }
        return (
          <div style={{ marginTop: 8 }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
              <span className="small num">{fireA} power</span>
              <span className={`small ${adv.cls}`} style={{ fontWeight: 700 }}>
                {adv.text}
              </span>
              <span className="small num">{fireD} power</span>
            </div>
            <div className="strength-bars">
              <div className="strength-bar">
                <div style={{ width: `${(fireA / total) * 100}%`, background: playerColor(game.players[b.attacker]) }} />
              </div>
              <div className="strength-bar">
                <div style={{ width: `${(fireD / total) * 100}%`, background: playerColor(game.players[b.defender]) }} />
              </div>
            </div>
          </div>
        )
      })()}

      <div className="row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
        <div>
          <div className="small muted">Attackers</div>
          <div className="small">{describe(b.a)}</div>
          <div className="num" style={{ fontSize: 17, fontWeight: 600 }}>{armyCount(b.a)}</div>
        </div>
        <div className="right">
          <div className="small muted">Defenders</div>
          <div className="small">{describe(defT.army)}</div>
          <div className="num" style={{ fontSize: 17, fontWeight: 600 }}>{armyCount(defT.army)}</div>
        </div>
      </div>

      {b.rounds.length > 0 && (
        <div className="row row--wrap mt8" style={{ gap: 4 }}>
          {b.rounds.slice(-4).map((r) => (
            <span key={r.n} className="chip" title={`Round ${r.n}: attacker lost ${r.aLost}, defender lost ${r.dLost}`}>
              R{r.n} <b className="num danger">−{r.aLost}</b>
              <span className="muted">/</span>
              <b className="num">−{r.dLost}</b>
            </span>
          ))}
        </div>
      )}
      {(b.supplyShort || b.defSupplyShort) && (
        <div className="row row--wrap mt8" style={{ gap: 4 }}>
          {b.supplyShort && (
            <span className="chip chip--danger" title="Cannot afford battle rounds — fights at −30% firepower">
              <Icon name="warn" size={12} /> Attacker arsenal dry
            </span>
          )}
          {b.defSupplyShort && (
            <span className="chip chip--danger" title="Cannot afford battle rounds — fights at −30% firepower">
              <Icon name="warn" size={12} /> Defender arsenal dry
            </span>
          )}
        </div>
      )}

      <div className="small muted mt8">
        Round {b.roundNo} · started day {Math.floor(b.startedDay) + 1}
        {lastRound && (
          <>
            {' '}· last round: −{lastRound.aLost} attackers, −{lastRound.dLost} defenders
          </>
        )}
      </div>

      {(iAmAttacker || iAmDefender) && (
        <div className="row mt8" style={{ gap: 6 }}>
          {iAmAttacker && (
            <button className="btn btn--sm btn--danger" onClick={() => dispatch((g) => abandonAttack(g, b.id))}>
              <Icon name="chevronL" size={13} /> Withdraw assault
            </button>
          )}
          {iAmDefender &&
            (retreatOptions.length > 0 ? (
              <>
                <select className="select" value={dest} onChange={(e) => setDest(e.target.value)} aria-label="Retreat destination">
                  <option value="">Retreat to…</option>
                  {retreatOptions.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <button
                  className="btn btn--sm btn--danger"
                  disabled={!dest}
                  onClick={() => dispatch((g) => withdrawDefense(g, b.id, dest))}
                  title="Abandon the territory but save the garrison"
                >
                  Evacuate garrison
                </button>
              </>
            ) : (
              <span className="small muted">No retreat route — fight to the last or fall.</span>
            ))}
        </div>
      )}
    </div>
  )
}

function describe(army) {
  const parts = UNIT_KEYS.filter((k) => army[k] > 0).map((k) => `${army[k]} ${UNITS[k].name.toLowerCase()}`)
  return parts.join(' · ') || '—'
}
