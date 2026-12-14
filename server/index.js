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
import { initStore, getAllCountries, replaceAllCountries, getMeta, storeMode } from './store.js'
import { runSync } from './sync.js'
import { handleAuth } from './auth.js'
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

async function serveStatic(req, res, pathname) {
  let file = path.join(DIST, pathname === '/' ? 'index.html' : pathname)
  if (!file.startsWith(DIST)) return false
  try {
    const stat = await fs.stat(file)
    if (stat.isDirectory()) file = path.join(file, 'index.html')
    const body = await fs.readFile(file)
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' })
    res.end(body)
    return true
  } catch {
    // SPA fallback
    try {
      const body = await fs.readFile(path.join(DIST, 'index.html'))
      res.writeHead(200, { 'content-type': MIME['.html'] })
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

  const json = (code, obj) => {
    res.writeHead(code, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
    })
    res.end(JSON.stringify(obj))
  }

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

    if (pathname === '/api/sync' && req.method === 'POST') {
      if (syncState.running) return json(202, { started: false, reason: 'already running' })
      triggerSync()
      return json(202, { started: true })
    }

    if (pathname.startsWith('/api/')) return json(404, { error: 'not found' })

    const served = await serveStatic(req, res, pathname)
    if (!served) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('Not found. Run `npm run build` for the bundled UI, or use the Vite dev server on :5173.')
    }
  } catch (e) {
    json(500, { error: String(e?.message || e) })
  }
})

const mode = await initStore()
await ensureSeeded()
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
