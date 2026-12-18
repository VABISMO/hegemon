import { useState } from 'react'
import { Logo } from '../ui/Logo.jsx'
import { Icon } from '../ui/Icons.jsx'
import { playerColor } from '../ui/colors.js'
import { VICTORY_SHARE } from '../game/config.js'
import { totalsFromState, strengthPct } from '../game/sides.js'
import { territoryCounts } from '../game/engine.js'
import { inviteUrl } from '../mp/api.js'
import ThemeToggle from '../ui/ThemeToggle.jsx'

export default function TopBar({ game, human, ui, setUi, auth, onOpenAuth, onLogout, mp }) {
  const [invite, setInvite] = useState(false)
  const [copied, setCopied] = useState(false)
  const commanders = game.players.filter((p) => !p.isAI).length
  const counts = territoryCounts(game)
  const total = game.totalTerritories
  const myCount = human ? counts[human.id] : 0
  const share = myCount / total
  const pct = Math.round(share * 100)
  // conquest: configurable victory share (B8a); battle: side strength
  const battle = game.mode === 'battle'
  const vs = game.victoryShare || VICTORY_SHARE
  const need = Math.round(vs * 100)
  const barPct = Math.min(100, (share / vs) * 100)
  const sidePct = battle ? strengthPct(totalsFromState(game, 'A'), totalsFromState(game, 'B')) : null

  const leaders = game.players
    .map((p) => ({ p, n: counts[p.id] }))
    .sort((a, b) => b.n - a.n)
  const leader = leaders[0]

  return (
    <header className="topbar">
      <div className="brand">
        <Logo size={34} idPrefix="tb" />
        <div>
          <div className="brand__name">
            HEGE<b>MON</b>
          </div>
          <div className="brand__sub">global resource strategy</div>
        </div>
      </div>

      {human && (
        <span className="chip" style={{ borderColor: human.hex || undefined }}>
          <span className="owner-dot" style={{ background: playerColor(human) }} />
          {human.name}
          {human.eliminated && <span className="danger"> · eliminated</span>}
        </span>
      )}

      {battle ? (
        <div className="victory-meter" data-tour="victory">
          <div className="grow">
            <div className="victory-meter__label">
              Battle · Side A <b style={{ color: 'var(--info)' }}>{sidePct.A}%</b> vs Side B{' '}
              <b style={{ color: 'var(--danger)' }}>{sidePct.B}%</b>
            </div>
            <div className="progress" style={{ marginTop: 4, display: 'flex' }}>
              <div
                style={{
                  width: `${sidePct.A}%`,
                  background: 'linear-gradient(90deg,#38bdf8,#2f7fe8)',
                  borderRadius: '999px 0 0 999px',
                }}
              />
              <div
                style={{
                  width: `${sidePct.B}%`,
                  background: 'linear-gradient(90deg,#ff6369,#e5484d)',
                  borderRadius: '0 999px 999px 0',
                }}
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="victory-meter" data-tour="victory">
          <div className="grow">
            <div className="victory-meter__label">
              World control — {pct}% / {need}%
            </div>
            <div className="progress" style={{ marginTop: 4 }}>
              <div
                className={`progress__bar ${barPct >= 85 ? 'progress__bar--ok' : 'progress__bar--accent'}`}
                style={{ width: `${barPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      <div className="topbar__spacer" />

      {mp && (
        <button
          className="btn"
          onClick={() => setInvite(true)}
          title="Invite link — share it so others can join this war"
        >
          <Icon name="link" size={15} /> Invite · {commanders} joined
        </button>
      )}

      {auth?.user ? (
        <>
          <ThemeToggle />
          <button className="btn account-chip" onClick={onOpenAuth} title="Your account">
            <Icon name="users" size={15} />
            <span className="account-name">{auth.user.name}</span>
          </button>
          <button className="btn btn--logout" onClick={onLogout} title="Sign out of your account">
            <Icon name="x" size={14} /> Log out
          </button>
        </>
      ) : auth?.checked === false ? null : (
        <button className="btn btn--ghost" onClick={onOpenAuth} title="Sign in / register">
          <Icon name="users" size={15} /> Log in
        </button>
      )}

      <button
        className="btn btn--icon"
        onClick={() => setUi((u) => ({ ...u, modal: 'settings' }))}
        title="New war — restart the map (Settings)"
      >
        <Icon name="refresh" size={16} />
      </button>

      <span className="chip" title="Territory leader">
        <Icon name="trophy" size={13} /> {leader.p.name} · {leader.n}
      </span>

      <button
        className={`btn btn--icon ${ui.modal === 'sources' ? 'btn--active' : ''}`}
        title="Data sources & sync"
        onClick={() => setUi((u) => ({ ...u, modal: u.modal === 'sources' ? null : 'sources' }))}
      >
        <Icon name="db" size={16} />
      </button>
      <button
        className={`btn btn--icon ${ui.modal === 'settings' ? 'btn--active' : ''}`}
        title="Settings (auto-pause)"
        onClick={() => setUi((u) => ({ ...u, modal: u.modal === 'settings' ? null : 'settings' }))}
      >
        <Icon name="gear" size={16} />
      </button>
      <button
        className={`btn btn--icon ${ui.tab === 'rules' ? 'btn--active' : ''}`}
        title="Rules (?)"
        onClick={() => setUi((u) => ({ ...u, tab: 'rules' }))}
      >
        <Icon name="book" size={16} />
      </button>

      {invite && mp && (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setInvite(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="Invite link">
            <div className="modal__head">
              <Icon name="link" size={19} className="info" />
              <h2 className="modal__title">Invite to this war</h2>
              <span className="grow" />
              <button className="btn btn--icon btn--ghost" onClick={() => setInvite(false)} title="Close (Esc)">
                <Icon name="x" size={16} />
              </button>
            </div>
            <div className="modal__body">
              <p className="small muted" style={{ marginTop: 0 }}>
                Anyone with this link — signed in — can pick a free country and join. Private
                games are reachable only through it.
              </p>
              <div className="row" style={{ gap: 8 }}>
                <input
                  className="input"
                  readOnly
                  value={inviteUrl(mp.token)}
                  onFocus={(e) => e.target.select()}
                  aria-label="Invite link"
                  style={{ flex: 1, fontFamily: 'var(--mono, monospace)', fontSize: 12.5 }}
                />
                <button
                  className="btn"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(inviteUrl(mp.token))
                      setCopied(true)
                      setTimeout(() => setCopied(false), 2000)
                    } catch {
                      /* clipboard blocked: the input stays selectable */
                    }
                  }}
                >
                  <Icon name={copied ? 'check' : 'list'} size={14} /> {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
            <div className="modal__foot">
              <span className="small muted">{commanders} commander(s) in this war</span>
              <span className="grow" />
              <button className="btn btn--primary" onClick={() => setInvite(false)}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  )
}
