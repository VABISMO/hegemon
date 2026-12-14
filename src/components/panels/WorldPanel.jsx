import { Icon } from '../../ui/Icons.jsx'
import { playerColor } from '../../ui/colors.js'
import { VICTORY_SHARE, REGION_BONUS } from '../../game/config.js'
import { territoryCounts, regionControl, playerIncome, select } from '../../game/engine.js'
import { armyCount } from '../../game/units.js'
import { fmt } from '../../ui/bits.jsx'

export default function WorldPanel({ game, human, dispatch, setUi }) {
  const counts = territoryCounts(game)
  const total = game.totalTerritories
  const regions = regionControl(game)

  // with175 nations the table shows you + the top powers
  const ranked = [...game.players].sort((a, b) => counts[b.id] - counts[a.id])
  const topPlayers = [
    ...(human ? [game.players[human.id]] : []),
    ...ranked.filter((p) => p.id !== human?.id).slice(0, 10),
  ]

  return (
    <>
      <section>
        <div className="panel-title">
          <Icon name="trophy" size={14} /> Victory
        </div>
        <div className="card mt8">
          <div className="stat-line">
            <span className="stat-line__k">Control {Math.round(VICTORY_SHARE * 100)}% of territories</span>
            <span className="stat-line__v">
              {human ? counts[human.id] : 0} / {Math.ceil(VICTORY_SHARE * total)}
            </span>
          </div>
          <div className="stat-line">
            <span className="stat-line__k">…or be the last power standing</span>
            <span className="stat-line__v">{game.players.filter((p) => counts[p.id] > 0).length} alive</span>
          </div>
        </div>
      </section>

      <section>
        <div className="panel-title">
          <Icon name="users" size={14} /> Powers
        </div>
        <div className="card mt8" style={{ padding: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Power</th>
                <th className="num">Terr.</th>
                <th className="num">Share</th>
                <th className="num">Units</th>
                <th className="num">Credits/mo</th>
              </tr>
            </thead>
            <tbody>
              {topPlayers.map((p) => {
                const units = Object.values(game.territories)
                  .filter((t) => t.owner === p.id)
                  .reduce((s, t) => s + armyCount(t.army), 0)
                const inc = playerIncome(game, p.id)
                return (
                  <tr key={p.id} style={{ opacity: counts[p.id] === 0 ? 0.45 : 1 }}>
                    <td>
                      <span className="row" style={{ gap: 7 }}>
                        <span className="owner-dot" style={{ background: playerColor(p) }} />
                        {p.name}
                        {human && p.id === human.id && <span className="chip chip--warn" style={{ padding: '1px 7px' }}>you</span>}
                        {p.eliminated && <Icon name="skull" size={14} className="danger" />}
                        {p.isAI && <span className="small muted">· {p.difficulty}</span>}
                      </span>
                    </td>
                    <td className="num">{counts[p.id]}</td>
                    <td className="num">{Math.round((counts[p.id] / total) * 100)}%</td>
                    <td className="num">{units}</td>
                    <td className="num">{fmt(inc.resources.credits || 0)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="small muted" style={{ padding: '8px 10px' }}>
            Top 10 of {game.players.length} nations · you are always listed first
          </div>
        </div>
      </section>

      <section>
        <div className="panel-title">
          <Icon name="globe" size={14} /> Regions (full control = bonus)
        </div>
        <div className="card mt8" style={{ padding: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Region</th>
                <th className="num">Terr.</th>
                <th className="num">Bonus</th>
                <th>Held by</th>
              </tr>
            </thead>
            <tbody>
              {regions.map((r) => {
                const entries = Object.entries(r.owned).filter(([, n]) => n > 0)
                const leader = entries.sort((a, b) => b[1] - a[1])[0]
                const mine = human ? r.owned[human.id] || 0 : 0
                const complete = human && mine === r.total
                return (
                  <tr key={r.region}>
                    <td>
                      {r.region}
                      {complete && <span className="chip chip--ok" style={{ marginLeft: 6, padding: '0 7px' }}>+{r.bonus}</span>}
                    </td>
                    <td className="num">
                      {human ? `${mine}/` : ''}
                      {r.total}
                    </td>
                    <td className="num warn">+{r.bonus} cr</td>
                    <td>
                      {leader ? (
                        <span className="row" style={{ gap: 6 }}>
                          <span className="owner-dot" style={{ background: playerColor(game.players[leader[0]]) }} />
                          <span className="small">{game.players[leader[0]].name}</span>
                          <span className="small muted num">{leader[1]}/{r.total}</span>
                        </span>
                      ) : (
                        <span className="small muted">—</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="small muted mt8">
          Regional bonuses pay out in credits each month while you hold every territory of the region.
        </div>
      </section>

      <section>
        <div className="panel-title">
          <Icon name="flag" size={14} /> Quick jump
        </div>
        <div className="row row--wrap mt8">
          {Object.values(game.territories)
            .filter((t) => t.owner === human?.id)
            .sort((a, b) => armyCount(b.army) - armyCount(a.army))
            .slice(0, 12)
            .map((t) => (
              <button
                key={t.name}
                className="btn btn--sm"
                onClick={() => {
                  dispatch((g) => select(g, t.name))
                  setUi((u) => ({
                    ...u,
                    tab: 'territory',
                    focus: { name: t.name, seq: (u.focus?.seq || 0) + 1 },
                  }))
                }}
              >
                {t.name} <span className="muted num">{armyCount(t.army)}</span>
              </button>
            ))}
        </div>
      </section>
    </>
  )
}
