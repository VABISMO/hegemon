// ============================================================
// Authentication — email/password + Google Sign-In
//
// Security measures implemented here:
//   • passwords hashed with scrypt (N=16384, r=8, p=1, 16-byte random
//     salt, 64-byte key) — memory-hard, no plain text ever stored
//   • timing-safe password comparison
//   • sessions: 256-bit random token; only its SHA-256 hash is stored,
//     cookie is HttpOnly + SameSite=Strict (+ Secure on HTTPS),
//     30-day expiry, revoked on logout, expired rows pruned
//   • rate limiting per IP+account (8 attempts / 10 min → 429)
//   • no user enumeration: identical generic errors for unknown email
//     or wrong password
//   • strict validation (email format, password ≥ 10 chars, name limits)
//   • CSRF: SameSite=Strict cookie + Origin check + custom request
//     header required on every auth mutation
//   • Google ID tokens verified server-side against Google's endpoint,
//     checking audience, issuer, expiry and email_verified
//   • security headers on all auth responses; no stack traces leaked
// ============================================================
import { scrypt, randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import {
  findUserBy, saveUser, saveSession, findSession, deleteSession, pruneSessions,
} from './store.js'

const scryptAsync = promisify(scrypt)

const SESSION_COOKIE = 'rr_session'
const SESSION_DAYS = 30
const SALT_ROUNDS = 16384 // scrypt N

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const SAFE_NAME_RE = /^[\p{L}\p{N} ._-]{2,40}$/u

// ------------------------------------------------------------
// password hashing
// ------------------------------------------------------------
async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  const key = await scryptAsync(password, salt, 64, { N: SALT_ROUNDS, r: 8, p: 1 })
  return `scrypt$${SALT_ROUNDS}$${salt}$${key.toString('hex')}`
}

async function verifyPassword(password, stored) {
  try {
    const [, nStr, salt, hashHex] = String(stored).split('$')
    const expected = Buffer.from(hashHex, 'hex')
    const key = await scryptAsync(password, salt, expected.length, { N: Number(nStr) || SALT_ROUNDS, r: 8, p: 1 })
    return key.length === expected.length && timingSafeEqual(key, expected)
  } catch {
    return false
  }
}

// ------------------------------------------------------------
// rate limiting (in-memory, per IP + identifier)
// ------------------------------------------------------------
const attempts = new Map()
const WINDOW_MS = 10 * 60 * 1000
const MAX_ATTEMPTS = 8

function rateLimit(ip, id) {
  const key = `${ip}|${id || ''}`
  const now = Date.now()
  const entry = attempts.get(key) || { count: 0, start: now }
  if (now - entry.start > WINDOW_MS) {
    entry.count = 0
    entry.start = now
  }
  entry.count++
  attempts.set(key, entry)
  // keep the map bounded WITHOUT a global reset (a full clear would
  // briefly lift every rate limit at once): drop expired entries first,
  // then the oldest fresh ones if the flood continues
  if (attempts.size > 5000) {
    for (const [k, v] of attempts) {
      if (now - v.start > WINDOW_MS) attempts.delete(k)
    }
    if (attempts.size > 5000) {
      let excess = attempts.size - 3750
      for (const k of attempts.keys()) {
        if (excess-- <= 0) break
        attempts.delete(k)
      }
    }
  }
  return entry.count <= MAX_ATTEMPTS
}

// ------------------------------------------------------------
// helpers
// ------------------------------------------------------------
/**
 * Parse an HTTP `Cookie` header into a name-to-value object.
 * @param {string} header raw `Cookie` header value (absent header yields an empty object)
 * @returns {object} URL-decoded cookie values by name
 */
export function parseCookies(header) {
  const out = {}
  if (!header) return out
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=')
    if (i > -1) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim())
  }
  return out
}

function setSessionCookie(res, token, req) {
  const secure = req.headers['x-forwarded-proto'] === 'https' || req.socket?.encrypted ? '; Secure' : ''
  const maxAge = SESSION_DAYS * 24 * 3600
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`
  )
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`)
}

const sha256 = (s) => createHash('sha256').update(s).digest('hex')

/**
 * Shape a user record for API responses, omitting the password hash and other private fields.
 * @param {object} u user record (falsy input returns null)
 * @returns {object|null} `{ id, name, email, provider, createdAt }`
 */
export function publicUser(u) {
  if (!u) return null
  return { id: u.id, name: u.name, email: u.email, provider: u.provider, createdAt: u.createdAt }
}

async function createSession(req, res, user) {
  const token = randomBytes(32).toString('base64url')
  await saveSession({
    id: sha256(token), // only the hash is persisted
    userId: user.id,
    createdAt: Date.now(),
    expiresAt: Date.now() + SESSION_DAYS * 24 * 3600 * 1000,
  })
  await pruneSessions().catch(() => {})
  setSessionCookie(res, token, req)
  return publicUser(user)
}

/**
 * Resolve the signed-in user from the request's session cookie.
 * @param {object} req HTTP request (reads its `cookie` header)
 * @returns {Promise<object|null>} the user record, or null when the session is missing, expired or matches no existing user
 */
export async function currentUser(req) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE]
  if (!token) return null
  const session = await findSession(sha256(token))
  if (!session || session.expiresAt < Date.now()) return null
  const user = await findUserBy('id', session.userId)
  return user || null
}

// ------------------------------------------------------------
// Google ID-token verification (server-side, authoritative)
// ------------------------------------------------------------
async function verifyGoogleCredential(credential) {
  const clientId = process.env.GOOGLE_CLIENT_ID
  if (!clientId) throw Object.assign(new Error('Google sign-in is not configured'), { status: 501 })
  if (typeof credential !== 'string' || credential.length > 4096) {
    throw Object.assign(new Error('Invalid Google credential'), { status: 400 })
  }
  const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  let info
  try {
    const r = await fetch(url, { signal: ctrl.signal })
    if (!r.ok) throw new Error('rejected by Google')
    info = await r.json()
  } catch {
    throw Object.assign(new Error('Could not verify Google token'), { status: 401 })
  } finally {
    clearTimeout(timer)
  }

  const now = Math.floor(Date.now() / 1000)
  const valid =
    info.aud === clientId &&
    (info.iss === 'accounts.google.com' || info.iss === 'https://accounts.google.com') &&
    Number(info.exp) > now &&
    info.email_verified === 'true' &&
    typeof info.sub === 'string'
  if (!valid) throw Object.assign(new Error('Invalid Google token'), { status: 401 })
  return info
}

// ------------------------------------------------------------
// request handlers
// ------------------------------------------------------------
function send(res, status, obj) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
  })
  res.end(JSON.stringify(obj))
}

/**
 * Check that the request's `Origin` header matches the host header it arrived on.
 * @param {object} req HTTP request
 * @returns {boolean} true when same-origin, or when no Origin was sent at all
 */
export function sameOrigin(req) {
  const origin = req.headers.origin
  if (!origin) return true // same-origin fetches may omit it; header check still applies
  try {
    const host = req.headers.host
    return new URL(origin).host === host
  } catch {
    return false
  }
}

/** Does the request carry the custom `X-Requested-With: hegemon` header required on every auth mutation? */
export function hasCsrfHeader(req) {
  return req.headers['x-requested-with'] === 'hegemon'
}

async function register(req, res, body, ip) {
  const email = String(body?.email || '').trim().toLowerCase()
  const password = String(body?.password || '')
  const name = String(body?.name || '').trim()

  if (!EMAIL_RE.test(email) || email.length > 254) return send(res, 400, { error: 'Enter a valid email address.' })
  if (password.length < 10 || password.length > 200)
    return send(res, 400, { error: 'Password must be at least 10 characters long.' })
  if (!SAFE_NAME_RE.test(name)) return send(res, 400, { error: 'Name must be 2–40 letters, numbers, spaces, dots or dashes.' })
  if (!rateLimit(ip, email)) return send(res, 429, { error: 'Too many attempts. Try again in 10 minutes.' })

  const existing = await findUserBy('email', email)
  if (existing) return send(res, 409, { error: 'That email is already registered. Try signing in.' })

  const user = {
    id: randomBytes(12).toString('hex'),
    email,
    name,
    provider: 'local',
    passwordHash: await hashPassword(password),
    createdAt: new Date().toISOString(),
    lastLoginAt: null,
  }
  await saveUser(user)
  return send(res, 201, { user: await createSession(req, res, user) })
}

async function login(req, res, body, ip) {
  const email = String(body?.email || '').trim().toLowerCase()
  const password = String(body?.password || '')
  if (!rateLimit(ip, email)) return send(res, 429, { error: 'Too many attempts. Try again in 10 minutes.' })

  const user = await findUserBy('email', email)
  // constant-shape response: never reveal whether the account exists
  // unknown accounts still pay the full scrypt cost (no user enumeration
  // via timing) — the dummy hash is DERIVED from the real parameters so
  // it can never drift away from hashPassword's format
  const dummy = `scrypt$${SALT_ROUNDS}$${'0'.repeat(32)}$${'00'.repeat(64)}`
  const ok = user ? await verifyPassword(password, user.passwordHash) : await verifyPassword(password, dummy)
  if (!user || !ok) return send(res, 401, { error: 'Invalid email or password.' })

  user.lastLoginAt = new Date().toISOString()
  await saveUser(user)
  return send(res, 200, { user: await createSession(req, res, user) })
}

async function google(req, res, body, ip) {
  if (!rateLimit(ip, 'google')) return send(res, 429, { error: 'Too many attempts. Try again in 10 minutes.' })
  const info = await verifyGoogleCredential(body?.credential)
  const email = String(info.email).toLowerCase()

  let user = await findUserBy('googleSub', info.sub) || (await findUserBy('email', email))
  if (!user) {
    user = {
      id: randomBytes(12).toString('hex'),
      email,
      name: String(info.name || info.given_name || email.split('@')[0]).slice(0, 40),
      provider: 'google',
      googleSub: info.sub,
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
    }
  } else {
    user.googleSub = info.sub
    user.provider = user.provider === 'local' ? 'local+google' : 'google'
    user.lastLoginAt = new Date().toISOString()
  }
  await saveUser(user)
  return send(res, 200, { user: await createSession(req, res, user) })
}

async function logout(req, res) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE]
  if (token) await deleteSession(sha256(token)).catch(() => {})
  clearSessionCookie(res)
  return send(res, 200, { ok: true })
}

// ------------------------------------------------------------
// router — returns true when the request was handled
// ------------------------------------------------------------
/**
 * Route `/api/auth/*` requests: serve `config`/`me`, enforce CSRF checks on mutations, and dispatch register/login/google/logout.
 * @param {object} req HTTP request
 * @param {object} res HTTP response
 * @param {string} pathname request path (anything outside `/api/auth/` is not handled and returns false)
 * @param {object|null} body parsed JSON request body (null for GETs)
 * @param {string} ip client address, used for rate limiting
 * @returns {Promise<boolean>} true when the request was handled
 */
export async function handleAuth(req, res, pathname, body, ip) {
  if (!pathname.startsWith('/api/auth/')) return false
  const action = pathname.slice('/api/auth/'.length)

  if (req.method === 'GET' && action === 'config') {
    send(res, 200, { googleEnabled: !!process.env.GOOGLE_CLIENT_ID, googleClientId: process.env.GOOGLE_CLIENT_ID || null })
    return true
  }
  if (req.method === 'GET' && action === 'me') {
    const user = await currentUser(req)
    send(res, 200, { user: publicUser(user) })
    return true
  }

  if (req.method !== 'POST') {
    send(res, 405, { error: 'Method not allowed' })
    return true
  }
  // CSRF protections for every mutation
  if (!sameOrigin(req) || !hasCsrfHeader(req)) {
    send(res, 403, { error: 'Request blocked for security reasons.' })
    return true
  }

  try {
    if (action === 'register') await register(req, res, body, ip)
    else if (action === 'login') await login(req, res, body, ip)
    else if (action === 'google') await google(req, res, body, ip)
    else if (action === 'logout') await logout(req, res)
    else send(res, 404, { error: 'Not found' })
  } catch (e) {
    if (e?.status) send(res, e.status, { error: e.message })
    else {
      console.error('[auth]', e?.message || e)
      send(res, 500, { error: 'Something went wrong. Please try again.' })
    }
  }
  return true
}
