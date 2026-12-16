// ============================================================
// Data store — one interface, two interchangeable backends:
//
//   • MongoStore  → MongoDB (preferred when reachable)
//   • JsonFileStore → local JSON files (offline fallback)
//
// Callers only ever see the store facade exported at the bottom,
// so switching backends never touches business code.
// ============================================================
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
// DATA_DIR overrides the JSON-store location (tests run isolated);
// default stays next to the server code.
const DB_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'db')

/**
 * Local JSON-file store: one file per collection under `server/db/`.
 * Used when MongoDB is not reachable — same semantics as MongoStore.
 */
class JsonFileStore {
  constructor() {
    this.cache = { meta: {}, countries: [] }
    this.name = 'file'
  }

  /** Load a collection (`countries`, `users`, `sessions`) into memory. */
  async _read(kind) {
    if (kind === 'countries' && this.cache.countries.length) return this.cache.countries
    if (kind === 'meta') return this.cache.meta
    try {
      return JSON.parse(await fs.readFile(path.join(DB_DIR, `${kind}.json`), 'utf8'))
    } catch {
      return kind === 'meta' ? {} : []
    }
  }

  async _write(kind, data) {
    await fs.mkdir(DB_DIR, { recursive: true })
    await fs.writeFile(path.join(DB_DIR, `${kind}.json`), JSON.stringify(data, null, 1))
    if (kind === 'countries') this.cache.countries = data
    if (kind === 'meta') this.cache.meta = data
  }

  /** All documents of a kind (countries only are cached). */
  async all(kind) {
    return this._read(kind)
  }

  /** Insert or replace one document, matched by its `id` (or `name`). */
  async put(kind, doc) {
    const key = doc.id ? 'id' : 'name'
    const list = await this._read(kind)
    const i = list.findIndex((d) => d[key] === doc[key])
    if (i >= 0) list[i] = doc
    else list.push(doc)
    await this._write(kind, list)
  }

  /** Bulk upsert by `name`. */
  async putMany(kind, docs) {
    const list = await this._read(kind)
    const byKey = Object.fromEntries(list.map((d) => [d.name, d]))
    for (const d of docs) byKey[d.name] = { ...byKey[d.name], ...d }
    await this._write(kind, Object.values(byKey))
  }

  /** Replace the whole collection. */
  async replaceAll(kind, docs) {
    await this._write(kind, docs)
  }

  /** Remove every document matching `predicate`. */
  async remove(kind, predicate) {
    const list = await this._read(kind)
    const kept = list.filter((d) => !predicate(d))
    if (kept.length !== list.length) await this._write(kind, kept)
  }

  /** Read the single metadata document (merged with previous values). */
  async getMeta() {
    try {
      return JSON.parse(await fs.readFile(path.join(DB_DIR, 'meta.json'), 'utf8'))
    } catch {
      return {}
    }
  }

  /** Merge `meta` into the stored metadata document. */
  async setMeta(meta) {
    const prev = await this.getMeta()
    await this._write('meta', { ...prev, ...meta })
  }

  async close() {
    /* nothing to close */
  }
}

/**
 * MongoDB store: collections `countries`, `users`, `sessions`, `meta`
 * in the configured database. Same method surface as JsonFileStore.
 */
class MongoStore {
  /**
   * @param {import('mongodb').MongoClient} client
   * @param {string} dbName
   */
  constructor(client, dbName) {
    this.client = client
    this.db = client.db(dbName)
    this.name = 'mongodb'
  }

  _col(kind) {
    return this.db.collection(kind)
  }

  async all(kind) {
    const docs = await this._col(kind).find({}).toArray()
    return docs.map(({ _id, ...rest }) => rest)
  }

  async put(kind, doc) {
    const key = doc.id ? 'id' : 'name'
    await this._col(kind).updateOne({ [key]: doc[key] }, { $set: doc }, { upsert: true })
  }

  async putMany(kind, docs) {
    if (!docs.length) return
    const ops = docs.map((doc) => ({
      updateOne: { filter: { name: doc.name }, update: { $set: doc }, upsert: true },
    }))
    await this._col(kind).bulkWrite(ops, { ordered: false })
  }

  async replaceAll(kind, docs) {
    await this._col(kind).deleteMany({})
    if (docs.length) await this._col(kind).insertMany(docs)
  }

  async remove(kind, predicate) {
    const docs = await this.all(kind)
    for (const d of docs) if (predicate(d)) await this._col(kind).deleteOne({ id: d.id })
  }

  /** Read the metadata document (prefers the current shape over the legacy `_id` one). */
  async getMeta() {
    let m = await this._col('meta').findOne({ id: 'meta' })
    if (!m) m = await this._col('meta').findOne({ _id: 'meta' })
    if (!m) return {}
    const { _id, ...rest } = m
    return rest
  }

  /** Merge `meta` into the current document and drop the legacy one. */
  async setMeta(meta) {
    await this._col('meta').updateOne({ id: 'meta' }, { $set: meta }, { upsert: true })
    await this._col('meta').deleteOne({ _id: 'meta' })
  }

  async close() {
    await this.client.close()
  }
}

/** @type {MongoStore | JsonFileStore | null} */
let store = null

/**
 * Pick the backend: MongoDB when reachable (or when forced by env),
 * JSON files otherwise. Always succeeds — the game must run offline.
 * @returns {Promise<string>} the active backend name
 */
export async function initStore() {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017'
  if (process.env.DATA_STORE !== 'file') {
    try {
      const { MongoClient } = await import('mongodb')
      const client = new MongoClient(uri, { serverSelectionTimeoutMS: 2000, connectTimeoutMS: 2000 })
      await client.connect()
      const mongo = new MongoStore(client, process.env.MONGODB_DB || 'realrisk')
      await mongo._col('countries').createIndex({ name: 1 }, { unique: true })
      store = mongo
      return store.name
    } catch {
      try {
        await store?.client?.close()
      } catch {
        /* ignore */
      }
    }
  }
  store = new JsonFileStore()
  await store.all('countries') // warm the cache
  return store.name
}

/** @returns {'mongodb'|'file'|string} */
export function storeMode() {
  return store ? store.name : 'none'
}

// ------------------------------------------------------------
// Countries
// ------------------------------------------------------------

/** @returns {Promise<object[]>} every country document */
export async function getAllCountries() {
  return store.all('countries')
}

/**
 * Load ANY collection through the facade (B5: `trade_flows`, …).
 * Backends map kinds generically — one JSON file per kind, or one
 * Mongo collection per kind.
 * @param {string} kind collection name
 * @returns {Promise<object[]>} documents ([] when missing)
 */
export async function allOf(kind) {
  return store.all(kind)
}

/** Replace ANY collection wholesale through the facade (seeding). */
export async function replaceAllOf(kind, docs) {
  return store.replaceAll(kind, docs)
}

/** Replace the whole country collection (seed / rebuild). */
export async function replaceAllCountries(countries) {
  await store.replaceAll('countries', countries)
}

/** Bulk upsert country documents by name. */
export async function upsertCountries(countries) {
  await store.putMany('countries', countries)
}

// ------------------------------------------------------------
// Meta (sync timestamps, providers, history)
// ------------------------------------------------------------

/** @returns {Promise<object>} the stored metadata document */
export async function getMeta() {
  return store.getMeta()
}

/**
 * Merge `meta` into the stored metadata (previous keys are kept).
 * @param {object} meta
 */
export async function setMeta(meta) {
  await store.setMeta(meta)
}

// ------------------------------------------------------------
// Accounts & sessions
// ------------------------------------------------------------

/**
 * Find a user by exact field value (`id`, `email` or `googleSub`).
 * @param {'id'|'email'|'googleSub'} field
 * @param {string} value
 * @returns {Promise<object|null>}
 */
export async function findUserBy(field, value) {
  const users = await store.all('users')
  return users.find((u) => u[field] === value) || null
}

/** @param {object} user */
export async function saveUser(user) {
  await store.put('users', user)
}

/** @param {object} session — must contain `id` (the SHA-256 token hash) */
export async function saveSession(session) {
  await store.put('sessions', session)
}

/** @param {string} id — SHA-256 hash of the session token */
export async function findSession(id) {
  const sessions = await store.all('sessions')
  return sessions.find((s) => s.id === id) || null
}

/** @param {string} id */
export async function deleteSession(id) {
  await store.remove('sessions', (s) => s.id === id)
}

/** Remove expired sessions (called on login). */
export async function pruneSessions() {
  const now = Date.now()
  await store.remove('sessions', (s) => (s.expiresAt || 0) < now)
}

// ------------------------------------------------------------
// Multiplayer games (kind `games`)
// ------------------------------------------------------------

/** All stored multiplayer games. @returns {Promise<object[]>} */
export async function allGames() {
  return store.all('games')
}

/**
 * Find one game by exact field (`token` or `id`).
 * @param {'token'|'id'} field
 * @param {string} value
 * @returns {Promise<object|null>}
 */
export async function findGameBy(field, value) {
  const games = await store.all('games')
  return games.find((g) => g[field] === value) || null
}

/** Insert or replace a game document. @param {object} game */
export async function saveGame(game) {
  await store.put('games', game)
}

/** Remove a game by token. @param {string} token */
export async function deleteGame(token) {
  await store.remove('games', (g) => g.token === token)
}

/** Close the backend (Mongo client) on shutdown. */
export async function closeStore() {
  await store?.close()
}
