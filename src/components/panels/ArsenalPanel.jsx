import { useState } from 'react'
import { Icon } from '../../ui/Icons.jsx'
import { ResIcon, CostList, fmt } from '../../ui/bits.jsx'
import { UNIT_LIST, UNIT_KEYS } from '../../game/units.js'
import { RESOURCES, RESOURCE_KEYS } from '../../game/formulas.js'
import { MARKET_PRICES, TRAINING_DAYS, UPKEEP_PER_UNIT } from '../../game/config.js'
import { trade } from '../../game/engine.js'
import { MISSILE_TIERS, MISSILE_TIERS_LIST, interceptChance } from '../../game/missiles.js'

const AMOUNTS = [10, 25, 50, 100]

export default function ArsenalPanel({ game, human, dispatch }) {
  const [amount, setAmount] = useState(25)
  if (!human) return <div className="empty">No human power in this game — watch the AI empires clash.</div>

  const income = game.income[human.id]?.resources || {}
  const selected = game.selected ? game.territories[game.selected] : null
  const canTrainHere = selected && selected.owner === human.id

  return (
    <>
      <section>
        <div className="panel-title">
          <Icon name="chart" size={14} /> Your production / month
        </div>
        <div className="res-grid mt8">
          {RESOURCE_KEYS.map((k) => (
            <div key={k} className={`res-chip ${(human.res[k] || 0) < 5 ? 'res-chip--low' : ''}`}>
              <div className="res-chip__top">
                <ResIcon k={k} size={12} />
                <span>{RESOURCES.find((r) => r.key === k)?.name.split(' ')[0]}</span>
              </div>
              <div className="res-chip__val">{fmt(human.res[k])}</div>
              <div className="res-chip__rate">+{income[k] || 0}</div>
            </div>
          ))}
        </div>
        <div className="small muted mt8">
          Stock · monthly rate. Income accrues every game-day ({' '}
          <span className="num">{((income.credits || 0) / 30).toFixed(1)}</span> credits/day).
        </div>
        <div className="small mt8" style={{ color: 'var(--accent)' }}>
          <Icon name="warn" size={12} /> Army upkeep:{' '}
          <b>{game.income[human.id]?.units || 0} units × {UPKEEP_PER_UNIT}</b> ={' '}
          <b>{(game.income[human.id]?.units || 0) * UPKEEP_PER_UNIT} credits/month</b> — paid
          continuously; debt blocks recruitment.
        </div>

        <div className="panel-title mt12" style={{ fontSize: 11 }}>
          Strategic arsenal
        </div>
        <div className="small muted mt4">
          Finite stock (real counts), restocks ~5% of original per month. Strikes attrit garrisons
          and destroy infrastructure — never capture land.
        </div>
        {(() => {
          const stock = { srbm: 0, mrbm: 0, icbm: 0, cruise: 0 }
          let bmd = 0
          let bmdWhere = ''
          for (const t of Object.values(game.territories)) {
            if (t.owner !== human.id || !t.arsenal) continue
            for (const k of MISSILE_TIERS_LIST) stock[k] += t.arsenal[k] || 0
            const lvl = t.data?.missiles?.bmd || 0
            if (lvl > bmd) { bmd = lvl; bmdWhere = t.name }
          }
          const any = MISSILE_TIERS_LIST.some((k) => stock[k] > 0)
          return (
            <>
              {MISSILE_TIERS_LIST.map((k) => (
                <div className="stat-line" key={k}>
                  <span className="stat-line__k">
                    <Icon name={MISSILE_TIERS[k].icon} size={13} /> {MISSILE_TIERS[k].name}
                  </span>
                  <span className="stat-line__v">
                    {fmt(stock[k])} <small>· {fmt(MISSILE_TIERS[k].rangeKm)} km reach</small>
                  </span>
                </div>
              ))}
              {!any && <div className="small muted mt4">No missiles left in your arsenals.</div>}
              <div className="stat-line">
                <span className="stat-line__k"><Icon name="shield" size={13} /> Your BMD</span>
                <span className="stat-line__v">
                  {bmd > 0 ? `Level ${bmd}/5 (${bmdWhere})` : 'None'}{' '}
                  {bmd > 0 && (
                    <small>
                      · stops ~{Math.round(interceptChance(bmd, 'srbm') * 100)}% SRBM,{' '}
                      {Math.round(interceptChance(bmd, 'icbm') * 100)}% ICBM
                    </small>
                  )}
                </span>
              </div>
            </>
          )
        })()}
      </section>

      <section>
        <div className="panel-title">
          <Icon name="tank" size={14} /> Unit catalogue
        </div>
        <div className="card mt8" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {UNIT_LIST.map((u) => (
            <div key={u.key}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="row" style={{ gap: 7, fontWeight: 600 }}>
                  <Icon name={u.icon} size={17} className="info" /> {u.name}
                </span>
                <span className="small muted num">
                  HP {u.hp} · ATK {u.atk} · DEF {u.def} · {TRAINING_DAYS[u.key]}d
                </span>
              </div>
              <div className="small muted" style={{ margin: '3px 0 5px' }}>{u.desc}</div>
              <CostList cost={u.cost} res={human.res} />
            </div>
          ))}
        </div>
        {!canTrainHere && (
          <div className="small muted mt8">
            Select one of <b>your</b> territories on the map to recruit units there.
          </div>
        )}
      </section>

      <section>
        <div className="panel-title">
          <Icon name="cart" size={14} /> Resource market
        </div>
        <div className="card mt8">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <span className="small muted">Trade surplus with credits (instant)</span>
            <span className="row" style={{ gap: 4 }}>
              {AMOUNTS.map((a) => (
                <button
                  key={a}
                  className={`btn btn--sm ${amount === a ? 'btn--active' : ''}`}
                  onClick={() => setAmount(a)}
                >
                  {a}
                </button>
              ))}
            </span>
          </div>

          <table className="table">
            <thead>
              <tr>
                <th>Resource</th>
                <th className="num">Stock</th>
                <th className="num">Buy</th>
                <th className="num">Sell</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {RESOURCE_KEYS.filter((k) => MARKET_PRICES[k]).map((k) => {
                const p = MARKET_PRICES[k]
                const stock = Math.floor(human.res[k] || 0)
                const canBuy = (human.res.credits || 0) >= p.buy * amount
                const canSell = stock >= amount
                return (
                  <tr key={k}>
                    <td>
                      <span className="row" style={{ gap: 6 }}>
                        <ResIcon k={k} size={14} /> {RESOURCES.find((r) => r.key === k)?.name}
                      </span>
                    </td>
                    <td className="num">{stock}</td>
                    <td className="num warn">{p.buy} cr</td>
                    <td className="num ok">{p.sell} cr</td>
                    <td className="right">
                      <span className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                        <button
                          className="btn btn--sm"
                          disabled={!canBuy}
                          title={canBuy ? `Buy ${amount}` : 'Not enough credits'}
                          onClick={() => dispatch((g) => trade(g, k, 'buy', amount))}
                        >
                          Buy
                        </button>
                        <button
                          className="btn btn--sm"
                          disabled={!canSell}
                          title={canSell ? `Sell ${amount}` : `Need ${amount} in stock`}
                          onClick={() => dispatch((g) => trade(g, k, 'sell', amount))}
                        >
                          Sell
                        </button>
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}
