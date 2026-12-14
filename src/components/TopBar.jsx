import { Logo } from '../ui/Logo.jsx'
import { Icon } from '../ui/Icons.jsx'
import { playerColor } from '../ui/colors.js'
import { VICTORY_SHARE } from '../game/config.js'
import { territoryCounts } from '../game/engine.js'

export default function TopBar({ game, human, ui, setUi, auth, onOpenAuth, onLogout }) {
  const counts = territoryCounts(game)
  const total = game.totalTerritories
  const myCount = human ? counts[human.id] : 0
  const share = myCount / total
  const pct = Math.round(share * 100)
  const need = Math.round(VICTORY_SHARE * 100)
  const barPct = Math.min(100, (share / VICTORY_SHARE) * 100)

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

      <div className="topbar__spacer" />

      {auth?.user ? (
        <>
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
    </header>
  )
}
