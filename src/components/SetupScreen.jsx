import { useEffect, useMemo, useState } from 'react'
import { Logo } from '../ui/Logo.jsx'
import { Icon } from '../ui/Icons.jsx'
import { realGarrison } from '../game/engine.js'
import { handicapFor, scaleArmy } from '../game/balance.js'
import { countryIncome, milPower, RESOURCES, RESOURCE_KEYS } from '../game/formulas.js'
import { UNITS, UNIT_KEYS } from '../game/units.js'
import { fmt } from '../ui/bits.jsx'
import RulesPanel from './panels/RulesPanel.jsx'
import MultiplayerLobby from './MultiplayerLobby.jsx'
import GameModeFields from './GameModeFields.jsx'
import Rankings from './Rankings.jsx'
import BalanceBadge from './BalanceBadge.jsx'
import SectCard from './SectCard.jsx'
import ThemeToggle from '../ui/ThemeToggle.jsx'
import { FACTIONS, FACTION_TYPES } from '../data/factions.js'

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

// ------------------------------------------------------------
// Entry-mode scenes — one hand-drawn SVG per way to play
// ------------------------------------------------------------
const MODE_ART = {
  sp: (
    <svg viewBox="0 0 320 132" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id="spGlow" cx="50%" cy="55%" r="55%">
          <stop offset="0%" stopColor="#f5a524" stopOpacity=".28" />
          <stop offset="100%" stopColor="#f5a524" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="320" height="132" fill="url(#spGlow)" />
      {/* map grid */}
      <g stroke="#1e3a5f" strokeWidth="1" opacity=".8">
        {Array.from({ length: 9 }, (_, i) => (
          <line key={`v${i}`} x1={i * 40} y1="0" x2={i * 40} y2="132" />
        ))}
        {Array.from({ length: 4 }, (_, i) => (
          <line key={`h${i}`} x1="0" y1={i * 44} x2="320" y2={i * 44} />
        ))}
      </g>
      {/* lone commander: globe + flag + reticle */}
      <g stroke="#38bdf8" fill="none" opacity=".85">
        <circle cx="160" cy="66" r="34" strokeWidth="2" />
        <ellipse cx="160" cy="66" rx="15" ry="34" strokeWidth="1.3" />
        <path d="M128 52h64M126 66h68M128 80h64" strokeWidth="1.3" />
      </g>
      <g stroke="#f5a524" strokeWidth="2.2" strokeLinecap="round">
        <path d="M160 14v14M160 104v14M104 66h14M202 66h14" opacity=".9" />
      </g>
      <circle cx="160" cy="66" r="4" fill="#f5a524" />
      {/* your flag */}
      <g>
        <path d="M226 92V44" stroke="#e8eefb" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M226 46h26l-6 8 6 8h-26z" fill="#ff6369" />
      </g>
      {/* enemy markers, dim */}
      <g fill="#7d90b2" opacity=".65">
        <circle cx="74" cy="38" r="3.5" />
        <circle cx="58" cy="92" r="3.5" />
        <circle cx="272" cy="30" r="3.5" />
      </g>
    </svg>
  ),
  mp: (
    <svg viewBox="0 0 320 132" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id="mpGlow" cx="50%" cy="55%" r="55%">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity=".3" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="320" height="132" fill="url(#mpGlow)" />
      <g stroke="#1e3a5f" strokeWidth="1" opacity=".8">
        {Array.from({ length: 9 }, (_, i) => (
          <line key={`v${i}`} x1={i * 40} y1="0" x2={i * 40} y2="132" />
        ))}
        {Array.from({ length: 4 }, (_, i) => (
          <line key={`h${i}`} x1="0" y1={i * 44} x2="320" y2={i * 44} />
        ))}
      </g>
      {/* three commanders, one live world */}
      <g stroke="#38bdf8" strokeWidth="1.8" opacity=".85">
        <path d="M92 44 L160 78 M228 44 L160 78 M92 44 L228 44" strokeDasharray="5 6" />
      </g>
      {[
        { x: 92, y: 44, c: '#f5a524' },
        { x: 228, y: 44, c: '#3dd68c' },
        { x: 160, y: 78, c: '#ff6369' },
      ].map((n, i) => (
        <g key={i}>
          <circle cx={n.x} cy={n.y} r="13" fill="#0d1524" stroke={n.c} strokeWidth="2.2" />
          <circle cx={n.x} cy={n.y} r="4.5" fill={n.c} />
        </g>
      ))}
      {/* shared pause ring over the middle node */}
      <circle cx="160" cy="78" r="21" fill="none" stroke="#38bdf8" strokeWidth="1.4" strokeDasharray="3 5" opacity=".8" />
      {/* invite link arrow */}
      <g stroke="#e8eefb" strokeWidth="2" strokeLinecap="round" fill="none">
        <path d="M40 104h44" />
        <path d="M76 97l9 7-9 7" />
      </g>
      <rect x="14" y="94" width="24" height="20" rx="5" fill="#0d1524" stroke="#7d90b2" strokeWidth="1.6" />
      <path d="M20 104h12M20 109h8" stroke="#7d90b2" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  ),
}

// ------------------------------------------------------------
// "How it works" scenes — one SVG per step, same visual language
// as the mode blocks
// ------------------------------------------------------------
const STEP_ART = {
  pick: (
    <svg viewBox="0 0 320 112" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id="st1g" cx="62%" cy="55%" r="55%">
          <stop offset="0%" stopColor="#f5a524" stopOpacity=".26" />
          <stop offset="100%" stopColor="#f5a524" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="320" height="112" fill="url(#st1g)" />
      <g stroke="#1e3a5f" strokeWidth="1" opacity=".75">
        {Array.from({ length: 9 }, (_, i) => (
          <line key={i} x1={i * 40} y1="0" x2={i * 40} y2="112" />
        ))}
        <line x1="0" y1="56" x2="320" y2="56" />
      </g>
      {/* land masses — one already picked */}
      <g strokeLinejoin="round">
        <path d="M40 34l40-12 34 16-8 34-42 10-28-20z" fill="#16213a" stroke="#2c3d61" strokeWidth="2" />
        <path d="M150 26l46-6 30 24-14 32-48 6-24-26z" fill="#16213a" stroke="#f5a524" strokeWidth="2.4" />
        <path d="M246 44l40-10 24 20-10 28-42 6-18-24z" fill="#16213a" stroke="#2c3d61" strokeWidth="2" />
      </g>
      {/* targeting pin on the chosen land */}
      <g>
        <path d="M204 24v-14" stroke="#f5a524" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="204" cy="6" r="5" fill="#f5a524" />
        <circle cx="204" cy="46" r="16" fill="none" stroke="#f5a524" strokeWidth="1.6" strokeDasharray="4 5" />
        <circle cx="204" cy="46" r="4" fill="#f5a524" />
      </g>
      <g stroke="#f5a524" strokeWidth="2" strokeLinecap="round" opacity=".9">
        <path d="M204 74v14M174 46h-12M242 46h12" />
      </g>
    </svg>
  ),
  account: (
    <svg viewBox="0 0 320 112" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id="st2g" cx="45%" cy="55%" r="60%">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity=".26" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="320" height="112" fill="url(#st2g)" />
      <g stroke="#1e3a5f" strokeWidth="1" opacity=".75">
        {Array.from({ length: 9 }, (_, i) => (
          <line key={i} x1={i * 40} y1="0" x2={i * 40} y2="112" />
        ))}
        <line x1="0" y1="56" x2="320" y2="56" />
      </g>
      {/* ID card */}
      <g>
        <rect x="74" y="24" width="120" height="66" rx="9" fill="#0d1524" stroke="#38bdf8" strokeWidth="2.2" />
        <circle cx="104" cy="50" r="13" fill="#16213a" stroke="#38bdf8" strokeWidth="1.8" />
        <path d="M96 56a9 9 0 0 1 16 0" stroke="#38bdf8" strokeWidth="1.8" fill="none" />
        <circle cx="104" cy="46" r="4.5" fill="#38bdf8" />
        <g stroke="#7d90b2" strokeWidth="2.4" strokeLinecap="round">
          <path d="M126 44h50M126 54h38M126 64h44" />
        </g>
      </g>
      {/* shield check = your session is safe */}
      <g>
        <path
          d="M234 30l20 7v12c0 11-8 19-20 23-12-4-20-12-20-23V37z"
          fill="#0d1524"
          stroke="#3dd68c"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path d="M225 51l6 6 12-13" stroke="#3dd68c" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <g stroke="#38bdf8" strokeWidth="1.6" strokeDasharray="4 6" fill="none" opacity=".85">
        <path d="M196 56h16" />
      </g>
    </svg>
  ),
  command: (
    <svg viewBox="0 0 320 112" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id="st3g" cx="35%" cy="55%" r="60%">
          <stop offset="0%" stopColor="#3dd68c" stopOpacity=".22" />
          <stop offset="100%" stopColor="#3dd68c" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="320" height="112" fill="url(#st3g)" />
      <g stroke="#1e3a5f" strokeWidth="1" opacity=".75">
        {Array.from({ length: 9 }, (_, i) => (
          <line key={i} x1={i * 40} y1="0" x2={i * 40} y2="112" />
        ))}
        <line x1="0" y1="56" x2="320" y2="56" />
      </g>
      {/* chrono ring with a pause glyph — you control time */}
      <g transform="translate(74 56)">
        <circle r="34" fill="#0d1524" stroke="#1e3a5f" strokeWidth="6" />
        <path d="M0 -34a34 34 0 0 1 29 51" fill="none" stroke="#3dd68c" strokeWidth="6" strokeLinecap="round" />
        <g fill="#e8eefb">
          <rect x="-9" y="-9" width="6" height="18" rx="2" />
          <rect x="3" y="-9" width="6" height="18" rx="2" />
        </g>
      </g>
      {/* orders marching out to the map */}
      <g stroke="#f5a524" strokeWidth="2.4" strokeLinecap="round" fill="none">
        <path d="M130 44h58" strokeDasharray="5 6" />
        <path d="M180 37l9 7-9 7" />
        <path d="M130 70h84" strokeDasharray="5 6" opacity=".65" />
        <path d="M206 63l9 7-9 7" opacity=".65" />
      </g>
      <g>
        <path d="M250 78V34" stroke="#e8eefb" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M250 36h24l-6 7 6 7h-24z" fill="#ff6369" />
      </g>
    </svg>
  ),
}

const STEPS = [
  {
    art: 'pick',
    title: 'Choose your nation',
    text: 'Any of {N} real countries, with its real army, economy and production from day one.',
  },
  {
    art: 'account',
    title: 'Create your account',
    text: 'Email or Google — one quick sign-in keeps your profile, your session and your ongoing war.',
  },
  {
    art: 'command',
    title: 'Command in real time',
    text: 'The world never stops. Pause to plan, recruit, march and conquer until you hold 50% of the world — or lead it at the ten-year review.',
  },
]

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** The two way-to-play blocks — used in the hero AND in the play section. */
function ModeBlocks({ entry, onChoose }) {
  return (
            <div className="mode-grid" role="group" aria-label="Choose how to play">
              <button
                className={`mode-card ${entry === 'sp' ? 'mode-card--on' : ''}`}
                data-entry="sp"
                onClick={() => onChoose('sp')}
              >
                <span className="mode-card__art">{MODE_ART.sp}</span>
                <span className="mode-card__body">
                  <span className="mode-card__tag">Solo campaign</span>
                  <b>Single player</b>
                  <small>Command one nation against 174 AI powers on a live world map.</small>
                  <span className="mode-card__list">
                    <i>
                      <Icon name="check" size={12} /> Real armies, economy & production
                    </i>
                    <i>
                      <Icon name="check" size={12} /> Pause & plan at your own pace
                    </i>
                    <i>
                      <Icon name="check" size={12} /> Conquer 50% — or be the last standing
                    </i>
                  </span>
                  <span className="mode-card__cta">
                    <Icon name="sword" size={15} /> Start your war
                    <Icon name="chevronR" size={15} className="mode-card__go" />
                  </span>
                </span>
              </button>

              <button
                className={`mode-card ${entry === 'mp' ? 'mode-card--on' : ''}`}
                data-entry="mp"
                onClick={() => onChoose('mp')}
              >
                <span className="mode-card__art">{MODE_ART.mp}</span>
                <span className="mode-card__body">
                  <span className="mode-card__tag mode-card__tag--info">Live with others</span>
                  <b>Multiplayer</b>
                  <small>One shared world — invite a friend or jump into the public lobby.</small>
                  <span className="mode-card__list">
                    <i>
                      <Icon name="check" size={12} /> Public lobby or private invite link
                    </i>
                    <i>
                      <Icon name="check" size={12} /> Shared pause — time waits for everyone
                    </i>
                    <i>
                      <Icon name="check" size={12} /> Pick a free country, take command
                    </i>
                  </span>
                  <span className="mode-card__cta">
                    <Icon name="users" size={15} /> Create or join a game
                    <Icon name="chevronR" size={15} className="mode-card__go" />
                  </span>
                </span>
              </button>
            </div>
  )
}

export default function SetupScreen({ data, auth, onOpenAuth, onLogout, onStart }) {
  const countries = data?.countries || []
  const [country, setCountry] = useState(() =>
    countries.some((c) => c.name === 'Spain') ? 'Spain' : countries[0]?.name || ''
  )
  const [difficulty, setDifficulty] = useState('normal')
  const [mode, setMode] = useState('conquest')
  const [victoryShare, setVictoryShare] = useState(0.5)
  const [sides, setSides] = useState(null)
  const [sect, setSect] = useState('') // B2 faction ('' = none, the default)
  const [showRules, setShowRules] = useState(false)

  // entry flow: the landing asks HOW you want to play first, then shows
  // only that form (null → both choices still offered)
  const [entry, setEntry] = useState(null) // null | 'sp' | 'mp'
  const [slide, setSlide] = useState(0)
  const [slideHover, setSlideHover] = useState(false)

  // feature carousel: auto-advance, pause on hover, respect reduced motion
  useEffect(() => {
    if (slideHover || prefersReducedMotion()) return
    const id = setInterval(() => setSlide((s) => (s + 1) % FEATURES.length), 5200)
    return () => clearInterval(id)
  }, [slideHover])

  // scroll-reveal: sections fade/rise in as they enter the viewport
  useEffect(() => {
    if (prefersReducedMotion()) return
    const els = [...document.querySelectorAll('.reveal')]
    if (!('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('is-in'))
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('is-in')
            io.unobserve(e.target)
          }
        }
      },
      { threshold: 0.12 }
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [entry])

  const scrollToPlay = () => {
    document
      .getElementById('play')
      ?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
  }

  const choose = (mode) => {
    setEntry(mode)
    // let the section render, then glide to it
    setTimeout(() => {
      document.getElementById('play')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
    }, 80)
  }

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
    // B1: super-power picks preview the ACTUAL (handicapped) start
    const h = handicapFor(selected.name, countries)
    return {
      inc,
      topRes,
      garrison: scaleArmy(realGarrison(selected), h?.factor ?? 1),
      mil: milPower(selected),
      handicap: h,
    }
  }, [selected, countries])

  return (
    <div className="setup">
      {/* ================= NAV (sticky glass) ================= */}
      <nav className="lnav">
        <a className="lnav__brand" href="#top">
          <Logo size={26} idPrefix="nav" />
          <span>
            HEGE<b>MON</b>
          </span>
        </a>
        <div className="lnav__links">
          <a href="#how">How it works</a>
          <a href="#features">Features</a>
          <a href="#play" onClick={() => setEntry((e) => e || null)}>
            Play
          </a>
        </div>
        <div className="lnav__spacer" style={{ flex: 1 }} />
        <ThemeToggle />
        {auth?.user ? (
          <div className="row" style={{ gap: 6 }}>
            <button className="btn btn--sm" onClick={onOpenAuth}>
              <span className="owner-dot" style={{ background: '#3dd68c' }} />
              {auth.user.name}
            </button>
            <button className="btn btn--sm btn--ghost" onClick={onLogout} title="Sign out">
              <Icon name="x" size={13} />
            </button>
          </div>
        ) : (
          <button className="btn btn--sm" onClick={onOpenAuth}>
            <Icon name="users" size={14} /> Sign in
          </button>
        )}
      </nav>

      <div className="setup__inner" id="top">
        {/* ================= HERO ================= */}
        <header className="hero">
          <div className="hero__bg" aria-hidden="true">
            <svg viewBox="0 0 900 420" preserveAspectRatio="xMidYMid slice">
              <defs>
                <radialGradient id="heroGlow" cx="50%" cy="38%" r="62%">
                  <stop offset="0%" stopColor="#1c3b66" stopOpacity=".9" />
                  <stop offset="100%" stopColor="#0a101c" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="heroFade" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0a101c" stopOpacity="0" />
                  <stop offset="100%" stopColor="#0a101c" stopOpacity=".9" />
                </linearGradient>
              </defs>
              <rect width="900" height="420" fill="url(#heroGlow)" />
              {/* horizon grid, gently converging */}
              <g stroke="#1e3a5f" strokeWidth="1" opacity=".7">
                {Array.from({ length: 19 }, (_, i) => (
                  <line key={`v${i}`} x1={i * 50} y1="0" x2={i * 50} y2="420" />
                ))}
                {Array.from({ length: 10 }, (_, i) => (
                  <line key={`h${i}`} x1="0" y1={i * 46} x2="900" y2={i * 46} />
                ))}
              </g>
              {/* slowly rotating command globe */}
              <g className="hero__globe" stroke="#2f7fe8" fill="none" opacity=".5">
                <circle cx="450" cy="180" r="120" strokeWidth="2" />
                <ellipse cx="450" cy="180" rx="52" ry="120" strokeWidth="1.4" />
                <path d="M342 132h216M330 180h240M342 228h216" strokeWidth="1.4" />
              </g>
              <g stroke="#f5a524" strokeWidth="2.4" strokeLinecap="round" opacity=".85">
                <path d="M450 34v26M450 300v26M294 180h26M580 180h26" />
              </g>
              <circle cx="450" cy="180" r="5" fill="#f5a524" />
              <rect y="330" width="900" height="90" fill="url(#heroFade)" />
            </svg>
          </div>

          <div className="hero__content">
            <span className="hero__kicker">Real-time world strategy</span>
            <Logo size={64} idPrefix="hero" />
            <h1 className="setup__title">
              HEGE<b>MON</b>
            </h1>
            <p className="setup__tag">
              Command an existing nation on a real world map — it starts with its real army and
              its real production, and so does every other country on Earth. The clock never stops.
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
            <button
              className="btn btn--primary hero__cta"
              onClick={scrollToPlay}
            >
              <Icon name="flag" size={16} /> Choose how to play
              <Icon name="chevronD" size={15} />
            </button>

            <div className="landing-stats">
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
        <section className="reveal" id="how">
          <div className="landing-section-head">
            <span className="idx">01</span>
            <h2>How it works</h2>
          </div>
          <div className="landing-steps mt8">
            {STEPS.map((step, i) => (
              <button type="button" className="step-card" key={step.title} onClick={scrollToPlay}>
                <span className="step-card__art" aria-hidden="true">
                  {STEP_ART[step.art]}
                </span>
                <span className="step-card__n">{i + 1}</span>
                <span className="step-card__body">
                  <h3>{step.title}</h3>
                  <p>{step.text.replace('{N}', String(countries.length || 175))}</p>
                  <span className="step-card__go">
                    Choose how to play <Icon name="chevronR" size={14} />
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* ================= FEATURES (carousel) ================= */}
        <section className="reveal" id="features">
          <div className="landing-section-head">
            <span className="idx">02</span>
            <h2>What is inside</h2>
          </div>

          <div
            className="fcarousel mt8"
            onMouseEnter={() => setSlideHover(true)}
            onMouseLeave={() => setSlideHover(false)}
          >
            <div className="fcarousel__track" style={{ transform: `translateX(-${slide * 100}%)` }}>
              {FEATURES.map((f, i) => (
                <article className="fslide" key={f.title} aria-hidden={i !== slide}>
                  <div className="fslide__art">{ART[f.art]}</div>
                  <div className="fslide__text">
                    <span className="fslide__idx">
                      {String(i + 1).padStart(2, '0')} / {String(FEATURES.length).padStart(2, '0')}
                    </span>
                    <h3>{f.title}</h3>
                    <p>{f.text}</p>
                  </div>
                </article>
              ))}
            </div>

            <div className="fcarousel__ui">
              <button
                className="btn btn--icon btn--ghost"
                onClick={() => setSlide((s) => (s - 1 + FEATURES.length) % FEATURES.length)}
                aria-label="Previous feature"
              >
                <Icon name="chevronL" size={16} />
              </button>
              <div className="fcarousel__dots">
                {FEATURES.map((f, i) => (
                  <button
                    key={f.title}
                    className={`fcarousel__dot ${i === slide ? 'is-on' : ''}`}
                    onClick={() => setSlide(i)}
                    aria-label={`Feature ${i + 1}: ${f.title}`}
                  />
                ))}
              </div>
              <button
                className="btn btn--icon btn--ghost"
                onClick={() => setSlide((s) => (s + 1) % FEATURES.length)}
                aria-label="Next feature"
              >
                <Icon name="chevronR" size={16} />
              </button>
            </div>
          </div>
        </section>

        {/* ================= PLAY (entry-dependent) ================= */}
        <section className="reveal" id="play">
          <div className="landing-section-head">
            <span className="idx">03</span>
            <h2>
              {entry === 'mp' ? 'Play with others' : entry === 'sp' ? 'Start the war' : 'Choose how to play'}
            </h2>
            {entry && (
              <button className="btn btn--sm btn--ghost" onClick={() => setEntry(null)} title="Choose another mode">
                <Icon name="chevronL" size={13} /> change
              </button>
            )}
          </div>

          {entry === null && (
            <div className="entry-pick">
              <p className="entry-pick__lead">
                Pick your way to play — the matching form appears right here.
              </p>
              <ModeBlocks entry={entry} onChoose={choose} />
            </div>
          )}

          {entry === 'sp' && (
            <>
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
                    <div className="mt12" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {/* country dossier header */}
                      <div className="dossier-head">
                        <span className="dossier-head__emblem">
                          {String(selected.name)
                            .split(' ')
                            .map((w) => w[0])
                            .join('')
                            .slice(0, 2)
                            .toUpperCase()}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div className="dossier-head__name">{selected.name}</div>
                          <div className="dossier-head__sub">
                            {selected.region || '—'} · {fmt(selected.pop)}M people · $
                            {fmt(selected.gdp)}B GDP
                          </div>
                        </div>
                        <div className="dossier-head__power">
                          <b>{fmt(preview.mil)}</b>
                          <span>power index</span>
                        </div>
                      </div>

                      {/* B1: fair-play handicap for super-power picks */}
                      <BalanceBadge country={country} rows={countries} />

                      {/* starting garrison, drawn as bars */}
                      <div>
                        <div className="small muted" style={{ marginBottom: 7 }}>
                          Starting garrison (from real armed forces
                          {preview.handicap ? ` · balanced −${preview.handicap.pct}%` : ''})
                        </div>
                        <div className="gbars">
                          {(() => {
                            const present = UNIT_KEYS.filter((k) => preview.garrison[k] > 0)
                            const gmax = Math.max(1, ...present.map((k) => preview.garrison[k]))
                            return present.map((k) => (
                              <div className="gbar" key={k}>
                                <span className="gbar__label">
                                  <Icon name={UNITS[k].icon} size={13} /> {UNITS[k].name}
                                </span>
                                <div className="gbar__track">
                                  <div style={{ width: `${Math.max(6, (preview.garrison[k] / gmax) * 100)}%` }} />
                                </div>
                                <b className="gbar__val">{preview.garrison[k]}</b>
                              </div>
                            ))
                          })()}
                        </div>
                      </div>

                      {/* real inventories + production */}
                      <div className="row row--wrap" style={{ gap: 6 }}>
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

                  <div className="form-field" style={{ marginTop: 14 }}>
                    <label htmlFor="difficulty">AI difficulty — how the other {Math.max(0, countries.length - 1)} nations play</label>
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

                  {/* B2 faction: real organisations, one bonus where they operate */}
                  <div className="form-field" style={{ marginTop: 14 }}>
                    <label htmlFor="faction">Order &amp; influence — your faction (optional)</label>
                    <select
                      id="faction"
                      className="select"
                      value={sect}
                      onChange={(e) => setSect(e.target.value)}
                      style={{ fontSize: 14, padding: '9px 11px' }}
                    >
                      <option value="">None — you stand alone</option>
                      {Object.entries(FACTION_TYPES).map(([type, meta]) => (
                        <optgroup key={type} label={meta.name}>
                          {FACTIONS.filter((f) => f.type === type).map((f) => (
                            <option key={f.key} value={f.key}>
                              {f.name}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <div className="form-hint">
                      Real organizations with real footprints (where they actually operate) — each
                      grants one bonus, active only on its ground. AI nations already belong to one.
                    </div>
                    <SectCard sect={sect} country={country} />
                  </div>

                  <div style={{ marginTop: 14 }}>
                    <GameModeFields
                      countries={countries}
                      homeCountry={country}
                      mode={mode}
                      setMode={setMode}
                      victoryShare={victoryShare}
                      setVictoryShare={setVictoryShare}
                      sides={sides}
                      setSides={setSides}
                    />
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
                        <b>Victory</b> — control 50% of territories, be the last nation standing, or lead the
                        world at the ten-year review.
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

              <div className="row" style={{ justifyContent: 'center', flexDirection: 'column', gap: 8 }}>
                <button
                  className="btn btn--primary"
                  style={{ padding: '13px 42px', fontSize: 15 }}
                  onClick={() =>
                    onStart({
                      country,
                      difficulty,
                      mode,
                      sides: mode === 'battle' ? sides : null,
                      victoryShare,
                      sect,
                    })
                  }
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
            </>
          )}

          {entry === 'mp' && (
            <div className="mt8">
              <p className="small muted" style={{ maxWidth: 640, marginTop: 0 }}>
                Create a game and share the invite link — or jump into a public one. Everyone plays
                the same live world, each from their own home: pause is shared, and time only
                resumes when nobody is holding it.
              </p>
              <MultiplayerLobby countries={countries} auth={auth} onOpenAuth={onOpenAuth} />
            </div>
          )}
        </section>

        {/* ================= RANKINGS ================= */}
        <section className="reveal" id="rankings">
          <div className="landing-section-head">
            <span className="idx">04</span>
            <h2>Rankings</h2>
          </div>
          <p className="small muted mt4" style={{ maxWidth: 640 }}>
            Leaderboards across every recorded war — best commanders, most successful nations
            and the full match archive.
          </p>
          <div className="mt8">
            <Rankings />
          </div>
        </section>

        {/* ================= FOOTER ================= */}
        <footer className="lfoot">
          <span>HEGEMON — real-time world strategy on real data</span>
          <span className="lfoot__sep">·</span>
          <span>World Bank / IISS / FAO / EIA open sources</span>
          <span className="lfoot__sep">·</span>
          <a href="https://github.com/VABISMO/hegemon" target="_blank" rel="noreferrer">
            Source on GitHub
          </a>
          <span className="lfoot__sep">·</span>
          <span>CC BY-NC-SA 4.0</span>
        </footer>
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
