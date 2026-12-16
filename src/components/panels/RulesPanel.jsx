import { Icon } from '../../ui/Icons.jsx'
import { RESOURCES, RESOURCE_KEYS } from '../../game/formulas.js'
import { UNIT_LIST } from '../../game/units.js'
import { TRAINING_DAYS, UPGRADE_DAYS, UPGRADES, MARKET_PRICES, VICTORY_SHARE } from '../../game/config.js'
import { PLAYABLE_NAMES } from '../../game/geo.js'
import { SUPERPOWER_TOP } from '../../game/balance.js'
import { FACTIONS } from '../../data/factions.js'

const MODE_RULES = {
  conquest: {
    icon: 'trophy',
    title: 'Conquest — rule the world',
    text: 'Win by controlling your victory share of all territories (set at creation,10–90%, default50%), by being the last power standing, or by leading the world at the ten-year review.',
  },
  battle: {
    icon: 'sword',
    title: 'Battle — two sides, one survivor',
    text: 'Every country belongs to SIDE A or SIDE B. No friendly fire: you can never attack or missile your own side. The war ends when one side holds no territory left — no percentage, no review.',
  },
}

export default function RulesPanel({ mode = 'conquest' }) {
  return (
    <>
      <button
        className="btn btn--block"
        onClick={() => window.dispatchEvent(new CustomEvent('rr-tour'))}
        title="Show the step-by-step walkthrough again"
      >
        <Icon name="flag" size={15} /> Replay the guided tour
      </button>

      <section>
        <div className="panel-title">
          <Icon name={MODE_RULES[mode].icon} size={14} /> {MODE_RULES[mode].title}
        </div>
        <div className="card mt8 small dim">{MODE_RULES[mode].text}</div>
      </section>

      <section>
        <div className="panel-title">
          <Icon name="shield" size={14} /> Balanced starts — the ⚖ handicap
        </div>
        <div className="card mt8 small dim" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <span>
            Every country is ranked by <b className="info">real strength</b> (military index + GDP). The{' '}
            {SUPERPOWER_TOP} super-powers at the top of that ranking (today: United States, China, Russia, India) pay a
            premium for being picked: <b className="warn">starting garrisons −15 %</b>. Their full economy and
            production stay intact; only the units you begin with are trimmed.
          </span>
          <span>
            The pickers show a <b>⚖ BALANCE</b> badge when a super-power is selected, so nobody starts a giant by
            accident. The other {PLAYABLE_NAMES.length - SUPERPOWER_TOP} nations — and every AI — start exactly at their
            real figures.
          </span>
        </div>
      </section>

      <section>
        <div className="panel-title">
          <Icon name="eye" size={14} /> Factions &amp; orders — pick your network
        </div>
        <div className="card mt8 small dim" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <span>
            {FACTIONS.length} <b className="info">real organizations</b> with footprints grounded in
            where they actually operate — Freemasonry, Sufi orders, Catholic orders, Orthodox
            brotherhoods, rabbinic networks, sanghas, party families and more. Choose one when you
            start (SP, MP create or join), or stand alone — none is the default.
          </span>
          <span>
            One bonus by type, active only on its ground:{' '}
            <b className="ok">faith networks +15 % output</b> ·{' '}
            <b className="info">esoteric orders −10 % upgrades</b> ·{' '}
            <b className="warn">political movements −10 % recruiting</b>. AI nations already belong
            to one; any country's intel lists who operates there.
          </span>
        </div>
      </section>

      <section>
        <div className="panel-title">
          <Icon name="clock" size={14} /> Time is the core mechanic
        </div>
        <div className="card mt8 small dim" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <span>
            The world runs continuously: <b className="info">1 real second = 1 game-day at 1×</b>. Nothing waits for
            your turn — every power plays at the same time.
          </span>
          <span>
            <b>Pause anytime</b> (<span className="kbd">Space</span>) to think and issue orders without the world
            moving, exactly like Baldur&rsquo;s Gate. Speeds: <span className="kbd">1</span> 1× · <span className="kbd">2</span> 2× ·
            <span className="kbd">3</span> 4×.
          </span>
          <span>Auto-pause triggers (configurable in ⚙): your battle starts, you are attacked, an order completes.</span>
          <span>Everything costs time as well as resources:</span>
          <table className="table" style={{ marginTop: 2 }}>
            <tbody>
              {UNIT_LIST.map((u) => (
                <tr key={u.key}>
                  <td><Icon name={u.icon} size={14} /> {u.name}</td>
                  <td className="num warn">{TRAINING_DAYS[u.key]} days to train</td>
                </tr>
              ))}
              <tr><td><Icon name="move" size={14} /> Marching</td><td className="num warn">1–15+ days by distance</td></tr>
              <tr><td><Icon name="sword" size={14} /> Battle</td><td className="num warn">1 round / 4 game-days</td></tr>
              <tr><td><Icon name="fort" size={14} /> Fortification</td><td className="num warn">{UPGRADE_DAYS.fort} days</td></tr>
              <tr><td><Icon name="factory" size={14} /> Infrastructure</td><td className="num warn">{UPGRADE_DAYS.dev} days</td></tr>
              <tr><td><Icon name="cart" size={14} /> Market trades</td><td className="num ok">instant</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <div className="panel-title">
          <Icon name="credits" size={14} /> Resources
        </div>
        <div className="card mt8">
          <table className="table">
            <thead>
              <tr>
                <th>Resource</th>
                <th>Real measure</th>
                <th>Main source</th>
              </tr>
            </thead>
            <tbody>
              {RESOURCE_KEYS.map((k) => {
                const r = RESOURCES.find((x) => x.key === k)
                return (
                  <tr key={k}>
                    <td>
                      <span className="row" style={{ gap: 6 }}>
                        <Icon name={r.icon} size={14} /> {r.name}
                      </span>
                    </td>
                    <td className="small">{r.rawUnit}</td>
                    <td className="small muted">{r.source}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="small muted mt8">
            Country output is compressed with a square-root curve so giant producers dominate without making small
            nations worthless. Income accrues every game-day: monthly figure ÷ 30.
          </div>
        </div>
      </section>

      <section>
        <div className="panel-title">
          <Icon name="tank" size={14} /> Units
        </div>
        <div className="card mt8" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {UNIT_LIST.map((u) => (
            <div key={u.key}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="row" style={{ gap: 7, fontWeight: 600 }}>
                  <Icon name={u.icon} size={16} className="info" /> {u.name}
                </span>
                <span className="small muted num">HP {u.hp} · ATK {u.atk} · DEF {u.def}</span>
              </div>
              <div className="small muted" style={{ margin: '3px 0' }}>{u.desc}</div>
              <div className="costs">
                {Object.entries(u.cost).map(([k, v]) => {
                  const R = RESOURCES.find((x) => x.key === k)
                  return (
                    <span className="cost" key={k}>
                      <Icon name={R.icon} size={12} /> {v}
                    </span>
                  )
                })}
                <span className="cost warn">
                  <Icon name="clock" size={12} /> {TRAINING_DAYS[u.key]}d
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="panel-title">
          <Icon name="sword" size={14} /> Combat
        </div>
        <div className="card mt8 small dim" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <span>Both sides fire <b>simultaneously</b> each round (±15% variance).</span>
          <span>
            Damage hits the enemy&rsquo;s <b>highest-ATK units first</b> (focus fire): artillery and aircraft die before
            the infantry screen.
          </span>
          <span>
            Defenders get <b>+15% home-ground</b> bonus, <b>+25% more behind Fortification</b>. The battle preview runs a
            Monte-Carlo simulation to estimate your win chance.
          </span>
          <span>
            Battles last until one side is destroyed. You can <b>reinforce mid-battle</b> (march units into the
            battlefield) or <b>withdraw</b> — attackers retreat to their origin, defenders can evacuate the garrison to a
            friendly neighbor (losing the territory but saving the army).
          </span>
        </div>
      </section>

      <section>
        <div className="panel-title">
          <Icon name="factory" size={14} /> Upgrades & market
        </div>
        <div className="card mt8 small dim" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <span>
            <b>{UPGRADES.fort.icon} {UPGRADES.fort.name}</b> ({UPGRADE_DAYS.fort}d): {UPGRADES.fort.desc}
          </span>
          <span>
            <b>{UPGRADES.dev.icon} {UPGRADES.dev.name}</b> ({UPGRADE_DAYS.dev}d): {UPGRADES.dev.desc}
          </span>
          <span>
            <b>Market</b> converts credits into any resource you lack — buy and sell prices:{' '}
            {Object.entries(MARKET_PRICES)
              .filter(([, v]) => v)
              .map(([k, v]) => `${RESOURCES.find((r) => r.key === k)?.name} ${v.buy}/${v.sell}`)
              .join(' · ')}
            .
          </span>
          <span>
            <b>Missiles</b>: launch from any owned site within real range (SRBM1,000 · cruise2,500 ·
            MRBM5,500 · ICBM ~13,000 km) or from a <b>foreign base</b> (stock comes from home).
            The target's <b>missile defence</b> rolls to intercept — better BMD stops more, and
            longer-range tiers are harder to stop. Strikes attrit garrisons and can destroy
            infrastructure, but never capture land — <b>and during a siege the strike lands on the
            live battle garrison, killing defenders mid-battle</b>. Build missiles and upgrade BMD
            per territory in the Country tab. Striking a nuclear heartland invites a nuclear response.
          </span>
          <span>
            <b>Regional bonus</b>: hold every territory of a region and its mobilization bonus lands in your credits each
            month.
          </span>
        </div>
      </section>

      <section>
        <div className="panel-title">
          <Icon name="trophy" size={14} /> Victory & controls
        </div>
        <div className="card mt8 small dim" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <span>
            Win by controlling <b>{Math.round(VICTORY_SHARE * 100)}% of all territories</b> or by eliminating every other
            power.
          </span>
          <span className="row row--wrap" style={{ gap: 6, marginTop: 4 }}>
            <span className="chip"><span className="kbd">Space</span> pause</span>
            <span className="chip"><span className="kbd">1</span><span className="kbd">2</span><span className="kbd">3</span> speed</span>
            <span className="chip"><span className="kbd">Esc</span> close / deselect</span>
            <span className="chip"><span className="kbd">?</span> this page</span>
          </span>
          <span className="muted" style={{ marginTop: 6 }}>
            Data: World Bank (live), FAO, EIA, World Steel Association, USGS — see the database icon in the top bar for
            freshness and manual sync.
          </span>
        </div>
      </section>
    </>
  )
}
