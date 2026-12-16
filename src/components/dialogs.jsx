import { useMemo, useState } from 'react'
import { Icon } from '../ui/Icons.jsx'
import { CostList, ResIcon, fmt } from '../ui/bits.jsx'
import { UNITS, UNIT_KEYS, armyCount } from '../game/units.js'
import { estimateAttack, travelDays, autoCommitForce } from '../game/engine.js'
import { marchCost, shortOf } from '../game/logistics.js'
import { RESOURCE_MAP } from '../game/formulas.js'
import { relationBetween } from '../game/alliances.js'
import { isLandlocked } from '../game/geo.js'
import { isNuclear } from '../game/nuclear.js'
import { strikeOptions, MISSILE_TIERS, MISSILE_TIERS_LIST } from '../game/missiles.js'
import { alliancePathFor, areAllied, minOfferFor, DURATION_CHOICES, BREAK_FEE } from '../game/engine.js'
import { RESOURCES } from '../game/formulas.js'

/** compact "supplies: icon+value" line */
function SupplyLine({ cost, res }) {
  const entries = Object.entries(cost)
  if (!entries.length) return null
  const short = res ? shortOf(res, cost) : []
  return (
    <div className="costs">
      {entries.map(([k, v]) => (
        <span key={k} className={`cost ${short.includes(k) ? 'cost--short' : ''}`}>
          <ResIcon k={k} size={12} />
          {v < 10 ? v.toFixed(1) : Math.round(v)}
        </span>
      ))}
    </div>
  )
}

function Stepper({ k, value, max, onChange }) {
  const u = UNITS[k]
  return (
    <div className="stepper">
      <span className="stepper__label">
        <Icon name={u.icon} size={15} className="info" />
        {u.name}
      </span>
      <button onClick={() => onChange(Math.max(0, value - 1))} disabled={value <= 0} aria-label={`Fewer ${u.name}`}>
        −
      </button>
      <span className="stepper__val">{value}</span>
      <button onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`More ${u.name}`}>
        +
      </button>
      <button onClick={() => onChange(max)} disabled={value === max} title="All" style={{ width: 30 }}>
        MAX
      </button>
    </div>
  )
}

export function AttackDialog({ game, human, from, to, dispatch, onClose }) {
  const src = game.territories[from]
  const dst = game.territories[to]
  // default: the smallest force that still wins ~85% — the rest stays home
  const [commit, setCommit] = useState(() => autoCommitForce(game, from, to))

  const total = UNIT_KEYS.reduce((s, k) => s + commit[k], 0)
  const staying = armyCount(src.army) - total
  const odds = useMemo(
    () => (total > 0 ? estimateAttack(game, from, to, commit) : 0),
    [game, from, to, commit, total]
  )
  const oddsCls = odds >= 0.7 ? 'odds__val--good' : odds >= 0.4 ? 'odds__val--mid' : 'odds__val--bad'
  const defBonus = Math.round((0.15 + (dst.fort ? 0.25 : 0)) * 100)
  const battleHere = Object.values(game.battles).some((b) => b.state === 'active' && b.to === to)
  const noSea = isLandlocked(to)
  const humanHome = human?.home || game.players.find((p) => !p.isAI)?.home
  const allyRel = humanHome ? relationBetween(humanHome, to) : null
  // B4: a live pact (Intel → Diplomacy) is a hard gate, unlike the
  // breakable treaty blocs above
  const pacted = dst.owner !== null && areAllied(game, human?.id, dst.owner)
  const targetTrade = dst.data.trade
  const tradeTie = targetTrade && humanHome
    ? Math.max(
        targetTrade.exp.find((x) => x.name === humanHome)?.share || 0,
        targetTrade.imp.find((x) => x.name === humanHome)?.share || 0
      )
    : 0

  // war disruption: breaking a real trade flow costs credits upfront
  const humanIncome = human ? game.income[human.id]?.resources?.credits || 0 : 0
  const disruptionCost =
    tradeTie >= 4 && humanHome !== to ? Math.round((tradeTie / 100) * humanIncome * 1.5) : 0

  const set = (k, v) => setCommit((c) => ({ ...c, [k]: v }))

  return (
    <div className="cmd-panel" role="dialog" aria-label="Attack">
      <div className="cmd-panel__head">
        <Icon name="sword" size={17} className="danger" />
        {from} → {to}
        <button className="btn btn--icon btn--ghost" onClick={onClose} title="Cancel (Esc)">
          <Icon name="x" size={15} />
        </button>
      </div>

      <div className="cmd-panel__body">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="small dim">Defender</span>
          <span className="small">
            <span className="owner-dot" style={{ background: dst.owner !== null ? ['#e5484d', '#4d8dff', '#30c48d', '#f5a524'][dst.owner] : '#7d90b2' }} />{' '}
            {dst.owner !== null ? game.players[dst.owner].name : 'Neutral'} · {armyCount(dst.army)} u. · +{defBonus}% def
          </span>
        </div>

        <div className="small dim">Commit forces — the rest stay in {from}:</div>
        {UNIT_KEYS.map((k) => (
          <Stepper key={k} k={k} value={noSea && k === 'naval' ? 0 : commit[k]} max={noSea && k === 'naval' ? 0 : src.army[k]} onChange={(v) => set(k, v)} />
        ))}
        {noSea && src.army.naval > 0 && (
          <div className="small muted">
            <Icon name="ship" size={13} /> {to} is landlocked — your {src.army.naval} fleets stay home.
          </div>
        )}

        {dst.owner !== null && game.players[dst.owner]?.home === to && isNuclear(to) && (
          <div className="auth-error">
            <Icon name="warn" size={13} /> ☢ {to} is a nuclear power&rsquo;s heartland — the
            response will annihilate your assault.
          </div>
        )}
        {allyRel === 'treaty' && (
          <div className="auth-error" style={{ borderColor: 'var(--danger)' }}>
            <Icon name="warn" size={13} /> {to} is a <b>treaty ally</b> — attacking breaks your
            defence pact. The world will treat you as a pariah.
          </div>
        )}
        {pacted && (
          <div className="auth-error" style={{ borderColor: 'var(--ok)', background: 'rgba(61,214,140,0.1)', color: 'var(--ok)' }}>
            <Icon name="link" size={13} /> {to} is your <b>alliance partner</b> — attacks are
            refused while the pact holds. Break it in Intel → Diplomacy first.
          </div>
        )}
        {allyRel === 'solidarity' && (
          <div className="auth-error" style={{ borderColor: 'var(--accent)', background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <Icon name="warn" size={13} /> {to} shares your political bloc — attacking it is
            almost unthinkable for your government.
          </div>
        )}
        {disruptionCost > 0 && (
          <div className="auth-error" style={{ borderColor: 'var(--accent)', background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <Icon name="chart" size={13} /> War disruption: breaking this trade costs{' '}
            <b>{disruptionCost} credits</b> upfront.
          </div>
        )}
        {tradeTie >= 5 && allyRel !== 'treaty' && (
          <div className="auth-error" style={{ borderColor: 'var(--accent)', background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <Icon name="warn" size={13} /> Commercial warning: {humanHome} trades {tradeTie}% with{' '}
            {to} — war disrupts that flow and your economy.
          </div>
        )}
        {battleHere && (
          <div className="auth-error">
            <Icon name="warn" size={13} /> A battle is already raging on {to}. Send reinforcements
            with the <b>Reinforce</b> (move) action instead of a second assault.
          </div>
        )}

        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="small muted">
            <Icon name="shield" size={13} /> staying home as garrison
          </span>
          <b className="num">{staying}</b>
        </div>

        <div className="odds">
          <Icon name="target" size={20} className={odds >= 0.7 ? 'ok' : odds >= 0.4 ? 'warn' : 'danger'} />
          <div>
            <div className={`odds__val ${oddsCls}`}>{Math.round(odds * 100)}% win chance</div>
            <div className="small muted">simulated {total} units vs garrison · 1 round / 4 game-days</div>
            {/* strategic missiles — fireable straight from the attack panel */}
            {(() => {
              const opts = strikeOptions(game, human.id, to)
              if (opts.length) {
                const best = {}
                for (const o of opts) if (!best[o.tier] || o.stock > best[o.tier].stock) best[o.tier] = o
                return (
                  <>
                  {allyRel && (
                    <div className="small danger" style={{ marginTop: 4, fontSize: 11.5, lineHeight: 1.35 }}>
                      ⚠ {to} is your treaty ally — striking breaks the pact; the world treats you as a pariah.
                    </div>
                  )}
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
                    {MISSILE_TIERS_LIST.filter((k) => best[k]).map((k) => (
                      <button
                        key={k}
                        className="btn btn--sm"
                        onClick={() => dispatch({ type: 'missile', from: best[k].from, to, tier: k })}
                        title={`Fire ${MISSILE_TIERS[k].name} from ${best[k].from}`}
                      >
                        <Icon name={MISSILE_TIERS[k].icon} size={13} />
                        {MISSILE_TIERS[k].name} ×
                        {opts.filter((o) => o.tier === k).reduce((n, o) => n + o.stock, 0)}
                      </button>
                    ))}
                  </div>
                  </>
                )
              }
              // no options: explain WHY (nuclear refusal vs simply no stock/range)
              const dstOwner = dst?.owner != null ? game.players[dst.owner] : null
              const nukeRefused = isNuclear(to) && !!dstOwner && dstOwner.home === to
              return (
                <div className="small muted" style={{ marginTop: 4, fontSize: 11.5, lineHeight: 1.35 }}>
                  {pacted
                    ? 'Strikes are refused while the alliance holds — break the pact first.'
                    : nukeRefused
                      ? 'Striking a nuclear heartland invites a nuclear response — refused.'
                      : 'No missiles in range — build stock in your territory (Country tab → Missiles & air defence).'}
                </div>
              )
            })()}
          </div>
        </div>

      </div>

      <div className="cmd-panel__foot">
        <button className="btn grow" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn btn--danger grow"
          disabled={total === 0 || battleHere || pacted}
          onClick={() => {
            dispatch({ type: 'attack', from, to, commitment: commit })
            onClose()
          }}
          title={pacted ? 'Allied — break the pact first' : undefined}
        >
          <Icon name="sword" size={15} />{' '}
          {pacted ? 'Allied — refused' : battleHere ? 'Battle already raging' : 'Attack'}
        </button>
      </div>
    </div>
  )
}

export function MoveDialog({ game, human, from, to, dispatch, onClose }) {
  const src = game.territories[from]
  const [send, setSend] = useState(() => ({ ...src.army }))
  const total = UNIT_KEYS.reduce((s, k) => s + send[k], 0)
  const days = travelDays(from, to)
  const supply = marchCost(send, days)
  const short = shortOf(human?.res || {}, supply)
  const set = (k, v) => setSend((c) => ({ ...c, [k]: v }))

  // mirrors the engine guards so a refused march never fires silently
  const dest = game.territories[to]
  const active = Object.values(game.battles).filter((b) => b.state === 'active')
  const joiningAssault =
    !!dest && dest.owner !== human?.id &&
    active.some((b) => b.to === to && b.attacker === human?.id)
  const garrisonEngaged = active.some(
    (b) => b.to === from && b.defender === human?.id
  )
  const destBlocked =
    !!dest && dest.owner !== human?.id && !joiningAssault
  const blocked = garrisonEngaged || destBlocked || total === 0 || short.length > 0

  return (
    <div className="cmd-panel" role="dialog" aria-label="Move troops">
      <div className="cmd-panel__head">
        <Icon name="move" size={17} className="info" />
        {from} → {to}
        <button className="btn btn--icon btn--ghost" onClick={onClose} title="Cancel (Esc)">
          <Icon name="x" size={15} />
        </button>
      </div>

      <div className="cmd-panel__body">
        {garrisonEngaged && (
          <div className="small" style={{ color: 'var(--danger)', marginBottom: 6 }}>
            <Icon name="warn" size={12} /> The garrison here is engaged in the battle —
            evacuate it from the War Room instead of marching it away.
          </div>
        )}
        {destBlocked && (
          <div className="small" style={{ color: 'var(--danger)', marginBottom: 6 }}>
            <Icon name="warn" size={12} /> {to} is not ours and there is no assault of ours to join there.
          </div>
        )}
        {joiningAssault && (
          <div className="small" style={{ color: 'var(--ok)', marginBottom: 6 }}>
            <Icon name="shield" size={12} /> These troops will join the live assault on {to} on arrival.
          </div>
        )}
        <div className="small dim">March units (from {armyCount(src.army)} stationed):</div>
        {UNIT_KEYS.map((k) => (
          <Stepper key={k} k={k} value={send[k]} max={src.army[k]} onChange={(v) => set(k, v)} />
        ))}

        <div className="odds">
          <Icon name="clock" size={20} className="info" />
          <div>
            <div className="odds__val odds__val--good">{days} day{days > 1 ? 's' : ''} on the road</div>
            <div className="small muted">time runs while they march — they arrive in real time</div>
          </div>
        </div>

        <div>
          <div className="small dim" style={{ marginBottom: 4 }}>
            Supplies paid upfront (rations + fuel):
          </div>
          <SupplyLine cost={supply} res={human?.res} />
          {short.length > 0 && (
            <div className="small" style={{ color: 'var(--danger)', marginTop: 4 }}>
              <Icon name="warn" size={12} /> Not enough: {short.join(', ')} — buy at the market or send fewer troops.
            </div>
          )}
        </div>
      </div>

      <div className="cmd-panel__foot">
        <button className="btn grow" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn btn--ok grow"
          disabled={blocked}
          onClick={() => {
            dispatch({ type: 'move', from, to, army: send })
            onClose()
          }}
        >
          <Icon name="move" size={15} /> March ({total})
        </button>
      </div>
    </div>
  )
}

// ------------------------------------------------------------
// B4 alliance proposal — where pacts are offered, answered and
// broken. Everything shows the SAME rules the AI obeys: an open
// path (shared sect or trade route) and the path's minimum offer.
// ------------------------------------------------------------
export function AllianceDialog({ game, human, to, dispatch, onClose }) {
  const owner = game.territories[to]?.owner
  const target = owner != null && owner !== human?.id ? game.players[owner] : null
  const [res, setRes] = useState('credits')
  const [perTurn, setPerTurn] = useState(10)
  const [days, setDays] = useState(180)

  const d = game.diplomacy || { alliances: [], proposals: [] }
  const path = target ? alliancePathFor(game, human.id, owner) : null
  const pacted = target
    ? d.alliances.find(
        (al) =>
          al.status === 'active' &&
          game.clock.day < al.untilDay &&
          ((al.a === human.id && al.b === owner) || (al.b === human.id && al.a === owner))
      )
    : null
  const pendingToThem = target
    ? d.proposals.find((p) => p.status === 'pending' && p.from === human.id && p.to === owner)
    : null
  const pendingFromThem = target
    ? d.proposals.find((p) => p.status === 'pending' && p.to === human.id && p.from === owner)
    : null

  const min = path?.ok ? minOfferFor(path.path) : 1
  const eff = Math.max(min, Math.min(999999, Math.floor(Number(perTurn) || 0)))
  const total = Math.round((eff * days) / 30)
  const afford = eff === 0 || (human.res[res] || 0) >= eff
  const form = !!target && !!path?.ok && !pacted && !pendingToThem && !pendingFromThem
  const canSend = form && afford
  const resName = (k) => RESOURCES.find((r) => r.key === k)?.name || k
  const showForm = form && (
    <>
      <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span className={`chip ${path.path === 'sect' ? 'chip--ok' : 'chip--info'}`}>
          <Icon name={path.path === 'sect' ? 'globe' : 'cart'} size={12} />{' '}
          {path.path === 'sect' ? 'SECT PATH' : 'TRADE PATH'}
        </span>
        <span className="small muted">{path.reason}</span>
      </div>

      <div className="form-field" style={{ marginTop: 4 }}>
        <label htmlFor="ally-amount">Offer per turn</label>
        <div className="row" style={{ gap: 6 }}>
          <input
            id="ally-amount"
            className="input"
            type="number"
            min={min}
            max={999999}
            value={eff}
            onChange={(e) => setPerTurn(Math.max(min, Math.floor(Number(e.target.value) || 0)))}
            style={{ width: 86 }}
          />
          <select className="select grow" value={res} onChange={(e) => setRes(e.target.value)} aria-label="Offer resource">
            {RESOURCES.map((r) => (
              <option key={r.key} value={r.key}>{r.name}</option>
            ))}
          </select>
        </div>
        <div className="form-hint">
          {path.path === 'sect'
            ? 'Kindred sects may pact for free (0 allowed).'
            : 'A trade pact needs a real offer (≥1/turn).'}
        </div>
      </div>
      <div className="form-field">
        <label htmlFor="ally-days">Duration</label>
        <select id="ally-days" className="select" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {DURATION_CHOICES.map((d0) => (
            <option key={d0} value={d0}>{d0} days ({d0 / 30} month{d0 === 30 ? '' : 's'})</option>
          ))}
        </select>
      </div>

      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="small muted">Transfer over the whole pact</span>
        <b className="num">{eff === 0 ? 'free' : `${total} ${resName(res).toLowerCase()}`}</b>
      </div>
      {!afford && (
        <div className="auth-error">
          <Icon name="warn" size={13} /> You cannot cover {eff} {resName(res).toLowerCase()} per turn.
        </div>
      )}
    </>
  )

  return (
    <div className="cmd-panel" role="dialog" aria-label="Alliance">
      <div className="cmd-panel__head">
        <Icon name="link" size={17} className="ok" />
        Alliance — {target ? target.name : to}
        <button className="btn btn--icon btn--ghost" onClick={onClose} title="Close (Esc)">
          <Icon name="x" size={15} />
        </button>
      </div>

      <div className="cmd-panel__body">
        {!target && <div className="small muted">Nobody commands {to} — no pact to be had.</div>}

        {pacted && (
          <div className="card small" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span>
              <b>Active pact</b> via the {pacted.path} path ·{' '}
              {pacted.perTurn > 0 ? `${pacted.perTurn} ${resName(pacted.res).toLowerCase()}/turn · ` : 'free · '}
              ends day {Math.floor(pacted.untilDay)}
            </span>
            <span className="small muted">
              Non-aggression holds until then; breaking costs {BREAK_FEE} credits in reparations.
            </span>
          </div>
        )}

        {pendingFromThem && (
          <div className="card small" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span>
              <b>{target.name} proposes an alliance</b> — {pendingFromThem.path} path ·{' '}
              {pendingFromThem.terms.perTurn > 0
                ? `${pendingFromThem.terms.perTurn} ${resName(pendingFromThem.terms.res).toLowerCase()}/turn · `
                : 'free · '}
              {pendingFromThem.terms.days} days
            </span>
            <div className="row" style={{ gap: 8 }}>
              <button
                className="btn btn--sm btn--primary grow"
                onClick={() => {
                  dispatch({ type: 'respond', id: pendingFromThem.id, accept: true })
                  onClose()
                }}
              >
                <Icon name="check" size={13} /> Accept
              </button>
              <button
                className="btn btn--sm grow"
                onClick={() => {
                  dispatch({ type: 'respond', id: pendingFromThem.id, accept: false })
                  onClose()
                }}
              >
                <Icon name="x" size={13} /> Decline
              </button>
            </div>
          </div>
        )}

        {pendingToThem && (
          <div className="small muted">
            <Icon name="clock" size={13} /> Proposal sent — awaiting {target.name}&rsquo;s answer.
          </div>
        )}

        {target && !pacted && !pendingToThem && !pendingFromThem && path && !path.ok && (
          <div className="auth-error" style={{ borderColor: 'var(--accent)', background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <Icon name="lock" size={13} /> No path to an alliance: {path.reason}
            <div className="small" style={{ marginTop: 6, opacity: 0.9 }}>
              Open one: a <b>direct trade flow</b> (or a shared trade partner) unlocks the trade
              path; <b>the same faction</b> unlocks the sect path.
            </div>
          </div>
        )}

        {showForm}
      </div>

      <div className="cmd-panel__foot">
        {pacted ? (
          <>
            <button className="btn grow" onClick={onClose}>Close</button>
            <button
              className="btn btn--danger grow"
              onClick={() => {
                dispatch({ type: 'breakAlliance', id: pacted.id })
                onClose()
              }}
            >
              <Icon name="warn" size={15} /> Break pact (−{BREAK_FEE} cr)
            </button>
          </>
        ) : pendingFromThem ? (
          <button className="btn grow" onClick={onClose}>Decide later</button>
        ) : form ? (
          <>
            <button className="btn grow" onClick={onClose}>Cancel</button>
            <button
              className="btn btn--primary grow"
              disabled={!canSend}
              onClick={() => {
                dispatch({ type: 'propose', target: owner, terms: { res, perTurn: eff, days } })
                onClose()
              }}
            >
              <Icon name="link" size={15} /> Send proposal
            </button>
          </>
        ) : (
          <button className="btn grow" onClick={onClose}>Close</button>
        )}
      </div>
    </div>
  )
}
