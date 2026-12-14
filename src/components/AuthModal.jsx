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
      <div className="modal" style={{ width: 460 }} role="dialog" aria-modal="true" aria-label="Account">
        <div className="modal__head">
          <Logo size={30} idPrefix="auth" />
          <h2 className="modal__title">{user ? 'Your account' : 'Commander account'}</h2>
          <span className="grow" />
          <button className="btn btn--icon btn--ghost" onClick={onClose} title="Close (Esc)">
            <Icon name="x" size={16} />
          </button>
        </div>

        <div className="modal__body">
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
              <div className="auth-tabs">
                <button className={`btn grow ${mode === 'login' ? 'btn--primary' : ''}`} onClick={() => setMode('login')}>
                  Sign in
                </button>
                <button
                  className={`btn grow ${mode === 'register' ? 'btn--primary' : ''}`}
                  onClick={() => setMode('register')}
                >
                  Create account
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
                  </div>
                )}
                <div className="form-field">
                  <label htmlFor="auth-email">Email</label>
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
                </div>
                <div className="form-field">
                  <label htmlFor="auth-pw">Password</label>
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

                <button className="btn btn--primary btn--block" disabled={busy} type="submit">
                  {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
                </button>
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
