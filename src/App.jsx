import { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { loadCountries } from './data/index.js'
import {
  createGame, tick, aiDuePlayers, setSpeed, select, migrateSave,
} from './game/engine.js'
import { applyAction } from './game/actions.js'
import { aiCycle } from './game/ai.js'
import { SPEEDS } from './game/config.js'
import SetupScreen from './components/SetupScreen.jsx'
import TopBar from './components/TopBar.jsx'
import WorldMap from './components/WorldMap.jsx'
import Sidebar from './components/Sidebar.jsx'
import Tutorial, { TOUR_STEPS } from './components/Tutorial.jsx'
import AuthModal from './components/AuthModal.jsx'
import { authMe, authLogout } from './auth/api.js'
import { AttackDialog, MoveDialog, AllianceDialog } from './components/dialogs.jsx'
import { ReportModal, VictoryModal, SettingsModal, SourcesModal } from './components/modals.jsx'
import JoinScreen from './components/JoinScreen.jsx'
import ChatDock from './components/ChatDock.jsx'
import { mpGameMeta, mpGameState, mpAct } from './mp/api.js'
import { setViewer } from './ui/colors.js'

const SAVE_KEY = 'rr-save-v1'
// invite links look like /g/<token> — the whole MP flow hangs off this route
const MP_ROUTE = /^\/g\/([\w-]{8,64})\/?$/

export default function App() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [game, setGame] = useState(null)
  const [ui, setUi] = useState({
    tab: 'territory',
    dialog: null, // { type: 'attack'|'move', from, to }
    modal: null,  // 'settings' | 'sources'
    hover: null,
    layer: 'owner',
    resetViewSeq: 0,
  })
  const [tour, setTour] = useState(null) // guided tour step (null = off)
  const [auth, setAuth] = useState({ user: null, checked: false })
  const [authOpen, setAuthOpen] = useState(false)
  const pendingStart = useRef(null)

  // ---- multiplayer (invite route) ----
  const [mpToken] = useState(() => (MP_ROUTE.exec(window.location.pathname) || [])[1] || null)
  const [mp, setMp] = useState(null) // { token, seated, myCountry } once joined
  const [mpMeta, setMpMeta] = useState(undefined) // undefined = loading, {error} = failed
  const [localSel, setLocalSel] = useState(null) // per-client selection in MP
  const revRef = useRef(0) // last state revision seen (guards out-of-order responses)
  const mpRef = useRef(null)
  mpRef.current = mp
  const goHome = useCallback(() => {
    window.location.href = '/'
  }, [])

  // session check with backoff: if the API is restarting when the page
  // loads, we keep trying instead of silently showing "Sign in".
  // A local mirror of the session makes your name appear instantly and
  // covers API hiccups; the server remains the source of truth.
  useEffect(() => {
    let alive = true

    // instant restore from the local mirror
    try {
      const raw = localStorage.getItem('rr-user')
      if (raw) setAuth({ user: JSON.parse(raw), checked: false })
    } catch {
      /* corrupted mirror */
    }

    const boot = async () => {
      for (let attempt = 0; attempt < 6; attempt++) {
        try {
          const u = await authMe()
          if (!alive) return
          if (u) {
            try {
              localStorage.setItem('rr-user', JSON.stringify(u))
            } catch {
              /* ignore */
            }
            setAuth({ user: u, checked: true })
          } else {
            // No server session (lost cookie / API restart). Keep the local
            // identity — you stay "logged in" on this browser until you
            // explicitly press Log out.
            let mirror = null
            try {
              mirror = JSON.parse(localStorage.getItem('rr-user'))
            } catch {
              /* corrupted mirror */
            }
            setAuth({ user: mirror, checked: true })
          }
          return
        } catch {
          if (!alive) return
          await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)))
        }
      }
      // API still unreachable: keep the mirror so the UI stays honest
      if (alive) setAuth((a) => ({ ...a, checked: true }))
    }
    boot()
    return () => {
      alive = false
    }
  }, [])

  // multiplayer boot: resolve the invite link → existing seat = load the
  // live state, otherwise show the join screen (country picker)
  useEffect(() => {
    if (!mpToken || !auth.checked) return
    let alive = true
    ;(async () => {
      try {
        const meta = await mpGameMeta(mpToken)
        if (!alive) return
        setMpMeta(meta)
        if (meta.seated !== null && meta.seated !== undefined) {
          const snap = await mpGameState(mpToken, 0)
          if (!alive || !snap.state) return
          revRef.current = snap.rev
          setMp({ token: mpToken, seated: meta.seated, myCountry: meta.myCountry })
          setGame(snap.state)
        }
      } catch (e) {
        if (alive) setMpMeta({ error: e?.message || 'Game not found.' })
      }
    })()
    return () => {
      alive = false
    }
  }, [mpToken, auth.checked])

  // ---- save / restore: a refresh keeps both the session and the war ----
  const clearSave = useCallback(() => {
    try {
      localStorage.removeItem(SAVE_KEY)
    } catch {
      /* private mode */
    }
  }, [])

  const startGame = useCallback(
    ({ country, difficulty, mode, sides, victoryShare, sect }) => {
      setGame(createGame({ country, difficulty, data: data?.countries || [], mode, sides, victoryShare, sect }))
      let seen = null
      try {
        seen = localStorage.getItem('rr-tour-done')
      } catch {
        seen = '1'
      }
      if (!seen) setTour(0)
    },
    [data]
  )

  const handleAuthed = useCallback(
    (u) => {
      setAuth({ user: u, checked: true })
      setAuthOpen(false)
      try {
        if (u) localStorage.setItem('rr-user', JSON.stringify(u))
        else localStorage.removeItem('rr-user')
      } catch {
        /* private mode */
      }

      // entering the game: either start the pending war, or continue
      // the saved one where it stopped
      if (u && pendingStart.current) {
        const opts = pendingStart.current
        pendingStart.current = null
        startGame(opts)
        return
      }
      if (u && !gameRef.current && !mpToken) {
        try {
          const raw = localStorage.getItem(SAVE_KEY)
          if (raw) {
            const saved = JSON.parse(raw)
            if (saved?.territories && saved?.clock && Array.isArray(saved.players)) {
              setGame(migrateSave(saved, d.countries))
            }
          }
        } catch {
          /* corrupted save: start fresh from the landing */
        }
        return
      }
      // logging out → back to the landing; the war stays saved
      if (!u) setGame(null)
    },
    [startGame]
  )

  const handleLogout = useCallback(async () => {
    try {
      await authLogout()
    } catch {
      /* session already gone */
    }
    handleAuthed(null)
  }, [handleAuthed])

  useEffect(() => {
    let alive = true
    loadCountries()
      .then((d) => {
        if (!alive) return
        setData(d)
        // a refresh restores the war — but only while you are identified
        // (logging out sends you back to the landing, not into a ghost game)
        try {
          const raw = localStorage.getItem(SAVE_KEY)
          const identity = localStorage.getItem('rr-user')
          if (raw && identity && !mpToken) {
            const saved = JSON.parse(raw)
            if (saved?.territories && saved?.clock && Array.isArray(saved.players) && saved.players.length > 1) {
              setGame(migrateSave(saved, data?.countries))
            }
          }
        } catch {
          /* corrupted save: start fresh */
        }
        setLoading(false)
      })
      .catch((e) => {
        if (!alive) return
        setLoadError(String(e?.message || e))
        setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])

  // persist the game (throttled ~1.5s) so F5 keeps everything.
  // The timer lives in a ref and is NOT cancelled by re-renders —
  // otherwise a ticking game would reset it forever and never save.
  const gameRef = useRef(null)
  gameRef.current = game
  const saveTimer = useRef(null)

  useEffect(() => {
    if (!game || mp || saveTimer.current) return
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null
      const g = gameRef.current
      if (!g) return
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(g))
      } catch {
        /* storage full/private mode */
      }
    }, 1500)
  }, [game, mp])

  // safety net: flush the save when the tab closes
  useEffect(() => {
    const flush = () => {
      const g = gameRef.current
      if (!g || mpRef.current) return // multiplayer saves live on the server
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(g))
      } catch {
        /* ignore */
      }
    }
    window.addEventListener('pagehide', flush)
    return () => window.removeEventListener('pagehide', flush)
  }, [])

  const inGame = !!game

  /**
   * Single entry point for world mutations. The payload is an action
   * descriptor (`{type, ...}` from src/game/actions.js) so the same
   * call works in both modes: solo applies it locally as the human,
   * multiplayer ships it to the server and adopts the response.
   * `select` is per-client UI state and never leaves the browser.
   */
  const dispatch = useCallback((action) => {
    if (!action || typeof action !== 'object') return
    if (action.type === 'select') {
      if (mpRef.current) setLocalSel(action.name)
      else setGame((g) => (g ? select(g, action.name) : g))
      return
    }
    const token = mpRef.current?.token
    if (token) {
      mpAct(token, action)
        .then((r) => {
          if (r.rev > revRef.current) {
            revRef.current = r.rev
            setGame(r.state)
          }
        })
        .catch(() => {
          /* transient (rate limit / network): the next poll re-syncs */
        })
      return
    }
    setGame((g) => (g ? applyAction(g, g.humanId, action).state : g))
  }, [])

  // multiplayer: poll the server (rev-gated — unchanged revisions are a
  // tiny {rev} body) instead of running the world locally
  useEffect(() => {
    if (!mp) return
    let alive = true
    let timer = null
    const poll = async () => {
      try {
        const snap = await mpGameState(mp.token, revRef.current)
        if (alive && snap.state && snap.rev > revRef.current) {
          revRef.current = snap.rev
          setGame(snap.state)
        }
      } catch {
        /* transient: retry on the next beat */
      }
      if (alive) timer = setTimeout(poll, 500)
    }
    timer = setTimeout(poll, 500)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [mp])

  // guided tour: pause the world and follow the step's tab
  useEffect(() => {
    if (tour === null || !game) return
    setGame((g) => (g && g.clock.speed !== 0 ? setSpeed(g, 0, 'tutorial') : g))
    const tab = TOUR_STEPS[tour]?.tab
    if (tab) setUi((u) => (u.tab === tab ? u : { ...u, tab }))
  }, [tour, game])

  // "replay tour" event (Rules tab)
  useEffect(() => {
    const handler = () => setTour(0)
    window.addEventListener('rr-tour', handler)
    return () => window.removeEventListener('rr-tour', handler)
  }, [])

  const finishTour = () => {
    try {
      localStorage.setItem('rr-tour-done', '1')
    } catch {
      /* private mode */
    }
    setTour(null)
    setGame((g) => (g ? setSpeed(g, 1) : g))
  }

  // ---- main loop: 10 logic ticks per real second, pausable ----
  useEffect(() => {
    if (!inGame || mp) return
    let raf = 0
    let last = performance.now()
    let acc = 0
    const loop = (now) => {
      raf = requestAnimationFrame(loop)
      const dtReal = (now - last) / 1000
      last = now
      if (dtReal > 0.5) return // background tab: don't jump ahead
      acc += dtReal
      if (acc < 0.1) return
      const dt = acc
      acc = 0
      setGame((g) => {
        if (!g || g.clock.speed === 0 || g.winner !== null) return g
        let next = tick(g, dt * SPEEDS[g.clock.speed].daysPerSec)
        for (const id of aiDuePlayers(next)) next = aiCycle(next, id)
        return next
      })
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [inGame, mp])

  // ---- keyboard ----
  useEffect(() => {
    if (!inGame) return
    const onKey = (e) => {
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return
      if (e.code === 'Space') {
        e.preventDefault()
        dispatch({ type: 'toggle' })
      } else if (e.key === '1') dispatch({ type: 'speed', speed: 1 })
      else if (e.key === '2') dispatch({ type: 'speed', speed: 2 })
      else if (e.key === '3') dispatch({ type: 'speed', speed: 3 })
      else if (e.key === 'Escape') {
        setUi((u) => ({ ...u, dialog: null, modal: null }))
        dispatch({ type: 'select', name: null })
      } else if (e.key === '?') {
        setUi((u) => ({ ...u, tab: 'rules' }))
      } else if (e.key === 'Enter' && !e.repeat) {
        setUi((u) => ({ ...u, dialog: null }))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [inGame, dispatch])

  const human = useMemo(() => {
    if (!game) return null
    if (mp) return game.players.find((p) => p.id === mp.seated) || null
    return game.players.find((p) => !p.isAI) || null
  }, [game, mp])

  // colour helpers need to know which seat this browser commands
  useEffect(() => {
    setViewer(human?.id ?? null)
  }, [human])

  // what the components render: in multiplayer `selected` is the local
  // client's choice, never the shared world state
  const view = useMemo(() => {
    if (!game) return null
    if (mp) return { ...game, selected: localSel }
    return game
  }, [game, mp, localSel])

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner" />
        <div>Loading world data…</div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="loading">
        <div className="banner-error">Failed to load data: {loadError}</div>
      </div>
    )
  }

  // ---- multiplayer screens ----
  if (mpToken) {
    if (mpMeta === undefined) {
      return (
        <div className="loading">
          <div className="spinner" />
          <div>Connecting to the war…</div>
        </div>
      )
    }
    if (mpMeta.error) {
      return (
        <div className="loading">
          <div className="banner-error">{mpMeta.error}</div>
          <button className="btn btn--primary" onClick={goHome}>
            Back to the home screen
          </button>
        </div>
      )
    }
    if (!mp) {
      return (
        <>
          <JoinScreen
            meta={mpMeta}
            data={data}
            auth={auth}
            onOpenAuth={() => setAuthOpen(true)}
            onJoined={(r) => {
              revRef.current = r.rev
              setMp({ token: mpToken, seated: r.playerId, myCountry: r.state.players[r.playerId]?.name })
              setGame(r.state)
            }}
            onLeave={goHome}
          />
          {authOpen && (
            <AuthModal
              user={auth.user}
              required={!auth.user}
              onAuthed={handleAuthed}
              onClose={() => setAuthOpen(false)}
            />
          )}
        </>
      )
    }
    if (!game) {
      return (
        <div className="loading">
          <div className="spinner" />
          <div>Loading the war…</div>
        </div>
      )
    }
  }

  if (!game) {
    return (
      <>
        <SetupScreen
          data={data}
          auth={auth}
          onOpenAuth={() => setAuthOpen(true)}
          onLogout={handleLogout}
          onStart={(opts) => {
            // an account is required to play
            if (!auth.user) {
              pendingStart.current = opts
              setAuthOpen(true)
              return
            }
            startGame(opts)
          }}
        />
        {authOpen && (
          <AuthModal
            user={auth.user}
            required={!!pendingStart.current}
            onAuthed={handleAuthed}
            onClose={() => setAuthOpen(false)}
          />
        )}
      </>
    )
  }

  const closeDialog = () => setUi((u) => ({ ...u, dialog: null }))

  return (
    <div className="app">
      <TopBar
        game={view}
        human={human}
        mp={mp}
        ui={ui}
        setUi={setUi}
        auth={auth}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
      />

      <div className="game-body">
        <div className="map-wrap">
          <WorldMap game={view} human={human} ui={ui} setUi={setUi} dispatch={dispatch} multi={!!mp} />

          {ui.dialog?.type === 'attack' && (
            <AttackDialog
              game={view}
              human={human}
              from={ui.dialog.from}
              to={ui.dialog.to}
              dispatch={dispatch}
              onClose={closeDialog}
            />
          )}
          {ui.dialog?.type === 'move' && (
            <MoveDialog
              game={view}
              human={human}
              from={ui.dialog.from}
              to={ui.dialog.to}
              dispatch={dispatch}
              onClose={closeDialog}
            />
          )}
          {ui.dialog?.type === 'alliance' && (
            <AllianceDialog
              game={view}
              human={human}
              to={ui.dialog.to}
              dispatch={dispatch}
              onClose={closeDialog}
            />
          )}

          {tour !== null && (
            <Tutorial
              step={tour}
              onNext={() => {
                if (tour + 1 >= TOUR_STEPS.length) finishTour()
                else setTour(tour + 1)
              }}
              onBack={() => setTour((s) => Math.max(0, s - 1))}
              onSkip={finishTour}
            />
          )}
        </div>

        <Sidebar game={view} human={human} ui={ui} setUi={setUi} dispatch={dispatch} />
      </div>

      <div className="ticker">
        <span className="ticker__label">ACTIVITY</span>
        <span className="ticker__text">
          {view.log[0] ? `[Day ${Math.floor(view.log[0].day) + 1}] ${view.log[0].text}` : '—'}
        </span>
      </div>

      {mp && <ChatDock mp={mp} />}

      {(view.reportQueue?.length || 0) > 0 && (
        <ReportModal game={view} dispatch={dispatch} human={human} />
      )}
      {view.winner !== null && (
        <VictoryModal
          game={view}
          onRestart={() => {
            if (mp) goHome()
            else {
              clearSave()
              setGame(null)
            }
          }}
        />
      )}
      {ui.modal === 'settings' && (
        <SettingsModal
          game={view}
          dispatch={dispatch}
          onRestart={() => {
            if (mp) goHome()
            else {
              clearSave()
              setGame(null)
            }
          }}
          onClose={() => setUi((u) => ({ ...u, modal: null }))}
        />
      )}
      {ui.modal === 'sources' && (
        <SourcesModal data={data} onClose={() => setUi((u) => ({ ...u, modal: null }))} />
      )}
      {authOpen && (
        <AuthModal user={auth.user} onAuthed={handleAuthed} onClose={() => setAuthOpen(false)} />
      )}
    </div>
  )
}
