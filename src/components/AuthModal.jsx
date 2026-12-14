import { useEffect, useRef, useState } from 'react'
import { Icon } from '../ui/Icons.jsx'
import { Logo } from '../ui/Logo.jsx'
import {
  authConfig, authLogin, authRegister, authGoogle, authLogout, authMe, passwordScore,
} from '../auth/api.js'

let gisPromise = null
function loadGis() {
  if (window.google?.accounts?.id) return Promise.resolve()
  if (gisPromise) return gisPromise
  gisPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => reject(new Error('Could not load Google sign-in'))
    document.head.appendChild(s)
  })
  return gisPromise
}

// Hand-drawn scene for the auth header: a commander's badge under
// a secure connection (lock + link), warm for sign-in, cool for register.
const AUTH_ART = (
  <svg viewBox="0 0 460 96" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <radialGradient id="auGlow" cx="50%" cy="60%" r="65%">
        <stop offset="0%" stopColor="#2f7fe8" stopOpacity=".4" />
        <stop offset="100%" stopColor="#0a101c" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="auLine" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#f5a524" stopOpacity=".0" />
        <stop offset="50%" stopColor="#f5a524" stopOpacity=".9" />
        <stop offset="100%" stopColor="#f5a524" stopOpacity=".0" />
      </linearGradient>
    </defs>
    <rect width="460" height="96" fill="url(#auGlow)" />
    <g stroke="#1e3a5f" strokeWidth="1" opacity=".75">
      {Array.from({ length: 13 }, (_, i) => (
        <line key={i} x1={i * 40} y1="0" x2={i * 40} y2="96" />
      ))}
      <line x1="0" y1="48" x2="460" y2="48" />
    </g>
    {/* secure link between two nodes */}
    <g stroke="#38bdf8" strokeWidth="1.6" strokeDasharray="4 6" fill="none" opacity=".85">
      <path d="M96 48h96M268 48h96" />
    </g>
    {[
      { x: 64, c: '#f5a524' },
      { x: 396, c: '#3dd68c' },
    ].map((n, i) => (
      <g key={i}>
        <circle cx={n.x} cy="48" r="15" fill="#0d1524" stroke={n.c} strokeWidth="2.4" />
        <circle cx={n.x} cy="48" r="5" fill={n.c} />
      </g>
    ))}
    {/* shield + lock in the middle */}
    <g>
      <path
        d="M230 20l24 9v14c0 14-10 24-24 29-14-5-24-15-24-29V29z"
        fill="#0d1524"
        stroke="#e8eefb"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <rect x="222" y="44" width="16" height="12" rx="2.5" fill="#f5a524" />
      <path d="M225 44v-4a5 5 0 0 1 10 0v4" stroke="#f5a524" strokeWidth="2.2" fill="none" />
    </g>
    <rect x="150" y="93" width="160" height="2" fill="url(#auLine)" />
  </svg>
)

export default function AuthModal({ user, onAuthed, onClose, required = false }) {
  const [mode, setMode] = useState('login') // login | register
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [cfg, setCfg] = useState({ googleEnabled: false })
  const googleBox = useRef(null)

  useEffect(() => {
    authConfig().then(setCfg).catch(() => {})
  }, [])

  // self-healing: if the session is actually valid (the page load missed
  // it while the API was restarting), opening this dialog signs you in
  useEffect(() => {
    if (user) return
    let alive = true
    authMe()
      .then((u) => {
        if (u && alive) onAuthed(u)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [user, onAuthed])

  // Google Identity Services
  useEffect(() => {
    if (!cfg.googleEnabled || user) return
    let cancelled = false
    loadGis()
      .then(() => {
        if (cancelled || !googleBox.current || !window.google?.accounts?.id) return
        window.google.accounts.id.initialize({
          client_id: cfg.googleClientId,
          callback: async (resp) => {
            setError('')
            setBusy(true)
            try {
              const json = await authGoogle(resp.credential)
              onAuthed(json.user)
            } catch (e) {
              setError(e.message)
            } finally {
              setBusy(false)
            }
          },
        })
        window.google.accounts.id.renderButton(googleBox.current, {
          theme: 'outline',
          size: 'medium',
          text: 'signin_with',
          width: 320,
          shape: 'rectangular',
        })
      })
      .catch(() => {
        if (!cancelled) setCfg((c) => ({ ...c, googleEnabled: false, googleError: true }))
      })
    return () => {
      cancelled = true
    }
  }, [cfg.googleEnabled, cfg.googleClientId, user, onAuthed])

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const json =
        mode === 'login'
          ? await authLogin(email, password)
          : await authRegister(name, email, password)
      onAuthed(json.user)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const signOut = async () => {
    setBusy(true)
    try {
      await authLogout()
      onAuthed(null)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const score = passwordScore(password)

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal modal--auth" role="dialog" aria-modal="true" aria-label="Account">
        <button className="modal__x" onClick={onClose} title="Close (Esc)" aria-label="Close">
          <Icon name="x" size={16} />
        </button>

        {!user && <div className="auth-art">{AUTH_ART}</div>}

        <div className="modal__body auth-body">
          <div className="auth-brand">
            <Logo size={34} idPrefix="auth" />
            <div>
              <h2 className="auth-title">
                {user ? 'Your account' : mode === 'login' ? 'Welcome back, commander' : 'Create your commander account'}
              </h2>
              <p className="auth-sub">
                {user
                  ? 'Session & profile'
                  : mode === 'login'
                    ? 'Sign in to keep commanding — your wars wait for you.'
                    : 'One account: your session, your profile and every war you fight.'}
              </p>
            </div>
          </div>
          {required && !user && (
            <div className="auth-ok" style={{ textAlign: 'center' }}>
              <Icon name="info" size={13} /> One-time sign-in: this browser lost its session
              (the server was restarted during setup). Sign in or register <b>once</b> — your
              session and your wars stick from now on.
            </div>
          )}
          {user ? (
            <>
              <div className="auth-hero">
                <span className="unit-row__icon" style={{ width: 46, height: 46 }}>
                  <Icon name="users" size={24} />
                </span>
                <h3 style={{ fontSize: 22 }}>{user.name}</h3>
                <div className="dim">{user.email}</div>
                <div className="row row--wrap" style={{ justifyContent: 'center', marginTop: 6 }}>
                  <span className="chip chip--ok">
                    <Icon name="check" size={13} /> {user.provider?.includes('google') ? 'Google account' : 'Email account'}
                  </span>
                  <span className="chip">
                    <Icon name="clock" size={13} /> joined {new Date(user.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>
              <div className="small muted" style={{ textAlign: 'center' }}>
                Your session is stored in an HttpOnly cookie and expires after 30 days.
              </div>
            </>
          ) : (
            <>
              <div className="auth-tabs" role="tablist">
                <button
                  role="tab"
                  aria-selected={mode === 'login'}
                  className={`auth-tab ${mode === 'login' ? 'is-on' : ''}`}
                  onClick={() => setMode('login')}
                >
                  <Icon name="users" size={14} /> Sign in
                </button>
                <button
                  role="tab"
                  aria-selected={mode === 'register'}
                  className={`auth-tab ${mode === 'register' ? 'is-on' : ''}`}
                  onClick={() => setMode('register')}
                >
                  <Icon name="flag" size={14} /> Create account
                </button>
              </div>

              {cfg.googleEnabled ? (
                <>
                  <div ref={googleBox} style={{ display: 'flex', justifyContent: 'center', marginTop: 4 }} />
                  <div className="auth-divider">or with email</div>
                </>
              ) : (
                <div className="form-hint" style={{ textAlign: 'center' }}>
                  {cfg.googleError
                    ? 'Google sign-in could not load (offline?). Email login still works.'
                    : 'Google sign-in activates when GOOGLE_CLIENT_ID is configured on the server.'}
                </div>
              )}

              <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {mode === 'register' && (
                  <div className="form-field">
                    <label htmlFor="auth-name">Commander name</label>
                    <span className="input-icon">
                      <Icon name="flag" size={15} />
                      <input
                        id="auth-name"
                        className="input"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Napoleon"
                        autoComplete="nickname"
                        maxLength={40}
                        required
                      />
                    </span>
                  </div>
                )}
                <div className="form-field">
                  <label htmlFor="auth-email">Email</label>
                  <span className="input-icon">
                    <Icon name="chart" size={15} />
                    <input
                      id="auth-email"
                      className="input"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      autoComplete="email"
                      maxLength={254}
                      required
                    />
                  </span>
                </div>
                <div className="form-field">
                  <label htmlFor="auth-pw">Password</label>
                  <span className="input-icon">
                    <Icon name="shield" size={15} />
                    <input
                      id="auth-pw"
                      className="input"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'register' ? 'At least 10 characters' : '••••••••'}
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      minLength={mode === 'register' ? 10 : undefined}
                      maxLength={200}
                      required
                    />
                  </span>
                  {mode === 'register' && (
                    <>
                      <div className="pw-strength" aria-hidden="true">
                        {[1, 2, 3].map((i) => (
                          <span key={i} className={score >= i ? `on-${score}` : ''} />
                        ))}
                      </div>
                      <div className="form-hint">
                        {score < 2 ? 'Use 10+ characters with letters, numbers and a symbol.' : 'Good password.'}
                      </div>
                    </>
                  )}
                </div>

                {error && (
                  <div className="auth-error" role="alert">
                    <Icon name="warn" size={13} /> {error}
                  </div>
                )}

                <button className="btn btn--primary btn--block auth-cta" disabled={busy} type="submit">
                  {busy ? (
                    'Please wait…'
                  ) : (
                    <>
                      {mode === 'login' ? 'Sign in' : 'Create account'}
                      <Icon name="chevronR" size={16} />
                    </>
                  )}
                </button>

                <p className="auth-trust">
                  <Icon name="shield" size={12} />
                  {mode === 'login'
                    ? 'Sessions live in an HttpOnly cookie — never in JavaScript.'
                    : 'Passwords hashed with scrypt · minimum 10 characters · no tracking.'}
                </p>
              </form>
            </>
          )}
        </div>

        <div className="modal__foot">
          {user && (
            <button className="btn btn--danger" onClick={signOut} disabled={busy}>
              <Icon name="x" size={14} /> Sign out
            </button>
          )}
          <span className="grow" />
          {user && (
            <span className="small muted">Session lasts30 days (HttpOnly cookie)</span>
          )}
        </div>
      </div>
    </div>
  )
}
