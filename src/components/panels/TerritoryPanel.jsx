import { Icon } from '../../ui/Icons.jsx'
import { CostList, ResIcon, fmt, Section } from '../../ui/bits.jsx'
import { UNITS, UNIT_KEYS, armyCount } from '../../game/units.js'
import { RESOURCES, RESOURCE_KEYS, countryIncome } from '../../game/formulas.js'
import { UPGRADES, TRAINING_DAYS, UPGRADE_DAYS } from '../../game/config.js'
import { playerColor, territoryColor } from '../../ui/colors.js'
import { isNuclear } from '../../game/nuclear.js'
import { neighborsOf } from '../../game/geo.js'
import { relationBetween } from '../../game/alliances.js'
import { sameSide, bonusPct, discountedCost, bonusFor, factionFor, operatesIn, areAllied } from '../../game/engine.js'
import {
  strikeOptions, interceptChance, MISSILE_TIERS, MISSILE_TIERS_LIST,
  MISSILE_BUILD_COST, MISSILE_BUILD_DAYS, BMD_MAX, BMD_BUILD_DAYS, bmdBuildCost,
} from '../../game/missiles.js'

export default function TerritoryPanel({ game, human, ui, setUi, dispatch }) {
  const name = game.selected
  const t = name ? game.territories[name] : null

  if (!t) return <FrontLines game={game} human={human} dispatch={dispatch} />

  const owner = t.owner !== null ? game.players[t.owner] : null
  const isMine = !!human && t.owner === human.id
  const battle = Object.values(game.battles).find((b) => b.state === 'active' && b.to === name)
  const inc = countryIncome(t.data)
  const ordersHere = game.orders.filter(
    (o) =>
      o.territory === name ||
      ((o.kind === 'move' || o.kind === 'missile') && (o.from === name || o.to === name))
  )
  // B2 faction: one bonus by type, active only where the network operates
  const recruitPct = isMine ? bonusPct(human.sect, name, 'recruit') : 0
  const upgradePct = isMine ? bonusPct(human.sect, name, 'upgrade') : 0
  const myFaction = isMine && operatesIn(human.sect, name) ? bonusFor(human.sect) : null
  const factionName = myFaction ? factionFor(human.sect).name : null

  const adj = neighborsOf(name)
  const friendly = adj.filter((n) => game.territories[n].owner === t.owner)
  const enemies = adj.filter((n) => {
    const x = game.territories[n]
    return x && x.owner !== t.owner
  })
  const myOrigins = !isMine
    ? adj.filter((n) => {
        const x = game.territories[n]
        return x && human && x.owner === human.id && armyCount(x.army) > 0
      })
    : []

  const openAttack = (from, to) => setUi((u) => ({ ...u, dialog: { type: 'attack', from, to } }))
  const openMove = (from, to) => setUi((u) => ({ ...u, dialog: { type: 'move', from, to } }))

  return (
    <>
      {/* header */}
      <div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ fontSize: 24, letterSpacing: '0.02em' }}>{t.name}</h2>
          <button className="btn btn--icon btn--ghost" title="Deselect (Esc)" onClick={() => dispatch({ type: 'select', name: null })}>
            <Icon name="x" size={15} />
          </button>
        </div>
        <div className="row row--wrap mt8">
          <span className="chip">{t.region || 'No region'}</span>
          <span className="chip" style={{ borderColor: owner ? playerColor(owner) : undefined }}>
            <span className="owner-dot" style={{ background: territoryColor(game, t) }} />
            {owner ? owner.name : 'Neutral'}
            {human && t.owner === human.id ? ' (yours)' : ''}
          </span>
          {t.fort ? (
            <span className="chip chip--info" title="Fortification: +25% defense">
              <Icon name="fort" size={12} /> Fort
            </span>
          ) : null}
          {t.dev ? (
            <span className="chip chip--ok" title="Infrastructure: +15% production">
              <Icon name="factory" size={12} /> Infra
            </span>
          ) : null}
          {myFaction && (
            <span
              className="chip chip--ok"
              title={`${factionName} — ${myFaction.label}`}
            >
              ⚜ {myFaction.short}
            </span>
          )}
        </div>
      </div>

      {battle && (
        <div className="card" style={{ borderColor: '#ff6369', background: 'rgba(255,99,105,0.07)' }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="row danger" style={{ fontWeight: 700 }}>
              <Icon name="sword" size={15} /> Battle — round {battle.roundNo}
            </span>
            <button className="btn btn--sm" onClick={() => setUi((u) => ({ ...u, tab: 'orders' }))}>
              Manage
            </button>
          </div>
          <div className="small dim mt8">
            {game.players[battle.attacker].name} attacks · {armyCount(battle.a)} vs{' '}
            {armyCount(game.territories[battle.to].army)} defenders
          </div>
        </div>
      )}

      {/* garrison */}
      <Section title="Garrison">
        <div className="card mt8">
          {UNIT_KEYS.every((k) => t.army[k] === 0) ? (
            <div className="small muted">No units stationed here.</div>
          ) : (
            UNIT_KEYS.filter((k) => t.army[k] > 0).map((k) => (
              <div className="unit-row" key={k}>
                <span className="unit-row__icon">
                  <Icon name={UNITS[k].icon} size={17} />
                </span>
                <div>
                  <div className="unit-row__name">{UNITS[k].name}</div>
                  <div className="unit-row__stats">
                    HP {UNITS[k].hp} · ATK {UNITS[k].atk} · DEF {UNITS[k].def}
                  </div>
                </div>
                <span className="unit-row__count">{t.army[k]}</span>
              </div>
            ))
          )}
          <div className="small muted mt8">
            Total {armyCount(t.army)} units · defense bonus{' '}
            {Math.round((0.15 + (t.fort ? 0.25 : 0)) * 100)}%
          </div>
          {/* arsenal is part of the garrison: your own territory always
              shows every tier (even at zero) so missiles are discoverable */}
          {(isMine || MISSILE_TIERS_LIST.some((k) => (t.arsenal?.[k] || 0) > 0) || (t.bmd || 0) > 0) && (
            <div className="row row--wrap mt8" style={{ gap: 6 }}>
              {MISSILE_TIERS_LIST.filter((k) => isMine || (t.arsenal?.[k] || 0) > 0).map((k) => {
                const n = t.arsenal?.[k] || 0
                return (
                  <span
                    key={k}
                    className="chip"
                    title={`${MISSILE_TIERS[k].desc} · restocks +${Math.max(1, Math.ceil((t.arsenalMax?.[k] || 0) * 0.05))}/month (real production)`}
                    style={n === 0 ? { opacity: 0.55 } : undefined}
                  >
                    <Icon name={MISSILE_TIERS[k].icon} size={12} /> {MISSILE_TIERS[k].name} {fmt(n)}
                  </span>
                )
              })}
              {isMine && MISSILE_TIERS_LIST.every((k) => (t.arsenal?.[k] || 0) === 0) && (
                <span className="small muted">no stock yet — build below</span>
              )}
              {((t.bmd || 0) > 0 || isMine) && (
                <span className="chip chip--info" title="Missile defence — intercepts incoming strikes">
                  <Icon name="shield" size={12} /> BMD {t.bmd || 0}/5
                </span>
              )}
            </div>
          )}
        </div>
      </Section>

      <Section title="Neighbors">
        <div className="card mt8" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {isMine &&
            enemies.map((n) => {
              const battleAt = Object.values(game.battles).find(
                (b) => b.state === 'active' && b.to === n
              )
              const myAssault = !!battleAt && human?.id === battleAt.attacker
              return (
                <NeighborRow
                  key={n}
                  name={n}
                  game={game}
                  action={
                    myAssault ? (
                      <button className="btn btn--sm btn--ok" onClick={() => openMove(name, n)}>
                        <Icon name="move" size={13} /> Reinforce
                      </button>
                    ) : battleAt ? (
                      <span className="chip chip--warn" title="Another power is fighting there">
                        <Icon name="sword" size={11} /> Battle
                      </span>
                    ) : areAllied(game, human?.id, game.territories[n].owner) ? (
                      <span
                        className="chip chip--ok"
                        title="Alliance — non-aggression until it expires or is broken (Intel → Diplomacy)"
                      >
                        <Icon name="link" size={11} /> Ally
                      </span>
                    ) : sameSide(game, human?.id, game.territories[n].owner) ? (
                      <span
                        className="chip chip--info"
                        title="Same battle side — friendly fire is off"
                      >
                        <Icon name="shield" size={11} /> Side {game.territories[n].owner != null ? game.players[game.territories[n].owner].side : ''}
                      </span>
                    ) : (
                      <button className="btn btn--sm btn--danger" onClick={() => openAttack(name, n)}>
                        <Icon name="sword" size={13} /> Attack
                      </button>
                    )
                  }
                />
              )
            })}
          {isMine &&
            friendly.map((n) => {
              const underSiege = Object.values(game.battles).some(
                (b) => b.state === 'active' && b.to === n && b.defender === human?.id
              )
              return (
                <NeighborRow key={n} name={n} game={game} action={
                  underSiege ? (
                    <button className="btn btn--sm btn--ok" onClick={() => openMove(name, n)}>
                      <Icon name="shield" size={13} /> Reinforce
                    </button>
                  ) : (
                    <button className="btn btn--sm" onClick={() => openMove(name, n)}>
                      <Icon name="move" size={13} /> Send
                    </button>
                  )
                } />
              )
            })}
          {!isMine &&
            myOrigins.map((n) => {
              const battleAt = Object.values(game.battles).find(
                (b) => b.state === 'active' && b.to === name
              )
              const myAssault = !!battleAt && human?.id === battleAt.attacker
              return (
                <NeighborRow
                  key={n}
                  name={n}
                  game={game}
                  action={
                    myAssault ? (
                      <button className="btn btn--sm btn--ok" onClick={() => openMove(n, name)}>
                        <Icon name="move" size={13} /> Reinforce from {n}
                      </button>
                    ) : battleAt ? (
                      <span className="chip chip--warn" title="Another power is fighting there">
                        <Icon name="sword" size={11} /> Battle
                      </span>
                    ) : (
                      <button className="btn btn--sm btn--danger" onClick={() => openAttack(n, name)}>
                        <Icon name="sword" size={13} /> Attack from {n}
                      </button>
                    )
                  }
                />
              )
            })}
          {!isMine && myOrigins.length === 0 && (
            <div className="small muted">
              No friendly borders — select one of your territories to act on this country.
            </div>
          )}
          {adj.length === 0 && <div className="small muted">Isolated territory (sea crossing only).</div>}
        </div>
      </Section>

      {/* actions */}
      {isMine && (
        <Section title="Recruit troops">
          <div className="buy-grid mt8">
            {UNIT_KEYS.map((k) => {
              const u = UNITS[k]
              // B2: a political faction operating here trims recruitment −10 %
              const cost = recruitPct ? discountedCost(u.cost, recruitPct) : u.cost
              const can = Object.entries(cost).every(([rk, v]) => (human.res[rk] || 0) >= v)
              return (
                <div key={k} className={`buy-card ${can ? '' : 'buy-card--disabled'}`}>
                  <div className="buy-card__head">
                    <Icon name={u.icon} size={17} className="info" />
                    {u.name}
                  </div>
                  <CostList cost={cost} res={human.res} />
                  <div className="buy-card__time">
                    <Icon name="clock" size={12} /> {TRAINING_DAYS[k]} days
                  </div>
                  <button
                    className="btn btn--sm btn--block"
                    disabled={!can}
                    onClick={() => dispatch({ type: 'recruit', name, unit: k })}
                    title={can ? `Recruit ${u.name}` : 'Not enough resources'}
                  >
                    {can ? 'Recruit' : 'Missing resources'}
                  </button>
                </div>
              )
            })}
          </div>
        </Section>
      )}

      {/* strategic production — missiles & air defence, like any unit */}
      {isMine && (
        <Section title="Missiles &amp; air defence">
          <div className="buy-grid mt8">
            {MISSILE_TIERS_LIST.map((tier) => {
              const cost = MISSILE_BUILD_COST[tier]
              const can = Object.entries(cost).every(([rk, v]) => (human.res[rk] || 0) >= v)
              return (
                <div key={tier} className={`buy-card ${can ? '' : 'buy-card--disabled'}`}>
                  <div className="buy-card__head">
                    <Icon name={MISSILE_TIERS[tier].icon} size={17} className="info" />
                    {MISSILE_TIERS[tier].name}
                  </div>
                  <CostList cost={cost} res={human.res} />
                  <div className="buy-card__time">
                    <Icon name="clock" size={12} /> {MISSILE_BUILD_DAYS[tier]} days
                    {' '}· stock {t.arsenal?.[tier] || 0}
                    {t.arsenalMax?.[tier] > 0 && (
                      <span className="dim">
                        {' '}· +{Math.max(1, Math.ceil(t.arsenalMax[tier] * 0.05))}/mo
                      </span>
                    )}
                  </div>
                  <button
                    className="btn btn--sm btn--block"
                    disabled={!can}
                    onClick={() => dispatch({ type: 'missileBuild', name, tier })}
                    title={can ? `Produce ${MISSILE_TIERS[tier].name}` : 'Not enough resources'}
                  >
                    {can ? 'Produce' : 'Missing resources'}
                  </button>
                </div>
              )
            })}
            {(() => {
              const lvl = t.bmd || 0
              const maxed = lvl >= BMD_MAX
              const cost = maxed ? null : bmdBuildCost(lvl)
              const can = cost && Object.entries(cost).every(([rk, v]) => (human.res[rk] || 0) >= v)
              return (
                <div className={`buy-card ${can ? '' : 'buy-card--disabled'}`}>
                  <div className="buy-card__head">
                    <Icon name="shield" size={17} className="ok" />
                    Missile defence
                  </div>
                  <div className="small muted">
                    Level {lvl}/{BMD_MAX} · stops ~{Math.round(interceptChance(lvl, 'srbm') * 100)}% SRBM
                  </div>
                  {cost && <CostList cost={cost} res={human.res} />}
                  <div className="buy-card__time">
                    <Icon name="clock" size={12} /> {maxed ? '—' : `${BMD_BUILD_DAYS} days`}
                  </div>
                  <button
                    className="btn btn--sm btn--block"
                    disabled={!can}
                    onClick={() => dispatch({ type: 'bmdBuild', name })}
                    title={maxed ? 'Maximum level' : can ? 'Upgrade missile defence' : 'Not enough resources'}
                  >
                    {maxed ? 'Max level' : can ? 'Upgrade' : 'Missing resources'}
                  </button>
                </div>
              )
            })()}
          </div>
          <div className="small muted mt8">
            Production is per territory: finished missiles join this
            arsenal, upgraded BMD raises interception odds against strikes on this territory.
          </div>
        </Section>
      )}

      {/* territory upgrades — visible, with effects explained */}
      {isMine && (
        <Section title="Territory upgrades">
          <div className="small muted mt8">
            Work crews improve this country while the clock runs — the benefit applies the moment
            the timer finishes.
          </div>
          <div className="upgrade-grid mt8">
            {['fort', 'dev', 'power', 'refinery', 'hydro'].map((up) => {
              const U = UPGRADES[up]
              // B2: an esoteric faction operating here builds influence −10 %
              const cost = upgradePct ? discountedCost(U.cost, upgradePct) : U.cost
              const done = t[up]
              const building = ordersHere.some((o) => o.kind === 'upgrade' && o.up === up)
              const can = !done && !building && Object.entries(cost).every(([rk, v]) => (human.res[rk] || 0) >= v)
              return (
                <div className="upgrade-card" key={up}>
                  <div className="upgrade-card__head">
                    <Icon name={U.icon} size={16} className={up === 'fort' ? 'info' : 'ok'} />
                    <b>{U.name}</b>
                    <span className="grow" />
                    {done ? (
                      <span className="chip chip--ok"><Icon name="check" size={11} /> Built</span>
                    ) : building ? (
                      <span className="chip chip--warn"><Icon name="clock" size={11} /> Building</span>
                    ) : (
                      <span className="chip"><Icon name="clock" size={11} /> {UPGRADE_DAYS[up]}d</span>
                    )}
                  </div>
                  <div className="small muted">{U.desc}</div>
                  <CostList cost={cost} res={human.res} />
                  <button
                    className="btn btn--sm btn--block"
                    disabled={!can}
                    onClick={() => dispatch({ type: 'upgrade', name, up })}
                    title={!done && !building ? U.desc : undefined}
                  >
                    {done
                      ? 'Completed'
                      : building
                        ? 'Under construction…'
                        : can
                          ? `Start work · ${UPGRADE_DAYS[up]} days`
                          : 'Not enough resources'}
                  </button>
                </div>
              )
            })}
          </div>
        </Section>
      )}

      {/* recruitment / march progress — right where you order it */}
      {ordersHere.length > 0 && (
        <Section title="In progress here">
          <div className="card mt8" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {ordersHere.map((o) => {
              const pct = Math.max(0, Math.min(100, (1 - o.daysLeft / o.totalDays) * 100))
              const label =
                o.kind === 'recruit'
                  ? `Recruiting ${UNITS[o.unit].name}`
                  : o.kind === 'upgrade'
                    ? `${UPGRADES[o.up].name}`
                    : o.kind === 'missile'
                      ? `${MISSILE_TIERS[o.tier].name} → ${o.to}`
                      : o.kind === 'missileBuild'
                        ? `Building ${MISSILE_TIERS[o.tier].name}`
                        : o.kind === 'bmdBuild'
                          ? 'Upgrading missile defence'
                          : `Marching ${o.from} → ${o.to}`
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
                      <Icon name={icon} size={14} className="info" /> {label}
                    </span>
                    <span className="small num warn">{Math.max(1, Math.ceil(o.daysLeft))}d left</span>
                  </div>
                  <div className="progress" title={`${Math.round(pct)}% complete`}>
                    <div className="progress__bar" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
        </Section>
      )}

      {/* strategic strike — reachable from any owned launcher in range */}
      {!isMine && t.owner !== null && (() => {
        const opts = strikeOptions(game, human.id, name)
        if (!opts.length) return null
        const bmd = t.data.missiles?.bmd || 0
        const best = {}
        for (const o of opts) best[o.tier] = (best[o.tier] || 0) + o.stock
        return (
          <Section title="Missile strike">
            <div className="small muted mt8">
              Launch from {new Set(opts.map((o) => o.from)).size} site(s) in range · stock in range shown.
            </div>
            {relationBetween(game.players[human.id]?.home, name) && (
              <div className="small danger mt4">
                ⚠ {name} is your treaty ally — striking breaks the pact; the world treats you as a pariah.
              </div>
            )}
            {isNuclear(name) && (
              <div className="small danger mt4">
                ☢ {name} is a nuclear-armed state — striking its heartland invites a nuclear response.
              </div>
            )}
            {Object.entries(best).map(([tier, stock]) => {
              const odds = interceptChance(bmd, tier)
              return (
                <div key={tier} className="row mt8" style={{ justifyContent: 'space-between' }}>
                  <span className="row small" style={{ gap: 7 }}>
                    <Icon name={MISSILE_TIERS[tier].icon} size={14} className="info" />
                    <b>{MISSILE_TIERS[tier].name}</b>
                    <span className="muted">×{stock}</span>
                    <span className={odds > 0.5 ? 'danger' : odds > 0.2 ? 'warn' : 'muted'}>
                      {Math.round(odds * 100)}% intercepted
                    </span>
                  </span>
                  <button
                    className="btn btn--sm btn--danger"
                    onClick={() => {
                      const pick = opts.find((o) => o.tier === tier)
                      if (pick) dispatch({ type: 'missile', from: pick.from, to: name, tier })
                    }}
                  >
                    Launch
                  </button>
                </div>
              )
            })}
          </Section>
        )
      })()}

      {/* production */}
      <Section title="Production / month" defaultOpen={false}>
        <div className="res-grid mt8">
          {RESOURCE_KEYS.map((k) => (
            <div key={k} className="res-chip" title={RESOURCES.find((r) => r.key === k)?.source}>
              <div className="res-chip__top">
                <ResIcon k={k} size={12} />
              </div>
              <div className="res-chip__val">{inc[k]}</div>
            </div>
          ))}
        </div>
      </Section>

      {/* real data */}
      <Section title="Resources" defaultOpen={false}>
        <div className="card mt8">
          {RESOURCE_KEYS.map((k) => {
            const R = RESOURCES.find((r) => r.key === k)
            const raw = t.data[R.field]
            const src = t.data._sources?.[k]
            return (
              <div className="stat-line" key={k}>
                <span className="stat-line__k">
                  <ResIcon k={k} size={13} /> {R.name}
                </span>
                <span className="stat-line__v">
                  {fmt(raw)} <small>{R.rawUnit}{src?.year ? ` · ${src.year}` : ''}</small>
                </span>
              </div>
            )
          })}
          <div className="small muted mt8">
            Sources: World Bank · FAO · EIA · USGS (2023–24 estimates)
          </div>
        </div>
      </Section>

    </>
  )
}

function NeighborRow({ name, game, action }) {
  const t = game.territories[name]
  const owner = t.owner !== null ? game.players[t.owner] : null
  return (
    <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
      <span className="row" style={{ gap: 7, minWidth: 0 }}>
        <span className="owner-dot" style={{ background: territoryColor(game, t) }} />
        <span className="small" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {name}
        </span>
        <span className="small muted num">{armyCount(t.army)}</span>
      </span>
      {action}
    </div>
  )
}

function FrontLines({ game, human, dispatch }) {
  if (!human) return <div className="empty">Select a country on the map.</div>
  const mine = Object.values(game.territories).filter((t) => t.owner === human.id)
  const fronts = mine
    .filter((t) => neighborsOf(t.name).some((n) => game.territories[n]?.owner !== human.id))
    .sort((a, b) => armyCount(b.army) - armyCount(a.army))
    .slice(0, 10)
  const myUnits = mine.reduce((s, t) => s + armyCount(t.army), 0)

  return (
    <>
      <div className="empty" style={{ paddingBottom: 18 }}>
        <Icon name="target" size={26} />
        <div style={{ marginTop: 6 }}>Click any country on the map to inspect and command it.</div>
      </div>

      <div className="card row" style={{ justifyContent: 'space-between' }}>
        <div>
          <div className="small muted">Your territories</div>
          <div className="num" style={{ fontSize: 22, fontWeight: 600 }}>{mine.length}</div>
        </div>
        <div>
          <div className="small muted">Your units</div>
          <div className="num" style={{ fontSize: 22, fontWeight: 600 }}>{myUnits}</div>
        </div>
        <div>
          <div className="small muted">Battles</div>
          <div className="num" style={{ fontSize: 22, fontWeight: 600 }}>
            {Object.keys(game.battles).length}
          </div>
        </div>
      </div>

      <Section title="Front lines">
        <div className="card mt8" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {fronts.map((t) => (
            <button
              key={t.name}
              className="btn btn--ghost"
              style={{ justifyContent: 'space-between', width: '100%' }}
              onClick={() => dispatch({ type: 'select', name: t.name })}
            >
              <span className="row" style={{ gap: 7 }}>
                <span className="owner-dot" style={{ background: playerColor(human) }} />
                {t.name}
              </span>
              <span className="small muted num">{armyCount(t.army)} u.</span>
            </button>
          ))}
          {fronts.length === 0 && <div className="small muted">No contested borders. Enjoy the peace.</div>}
        </div>
      </Section>
    </>
  )
}

