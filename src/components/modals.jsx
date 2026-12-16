import { useEffect, useState } from 'react'
import { Icon } from '../ui/Icons.jsx'
import { territoryCounts, areAllied } from '../game/engine.js'
import { UNITS, armyCount } from '../game/units.js'
import { formatDate } from '../game/engine.js'
import { playerColor } from '../ui/colors.js'
import { fmtSpend } from '../ui/bits.jsx'

function Modal({ title, icon, onClose, children, footer, wide }) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal--wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal__head">
          <Icon name={icon} size={20} className="warn" />
          <h2 className="modal__title">{title}</h2>
          <span className="grow" />
          <button className="btn btn--icon btn--ghost" onClick={onClose} title="Close (Esc)">
            <Icon name="x" size={16} />
          </button>
        </div>
        <div className="modal__body">{children}</div>
        {footer && <div className="modal__foot">{footer}</div>}
      </div>
    </div>
  )
}

// ------------------------------------------------------------
// Battle report (auto-shown when a battle ends)
// ------------------------------------------------------------
export function ReportModal({ game, dispatch, human }) {
  // Battles YOU fight — plus your ALLIES' (B4 shared vision) — reach
  // your screen; other commanders' (and AI vs AI) reports live in their
  // own queues / the battle history
  const mine = (r) =>
    human &&
    (r.attacker === human.id ||
      r.defender === human.id ||
      areAllied(game, human.id, r.attacker) ||
      areAllied(game, human.id, r.defender))
  const queue = (game.reportQueue || []).filter(mine)
  const r = queue[0]
  const auto = !!game.autoPause.autoPass
  const total = queue.length

  // auto-pass: each of YOUR reports shows ~1.5s, then the next one slides
  // in; the action pops only your entries so other players are untouched
  useEffect(() => {
    if (!auto || !r) return
    const id = setTimeout(() => dispatch({ type: 'advanceReport' }), 1500)
    return () => clearTimeout(id)
  }, [auto, r, dispatch])

  if (!r) return null // nothing of mine → nothing to show
  const att = game.players[r.attacker]
  const def = game.players[r.defender]
  const won = r.winner === 'attacker'
  const close = (clear) => dispatch({ type: 'advanceReport', close: clear })

  return (
    <Modal
      title={`${won ? `${att.name} conquers ${r.to}` : `Defense holds ${r.to}`} · ${total > 1 ? `1 of ${total}` : ''}`}
      icon={won ? 'flag' : 'shield'}
      onClose={() => close(true)}
      footer={
        <>
          <button
            className={`btn ${auto ? 'btn--active' : ''}`}
            onClick={() => dispatch({ type: 'setAutoPause', opts: { autoPass: !game.autoPause.autoPass } })}
            title="Let reports pass by themselves"
          >
            <Icon name="clock" size={14} /> Auto-pass: {auto ? 'ON ·1.5s' : 'OFF'}
          </button>
          <span className="grow" />
          {total > 1 && (
            <button className="btn" onClick={() => close(false)}>
              Next report ({total - 1} left) <Icon name="chevronR" size={14} />
            </button>
          )}
          <button className="btn btn--primary" onClick={() => close(true)}>
            {total > 1 ? 'Close all' : 'Continue'}
          </button>
        </>
      }
    >
      <div className="row" style={{ gap: 14 }}>
        <span className="row" style={{ gap: 6 }}>
          <span className="owner-dot" style={{ background: playerColor(att) }} /> {att.name}
        </span>
        <Icon name="arrowR" size={16} className="muted" />
        <span className="row" style={{ gap: 6 }}>
          <span className="owner-dot" style={{ background: playerColor(def) }} /> {def.name}
        </span>
        <span className="grow" />
        <span className="chip">
          <Icon name="clock" size={12} /> {r.day}
        </span>
      </div>

      <table className="table">
        <thead>
          <tr>
            <th>Round</th>
            <th className="num">Att. fire</th>
            <th className="num">Def. fire</th>
            <th className="num">Att. losses</th>
            <th className="num">Def. losses</th>
            <th className="num">Att. left</th>
            <th className="num">Def. left</th>
          </tr>
        </thead>
        <tbody>
          {r.rounds.map((rd) => (
            <tr key={rd.n}>
              <td className="num">{rd.n}</td>
              <td className="num">{rd.aPower}</td>
              <td className="num">{rd.dPower}</td>
              <td className="num danger">−{rd.aLost}</td>
              <td className="num danger">−{rd.dLost}</td>
              <td className="num">{rd.aLeft}</td>
              <td className="num">{rd.dLeft}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="small muted">
        {won
          ? `${att.name} lost ${r.lostA} units taking the territory; survivors now garrison ${r.to}.`
          : `The assault failed — ${att.name} lost ${r.lostA} units against ${def.name}'s defense.`}
      </div>

      <div className="small mt8 row row--wrap" style={{ gap: 16 }}>
        <span>
          <b>Losses</b>: <span className="danger">−{r.lostA}</span> {att.name}
          {r.dLost != null && (
            <>
              {' · '}<span className="danger">−{r.lostD}</span> {def.name}
            </>
          )}
        </span>
        <span className="muted">
          <b>Supplies burned</b>: {att.name} {fmtSpend(r.spendA)} · {def.name} {fmtSpend(r.spendD)}
        </span>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------
// Victory
// ------------------------------------------------------------
export function VictoryModal({ game, onRestart }) {
  const w = game.players[game.winner]
  const counts = territoryCounts(game)
  const total = game.totalTerritories
  const side = game.winnerSide || null
  const sideColor = side === 'A' ? 'var(--info)' : side === 'B' ? 'var(--danger)' : null
  const sideCount = side
    ? game.players.filter((p) => p.side === side).reduce((n, p) => n + (counts[p.id] || 0), 0)
    : 0

  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-label="Victory">
        <div className="modal__body">
          <div className="victory-banner">
            <Icon name="trophy" size={58} className="warn" />
            <h2 className="victory-banner__title" style={{ color: sideColor || playerColor(w) }}>
              {side ? `SIDE ${side} WINS` : `${w.name.toUpperCase()} WINS`}
            </h2>
            <div className="victory-banner__sub">
              {side
                ? `Side ${side} holds ${sideCount} of ${total} territories (${Math.round((sideCount / total) * 100)}%) on ${formatDate(game.clock.day)} — after ${Math.floor(game.clock.day)} days of war.`
                : `${counts[w.id]} of ${total} territories (${Math.round((counts[w.id] / total) * 100)}%) on ${formatDate(game.clock.day)} — after ${Math.floor(game.clock.day)} days of world war.`}
            </div>
          </div>

          <table className="table">
            <thead>
              <tr>
                <th>Power</th>
                <th className="num">Territories</th>
                <th className="num">Units</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {[...game.players]
                .sort((a, b) => counts[b.id] - counts[a.id])
                .map((p) => (
                  <tr key={p.id}>
                    <td>
                      <span className="row" style={{ gap: 7 }}>
                        <span className="owner-dot" style={{ background: playerColor(p) }} /> {p.name}
                      </span>
                    </td>
                    <td className="num">{counts[p.id]}</td>
                    <td className="num">
                      {Object.values(game.territories)
                        .filter((t) => t.owner === p.id)
                        .reduce((s, t) => s + armyCount(t.army), 0)}
                    </td>
                    <td>
                      {side ? (
                        p.side === side ? (
                          <span className="ok">side {side}</span>
                        ) : (
                          <span className="muted">defeated</span>
                        )
                      ) : p.id === game.winner ? (
                        <span className="ok">victor</span>
                      ) : (
                        <span className="muted">defeated</span>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <div className="modal__foot">
          <button className="btn btn--primary" onClick={onRestart}>
            <Icon name="refresh" size={15} /> New game
          </button>
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------
// Settings (auto-pause)
// ------------------------------------------------------------
const AUTO_PAUSE_LABELS = {
  myBattle: { title: 'Pause when my forces engage', desc: 'The clock stops the moment one of your armies starts a battle.' },
  underAttack: { title: 'Pause when I am attacked', desc: 'Enemy assaults on your territories stop the clock automatically.' },
  queueDone: { title: 'Pause when an order completes', desc: 'Recruitment, works or marches finishing will hold the world for you.' },
  report: { title: 'Pause when a battle report appears', desc: 'Your conquests stop the clock so the report can be read calmly.' },
  autoPass: { title: 'Auto-pass battle reports (1.5s)', desc: 'Reports advance by themselves; time resumes when the queue is empty.' },
}

export function SettingsModal({ game, dispatch, onClose, onRestart }) {
  const [confirmRestart, setConfirmRestart] = useState(false)
  return (
    <Modal
      title="Settings"
      icon="gear"
      onClose={onClose}
      footer={
        <button className="btn btn--primary" onClick={onClose}>
          Done
        </button>
      }
    >
      <div>
        <div className="panel-title">Game</div>
        <div className="card">
          {!confirmRestart ? (
            <button className="btn btn--danger btn--block" onClick={() => setConfirmRestart(true)}>
              <Icon name="refresh" size={15} /> Restart — abandon the current war
            </button>
          ) : (
            <div className="auth-error">
              <b>This deletes your current war permanently</b> and returns to the nation picker.
              Your account and session are kept.
              <div className="row mt8">
                <button className="btn btn--danger grow" onClick={onRestart}>
                  Yes, start over
                </button>
                <button className="btn grow" onClick={() => setConfirmRestart(false)}>
                  Keep playing
                </button>
              </div>
            </div>
          )}
          <div className="small muted" style={{ marginTop: 8 }}>
            Progress is saved automatically — refreshing the page keeps the war; only an explicit
            restart clears it.
          </div>
        </div>
      </div>

      <div>
        <div className="panel-title">Auto-pause (BG3 style)</div>
        <div className="card mt8">
          {Object.entries(AUTO_PAUSE_LABELS).map(([k, v]) => (
            <div className="switch" key={k}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{v.title}</div>
                <div className="small muted">{v.desc}</div>
              </div>
              <button
                className={`switch__track ${game.autoPause[k] ? 'switch__track--on' : ''}`}
                role="switch"
                aria-checked={game.autoPause[k]}
                aria-label={v.title}
                onClick={() => dispatch({ type: 'setAutoPause', opts: { [k]: !game.autoPause[k] } })}
              />
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="panel-title">Controls</div>
        <div className="card mt8 row row--wrap" style={{ gap: 6 }}>
          <span className="chip"><span className="kbd">Space</span> pause / resume</span>
          <span className="chip"><span className="kbd">1</span> 1× speed</span>
          <span className="chip"><span className="kbd">2</span> 2× speed</span>
          <span className="chip"><span className="kbd">3</span> 4× speed</span>
          <span className="chip"><span className="kbd">Esc</span> close dialogs</span>
          <span className="chip"><span className="kbd">?</span> rules</span>
          <span className="chip">scroll = zoom map</span>
          <span className="chip">drag = pan map</span>
        </div>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------
// Data sources & sync
// ------------------------------------------------------------
export function SourcesModal({ data, onClose }) {
  const meta = data?.meta || {}
  const [status, setStatus] = useState(null)
  const [syncing, setSyncing] = useState(false)

  const poll = async () => {
    try {
      const res = await fetch('/api/status')
      if (res.ok) {
        const j = await res.json()
        setStatus(j)
        setSyncing(j.syncRunning)
        return j.syncRunning
      }
    } catch {
      /* API offline */
    }
    return false
  }

  useEffect(() => {
    poll()
    const id = setInterval(async () => {
      const running = await poll()
      if (!running) clearInterval(id)
    }, 2000)
    return () => clearInterval(id)
  }, [])

  const startSync = async () => {
    setSyncing(true)
    try {
      await fetch('/api/sync', { method: 'POST', headers: { 'X-Requested-With': 'hegemon' } })
    } catch {
      setSyncing(false)
    }
  }

  const providers = meta.providers || []
  const storeLabel =
    meta.store === 'mongodb' ? 'MongoDB' : meta.store === 'file' ? 'Local file DB' : 'Bundled snapshot (offline)'

  return (
    <Modal
      title="Data sources"
      icon="db"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={startSync} disabled={syncing || !status}>
            <Icon name="refresh" size={15} /> {syncing ? 'Syncing…' : 'Sync now'}
          </button>
          <span className="grow" />
          <button className="btn btn--primary" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      <div className="row row--wrap">
        <span className={`chip ${meta.liveSources ? 'chip--ok' : 'chip--warn'}`}>
          <Icon name="db" size={13} /> {storeLabel}
        </span>
        <span className="chip">
          <Icon name="globe" size={13} /> {data?.countries?.length ?? 0} territories
        </span>
        <span className="chip chip--info">
          <Icon name="clock" size={13} />{' '}
          {meta.syncedAt ? `synced ${new Date(meta.syncedAt).toLocaleString()}` : 'never synced (snapshot)'}
        </span>
        {syncing && (
          <span className="chip chip--warn">
            <Icon name="refresh" size={13} /> weekly refresh running…
          </span>
        )}
        {status?.lastError && (
          <span className="chip chip--danger">
            <Icon name="warn" size={13} /> {status.lastError}
          </span>
        )}
      </div>

      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead>
            <tr>
              <th>Indicator</th>
              <th>Source</th>
              <th>Update</th>
            </tr>
          </thead>
          <tbody>
            {(providers.length ? providers : DEFAULT_PROVIDERS).map((p) => (
              <tr key={p.field}>
                <td className="row" style={{ gap: 6 }}>
                  <Icon name={RES_ICON[p.field] || 'dot'} size={14} /> {p.field}
                </td>
                <td className="small">{p.source}</td>
                <td className="small">
                  {p.live ? <span className="ok">live · weekly</span> : <span className="muted">curated snapshot</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="small muted">
        The API server pulls World Bank indicators on every sync (and automatically when the data is older than 6 days).
        If the server is down, the game falls back to the bundled snapshot so it always runs. Weekly cron:{' '}
        <span className="kbd">0 6 * * 1 npm run data:sync</span>
      </div>
    </Modal>
  )
}

const RES_ICON = {
  pop: 'labor', gdp: 'credits', cereal: 'cereal', fisheries: 'fish', water: 'water',
  oil: 'oil', gas: 'gas', steel: 'steel', livestock: 'livestock', minerals: 'minerals',
}

const DEFAULT_PROVIDERS = [
  { field: 'population', source: 'UN / World Bank SP.POP.TOTL', live: true },
  { field: 'gdp', source: 'World Bank NY.GDP.MKTP.CD', live: true },
  { field: 'cereal', source: 'FAO via World Bank AG.PRD.CREL.MT', live: true },
  { field: 'fisheries', source: 'FAO via World Bank ER.FSH.PROD.MT', live: true },
  { field: 'water', source: 'World Bank ER.H2O.INTR.K3', live: true },
  { field: 'oil', source: 'EIA / OPEC snapshot', live: false },
  { field: 'gas', source: 'EIA snapshot', live: false },
  { field: 'steel', source: 'World Steel Association', live: false },
  { field: 'livestock', source: 'FAO meat production', live: false },
  { field: 'minerals', source: 'USGS mineral surveys', live: false },
]
