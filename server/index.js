// ============================================================
// Data API server for HEGEMON
//   GET  /api/countries   country dataset (live DB)
//   GET  /api/status      store + sync status
//   POST /api/sync        trigger the weekly refresh now
//   GET  /                built frontend (npm run build), if present
//
//   node server/index.js   (default port 4173)
// ============================================================
import http from 'node:http'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'
import { initStore, getAllCountries, replaceAllCountries, getMeta, storeMode, closeStore, allOf } from './store.js'
import { buildTradeFlows } from '../src/game/tradeflows.js'
import { runSync } from './sync.js'
import { handleAuth, currentUser, sameOrigin, hasCsrfHeader } from './auth.js'
import {
  createMultiGame, joinMultiGame, listPublicGames, gameMeta, stateFor, act,
  getRankings, sendChat, getChat, setTyping,
  startTicking, saveAllRooms, HttpError,
} from './games.js'
import { SNAPSHOT } from '../src/data/index.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.join(__dirname, '..', 'dist')
const PORT = Number(process.env.PORT) || 4173

let syncState = { running: false, lastReport: null, lastError: null }

let seedPromise = null
async function ensureSeeded() {
  // seed ONCE per process: concurrent requests share the same promise
  // (rewriting the collection on every request raced with itself)
  if (!seedPromise) {
    seedPromise = (async () => {
      const existing = await getAllCountries()
      const byName = Object.fromEntries(existing.map((c) => [c.name, c]))
      // the DB wins only for fields it actually knows (live World Bank
      // values or non-zero curated data); the snapshot fills the gaps
      const merged = SNAPSHOT.map((snap) => {
        const db = byName[snap.name]
        if (!db) return { ...snap, _sources: {} }
        const out = { ...snap }
        for (const [k, v] of Object.entries(db)) {
          if (k === '_sources') continue
          const live = db._sources?.[k]
          if (live || (v !== 0 && v !== undefined && v !== null)) out[k] = v
        }
        out._sources = db._sources || {}
        return out
      })
      // replace when the store is missing rows OR missing newer
      // snapshot fields (e.g. trade partners added after first seed)
      const needsUpgrade =
        merged.length !== existing.length ||
        merged.some((m) => {
          const db = existing.find((e) => e.name === m.name)
          return db && Object.keys(m).some((k) => !(k in db))
        })
      if (merged.length && needsUpgrade) {
        await replaceAllCountries(merged)
      }
      return merged
    })().catch((e) => {
      seedPromise = null
      throw e
    })
  }
  return seedPromise
}

function triggerSync() {
  if (syncState.running) return
  syncState.running = true
  runSync({ verbose: true })
    .then((report) => {
      syncState.lastReport = report
      syncState.lastError = null
    })
    .catch((e) => {
      syncState.lastError = String(e?.message || e)
    })
    .finally(() => {
      syncState.running = false
    })
}

/** Read a small JSON body (64 KB cap). Returns null on garbage/overflow. */
function readBody(req) {
  return new Promise((resolve) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > 64 * 1024) {
        req.destroy()
        resolve(null)
      } else {
        chunks.push(c)
      }
    })
    req.on('end', () => {
      if (!chunks.length) return resolve({})
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        resolve(null)
      }
    })
    req.on('error', () => resolve(null))
  })
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
}

// ------------------------------------------------------------
// Security headers on every server response (B-SEC: CSP).
//
//   script-src stays STRICT (self only — Google's GIS script is the
//   single allowlisted exception, loaded only when GOOGLE_CLIENT_ID
//   is configured); style-src whitelists React's inline style
//   objects ('unsafe-inline' — style attributes are not an XSS
//   execution channel) and Google Fonts; fonts come from gstatic.
//   Everything else defaults to same-origin. Harmless on JSON,
//   enforced on documents and static assets.
// ------------------------------------------------------------
const SEC_HEADERS = {
  'content-security-policy':
    "default-src 'self'; " +
    "script-src 'self' https://accounts.google.com; " +
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "img-src 'self' data:; " +
    "font-src 'self' data: https://fonts.gstatic.com; " +
    "connect-src 'self' https://accounts.google.com; " +
    "frame-src https://accounts.google.com; " +
    "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
}

async function serveStatic(req, res, pathname) {
  let file = path.join(DIST, pathname === '/' ? 'index.html' : pathname)
  // must be strictly inside DIST (a bare startsWith would also accept
  // sibling dirs like DIST + "-backup" via a "../" traversal)
  if (!file.startsWith(DIST + path.sep)) return false
  try {
    const stat = await fs.stat(file)
    if (stat.isDirectory()) file = path.join(file, 'index.html')
    const body = await fs.readFile(file)
    res.writeHead(200, { ...SEC_HEADERS, 'content-type': MIME[path.extname(file)] || 'application/octet-stream' })
    res.end(body)
    return true
  } catch {
    // SPA fallback
    try {
      const body = await fs.readFile(path.join(DIST, 'index.html'))
      res.writeHead(200, { ...SEC_HEADERS, 'content-type': MIME['.html'] })
      res.end(body)
      return true
    } catch {
      return false
    }
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)
  const pathname = url.pathname

  const HEADERS = {
    ...SEC_HEADERS,
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
  }
  const json = (code, obj) => {
    res.writeHead(code, HEADERS)
    res.end(JSON.stringify(obj))
  }
  // big payloads (game state ~300 KB) get gzipped when the client can
  const jsonBig = (code, obj) => {
    let buf = Buffer.from(JSON.stringify(obj), 'utf8')
    const headers = { ...HEADERS }
    if (buf.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      buf = zlib.gzipSync(buf)
      headers['content-encoding'] = 'gzip'
    }
    headers['content-length'] = String(buf.length)
    res.writeHead(code, headers)
    res.end(buf)
  }
  const gameErr = (e) => json(e instanceof HttpError ? e.status : 500, { error: String(e?.message || 'Server error') })

  try {
    // ---- accounts (register / login / google / session) ----
    if (pathname.startsWith('/api/auth/')) {
      const body = req.method === 'POST' ? await readBody(req) : null
      if (req.method === 'POST' && body === null) return json(400, { error: 'Invalid JSON body' })
      const ip = req.socket?.remoteAddress || '?'
      await handleAuth(req, res, pathname, body, ip)
      return
    }

    if (pathname === '/api/status') {
      const meta = await getMeta()
      return json(200, {
        ok: true,
        store: storeMode(),
        syncedAt: meta.syncedAt || null,
        liveSources: !!meta.liveSources,
        providers: meta.providers || [],
        history: meta.history || [],
        countries: (await getAllCountries()).length,
        syncRunning: syncState.running,
        lastError: syncState.lastError,
        syncLog: syncState.lastReport?.log || [],
      })
    }

    if (pathname === '/api/countries') {
      // seed/merge ONCE (race-safe), but always READ fresh from the
      // store so weekly syncs and new fields show up immediately
      await ensureSeeded()
      const countries = await getAllCountries()
      const meta = await getMeta()
      return json(200, {
        source: 'db',
        store: storeMode(),
        syncedAt: meta.syncedAt || null,
        liveSources: !!meta.liveSources,
        providers: meta.providers || [],
        countries,
      })
    }

    // B5: the seeded trade_flows collection (schema per BACKLOG) — public
    // like /api/countries; derived on the fly when the store is still cold
    if (pathname === '/api/trade-flows') {
      await ensureSeeded()
      let flows = await allOf('trade_flows')
      if (!Array.isArray(flows) || !flows.length) {
        flows = buildTradeFlows(await getAllCountries())
      }
      const country = new URL(req.url, 'http://localhost').searchParams.get('country')
      if (country) flows = flows.filter((f) => f.seller === country || f.buyer === country)
      return json(200, { count: flows.length, country: country || null, flows })
    }

    if (pathname === '/api/sync' && req.method === 'POST') {
      // same protections as every other mutation (it triggers outbound
      // fetches + DB writes — not for drive-by cross-site requests)
      if (!sameOrigin(req) || !hasCsrfHeader(req)) return json(403, { error: 'Request blocked for security reasons.' })
      if (syncState.running) return json(202, { started: false, reason: 'already running' })
      triggerSync()
      return json(202, { started: true })
    }

    // public leaderboard for the landing (no auth — visitor facing)
    if (pathname === '/api/rankings') {
      return json(200, await getRankings())
    }

    // ---- multiplayer rooms (invite token = capability) ----
    if (pathname.startsWith('/api/games')) {
      const parts = pathname.split('/').filter(Boolean) // ['api','games', token?, sub?]
      const token = parts[2] || null
      const sub = parts[3] || null

      // GET /api/games — public lobby (metadata only, no auth)
      if (!token && !sub && req.method === 'GET') {
        return json(200, { games: await listPublicGames() })
      }

      // POST /api/games — create a game (auth + CSRF)
      if (!token && !sub && req.method === 'POST') {
        const user = await currentUser(req)
        if (!user) return json(401, { error: 'Sign in to create a game.' })
        if (!sameOrigin(req) || !hasCsrfHeader(req)) return json(403, { error: 'Request blocked for security reasons.' })
        const body = await readBody(req)
        if (!body) return json(400, { error: 'Invalid JSON body' })
        try {
          const created = await createMultiGame(
            {
              name: body.name,
              isPublic: body.public === true,
              difficulty: body.difficulty,
              country: body.country,
              // game modes (B8): pass-through, validated inside createMultiGame
              mode: body.mode,
              sides: body.sides,
              victoryShare: body.victoryShare,
              // faction (B2): optional, validated inside createMultiGame
              sect: body.sect,
            },
            user
          )
          return jsonBig(201, created)
        } catch (e) {
          return gameErr(e)
        }
      }

      // GET /api/games/:token — join-screen info (taken countries, seats)
      if (token && !sub && req.method === 'GET') {
        try {
          return json(200, await gameMeta(token, await currentUser(req)))
        } catch (e) {
          return gameErr(e)
        }
      }

      // POST /api/games/:token/join — take an unused country (auth + CSRF)
      if (token && sub === 'join' && req.method === 'POST') {
        const user = await currentUser(req)
        if (!user) return json(401, { error: 'Sign in to join the game.' })
        if (!sameOrigin(req) || !hasCsrfHeader(req)) return json(403, { error: 'Request blocked for security reasons.' })
        const body = await readBody(req)
        if (!body) return json(400, { error: 'Invalid JSON body' })
        try {
          return jsonBig(200, await joinMultiGame(token, user, body.country, body.sect))
        } catch (e) {
          return gameErr(e)
        }
      }

      // GET /api/games/:token/state?rev=N — participants only
      if (token && sub === 'state' && req.method === 'GET') {
        const user = await currentUser(req)
        if (!user) return json(401, { error: 'Sign in to play.' })
        try {
          const snap = await stateFor(token, user, url.searchParams.get('rev'))
          // unchanged revision: tiny body, no gzip needed
          if (!snap.state) return json(200, snap)
          return jsonBig(200, snap)
        } catch (e) {
          return gameErr(e)
        }
      }

      // POST /api/games/:token/actions — whitelisted orders (auth + CSRF)
      if (token && sub === 'actions' && req.method === 'POST') {
        const user = await currentUser(req)
        if (!user) return json(401, { error: 'Sign in to play.' })
        if (!sameOrigin(req) || !hasCsrfHeader(req)) return json(403, { error: 'Request blocked for security reasons.' })
        const body = await readBody(req)
        if (!body) return json(400, { error: 'Invalid JSON body' })
        try {
          return jsonBig(200, await act(token, user, body.action))
        } catch (e) {
          return gameErr(e)
        }
      }

      // ---- in-game chat (B9): seated players only ----
      if (token && sub === 'chat' && parts[4] === 'typing' && req.method === 'POST') {
        const user = await currentUser(req)
        if (!user) return json(401, { error: 'Sign in to play.' })
        if (!sameOrigin(req) || !hasCsrfHeader(req)) return json(403, { error: 'Request blocked for security reasons.' })
        const body = await readBody(req)
        if (!body) return json(400, { error: 'Invalid JSON body' })
        try {
          await setTyping(token, user, !!body.on)
          return json(200, { ok: true })
        } catch (e) {
          return gameErr(e)
        }
      }
      if (token && sub === 'chat' && req.method === 'POST') {
        const user = await currentUser(req)
        if (!user) return json(401, { error: 'Sign in to play.' })
        if (!sameOrigin(req) || !hasCsrfHeader(req)) return json(403, { error: 'Request blocked for security reasons.' })
        const body = await readBody(req)
        if (!body) return json(400, { error: 'Invalid JSON body' })
        try {
          return json(200, await sendChat(token, user, body.text))
        } catch (e) {
          return gameErr(e)
        }
      }
      if (token && sub === 'chat' && req.method === 'GET') {
        const user = await currentUser(req)
        if (!user) return json(401, { error: 'Sign in to play.' })
        try {
          return json(200, await getChat(token, user, url.searchParams.get('since')))
        } catch (e) {
          return gameErr(e)
        }
      }

      return json(404, { error: 'not found' })
    }

    if (pathname.startsWith('/api/')) return json(404, { error: 'not found' })

    const served = await serveStatic(req, res, pathname)
    if (!served) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('Not found. Run `npm run build` for the bundled UI, or use the Vite dev server on :5173.')
    }
  } catch (e) {
    // log the real error server-side; clients get a generic message
    // (stack traces / file paths must never leave the process)
    console.error('[api]', e)
    json(500, { error: 'Internal server error.' })
  }
})

const mode = await initStore()
await ensureSeeded()
startTicking() // multiplayer worlds tick on the server
console.log(`[api] store=${storeMode()} (requested ${mode}) on http://localhost:${PORT}`)

// weekly freshness: refresh automatically if the data is older than 6 days
const meta = await getMeta()
if (!meta.syncedAt || Date.now() - new Date(meta.syncedAt).getTime() > 6 * 24 * 3600 * 1000) {
  console.log('[api] data is stale → starting automatic sync in background')
  triggerSync()
}

server.listen(PORT, () => {
  console.log(`[api] HEGEMON data API ready → http://localhost:${PORT}/api/countries`)
})

// flush multiplayer rooms before exiting (SIGINT/SIGTERM from pm2, CI…)
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    try {
      await saveAllRooms()
      await closeStore()
    } catch {
      /* best effort */
    }
    process.exit(0)
  })
}
