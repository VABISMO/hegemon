// ============================================================
// Multiplayer game rooms (server-authoritative)
//
//   • the pure engine runs HERE: bundled with esbuild, ticked on
//     an interval, AI included — clients never simulate time
//   • clients only send whitelisted actions (src/game/actions.js)
//     applied as the acting player, and poll the state
//   • invite token = the room; public games are listed, private
//     ones are reachable only through their link
//   • shared pause: `clock.holds` — time resumes only when no
//     player holds the pause anymore
//
// Every state mutation goes through `act()` / `joinMultiGame()`,
// both of which persist the room (debounced for ticks, immediate
// for player actions).
// ============================================================
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import esbuild from 'esbuild'
import { saveGame, findGameBy, allGames, getAllCountries } from './store.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.join(__dirname, '..')
const BUNDLE = path.join(ROOT, '.data', 'engine.bundle.mjs')

const TICK_MS = 250 // server tick (4 logic steps per real second)
const SAVE_MS = 5000 // throttle persistence for background ticks
const MAX_STATE_BYTES = 8 * 1024 * 1024 // refuse absurd/corrupt loads
const ACTION_LIMIT = 90 // actions per minute per player+room
const CONNECTED_MS = 15000 // a seat polling state counts as connected
const FRESH_MS = 60000 // brand-new games list before the host's first poll

/** @type {null | Record<string, any>} */
let engine = null

/**
 * Bundle the game engine for Node and import it (fresh every boot).
 * @returns {Promise<Record<string, any>>} engine module namespace
 */
export async function loadEngine() {
  if (engine) return engine
  await esbuild.build({
    entryPoints: [path.join(__dirname, 'engine-entry.js')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: BUNDLE,
    logLevel: 'silent',
  })
  engine = await import(`file://${BUNDLE}?v=${Date.now()}`)
  return engine
}

// ------------------------------------------------------------
// Rooms (in-memory registry, persisted to the store)
// ------------------------------------------------------------

/** @type {Map<string, object>} token → room */
const rooms = new Map()

// serialize writes to the shared games collection (the file store
// rewrites the whole file per put: concurrent puts would drop one)
let writeChain = Promise.resolve()
function persist(room) {
  const doc = {
    token: room.token,
    id: room.token,
    name: room.meta.name,
    isPublic: room.meta.isPublic,
    difficulty: room.meta.difficulty,
    mode: room.meta.mode || 'conquest',
    sides: room.meta.sides || null,
    victoryShare: room.meta.victoryShare || 0.5,
    host: room.meta.host,
    players: room.meta.players,
    createdAt: room.meta.createdAt,
    rev: room.rev,
    day: Math.floor(room.state.clock.day),
    winner: room.state.winner !== null,
    chat: room.chat.slice(-100),
    state: room.state,
  }
  writeChain = writeChain.then(() => saveGame(doc)).catch(() => {})
  return writeChain
}

async function gameData() {
  try {
    const rows = await getAllCountries()
    if (Array.isArray(rows) && rows.length >= 150) return rows
  } catch {
    /* fall through to the bundled snapshot */
  }
  const { SNAPSHOT } = await import('../src/data/index.js')
  return SNAPSHOT
}

function roomFromDoc(doc) {
  if (!doc?.state || typeof doc.state !== 'object') return null
  if (JSON.stringify(doc).length > MAX_STATE_BYTES) return null
  return {
    token: doc.token,
    meta: {
      name: doc.name,
      isPublic: !!doc.isPublic,
      difficulty: doc.difficulty || 'normal',
      mode: doc.mode || 'conquest',
      sides: doc.sides || null,
      victoryShare: doc.victoryShare || 0.5,
      host: doc.host || null,
      players: Array.isArray(doc.players) ? doc.players : [],
      createdAt: doc.createdAt || null,
    },
    state: doc.state,
    rev: doc.rev || 1,
    lastTickAt: Date.now(),
    lastSavedAt: Date.now(),
    dirty: false,
    seen: new Map(), // userId → last in-game activity (lobby presence)
    chat: Array.isArray(doc.chat) ? doc.chat.slice(-100) : [],
    typing: new Map(), // userId → timestamp of the last "typing" ping
  }
}

/** Load a room from memory or from the store. @returns {Promise<object|null>} */
async function getRoom(token) {
  if (typeof token !== 'string' || !/^[\w-]{8,64}$/.test(token)) return null
  await loadEngine() // a persisted room needs the bundled engine to tick/act
  const hit = rooms.get(token)
  if (hit) return hit
  const doc = await findGameBy('token', token)
  if (!doc) return null
  const room = roomFromDoc(doc)
  if (!room) return null
  rooms.set(token, room)
  return room
}

/** Participant record of a user in a room, or null. */
function seatOf(room, userId) {
  return room.meta.players.find((p) => p.userId === userId) || null
}

/** Player id (engine side) of a seated user, or null. */
function playerIdOf(room, userId) {
  const seat = seatOf(room, userId)
  if (!seat) return null
  const p = room.state.players.find((x) => x.name === seat.country)
  return p ? p.id : null
}

// ------------------------------------------------------------
// Lobby API
// ------------------------------------------------------------

/**
 * Create a multiplayer game hosted by `user`.
 * @param {{name: string, isPublic: boolean, difficulty: string, country: string}} opts
 * @param {{id: string, name: string}} user host account
 * @returns {Promise<{token: string, playerId: number, state: object, rev: number}>}
 */
export async function createMultiGame(opts, user) {
  const E = await loadEngine()
  const name = String(opts.name || '').trim().slice(0, 60) || `${user.name}'s war`
  const difficulty = ['easy', 'normal', 'hard'].includes(opts.difficulty) ? opts.difficulty : 'normal'
  const country = String(opts.country || '')
  if (!E.PLAYABLE_NAMES.includes(country)) throw badRequest('Pick a valid country.')
  if (typeof opts.isPublic !== 'boolean') throw badRequest('Visibility must be public or private.')

  // game mode (B8): conquest keeps a configurable victory share,
  // battle requires a complete two-side split of the world
  const mode = opts.mode === 'battle' ? 'battle' : 'conquest'
  let sides = null
  let victoryShare = 0.5
  if (mode === 'battle') {
    const err = E.validateSides(opts.sides, E.PLAYABLE_NAMES)
    if (err) throw badRequest(err)
    sides = { A: [...opts.sides.A], B: [...opts.sides.B] }
    if (!sides.A.includes(country) && !sides.B.includes(country)) throw badRequest('Your country must be on one of the sides.')
  } else {
    const share = Number(opts.victoryShare)
    if (Number.isFinite(share) && share >= 0.1 && share <= 0.9) victoryShare = share
    else if (opts.victoryShare !== undefined && opts.victoryShare !== null) {
      throw badRequest('Victory share must be between 10% and 90%.')
    }
  }

  // faction (B2): optional real organisation — unknown keys are rejected
  let sect = null
  if (opts.sect !== undefined && opts.sect !== null && opts.sect !== '') {
    sect = E.normalizeSect(opts.sect)
    if (!sect) throw badRequest('Unknown faction.')
  }

  const data = await gameData()
  const state = E.createGame({ country, difficulty, data, mode, sides, victoryShare, sect })
  const token = randomBytes(9).toString('base64url')
  const seat = { userId: user.id, playerName: user.name, country, sect }
  const room = {
    token,
    meta: {
      name,
      isPublic: opts.isPublic,
      difficulty,
      mode,
      sides,
      victoryShare,
      host: { userId: user.id, name: user.name },
      players: [seat],
      createdAt: new Date().toISOString(),
    },
    state,
    rev: 1,
    lastTickAt: Date.now(),
    lastSavedAt: Date.now(),
    dirty: true,
    seen: new Map(),
    chat: [],
    typing: new Map(),
  }
  rooms.set(token, room)
  await persist(room)
  return { token, playerId: state.humanId, state, rev: room.rev }
}

/**
 * Join a room: take over an unused country with a human player.
 * A user who already has a seat just gets their state back (rejoin).
 * @param {string} token
 * @param {{id: string, name: string}} user
 * @param {string} country
 * @param {string} [sect] faction key chosen by the joiner (or none)
 * @returns {Promise<{playerId: number, state: object, rev: number}>}
 */
export async function joinMultiGame(token, user, country, sect = null) {
  const E = await loadEngine()
  const room = await getRoom(token)
  if (!room) throw notFound('Game not found.')
  const seated = seatOf(room, user.id)
  if (seated) {
    // already playing: ignore the requested country, resume the seat
    return { playerId: playerIdOf(room, user.id), state: room.state, rev: room.rev }
  }
  if (room.state.winner !== null) throw badRequest('That war is already over.')
  const taken = room.meta.players.some((p) => p.country === country)
  if (taken) throw conflict('That country is already taken.')
  // faction (B2): optional real organisation — unknown keys are rejected
  let joinedSect = null
  if (sect !== undefined && sect !== null && sect !== '') {
    joinedSect = E.normalizeSect(sect)
    if (!joinedSect) throw badRequest('Unknown faction.')
  }
  const next = E.addHuman(room.state, country, joinedSect)
  if (next === room.state) throw badRequest('Pick a valid country.')

  room.state = next
  room.meta.players.push({ userId: user.id, playerName: user.name, country, sect: joinedSect })
  room.rev += 1
  room.dirty = true
  await persist(room)
  return { playerId: playerIdOf(room, user.id), state: room.state, rev: room.rev }
}

/**
 * Public lobby listing (metadata only — never the full state).
 * @returns {Promise<object[]>}
 */
export async function listPublicGames() {
  const docs = await allGames()
  const now = Date.now()
  const seen = new Set()
  const out = []
  for (const doc of docs) {
    if (!doc?.isPublic) continue
    // hide games nobody is connected to (invite links still work — they
    // reappear the moment someone opens them); brand-new games get a
    // grace window before the host's first state poll lands
    const room = rooms.get(doc.token)
    const fresh = now - Date.parse(doc.createdAt || '') < FRESH_MS
    const present =
      !!room && room.meta.players.some((p) => now - (room.seen.get(p.userId) || 0) < CONNECTED_MS)
    if (!fresh && !present) continue
    seen.add(doc.token)
    out.push({
      token: doc.token,
      name: doc.name || 'Untitled war',
      difficulty: doc.difficulty || 'normal',
      mode: doc.mode || 'conquest',
      host: doc.host?.name || '—',
      players: Array.isArray(doc.players) ? doc.players.length : 0,
      day: (doc.day ?? 0) + 1,
      winner: !!doc.winner,
      createdAt: doc.createdAt || null,
    })
  }
  // rooms not yet flushed (persist is async) still show up (same rule)
  for (const room of rooms.values()) {
    const present = room.meta.players.some((p) => now - (room.seen.get(p.userId) || 0) < CONNECTED_MS)
    if (room.meta.isPublic && !seen.has(room.token) && present) out.push(projectMeta(room))
  }
  out.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
  return out.slice(0, 50)
}

function projectMeta(room) {
  return {
    token: room.token,
    name: room.meta.name,
    difficulty: room.meta.difficulty,
    host: room.meta.host?.name || '—',
    players: room.meta.players.length,
    day: Math.floor(room.state.clock.day) + 1,
    winner: room.state.winner !== null,
    createdAt: room.meta.createdAt,
  }
}

/**
 * Join-screen info: who is seated, which countries are taken.
 * @param {string} token
 * @param {{id: string}|null} user authed viewer (may be null)
 * @returns {Promise<object>}
 */
export async function gameMeta(token, user) {
  const room = await getRoom(token)
  if (!room) throw notFound('Game not found.')
  const E = await loadEngine() // bundle carries the sides helpers
  const seat = user ? seatOf(room, user.id) : null
  return {
    token: room.token,
    name: room.meta.name,
    isPublic: room.meta.isPublic,
    difficulty: room.meta.difficulty,
    mode: room.meta.mode || 'conquest',
    sides: room.meta.sides || null,
    victoryShare: room.meta.victoryShare || 0.5,
    host: room.meta.host?.name || '—',
    day: Math.floor(room.state.clock.day) + 1,
    winner: room.state.winner !== null,
    players: room.meta.players.map((p) => {
      const sp = room.state.players.find((x) => x.name === p.country)
      return { name: p.playerName, country: p.country, colorIdx: sp?.colorIdx ?? 0, side: E.sideOfCountry(p.country, room.meta.sides) }
    }),
    taken: room.meta.players.map((p) => p.country),
    seated: seat ? playerIdOf(room, user.id) : null,
    myCountry: seat ? seat.country : null,
  }
}

// ------------------------------------------------------------
// Playing: state reads + actions
// ------------------------------------------------------------

/**
 * State for a seated player. When `sinceRev` matches the current
 * revision the response is just `{ rev }` (cheap poll).
 * @returns {Promise<{rev: number, state?: object}>}
 */
const pollStamps = new Map()

export async function stateFor(token, user, sinceRev) {
  const room = await getRoom(token)
  if (!room) throw notFound('Game not found.')
  if (!seatOf(room, user.id)) throw forbidden('Join the game first.')
  room.seen.set(user.id, Date.now()) // presence: this seat is connected
  // rolling rate limit (polls are cheap but unbounded floods are not)
  const pkey = `${token}:${user.id}`
  const now = Date.now()
  const stamps = (pollStamps.get(pkey) || []).filter((t) => now - t < 10000)
  stamps.push(now)
  pollStamps.set(pkey, stamps)
  if (stamps.length > 150) throw rateLimited('Slow down the polling.')
  if (Number(sinceRev) === room.rev) return { rev: room.rev }
  return { rev: room.rev, state: room.state }
}

const actionStamps = new Map()

/**
 * Apply one whitelisted action as the acting player.
 * @param {string} token
 * @param {{id: string, name: string}} user
 * @param {{type: string}} action
 * @returns {Promise<{rev: number, state: object}>}
 */
export async function act(token, user, action) {
  const E = await loadEngine()
  const room = await getRoom(token)
  if (!room) throw notFound('Game not found.')
  const playerId = playerIdOf(room, user.id)
  if (playerId === null) throw forbidden('Join the game first.')
  room.seen.set(user.id, Date.now()) // presence: this seat is connected

  // per-player action rate limit (rolling minute)
  const key = `${token}:${user.id}`
  const now = Date.now()
  const stamps = (actionStamps.get(key) || []).filter((t) => now - t < 60000)
  if (stamps.length >= ACTION_LIMIT) throw rateLimited('Too many orders — slow down.')
  stamps.push(now)
  actionStamps.set(key, stamps)

  const { state, error } = E.applyAction(room.state, playerId, action)
  if (error === 'unknown') throw badRequest('Unknown action.')
  if (error === 'bad-args') throw badRequest('Malformed action.')
  if (state !== room.state) {
    room.state = state
    room.rev += 1
    room.dirty = true
    await persist(room) // actions persist immediately (durability)
  }
  return { rev: room.rev, state: room.state }
}

// ------------------------------------------------------------
// Public rankings (landing leaderboard)
// ------------------------------------------------------------

/**
 * Aggregate leaderboard data from every stored game in one pass:
 * wins/games per seated player, per commanded country, and the
 * match list (newest first) for the match cards.
 * @returns {Promise<{players: object[], countries: object[], matches: object[]}>}
 */
export async function getRankings() {
  const docs = await allGames()
  const byUser = new Map() // userId → { name, played, wins }
  const byCountry = new Map() // country → { country, played, wins }
  const matches = []

  for (const doc of docs) {
    const seats = Array.isArray(doc.players) ? doc.players : []
    for (const p of seats) {
      const u = byUser.get(p.userId) || { name: p.playerName, played: 0, wins: 0 }
      u.played += 1
      byUser.set(p.userId, u)
      const c = byCountry.get(p.country) || { country: p.country, played: 0, wins: 0 }
      c.played += 1
      byCountry.set(p.country, c)
    }

    const state = doc.state || {}
    const winnerId = state.winner
    let winnerCountry = null
    let winnerName = null
    if (winnerId !== null && winnerId !== undefined && state.players?.[winnerId]) {
      winnerCountry = state.players[winnerId].name
      const seat = seats.find((x) => x.country === winnerCountry)
      winnerName = seat?.playerName || null
      if (seat) {
        const u = byUser.get(seat.userId)
        if (u) u.wins += 1
        const c = byCountry.get(winnerCountry)
        if (c) c.wins += 1
      }
    }

    matches.push({
      token: doc.token,
      name: doc.name || 'Untitled war',
      difficulty: doc.difficulty || 'normal',
      host: doc.host?.name || '—',
      isPublic: !!doc.isPublic,
      players: seats.map((x) => {
        const sp = state.players?.find((pp) => pp.name === x.country)
        return { name: x.playerName, country: x.country, colorIdx: sp?.colorIdx ?? 0 }
      }),
      day: (doc.day ?? 0) + 1,
      finished: !!doc.winner,
      winner: winnerCountry,
      winnerName,
      battles: Array.isArray(state.history) ? state.history.length : 0,
      createdAt: doc.createdAt || null,
    })
  }

  const rank = (list) =>
    list.sort(
      (a, b) =>
        b.wins - a.wins || b.played - a.played ||
        String(a.name ?? a.country ?? '').localeCompare(String(b.name ?? b.country ?? ''))
    )
  matches.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
  return {
    players: rank([...byUser.values()]),
    countries: rank([...byCountry.values()]),
    matches: matches.slice(0, 60),
  }
}

// ------------------------------------------------------------
// In-game chat (B9) — seated players only, plain text, rate-limited
// ------------------------------------------------------------

const chatStamps = new Map()

/**
 * Post one chat message as a seated player.
 * @param {string} token room invite token
 * @param {{id: string, name: string}} user authenticated account
 * @param {string} text raw message (trimmed server-side)
 * @returns {Promise<object>} {rev, chat: last100}
 */
export async function sendChat(token, user, text) {
  const room = await getRoom(token)
  if (!room) throw notFound('Game not found.')
  const seat = seatOf(room, user.id)
  if (!seat) throw forbidden('Join the game first.')

  const key = `${token}:${user.id}`
  const now = Date.now()
  const stamps = (chatStamps.get(key) || []).filter((t) => now - t < 60000)
  stamps.push(now)
  chatStamps.set(key, stamps)
  if (stamps.length > 30) throw rateLimited('Slow down the chat.')

  const msg = String(text || '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
  if (!msg || msg.length > 200) throw badRequest('Message must be1–200 characters.')

  const colorIdx = room.state.players.find((p) => p.name === seat.country)?.colorIdx ?? 0
  room.chat.push({
    id: `${now}-${randomBytes(4).toString('hex')}`,
    userId: user.id,
    name: seat.playerName,
    colorIdx,
    text: msg,
    at: new Date(now).toISOString(),
  })
  if (room.chat.length > 100) room.chat.splice(0, room.chat.length - 100)
  await persist(room)
  return { chat: room.chat.slice(-100) }
}

/**
 * Read chat messages after `since` plus who is typing right now.
 * @param {string} token room invite token
 * @param {{id: string}} user seated player
 * @param {string|number} since last message id the client has
 * @returns {Promise<{messages: object[], typing: string[], last: string}>}
 */
export async function getChat(token, user, since) {
  const room = await getRoom(token)
  if (!room) throw notFound('Game not found.')
  if (!seatOf(room, user.id)) throw forbidden('Join the game first.')
  room.seen.set(user.id, Date.now())
  const sinceId = String(since || '')
  const messages = sinceId ? room.chat.filter((m) => m.id > sinceId) : room.chat.slice(-50)
  const now = Date.now()
  const typing = [...room.typing.entries()]
    .filter(([, at]) => now - at < 5000)
    .map(([uid]) => room.meta.players.find((p) => p.userId === uid)?.playerName)
    .filter(Boolean)
    .filter((n) => {
      const me = room.meta.players.find((p) => p.userId === user.id)
      return !me || n !== me.playerName
    })
  for (const [uid, at] of room.typing) if (now - at > 5000) room.typing.delete(uid)
  return { messages, typing, last: room.chat.length ? room.chat[room.chat.length - 1].id : sinceId }
}

/**
 * Toggle the "X is typing…" indicator (auto-expires after5s).
 * @param {string} token room invite token
 * @param {{id: string}} user seated player
 * @param {boolean} on whether the user is typing
 */
export async function setTyping(token, user, on) {
  const room = await getRoom(token)
  if (!room) throw notFound('Game not found.')
  if (!seatOf(room, user.id)) throw forbidden('Join the game first.')
  if (on) room.typing.set(user.id, Date.now())
  else room.typing.delete(user.id)
}

// ------------------------------------------------------------
// The tick — the world runs here, not in any browser
// ------------------------------------------------------------

let timer = null

/** Start the server-side world clock (idempotent). */
export function startTicking() {
  if (timer) return
  timer = setInterval(tickAll, TICK_MS)
  // node: keep the loop from holding the process open in tests
  if (typeof timer.unref === 'function') timer.unref()
}

/** Stop the clock (tests / shutdown). */
export function stopTicking() {
  if (timer) clearInterval(timer)
  timer = null
}

function tickAll() {
  const E = engine
  if (!E) return // engine not bundled yet — no rooms can exist either
  const now = Date.now()
  for (const room of rooms.values()) {
    const s = room.state
    if (s.winner !== null || s.clock.speed === 0) {
      // paused (anybody's hold) or finished: keep the clock honest so
      // dt never jumps when time resumes
      room.lastTickAt = now
      continue
    }
    const dt = Math.min(now - room.lastTickAt, 2000) / 1000
    room.lastTickAt = now
    if (dt <= 0) continue
    let next = E.tick(s, dt * E.SPEEDS[s.clock.speed].daysPerSec)
    for (const id of E.aiDuePlayers(next)) next = E.aiCycle(next, id)
    room.state = next
    room.rev += 1
    room.dirty = true
    if (now - room.lastSavedAt > SAVE_MS) {
      room.lastSavedAt = now
      persist(room)
    }
  }
}

/** Persist every dirty room (call on shutdown). */
export async function saveAllRooms() {
  const jobs = [...rooms.values()].filter((r) => r.dirty).map((r) => persist(r))
  await Promise.all(jobs)
}

// ------------------------------------------------------------
// Errors with HTTP status (mapped by the route layer)
// ------------------------------------------------------------

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
const badRequest = (m) => new HttpError(400, m)
const forbidden = (m) => new HttpError(403, m)
const notFound = (m) => new HttpError(404, m)
const conflict = (m) => new HttpError(409, m)
const rateLimited = (m) => new HttpError(429, m)
export { HttpError }
