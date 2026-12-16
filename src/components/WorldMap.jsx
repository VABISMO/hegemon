import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { zoom as d3zoom, zoomIdentity } from 'd3-zoom'
import { select } from 'd3-selection'
import {
  FEATURES, PLAYABLE_FEATURES, PATH, SPHERE_PATH, GRATICULE_PATH,
  centroidFor, featureArea, MAP_W, MAP_H, UNPLAYABLE, neighborsOf,
} from '../game/geo.js'
import { armyCount, UNITS, UNIT_KEYS } from '../game/units.js'
import { RESOURCES, RESOURCE_KEYS, RESOURCE_MAP, countryIncome, milPower } from '../game/formulas.js'
import { formatDate, territoryCounts, areAllied } from '../game/engine.js'
import { SPEEDS } from '../game/config.js'
import { Icon } from '../ui/Icons.jsx'
import { fmt } from '../ui/bits.jsx'
import { playerColor, territoryColor, playerPattern, NEUTRAL_COLOR } from '../ui/colors.js'
import { MISSILE_TIERS, MISSILE_TIERS_LIST } from '../game/missiles.js'
import { basesIn } from '../game/bases.js'

// owner colours now come from ui/colors.js (one palette per real nation)
const NEUTRAL_FILL = '#2a3348'

// ---- data layers for the intelligence choropleth ----
// module-local (not exported: an export here would break Fast Refresh)
const LAYERS = [
  { key: 'owner', label: 'Ownership' },
  { key: 'allies', label: '🤝 My alliances' },
  { key: 'military', label: '⚔ Military power', get: (t) => milPower(t.data) },
  ...RESOURCE_KEYS.map((k) => {
    const R = RESOURCES.find((x) => x.key === k)
    return { key: k, label: R.name, get: (t) => t.data[R.field] }
  }),
]

// resource marker colours by category
const RES_COLORS = {
  oil: '#f5a524', gas: '#f5a524',
  cereal: '#3dd68c', livestock: '#3dd68c', fisheries: '#3dd68c',
  water: '#38bdf8',
  steel: '#a78bfa', minerals: '#a78bfa',
  labor: '#e8eefb', credits: '#ffd666',
}
function resColor(k) {
  return RES_COLORS[k] || '#38bdf8'
}

/** Compact "simplified production" rows for the hover card. */
function topResources(inc, n = 5) {
  return Object.entries(inc || {})
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
}

const C0 = [19, 27, 46]
const C1 = [31, 111, 178]
const C2 = [245, 165, 36]
function dataColor(t) {
  const a = t < 0.5 ? C0 : C1
  const b = t < 0.5 ? C1 : C2
  const f = t < 0.5 ? t * 2 : (t - 0.5) * 2
  const r = Math.round(a[0] + (b[0] - a[0]) * f)
  const g = Math.round(a[1] + (b[1] - a[1]) * f)
  const bl = Math.round(a[2] + (b[2] - a[2]) * f)
  return `rgb(${r},${g},${bl})`
}

const STATIC_PATHS = Object.fromEntries(FEATURES.map((f) => [f.properties.name, PATH(f)]))
const AREAS = Object.fromEntries(FEATURES.map((f) => [f.properties.name, PATH.area(f)]))

// ------------------------------------------------------------
// One country path (memoized: re-renders only when its own
// fill / state classes change)
// ------------------------------------------------------------
const CountryPath = memo(function CountryPath({ name, d, fill, cls, dash, onPick, onHover }) {
  return (
    <path
      d={d}
      className={`country ${cls}`}
      fill={fill}
      strokeDasharray={dash || undefined}
      onClick={() => onPick(name)}
      onMouseEnter={() => onHover(name)}
      onMouseLeave={() => onHover(null)}
    />
  )
})

function classFor(game, name, ui) {
  const t = game.territories[name]
  const parts = []
  if (UNPLAYABLE.has(name)) return 'country--unplayable'
  if (ui.hover === name) parts.push('country--hover')
  if (game.selected === name) parts.push('country--sel')
  const sel = game.selected ? game.territories[game.selected] : null
  if (sel && game.selected !== name) {
    const adj = neighborsOf(game.selected).includes(name)
    if (adj) {
      if (sel.owner !== null && t.owner === sel.owner) parts.push('country--move-target')
      else if (t.owner !== null && t.owner !== sel.owner) parts.push('country--target')
    }
  }
  const battle = Object.values(game.battles).find((b) => b.state === 'active' && b.to === name)
  if (battle) parts.push('country--battle')
  return parts.join(' ')
}

// ------------------------------------------------------------
// Chronometer over the map: date + day ring + speed controls
// ------------------------------------------------------------
function Chrono({ game, dispatch, multi }) {
  const { day, speed, pausedBy, holds = [] } = game.clock
  const dayFrac = day - Math.floor(day)
  const R = 24
  const C = 2 * Math.PI * R

  // multiplayer: the pause is shared — say WHO is holding it (deduped,
  // players can hold for different reasons at once)
  const holders = multi
    ? [...new Set(holds.map((h) => game.players[h.by]?.name).filter(Boolean))]
    : []
  const reason = holders.length
    ? `Paused by ${holders.join(', ')} — time resumes when nobody holds it`
    : {
        manual: 'Paused — press SPACE to resume',
        battle: 'Auto-paused: battle started',
        attack: 'Auto-paused: you are under attack',
        queue: 'Auto-paused: order completed',
        report: 'Battle report — time paused for you',
        tutorial: 'Guided tour — time is paused',
        victory: 'The world has been decided',
      }[pausedBy]

  return (
    <>
      <div className="map-overlay chrono" data-tour="chrono">
        <div className="chrono__ring">
          <svg width="58" height="58" viewBox="0 0 58 58">
            <circle cx="29" cy="29" r={R} fill="none" stroke="#1a2540" strokeWidth="5" />
            <circle
              cx="29" cy="29" r={R} fill="none"
              stroke={speed === 0 ? '#ff6369' : '#38bdf8'}
              strokeWidth="5" strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - dayFrac)}
              style={{ transition: 'stroke-dashoffset 0.1s linear' }}
            />
          </svg>
          <div className="chrono__ring-label">
            {new Date(2027, 0, 1 + Math.floor(day)).getDate()}
            <small>DAY</small>
          </div>
        </div>

        <div>
          <div className="chrono__date">{formatDate(day)}</div>
          <div className="chrono__sub">
            <span className="num">day {Math.floor(day) + 1}</span>
            <span>·</span>
            <span>{speed === 0 ? 'stopped' : `${SPEEDS[speed].daysPerSec} day/s`}</span>
          </div>
          <div className="chrono__speeds">
            <button
              className={`speed-btn ${speed === 0 ? 'speed-btn--paused' : ''}`}
              onClick={() => dispatch({ type: 'toggle' })}
              title="Pause / resume (Space) — in multiplayer each player holds their own pause"
            >
              <Icon name={speed === 0 ? 'play' : 'pause'} size={12} />
            </button>
            {[1, 2, 3].map((sp) => (
              <button
                key={sp}
                className={`speed-btn ${speed === sp ? 'speed-btn--active' : ''}`}
                onClick={() => dispatch({ type: 'speed', speed: sp })}
              >
                {SPEEDS[sp].label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {speed === 0 && pausedBy && pausedBy !== 'victory' && (
        <div
          className="paused-banner"
          role="status"
          onClick={() => dispatch({ type: 'speed', speed: 1 })}
          style={{ cursor: 'pointer' }}
          title={multi ? 'Release your pause hold' : 'Click to resume'}
        >
          <Icon name="pauseRing" size={14} /> {reason}
        </div>
      )}
    </>
  )
}
// ------------------------------------------------------------
// Map
// ------------------------------------------------------------
export default function WorldMap({ game, human, ui, setUi, dispatch, multi }) {
  const wrapRef = useRef(null)
  const svgRef = useRef(null)
  const zoomRef = useRef(null)
  const [t, setT] = useState(zoomIdentity)
  const [mouse, setMouse] = useState(null)

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const zb = d3zoom()
      .scaleExtent([1, 9])
      .translateExtent([
        [0, 0],
        [MAP_W, MAP_H],
      ])
      .on('zoom', (e) => setT(e.transform))
    zoomRef.current = zb
    const sel = select(svg)
    sel.call(zb)
    return () => sel.on('.zoom', null)
  }, [])

  // camera: fly to a territory when the UI asks to "watch" it
  useEffect(() => {
    const f = ui.focus
    if (!f?.name || !svgRef.current || !zoomRef.current) return
    const c = centroidFor(f.name)
    const k = 3
    select(svgRef.current).call(
      zoomRef.current.transform,
      zoomIdentity.translate(MAP_W / 2 - c[0] * k, MAP_H / 2 - c[1] * k).scale(k)
    )
  }, [ui.focus])

  const zoomBy = (f) => {
    if (svgRef.current && zoomRef.current) select(svgRef.current).call(zoomRef.current.scaleBy, f)
  }
  const resetView = () => {
    if (svgRef.current && zoomRef.current) select(svgRef.current).call(zoomRef.current.transform, zoomIdentity)
  }

  const onPick = useCallback(
    (name) => {
      if (UNPLAYABLE.has(name)) return
      dispatch({ type: 'select', name: game.selected === name ? null : name })
      setUi((u) => ({ ...u, tab: 'territory' }))
    },
    [dispatch, setUi]
  )
  const onHover = useCallback((name) => setMouse(name ? { name } : null), [])

  const onMove = (e) => {
    const rect = wrapRef.current.getBoundingClientRect()
    setMouse((m) => (m ? { ...m, x: e.clientX - rect.left, y: e.clientY - rect.top } : m))
  }

  const hoverT = mouse?.name ? game.territories[mouse.name] : null
  const hoverAdj = mouse?.name ? neighborsOf(mouse.name).length : 0

  // marker sets
  const battles = Object.values(game.battles).filter((b) => b.state === 'active')
  const transit = game.orders.filter((o) => o.kind === 'move')
  const pendingByTerr = useMemo(() => {
    const m = {}
    for (const o of game.orders) {
      if (o.kind === 'recruit' || o.kind === 'upgrade') m[o.territory] = (m[o.territory] || 0) + 1
    }
    return m
  }, [game.orders])

  const badgeThreshold = 210

  // ---- data layer (intelligence choropleth) + marker metadata ----
  const layer = ui.layer || 'owner'
  const layerDef = LAYERS.find((l) => l.key === layer) || LAYERS[0]

  const meta = useMemo(() => {
    const out = {}
    const maxes = {}
    for (const l of LAYERS) if (l.get) maxes[l.key] = 0
    for (const tt of Object.values(game.territories)) {
      const inc = countryIncome(tt.data)
      const top = RESOURCE_KEYS
        .map((k) => [k, inc[k]])
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([k]) => k)
      const msl = MISSILE_TIERS_LIST.reduce((sum, k) => sum + (tt.arsenal?.[k] || 0), 0)
      out[tt.name] = {
        top,
        inc,
        msl,
        units: [
          ...UNIT_KEYS.filter((k) => tt.army[k] > 0),
          ...(msl > 0 ? ['__msl'] : []),
        ],
      }
      for (const l of LAYERS) {
        if (!l.get) continue
        const v = l.get(tt) || 0
        if (v > (maxes[l.key] || 0)) maxes[l.key] = v
      }
    }
    return { out, maxes }
  }, [game.territories])

  // border dash = owner's secondary CVD channel (solid for neutral)
  const dashFor = (name) => {
    const tt = game.territories[name]
    if (!tt || tt.owner === null) return ''
    return playerPattern(game.players[tt.owner].colorIdx ?? tt.owner)
  }

  const fillFor = (name) => {
    const tt = game.territories[name]
    if (!tt) return NEUTRAL_FILL
    if (layer === 'owner') return tt.owner === null ? NEUTRAL_FILL : territoryColor(game, tt)
    // B5: my alliances at a glance — my land keeps its colour, pact
    // partners glow green, everyone else dims
    if (layer === 'allies') {
      if (tt.owner === null) return NEUTRAL_FILL
      if (human && tt.owner === human.id) return territoryColor(game, tt)
      return areAllied(game, human?.id, tt.owner) ? '#34d399' : '#172033'
    }
    const max = meta.maxes[layer] || 1
    const v = layerDef.get ? layerDef.get(tt) || 0 : 0
    if (v <= 0) return '#141b2c'
    return dataColor(Math.sqrt(Math.min(1, v / max)))
  }

  return (
    <div className="map-wrap" ref={wrapRef} onMouseMove={onMove} data-tour="map">
      <svg
        ref={svgRef}
        className="map-svg"
        viewBox={`0 0 ${MAP_W} ${MAP_H}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <rect className="ocean" x={-2000} y={-2000} width={6000} height={6000} />
        <g transform={`translate(${t.x},${t.y}) scale(${t.k})`}>
          <path className="ocean" d={SPHERE_PATH} />
          <path className="graticule" d={GRATICULE_PATH} />

          {FEATURES.map((f) => {
            const name = f.properties.name
            return (
              <CountryPath
                key={name}
                name={name}
                d={STATIC_PATHS[name]}
                fill={fillFor(name)}
                cls={classFor(game, name, ui)}
                dash={dashFor(name)}
                onPick={onPick}
                onHover={onHover}
              />
            )
          })}

          {/* army badges: total + unit composition pills + top-resource marker */}
          {PLAYABLE_FEATURES.map((f) => {
            const name = f.properties.name
            const terr = game.territories[name]
            if (!terr) return null
            const [x, y] = centroidFor(name)
            const visible = AREAS[name] * t.k * t.k >= badgeThreshold
            const count = armyCount(terr.army)
            const pip = pendingByTerr[name] || 0
            const hostBases = basesIn(name).length
            // B5: my alliance pacts show as a badge on the partner's land
            const alliedHere =
              terr.owner !== null && human && areAllied(game, human.id, terr.owner)
            const m = meta.out[name] || { top: [], units: [] }

            // composition pills: always when the stack is mixed / motorized, or zoomed in
            const showPills =
              visible && m.units.length > 0 && (m.units.length > 1 || m.units[0] !== 'inf' || t.k >= 2)
            const pillW = 27

            // resource markers: 1 by default, top-3 row when zoomed in
            const zoomedRes = visible && t.k >= 2.2 && m.top.length > 1
            const showSingleRes = visible && m.top.length > 0 && !zoomedRes

            return (
              <g key={`b-${name}`} className="army-badge" transform={`translate(${x},${y}) scale(${1 / t.k})`}>
                {visible && (
                  <>
                    <circle
                      className="army-badge__circle"
                      r={count > 0 ? 10.5 : 7}
                      fill={terr.owner === null ? NEUTRAL_FILL : territoryColor(game, terr)}
                      opacity={count > 0 ? 1 : 0.45}
                    />
                    <text className="army-badge__text" y={0.5}>
                      {count}
                    </text>
                  </>
                )}

                {/* unit-type composition (Risk style) */}
                {showPills && (
                  <g transform={`translate(0,${visible ? 15 : 11})`}>
                    {m.units.map((uk, i) => (
                      <g key={uk} transform={`translate(${(i - (m.units.length - 1) / 2) * (pillW + 3)},0)`}>
                        <rect
                          x={-pillW / 2} y={-8} width={pillW} height={16} rx={4}
                          fill="#0d1626" stroke="#2c3d61" strokeWidth="1"
                        />
                        <Icon
                          name={uk === '__msl' ? 'target' : UNITS[uk].icon} size={11}
                          x={-pillW / 2 + 3.5} y={-5.5}
                          style={{
                            color: uk === '__msl'
                              ? '#f5a524'
                              : uk === 'air' ? '#7dd3fc' : uk === 'tank' ? '#93a4c0' : uk === 'art' ? '#f5a524' : '#3dd68c',
                          }}
                        />
                        <text
                          className="army-badge__text" fontSize="9.5" y={3.5}
                          style={{ textAnchor: 'end' }} x={pillW / 2 - 3.5}
                        >
                          {uk === '__msl' ? fmt(m.msl) : terr.army[uk]}
                        </text>
                      </g>
                    ))}
                  </g>
                )}

                {/* top resource marker */}
                {showSingleRes && (
                  <g transform="translate(12.5,-12.5)">
                    <rect x={-8} y={-8} width={16} height={16} rx={5} fill="#0d1626" stroke={resColor(m.top[0])} strokeWidth="1.4" />
                    <Icon
                      name={RESOURCE_MAP[m.top[0]].icon} size={11}
                      x={-5.5} y={-5.5}
                      style={{ color: resColor(m.top[0]) }}
                    />
                  </g>
                )}
                {zoomedRes && (
                  <g transform="translate(0,-19)">
                    {m.top.map((rk, i) => (
                      <g key={rk} transform={`translate(${(i - (m.top.length - 1) / 2) * 20},0)`}>
                        <circle r="8.5" fill="#0d1626" stroke={resColor(rk)} strokeWidth="1.3" />
                        <Icon name={RESOURCE_MAP[rk].icon} size={10.5} x={-5.25} y={-5.25} style={{ color: resColor(rk) }} />
                      </g>
                    ))}
                  </g>
                )}

                {pip > 0 && (
                  <g transform={`translate(${visible ? 11 : 7},${visible ? -11 : -7})`}>
                    <circle r="6.5" fill="#0d1626" stroke="#f5a524" strokeWidth="1.4" />
                    <text className="army-badge__text" fontSize="8.5" fill="#f5a524" y="0.5">
                      {pip}
                    </text>
                  </g>
                )}

                {alliedHere && (
                  <g transform={`translate(${visible ? -11 : -7},${visible ? -11 : -7})`}>
                    <title>Allied with you — non-aggression</title>
                    <circle r="6.5" fill="#0d1626" stroke="#34d399" strokeWidth="1.4" />
                    <Icon name="link" size={9} x={-4.5} y={-4.5} style={{ color: '#34d399' }} />
                  </g>
                )}

                {/* foreign bases hosted here (forward presence) */}
                {visible && hostBases > 0 && (
                  <g transform={`translate(0,${showPills ? 31 : 17})`}>
                    <title>
                      {basesIn(name)
                        .map((b) => `${b.owner} — ${b.loc}`)
                        .join('\n')}
                    </title>
                    <rect x={-12} y={-7} width={24} height={14} rx={4} fill="#0d1626" stroke="#f5a524" strokeWidth="1.2" />
                    <Icon name="flag" size={10} x={-9} y={-5} style={{ color: '#f5a524' }} />
                    <text
                      className="army-badge__text" fontSize="9.5" fill="#f5a524"
                      style={{ textAnchor: 'end' }} x={9} y={3.5}
                    >
                      {hostBases}
                    </text>
                  </g>
                )}
              </g>
            )
          })}

          {/* march lines + units in transit */}
          {transit.map((o) => {
            const a = centroidFor(o.from)
            const b = centroidFor(o.to)
            const frac = 1 - Math.max(0, o.daysLeft) / o.totalDays
            const mx = a[0] + (b[0] - a[0]) * frac
            const my = a[1] + (b[1] - a[1]) * frac
            return (
              <g key={`t-${o.id}`} className="map-marker" transform={`translate(${mx},${my}) scale(${1 / t.k})`}>
                <circle r="7" fill={playerColor(game.players[o.owner])} stroke="#0a101c" strokeWidth="1.4" />
                <text className="army-badge__text" y="-11" fontSize="9.5" fill="#a3b4d1">
                  {Math.max(1, Math.ceil(o.daysLeft))}d
                </text>
              </g>
            )
          })}
          {transit.map((o) => {
            const a = centroidFor(o.from)
            const b = centroidFor(o.to)
            return (
              <line
                key={`tl-${o.id}`}
                x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]}
                stroke={playerColor(game.players[o.owner])}
                strokeWidth={1 / t.k}
                strokeDasharray={`${4 / t.k} ${5 / t.k}`}
                opacity="0.5"
              />
            )
          })}

          {/* live battles */}
          {battles.map((b) => {
            const [x, y] = centroidFor(b.to)
            const col = playerColor(game.players[b.attacker])
            return (
              <g key={b.id} className="map-marker" transform={`translate(${x},${y}) scale(${1 / t.k})`}>
                <g className="battle-marker">
                  <circle r="16" fill="rgba(10,16,28,0.82)" stroke={col} strokeWidth="2.2" strokeDasharray="5 4" />
                </g>
                <path d="M-5.5,-5.5 L5.5,5.5 M5.5,-5.5 L-5.5,5.5" stroke={col} strokeWidth="2.6" strokeLinecap="round" />
                <text className="army-badge__text" y="30" fontSize="10" fill="#e8eefb">
                  R{b.roundNo}
                </text>
              </g>
            )
          })}
        </g>
      </svg>

      {/* hover tooltip */}
      {hoverT && mouse.x !== undefined && (
        <div
          className="map-tooltip"
          style={{
            left: mouse.x,
            top: mouse.y,
            transform: mouse.x > ((wrapRef.current?.clientWidth || 1200) - 260) ? 'translate(calc(-100% - 14px), -50%)' : 'translate(14px, -50%)',
          }}
        >
          <div className="map-tooltip__name">{hoverT.name}</div>
          <div className="map-tooltip__row">
            <span>Power</span>
            <b style={{ color: hoverT.owner === null ? NEUTRAL_COLOR : territoryColor(game, hoverT) }}>
              {hoverT.owner === null ? 'Neutral' : game.players[hoverT.owner].name}
              {hoverT.owner !== null && human && areAllied(game, human.id, hoverT.owner) ? ' · 🤝 allied' : ''}
            </b>
          </div>
          <div className="map-tooltip__row">
            <span>Garrison</span>
            <b>{armyCount(hoverT.army)} units</b>
          </div>
          {(MISSILE_TIERS_LIST.some((k) => (hoverT.arsenal?.[k] || 0) > 0) || (hoverT.bmd || 0) > 0) && (
            <div className="map-tooltip__row">
              <span>Missiles</span>
              <b style={{ color: '#f5a524' }}>
                {MISSILE_TIERS_LIST
                  .filter((k) => (hoverT.arsenal?.[k] || 0) > 0)
                  .map((k) => `${fmt(hoverT.arsenal[k])} ${MISSILE_TIERS[k].name}`)
                  .join(' · ') || '—'}
                {(hoverT.bmd || 0) > 0 && ` · BMD ${hoverT.bmd}/5`}
              </b>
            </div>
          )}
          <div className="map-tooltip__row">
            <span>{hoverT.region || '—'}</span>
            <b>{hoverAdj} borders</b>
          </div>

          <div className="map-tooltip__label">Production / month</div>
          <div className="map-tooltip__res">
            {(meta.out[hoverT.name]?.inc ? topResources(meta.out[hoverT.name].inc, 6) : []).map(([k, v]) => (
              <span key={k} className="res-pill" style={{ color: resColor(k) }} title={RESOURCE_MAP[k].name}>
                <Icon name={RESOURCE_MAP[k].icon} size={12} />
                <b className="num">{fmt(v)}</b>
              </span>
            ))}
            {(!meta.out[hoverT.name]?.inc || topResources(meta.out[hoverT.name].inc, 6).length === 0) && (
              <span className="small muted">no significant output</span>
            )}
          </div>

          {basesIn(hoverT.name).length > 0 && (
            <div className="map-tooltip__row">
              <span>Foreign bases</span>
              <b style={{ color: '#f5a524' }}>
                {[...new Set(basesIn(hoverT.name).map((b) => b.owner))].join(' · ')}
              </b>
            </div>
          )}

          <div className="map-tooltip__label">Armed forces (real)</div>
          <div className="map-tooltip__res">
            <span className="res-pill" style={{ color: '#a3b4d1' }} title="Active personnel">
              <Icon name="labor" size={12} />
              <b className="num">{fmt(hoverT.data.personnel)}k</b>
            </span>
            <span className="res-pill" style={{ color: '#a3b4d1' }} title="Tanks">
              <Icon name="tank" size={12} />
              <b className="num">{fmt(hoverT.data.tanks)}</b>
            </span>
            <span className="res-pill" style={{ color: '#a3b4d1' }} title="Aircraft">
              <Icon name="air" size={12} />
              <b className="num">{fmt(hoverT.data.aircraft)}</b>
            </span>
            <span className="res-pill" style={{ color: '#a3b4d1' }} title="Naval vessels">
              <Icon name="ship" size={12} />
              <b className="num">{fmt(hoverT.data.naval)}</b>
            </span>
          </div>
        </div>
      )}

      <Chrono game={game} dispatch={dispatch} multi={multi} />

      {/* data layer selector (intelligence view) */}
      <div className="map-overlay layer-ctrl">
        <Icon name="eye" size={14} className="info" />
        <select
          className="select"
          value={layer}
          onChange={(e) => setUi((u) => ({ ...u, layer: e.target.value }))}
          aria-label="Map data layer"
          title="Colour the map by real data instead of ownership"
        >
          {LAYERS.map((l) => (
            <option key={l.key} value={l.key}>
              {l.label}
            </option>
          ))}
        </select>
      </div>

      {/* legend */}
      <div className="map-overlay map-legend">
        {layer === 'owner' ? (
          (() => {
            const counts = territoryCounts(game)
            const sorted = [...game.players].sort((a, b) => counts[b.id] - counts[a.id])
            const shown = [
              ...(human ? [game.players[human.id]] : []),
              ...sorted.filter((p) => p.id !== human?.id).slice(0, 5),
            ]
            const rest = game.players.length - shown.length
            return (
              <>
                {shown.map((p) => (
                  <div className="map-legend__row" key={p.id}>
                    <span className="map-legend__sw" style={{ background: p.id === human?.id ? '#e5484d' : playerColor(p) }} />
                    <span style={{ color: p.id === human?.id ? '#e8eefb' : undefined }}>
                      {p.name}
                      {p.id === human?.id ? ' (you)' : ''}
                      <span className="muted num"> · {counts[p.id]}</span>
                    </span>
                  </div>
                ))}
                <div className="map-legend__row muted">+ {rest} other nations</div>
                <div className="map-legend__row">
                  <span className="map-legend__sw" style={{ background: '#1a2135' }} />
                  <span className="muted">unplayable</span>
                </div>
              </>
            )
          })()
        ) : (
          <>
            <div className="map-legend__row" style={{ fontWeight: 600, color: '#e8eefb' }}>
              {layerDef.label}
            </div>
            <div
              className="map-legend__sw"
              style={{
                width: 132, height: 12, borderRadius: 4,
                background: 'linear-gradient(90deg,#131b2e,#1f6fb2,#f5a524)',
              }}
            />
            <div className="map-legend__row" style={{ justifyContent: 'space-between', width: 132 }}>
              <span className="muted num">0</span>
              <span className="warn num">{fmt(meta.maxes[layer] || 0)}</span>
            </div>
            <div className="map-legend__row muted">
              <Icon name="info" size={12} /> badges still show garrisons
            </div>
          </>
        )}
      </div>

      {/* zoom controls */}
      <div className="map-ctrl">
        <button className="btn btn--icon" title="Zoom in" onClick={() => zoomBy(1.5)}>
          <Icon name="zoomIn" size={16} />
        </button>
        <button className="btn btn--icon" title="Zoom out" onClick={() => zoomBy(1 / 1.5)}>
          <Icon name="zoomOut" size={16} />
        </button>
        <button className="btn btn--icon" title="Reset view" onClick={resetView}>
          <Icon name="reset" size={16} />
        </button>
      </div>
    </div>
  )
}
