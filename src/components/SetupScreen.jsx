import { useMemo, useState } from 'react'
import { Logo } from '../ui/Logo.jsx'
import { Icon } from '../ui/Icons.jsx'
import { realGarrison } from '../game/engine.js'
import { countryIncome, milPower, RESOURCES, RESOURCE_KEYS } from '../game/formulas.js'
import { UNITS, UNIT_KEYS } from '../game/units.js'
import { fmt } from '../ui/bits.jsx'
import RulesPanel from './panels/RulesPanel.jsx'

// ------------------------------------------------------------
// Feature illustrations — hand-drawn SVG, one per selling point
// ------------------------------------------------------------
const ART = {
  time: (
    <svg viewBox="0 0 64 64" width="52" height="52" fill="none" strokeWidth="2.4" strokeLinecap="round">
      <circle cx="32" cy="34" r="19" stroke="#38bdf8" />
      <path d="M32 23v11l7 5" stroke="#e8eefb" />
      <path d="M14 16a24 24 0 0 1 14-7" stroke="#f5a524" strokeDasharray="3 4" />
      <rect x="43" y="8" width="5" height="12" rx="1.5" fill="#f5a524" stroke="none" />
      <rect x="51" y="8" width="5" height="12" rx="1.5" fill="#f5a524" stroke="none" />
    </svg>
  ),
  world: (
    <svg viewBox="0 0 64 64" width="52" height="52" fill="none" strokeWidth="2.2" strokeLinecap="round">
      <circle cx="28" cy="32" r="18" stroke="#38bdf8" />
      <ellipse cx="28" cy="32" rx="8" ry="18" stroke="#38bdf8" opacity=".7" />
      <path d="M11 25h34M11 39h34M10 32h36" stroke="#38bdf8" opacity=".7" />
      <path d="M46 14c-3 0-5.5 2.4-5.5 5.4 0 4.1 5.5 9.1 5.5 9.1s5.5-5 5.5-9.1C51.5 16.4 49 14 46 14z" fill="#f5a524" stroke="#f5a524" />
      <circle cx="46" cy="19.5" r="2" fill="#0d1524" stroke="none" />
    </svg>
  ),
  resources: (
    <svg viewBox="0 0 64 64" width="52" height="52" fill="none" strokeWidth="2.2" strokeLinecap="round">
      <rect x="8" y="26" width="16" height="24" rx="3" stroke="#f5a524" />
      <path d="M8 33h16M8 43h16" stroke="#f5a524" opacity=".7" />
      <rect x="27" y="32" width="13" height="18" rx="3" stroke="#38bdf8" />
      <path d="M27 38h13" stroke="#38bdf8" opacity=".7" />
      <path d="M52 46V22M52 22c-3 0-5-2-5-5 3 0 5 2 5 5zM52 30c-3 0-5-2-5-5 3 0 5 2 5 5zM52 38c-3 0-5-2-5-5 3 0 5 2 5 5z" stroke="#3dd68c" />
      <path d="M44 50h16" stroke="#38bdf8" opacity=".5" />
    </svg>
  ),
  war: (
    <svg viewBox="0 0 64 64" width="52" height="52" fill="none" strokeWidth="2.4" strokeLinecap="round">
      <path d="M14 12l26 26M44 14L18 40" stroke="#e8eefb" />
      <path d="M12 44l8-8M44 46l8-8" stroke="#f5a524" />
      <path d="M32 6l2.5 5.5L40 14l-5.5 2.5L32 22l-2.5-5.5L24 14l5.5-2.5z" fill="#ff6369" stroke="none" />
      <path d="M48 54l1.5 3.5L53 59l-3.5 1.5L48 64" stroke="none" fill="#f5a524" opacity=".8" />
    </svg>
  ),
  intel: (
    <svg viewBox="0 0 64 64" width="52" height="52" fill="none" strokeWidth="2.2" strokeLinecap="round">
      <path d="M6 30s8-13 26-13 26 13 26 13-8 13-26 13S6 30 6 30z" stroke="#38bdf8" />
      <circle cx="32" cy="30" r="7" stroke="#f5a524" />
      <circle cx="32" cy="30" r="2.5" fill="#f5a524" stroke="none" />
      <path d="M14 52h5M23 52h5M32 52h5M41 52h5M50 52h5" stroke="#3dd68c" strokeWidth="3" />
    </svg>
  ),
  logistics: (
    <svg viewBox="0 0 64 64" width="52" height="52" fill="none" strokeWidth="2.2" strokeLinecap="round">
      <rect x="6" y="22" width="26" height="20" rx="2" stroke="#38bdf8" />
      <path d="M6 30h26" stroke="#38bdf8" opacity=".6" />
      <path d="M32 28h10l7 8v6H32z" stroke="#f5a524" />
      <circle cx="15" cy="46" r="4.5" stroke="#e8eefb" />
      <circle cx="41" cy="46" r="4.5" stroke="#e8eefb" />
      <path d="M46 16h6M49 12v8" stroke="#3dd68c" />
    </svg>
  ),
}

const FEATURES = [
  {
    art: 'time',
    title: 'Real time, with pause',
    text: 'The clock never stops — 1 second = 1 game-day at 1×. Hit Space to freeze the world and plan your orders, exactly like Baldur’s Gate. Speeds up to 4×.',
  },
  {
    art: 'world',
    title: '175 real nations',
    text: 'Pick any existing country and command it. The map starts exactly as the world is today: every nation owns its own land with its real army.',
  },
  {
    art: 'resources',
    title: '10 real resources',
    text: 'Oil, gas, cereal, livestock, fisheries, water, steel, minerals, manpower and GDP — live World Bank figures. Armies are built from what your land produces.',
  },
  {
    art: 'war',
    title: 'Wars that behave like wars',
    text: 'Combat is validated against real history: France 1940, Stalingrad, Normandy… and multi-year wars like Ukraine and Iran–Iraq. Break at 40% losses, not annihilation.',
  },
  {
    art: 'intel',
    title: 'Intelligence & real data',
    text: 'Open a dossier on any country: real armed forces, production, garrisons and relations. Colour the whole map by oil, cereal, military power…',
  },
  {
    art: 'logistics',
    title: 'Logistics wins wars',
    text: 'Marches burn rations and fuel, every battle round spends shells and ammo (FAO & EIA based). Run empty and your offensive stalls.',
  },
]

export default function SetupScreen({ data, auth, onOpenAuth, onLogout, onStart }) {
  const countries = data?.countries || []
  const [country, setCountry] = useState(() =>
    countries.some((c) => c.name === 'Spain') ? 'Spain' : countries[0]?.name || ''
  )
  const [difficulty, setDifficulty] = useState('normal')
  const [showRules, setShowRules] = useState(false)

  const byRegion = useMemo(() => {
    const map = {}
    for (const c of [...countries].sort((a, b) => a.name.localeCompare(b.name))) {
      const r = c.region || 'Other'
      ;(map[r] ||= []).push(c)
    }
    return Object.entries(map).sort((a, b) => a[0].localeCompare(b[0]))
  }, [countries])

  const selected = countries.find((c) => c.name === country)
  const preview = useMemo(() => {
    if (!selected) return null
    const inc = countryIncome(selected)
    const topRes = RESOURCE_KEYS
      .map((k) => [k, inc[k]])
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
    return { inc, topRes, garrison: realGarrison(selected), mil: milPower(selected) }
  }, [selected])

  const meta = data?.meta || {}

  return (
    <div className="setup">
      <div className="setup__inner">
        {/* ================= HERO ================= */}
        <header className="landing-hero">
          <div className="landing-hero__art" aria-hidden="true">
            <svg viewBox="0 0 900 260" preserveAspectRatio="xMidYMid slice">
              <defs>
                <radialGradient id="heroGlow" cx="50%" cy="45%" r="60%">
                  <stop offset="0%" stopColor="#1c3b66" stopOpacity=".85" />
                  <stop offset="100%" stopColor="#0a101c" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="900" height="260" fill="url(#heroGlow)" />
              <g stroke="#1e3a5f" strokeWidth="1" opacity=".8">
                {Array.from({ length: 19 }, (_, i) => (
                  <line key={`v${i}`} x1={i * 50} y1="0" x2={i * 50} y2="260" />
                ))}
                {Array.from({ length: 7 }, (_, i) => (
                  <line key={`h${i}`} x1="0" y1={i * 43} x2="900" y2={i * 43} />
                ))}
              </g>
              <g className="landing-hero__globe" stroke="#2f7fe8" fill="none" opacity=".55">
                <circle cx="450" cy="130" r="86" strokeWidth="2" />
                <ellipse cx="450" cy="130" rx="38" ry="86" strokeWidth="1.4" />
                <path d="M372 96h156M366 130h168M372 164h156" strokeWidth="1.4" />
              </g>
              <g stroke="#f5a524" strokeWidth="2.4" strokeLinecap="round" opacity=".9">
                <path d="M450 18v20M450 222v20M318 130h20M562 130h20" />
              </g>
              <circle cx="450" cy="130" r="5" fill="#f5a524" />
            </svg>
          </div>

          <div className="landing-hero__content">
            <Logo size={72} idPrefix="hero" />
            <h1 className="setup__title">
              HEGE<b>MON</b>
            </h1>
            <p className="setup__tag">
              Real-time world strategy on a real world map. Choose an existing nation — it starts with
              its real army and its real production, and so does every other country on Earth.
            </p>

            <div className="row row--wrap" style={{ justifyContent: 'center' }}>
              <span className="chip">
                <Icon name="globe" size={13} /> {countries.length} real nations
              </span>
              <span className="chip chip--info">
                <Icon name="target" size={13} /> wars validated against history
              </span>
              <span className="chip chip--ok">
                <Icon name="clock" size={13} /> 1 second = 1 game-day
              </span>
            </div>

            <div className="row row--wrap" style={{ justifyContent: 'center', marginTop: 4 }}>
              {auth?.user ? (
                <>
                  <button className="btn" onClick={onOpenAuth}>
                    <span className="owner-dot" style={{ background: '#3dd68c' }} />
                    {auth.user.name} · account
                  </button>
                  <button className="btn btn--logout" onClick={onLogout}>
                    <Icon name="x" size={14} /> Log out
                  </button>
                </>
              ) : (
                <button className="btn" onClick={onOpenAuth}>
                  <Icon name="users" size={15} /> Sign in / Register
                </button>
              )}
              <span className="small muted">one quick step before you command a nation</span>
            </div>

            <div className="landing-stats" style={{ width: '100%', maxWidth: 720, marginTop: 10 }}>
              <div className="stat-block">
                <div className="stat-block__num">{countries.length || 175}</div>
                <div className="stat-block__label">Playable nations</div>
              </div>
              <div className="stat-block">
                <div className="stat-block__num info">10</div>
                <div className="stat-block__label">Real resources</div>
              </div>
              <div className="stat-block">
                <div className="stat-block__num ok">13</div>
                <div className="stat-block__label">Wars simulated</div>
              </div>
              <div className="stat-block">
                <div className="stat-block__num">50%</div>
                <div className="stat-block__label">World to conquer</div>
              </div>
            </div>
          </div>
        </header>

        {/* ================= HOW IT WORKS ================= */}
        <section>
          <div className="landing-section-head">
            <span className="idx">01</span>
            <h2>How it works</h2>
          </div>
          <div className="landing-steps mt8">
            <div className="step-card">
              <span className="step-card__n">1</span>
              <div>
                <h3>Choose your nation</h3>
                <p>Any of {countries.length} real countries, with its real army, economy and production from day one.</p>
              </div>
            </div>
            <div className="step-card">
              <span className="step-card__n">2</span>
              <div>
                <h3>Create your account</h3>
                <p>Email or Google — one quick sign-in keeps your profile, your session and your ongoing war.</p>
              </div>
            </div>
            <div className="step-card">
              <span className="step-card__n">3</span>
              <div>
                <h3>Command in real time</h3>
                <p>The world never stops. Pause to plan, recruit, march and conquer until you hold50% of the world — or lead it at the ten-year review.</p>
              </div>
            </div>
          </div>
        </section>

        {/* ================= FEATURES ================= */}
        <section>
          <div className="landing-section-head">
            <span className="idx">02</span>
            <h2>What is inside</h2>
          </div>
          <div className="landing-features mt8">
            {FEATURES.map((f) => (
              <article className="feature-card" key={f.title}>
                <div className="feature-card__art">{ART[f.art]}</div>
                <div>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* ================= SETUP ================= */}
        <section>
          <div className="landing-section-head">
            <span className="idx">03</span>
            <h2>Start the war</h2>
          </div>
          <div className="setup__grid mt8">
          <section className="card">
            <div className="card__head">
              <h2 className="panel-title" style={{ flex: 1 }}>
                <Icon name="flag" size={14} /> Your nation
              </h2>
            </div>

            <div className="form-field">
              <label htmlFor="country">Command this country</label>
              <select
                id="country"
                className="select"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                style={{ fontSize: 15, padding: '9px 11px' }}
              >
                {byRegion.map(([region, list]) => (
                  <optgroup key={region} label={region}>
                    {list.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            {preview && selected && (
              <div className="mt12" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="row row--wrap" style={{ gap: 6 }}>
                  <span className="chip">{selected.region || '—'}</span>
                  <span className="chip">
                    <Icon name="labor" size={12} /> {fmt(selected.pop)}M people
                  </span>
                  <span className="chip">
                    <Icon name="credits" size={12} /> ${fmt(selected.gdp)}B GDP
                  </span>
                  <span className="chip chip--warn">
                    <Icon name="target" size={12} /> power index {fmt(preview.mil)}
                  </span>
                </div>

                <div>
                  <div className="small muted" style={{ marginBottom: 5 }}>
                    Starting garrison (from real armed forces):
                  </div>
                  <div className="row row--wrap" style={{ gap: 6 }}>
                    {UNIT_KEYS.filter((k) => preview.garrison[k] > 0).map((k) => (
                      <span key={k} className="chip">
                        <Icon name={UNITS[k].icon} size={13} /> {UNITS[k].name}{' '}
                        <b className="num">{preview.garrison[k]}</b>
                      </span>
                    ))}
                    <span className="chip chip--info">
                      <Icon name="users" size={12} /> {fmt(selected.personnel)}k personnel
                    </span>
                    {selected.tanks > 0 && (
                      <span className="chip">
                        <Icon name="tank" size={12} /> {fmt(selected.tanks)} tanks
                      </span>
                    )}
                    {selected.aircraft > 0 && (
                      <span className="chip">
                        <Icon name="air" size={12} /> {fmt(selected.aircraft)} aircraft
                      </span>
                    )}
                    {selected.naval > 0 && (
                      <span className="chip">
                        <Icon name="ship" size={12} /> {fmt(selected.naval)} ships
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <div className="small muted" style={{ marginBottom: 5 }}>Production / month:</div>
                  <div className="row row--wrap" style={{ gap: 6 }}>
                    {preview.topRes.map(([k, v]) => (
                      <span key={k} className="chip">
                        <Icon name={RESOURCES.find((r) => r.key === k).icon} size={13} />{' '}
                        <b className="num">{v}</b>
                      </span>
                    ))}
                    {preview.topRes.length === 0 && <span className="small muted">minimal output</span>}
                  </div>
                </div>

                <div className="small muted">
                  {selected.personnel >= 1000
                    ? 'A great power: strong garrison, but the whole world will watch your borders.'
                    : selected.personnel >= 100
                      ? 'A regional power: enough force to defend your borders and look for opportunities.'
                      : 'A small nation: survive carefully — pick your wars very wisely.'}
                </div>
              </div>
            )}

            {/* difficulty: last element of this block */}
            <div className="form-field" style={{ marginTop: 14 }}>
              <label htmlFor="difficulty">AI difficulty — how the other174 nations play</label>
              <select
                id="difficulty"
                className="select"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                style={{ fontSize: 14, padding: '9px 11px' }}
              >
                <option value="easy">Easy — passive neighbours, slow to attack</option>
                <option value="normal">Normal — balanced opponents that react to you</option>
                <option value="hard">Hard — aggressive, forms coalitions against the leader</option>
              </select>
              <div className="form-hint">
                Applies to every AI nation at once. Small nations are hard mode whatever you pick.
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card__head">
              <h2 className="panel-title" style={{ flex: 1 }}>
                <Icon name="book" size={14} /> How to play
              </h2>
            </div>
            <div className="howto">
              <div className="howto__item">
                <Icon name="clock" size={16} />
                <span>
                  <b>Time always runs</b> — press <span className="kbd">Space</span> to pause and issue
                  orders, like Baldur’s Gate.
                </span>
              </div>
              <div className="howto__item">
                <Icon name="tank" size={16} />
                <span>
                  <b>Armies come from your land</b> — infantry eats grain, meat and water; armor needs oil,
                  steel and minerals.
                </span>
              </div>
              <div className="howto__item">
                <Icon name="sword" size={16} />
                <span>
                  <b>Fight in real time</b> — battles resolve every 4 game-days; reinforce mid-fight or
                  retreat before you are wiped.
                </span>
              </div>
              <div className="howto__item">
                <Icon name="trophy" size={16} />
                <span>
                  <b>Victory</b> — control 50% of territories, be the last nation standing, or lead the world at the ten-year review.
                </span>
              </div>
            </div>

            <div className="mt12">
              <div className="small muted" style={{ marginBottom: 7, fontWeight: 600 }}>
                Controls once you are in the game:
              </div>
              <div className="howto">
                <div className="howto__item">
                  <span className="kbd">Space</span>
                  <span>Pause / resume the world — issue orders while paused</span>
                </div>
                <div className="howto__item">
                  <span>
                    <span className="kbd">1</span> <span className="kbd">2</span> <span className="kbd">3</span>
                  </span>
                  <span>Game speed: 1× (1 day/second), 2×, 4×</span>
                </div>
                <div className="howto__item">
                  <span className="kbd">Esc</span>
                  <span>Close dialogs or clear the selection</span>
                </div>
                <div className="howto__item">
                  <span className="kbd">Click</span>
                  <span>Click a country to inspect it; scroll to zoom, drag to pan</span>
                </div>
              </div>
              <button className="btn btn--block mt12" onClick={() => setShowRules(true)}>
                <Icon name="book" size={15} /> Read the full rules &amp; manual
              </button>
            </div>
          </section>
        </div>
        </section>

        <div className="row" style={{ justifyContent: 'center', flexDirection: 'column', gap: 8 }}>
          <button
            className="btn btn--primary"
            style={{ padding: '13px 42px', fontSize: 15 }}
            onClick={() => onStart({ country, difficulty })}
            disabled={!country}
          >
            <Icon name="flag" size={17} /> GO TO WAR AS {String(country || '').toUpperCase()}
          </button>
          <span className="small muted">
            {auth?.user
              ? `Playing as ${auth.user.name} — your session and your war are kept on refresh.`
              : auth?.checked === false
                ? 'Checking your session…'
                : 'An account is required to play — sign in with email or Google.'}
          </span>
        </div>
      </div>

      {showRules && (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setShowRules(false)}>
          <div className="modal modal--wide" role="dialog" aria-modal="true" aria-label="Rules manual">
            <div className="modal__head">
              <Icon name="book" size={20} className="warn" />
              <h2 className="modal__title">Rules &amp; manual</h2>
              <span className="grow" />
              <button className="btn btn--icon btn--ghost" onClick={() => setShowRules(false)} title="Close (Esc)">
                <Icon name="x" size={16} />
              </button>
            </div>
            <div className="modal__body">
              <RulesPanel />
            </div>
            <div className="modal__foot">
              <button className="btn btn--primary" onClick={() => setShowRules(false)}>
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
