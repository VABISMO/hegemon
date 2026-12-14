// Auth API client. All mutations send the CSRF header required by the server.
const HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'hegemon',
}

async function post(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: HEADERS,
    credentials: 'same-origin',
    body: JSON.stringify(body || {}),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`)
  return json
}

export async function authConfig() {
  try {
    const res = await fetch('/api/auth/config', { credentials: 'same-origin' })
    if (!res.ok) return { googleEnabled: false }
    return await res.json()
  } catch {
    return { googleEnabled: false }
  }
}

export async function authMe() {
  let res
  try {
    res = await fetch('/api/auth/me', { credentials: 'same-origin' })
  } catch {
    throw new Error('network') // API unreachable — caller should retry
  }
  if (res.status >= 500) throw new Error('server') // transient — retry
  if (!res.ok) return null // definitive: no session
  const json = await res.json()
  return json.user || null
}

export const authLogin = (email, password) => post('/api/auth/login', { email, password })
export const authRegister = (name, email, password) => post('/api/auth/register', { name, email, password })
export const authGoogle = (credential) => post('/api/auth/google', { credential })
export const authLogout = () => post('/api/auth/logout', {})

/** 0–3 password strength score (client-side hint only; the server enforces ≥10 chars). */
export function passwordScore(pw) {
  if (!pw) return 0
  let s = 0
  if (pw.length >= 10) s++
  if (pw.length >= 14) s++
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw) && /\d/.test(pw)) s++
  if (/[^A-Za-z0-9]/.test(pw)) s = Math.min(3, s + 1)
  return Math.min(3, s)
}
