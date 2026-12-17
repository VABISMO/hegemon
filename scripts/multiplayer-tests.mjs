// ============================================================
// Multiplayer test suite — spawns a real isolated server
// (file store in a temp dir, port 4199) and exercises the whole
// multiplayer contract over HTTP:
//
//   lobby · create · invite · join/country-pick · seat idempotency
//   state polling (rev) · whitelisted actions · impersonation guard
//   shared pause holds · CSRF · auth · rate limit · server-side tick
//
// Run: node scripts/multiplayer-tests.mjs
// ============================================================
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const PORT = Number(process.env.MP_TEST_PORT) || 4199
const BASE = `http://127.0.0.1:${PORT}`
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'hegemon-mp-'))

let pass = 0
let fail = 0
const failures = []
function ok(cond, label, extra = '') {
  if (cond) {
    pass += 1
    console.log(`  ✓ ${label}`)
  } else {
    fail += 1
    failures.push(label)
    if (extra) console.log(`      → ${extra}`)
    console.log(`  ✗ ${label}`)
  }
}

// ---- tiny HTTP client with cookie jar + CSRF header ----
const jar = new Map() // profile → cookie header
function cookiesFor(profile) {
  return jar.get(profile) || ''
}
function storeCookies(profile, res) {
  const set = res.headers.getSetCookie ? res.headers.getSetCookie() : []
  const merged = jar.get(profile) ? jar.get(profile).split('; ').filter(Boolean) : []
  for (const c of set) {
    const pair = c.split(';')[0]
    const name = pair.split('=')[0]
    const kept = merged.filter((m) => m.split('=')[0] !== name)
    merged.length = 0
    merged.push(...kept, pair)
  }
  jar.set(profile, merged.join('; '))
}
async function api(method, url, { body, profile, csrf = true } = {}) {
  const headers = { accept: 'application/json' }
  if (profile) headers.cookie = cookiesFor(profile)
  if (csrf) headers['x-requested-with'] = 'hegemon'
  if (body !== undefined) headers['content-type'] = 'application/json'
  const res = await fetch(BASE + url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  if (profile) storeCookies(profile, res)
  let json = null
  try {
    json = await res.json()
  } catch {
    /* empty body */
  }
  return { status: res.status, json, headers: res.headers }
}

// ---- server lifecycle ----
const server = spawn(process.execPath, ['server/index.js'], {
  cwd: ROOT,
  env: {
    ...process.env,
    PORT: String(PORT),
    DATA_STORE: 'file',
    DATA_DIR,
    MONGODB_URI: 'mongodb://127.0.0.1:1/none', // unreachable on purpose
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let serverLog = ''
server.stdout.on('data', (d) => (serverLog += d))
server.stderr.on('data', (d) => (serverLog += d))

async function waitForServer(timeoutMs = 20000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(`${BASE}/api/status`)
      if (r.ok) return true
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error(`server did not start:\n${serverLog}`)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ============================================================
try {
  await waitForServer()
  const stamp = Date.now()

  // ---------- lobby & auth ----------
  console.log('\n— lobby & auth —')
  let r = await api('GET', '/api/games')
  ok(r.status === 200 && Array.isArray(r.json.games), 'public lobby is readable without auth')
  ok(r.json.games.length === 0, 'lobby starts empty')

  r = await api('POST', '/api/games', { body: { name: 'x', public: true, country: 'France' } })
  ok(r.status === 401, 'creating a game requires sign-in')

  r = await api('POST', '/api/auth/register', {
    body: { email: `alice+${stamp}@t.local`, password: 'AlicePass!2026', name: 'Alice' },
    profile: 'A',
  })
  ok(r.status === 201 && r.json.user?.name === 'Alice', 'user A registers')
  r = await api('POST', '/api/auth/register', {
    body: { email: `bob+${stamp}@t.local`, password: 'BobPass!2026x', name: 'Bob' },
    profile: 'B',
  })
  ok(r.status === 201, 'user B registers')
  r = await api('POST', '/api/auth/register', {
    body: { email: `carol+${stamp}@t.local`, password: 'CarolPass!2026', name: 'Carol' },
    profile: 'C',
  })
  ok(r.status === 201, 'user C registers (observer)')

  // ---------- create & list ----------
  console.log('\n— create & invite —')
  r = await api('POST', '/api/games', {
    body: { name: 'Test War', public: true, difficulty: 'easy', country: 'France' },
    profile: 'A',
  })
  ok(r.status === 201 && typeof r.json.token === 'string' && r.json.token.length >= 8, 'A creates a public game → invite token')
  ok(r.json.state.players[r.json.playerId]?.difficulty === 'easy', 'difficulty reaches the engine')
  const token = r.json.token
  ok(r.json.playerId === r.json.state.humanId, 'host seat is the engine human id')
  ok(r.json.state.players[r.json.playerId]?.name === 'France', 'host controls France')
  ok(r.json.state.players[r.json.playerId]?.handicap === undefined, 'France (rank #9) starts without handicap')
  ok(r.json.state.players[r.json.playerId]?.sect === null, 'host without a faction starts as none (B2)')

  // B1 balance: the same rule runs server-side for super-power hosts
  r = await api('POST', '/api/games', {
    body: { name: 'Giant War', public: false, difficulty: 'normal', country: 'United States of America' },
    profile: 'A',
  })
  ok(r.status === 201, 'A creates a private super-power game')
  ok(r.json.state.players[r.json.playerId]?.handicap?.tier === 'S' &&
     r.json.state.players[r.json.playerId]?.handicap?.factor === 0.85,
    'server applies the B1 handicap to the host seat')
  ok(r.json.state.log.some((l) => /Balanced start/.test(l.text)), 'start log announces the handicap')
  const usaArmy = r.json.state.territories['United States of America'].army
  ok(Object.values(usaArmy).every((v) => Number.isInteger(v) && v >= 0) &&
     Object.values(usaArmy).reduce((a, b) => a + b, 0) >= 1,
    'handicapped host garrison: integers ≥ 0, never empty')

  // B2 faction: chosen at MP create, validated server-side
  r = await api('POST', '/api/games', {
    body: { name: 'Sect War', public: false, difficulty: 'normal', country: 'France', sect: 'freemasonry' },
    profile: 'A',
  })
  ok(r.status === 201, 'A creates a private game with a faction')
  ok(r.json.state.players[r.json.playerId]?.sect === 'freemasonry', 'chosen faction reaches the host seat')
  ok(r.json.state.log.some((l) => /You join the Freemasonry/.test(l.text)), 'start log announces the faction')

  r = await api('POST', '/api/games', {
    body: { name: 'Bad Sect', public: false, difficulty: 'normal', country: 'France', sect: 'illuminati' },
    profile: 'A',
  })
  ok(r.status === 400, `unknown faction rejected at create (${r.status})`)

  r = await api('POST', '/api/games', {
    body: { name: 'Secret War', public: false, difficulty: 'normal', country: 'Japan' },
    profile: 'A',
  })
  ok(r.status === 201, 'A creates a private game too')
  const privToken = r.json.token

  r = await api('GET', '/api/games')
  ok(r.json.games.length === 1, 'only the PUBLIC game is listed')
  ok(r.json.games[0].name === 'Test War' && r.json.games[0].players === 1, 'listed with name and player count')

  r = await api('GET', `/api/games/${privToken}`)
  ok(r.status === 200 && r.json.isPublic === false, 'private game is reachable through its link')

  // ---------- game modes (B8): battle creation + validation ----------
  console.log('\n== Game modes over HTTP ==')
  const namesRes = await api('GET', '/api/countries')
  const allNames = (namesRes.json.countries || []).map((c) => c.name)
  const split = { A: allNames.filter((_, i) => i % 2 === 0), B: allNames.filter((_, i) => i % 2 === 1) }
  ok(allNames.length >= 170, `dataset exposes every playable (${allNames.length})`)

  r = await api('POST', '/api/games', {
    body: { name: 'BadSplit', public: false, difficulty: 'normal', country: 'France', mode: 'battle', sides: { A: split.A.slice(1), B: split.B } },
    profile: 'A',
  })
  ok(r.status === 400, 'battle with a missing country rejected', `got ${r.status}: ${JSON.stringify(r.json).slice(0,120)}`)

  r = await api('POST', '/api/games', {
    body: { name: 'EmptySide', public: false, difficulty: 'normal', country: 'France', mode: 'battle', sides: { A: [], B: split.B } },
    profile: 'A',
  })
  ok(r.status === 400, 'battle with an empty side rejected', `got ${r.status}: ${JSON.stringify(r.json).slice(0,120)}`)

  r = await api('POST', '/api/games', {
    body: { name: 'ShareBad', public: false, difficulty: 'normal', country: 'France', victoryShare: 5 },
    profile: 'A',
  })
  ok(r.status === 400, 'conquest share outside 10–90% rejected', `got ${r.status}: ${JSON.stringify(r.json).slice(0,120)}`)

  r = await api('POST', '/api/games', {
    body: { name: 'Battle Test War', public: false, difficulty: 'normal', country: 'France', mode: 'battle', sides: split },
    profile: 'A',
  })
  ok(r.status === 201 && r.json.state.mode === 'battle', 'valid battle game created', `got ${r.status} mode=${r.json.state?.mode}: ${JSON.stringify(r.json).slice(0,140)}`)
  const btToken = r.json.token
  ok(r.json.state.players[r.json.playerId].side === 'A', 'host assigned to side A from their country')
  ok(r.json.state.victoryShare === 0.5, 'battle defaults stored')

  r = await api('POST', `/api/games/${btToken}/join`, { body: { country: split.B[0] }, profile: 'B' })
  const bSide = r.json.state.players[r.json.playerId]?.side
  ok(r.status === 200 && bSide === 'B', 'joiner on a side-B country becomes side B', `side=${bSide}`)

  r = await api('GET', `/api/games/${btToken}`, { profile: 'A' })
  ok(r.json.mode === 'battle' && Array.isArray(r.json.sides?.A) && Array.isArray(r.json.sides?.B), 'join screen carries mode + rosters')
  ok(r.json.players.some((p) => p.side === 'A') && r.json.players.some((p) => p.side === 'B'), 'seat list carries per-player sides')

  r = await api('POST', '/api/games', {
    body: { name: 'Share OK', public: false, difficulty: 'normal', country: 'Japan', victoryShare: 0.3 },
    profile: 'A',
  })
  ok(r.status === 201 && r.json.state.victoryShare === 0.3, 'conquest share0.3 stored')

  // ---------- join & country pick ----------
  console.log('\n— join & country pick —')
  r = await api('GET', `/api/games/${token}`, { profile: 'A' })
  ok(Array.isArray(r.json.taken) && r.json.taken.includes('France'), 'join screen shows France as taken')
  ok(typeof r.json.seated === 'number', 'host sees their own seat (no re-join needed)')

  r = await api('POST', `/api/games/${token}/join`, { body: { country: 'Germany' }, profile: 'A' })
  ok(r.status === 200 && r.json.playerId === r.json.state.humanId, 'A rejoining gets the same seat back (idempotent)')

  r = await api('POST', `/api/games/${token}/join`, { body: { country: 'France' }, profile: 'B' })
  ok(r.status === 409, 'B cannot take an occupied country')

  r = await api('POST', `/api/games/${token}/join`, { body: { country: 'Narnia' }, profile: 'B' })
  ok(r.status === 400, 'B cannot take a country that does not exist')

  r = await api('POST', `/api/games/${token}/join`, { body: { country: 'Germany', sect: 'orthodox-brotherhoods' }, profile: 'B' })
  ok(r.status === 200 && r.json.playerId !== undefined, 'B joins with Germany')
  const aId = (await api('GET', `/api/games/${token}`, { profile: 'A' })).json.seated
  const bId = r.json.playerId
  ok(aId !== bId && bId !== null, 'A and B hold different player ids')
  const bCountry = r.json.state.players[bId].name
  ok(bCountry === 'Germany', "B's seat is Germany")
  ok(r.json.state.players[bId].sect === 'orthodox-brotherhoods', 'joiner faction reaches the seat (B2)')
  ok(r.json.state.log.some((l) => /Germany joins as the Orthodox brotherhoods/.test(l.text)),
    'join log announces the faction')

  r = await api('POST', `/api/games/${token}/join`, { body: { country: 'Belgium', sect: 'illuminati' }, profile: 'C' })
  ok(r.status === 400, `unknown faction rejected at join (${r.status})`)
  ok(!r.json.state, 'rejected join returns no state')

  // ---------- state polling ----------
  console.log('\n— state polling —')
  r = await api('GET', `/api/games/${token}/state?rev=0`, { profile: 'B' })
  ok(r.status === 200 && r.json.state?.territories, 'participant reads the full state')
  r = await api('GET', `/api/games/${token}/state?rev=0`, { profile: 'C' })
  ok(r.status === 403, 'a non-participant cannot read the state')

  r = await api('GET', `/api/games/${token}/state?rev=0`)
  ok(r.status === 401, 'anonymous cannot read the state')

  // ---------- actions ----------
  console.log('\n— actions & ownership —')
  const before = (await api('GET', `/api/games/${token}/state?rev=0`, { profile: 'B' })).json
  r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'recruit', name: bCountry, unit: 'inf' } }, profile: 'B' })
  ok(r.status === 200 && r.json.rev > before.rev, 'B recruits a unit in their own country → rev advances')
  const order = r.json.state.orders.find((o) => o.kind === 'recruit' && o.territory === bCountry)
  ok(order && order.owner === bId, "the order belongs to B's player id")

  r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'recruit', name: 'France', unit: 'inf' } }, profile: 'B' })
  const frOrder = r.json.state.orders.find((o) => o.kind === 'recruit' && o.territory === 'France')
  ok(r.status === 200 && !frOrder && typeof r.json.rev === 'number', 'B cannot recruit in A France (impersonation refused)')

  // attack: commitment is a per-unit COUNTS object (regression: a number
  // validation here silently 400'd and attacks did nothing)
  // --- remaining action types over the wire (fresh game, no conquest needed) ---
  // (fort/BMD need a war chest the fresh stock can't cover — they are
  // exercised with funded states in action-tests; the HTTP transport is
  // proven by every action here)
  r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'missileBuild', name: bCountry, tier: 'srbm' } }, profile: 'B' })
  ok(r.status === 200 && r.json.state.orders.some((o) => o.kind === 'missileBuild' && o.tier === 'srbm'), 'HTTP: SRBM production queued')

  const creditsBefore = r.json.state.players[bId].res.credits
  r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'trade', res: 'steel', dir: 'buy', amount: 5 } }, profile: 'B' })
  ok(r.status === 200 && r.json.state.players[bId].res.credits < creditsBefore, 'HTTP: market buy moves credits')

  r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'setAutoPause', opts: { underAttack: false } } }, profile: 'B' })
  ok(r.status === 200 && r.json.state.autoPause.underAttack === false, 'HTTP: auto-pause setting toggles')

  r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'speed', speed: 2 } }, profile: 'B' })
  ok(r.status === 200 && r.json.state.clock.speed === 2, 'HTTP: speed2 accepted')
  r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'speed', speed: 1 } }, profile: 'B' })
  ok(r.status === 200 && r.json.state.clock.speed === 1, 'HTTP: back to 1x')

  const commitObj = { inf: 1, art: 0, tank: 0, air: 0, naval: 0 }
  r = await api('POST', `/api/games/${token}/actions`, {
    body: { action: { type: 'attack', from: bCountry, to: 'France', commitment: commitObj } },
    profile: 'B',
  })
  const battle = r.status === 200 ? Object.values(r.json.state.battles).find((b) => b.state === 'active') : null
  ok(r.status === 200 && battle && battle.attacker === bId, 'B attacks France (object commitment accepted, battle starts)')
  if (battle) {
    r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'abandon', id: `${battle.from}>${battle.to}` } }, profile: 'B' })
    const gone = !Object.values(r.json.state.battles).some((b) => b.state === 'active')
    ok(gone, 'attacker can withdraw the assault (abandon works)')

    // the assault auto-paused for BOTH sides (A under attack, B's own
    // battle) — clear reports and release every hold so the shared-pause
    // assertions below start from a running world
    await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'advanceReport', close: true } }, profile: 'A' })
    await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'resume' } }, profile: 'A' })
    const cleaned = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'resume' } }, profile: 'B' })
    ok(cleaned.json.state.clock.speed === 1 && cleaned.json.state.clock.holds.length === 0, 'auto-pause from the assault released (world running again)')
  }

  r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'drop-tables' } }, profile: 'B' })
  ok(r.status === 400, 'unknown action type rejected')

  r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'recruit', name: 42, unit: null } }, profile: 'B' })
  ok(r.status === 400, 'malformed action rejected')

  r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'pause' } }, profile: 'B', csrf: false })
  ok(r.status === 403, 'POST without the CSRF header rejected')

  r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'pause' } }, profile: 'C' })
  ok(r.status === 403, 'a signed-in non-participant cannot act')

  // ---------- shared pause holds (the core spec) ----------
  console.log('\n— shared pause —')
  r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'pause' } }, profile: 'B' })
  ok(r.json.state.clock.speed === 0, 'B pauses → world frozen')
  ok(r.json.state.clock.holds.some((h) => h.by === bId), "B's hold is recorded")

  const revP = (await api('GET', `/api/games/${token}/state?rev=0`, { profile: 'B' })).json.rev
  const poll = await api('GET', `/api/games/${token}/state?rev=${revP}`, { profile: 'B' })
  ok(poll.status === 200 && !poll.json.state && poll.json.rev === revP, 'unchanged revision returns rev only (cheap poll)')

  r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'pause' } }, profile: 'A' })
  ok(r.json.state.clock.holds.length === 2, 'A pauses too → two holds')
  const revPaused = r.json.rev

  // orders still flow while paused
  r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'recruit', name: bCountry, unit: 'inf' } }, profile: 'B' })
  ok(r.status === 200 && r.json.rev > revPaused, 'orders can be issued while paused')

  r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'resume' } }, profile: 'A' })
  ok(r.json.state.clock.speed === 0 && r.json.state.clock.holds.length === 1, 'A resumes but the world STAYS frozen (B still holds)')
  ok(r.json.state.clock.holds.some((h) => h.by === bId), "only B's hold remains")

  r = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'resume' } }, profile: 'B' })
  ok(r.json.state.clock.speed === 1 && r.json.state.clock.holds.length === 0, 'last hold released → time flows again')

  // ---------- server-side tick ----------
  console.log('\n— server-side time —')
  const dayBefore = r.json.state.clock.day
  await sleep(3200)
  r = await api('GET', `/api/games/${token}/state?rev=0`, { profile: 'A' })
  ok(r.json.state.clock.day > dayBefore, `the world ticks on the server while nobody acts (${dayBefore.toFixed(2)} → ${r.json.state.clock.day.toFixed(2)})`)
  const aiOrders = r.json.state.orders.length
  ok(aiOrders > 0, 'AI nations play by themselves (orders appear without human input)')

  // ---------- chat (B9): seated players only ----------
  console.log('\n== Chat ==')
  r = await api('POST', `/api/games/${token}/chat`, { body: { text: 'Hello from B' }, profile: 'B' })
  ok(r.status === 200 && r.json.chat?.length >= 1, 'B posts a chat message')

  r = await api('GET', `/api/games/${token}/chat?since=`, { profile: 'A' })
  const seenByA = (r.json.messages || []).find((m) => m.text === 'Hello from B')
  ok(r.status === 200 && seenByA?.name === 'Bob' && seenByA?.text === 'Hello from B', 'A reads the message with the sender name',
    `status=${r.status} json=${JSON.stringify(r.json).slice(0,180)}`)

  r = await api('GET', `/api/games/${token}/chat?since=`, { profile: 'C' })
  ok(r.status === 403, 'a non-participant cannot read the chat')

  r = await api('POST', `/api/games/${token}/chat`, { body: { text: '   ' }, profile: 'B' })
  ok(r.status === 400, 'empty message rejected')

  r = await api('POST', `/api/games/${token}/chat`, { body: { text: 'x'.repeat(300) }, profile: 'B' })
  ok(r.status === 400, 'message over200 chars rejected')

  r = await api('POST', `/api/games/${token}/chat`, { body: { text: 'no csrf' }, profile: 'B', csrf: false })
  ok(r.status === 403, 'chat without CSRF header rejected')

  r = await api('POST', `/api/games/${token}/chat/typing`, { body: { on: true }, profile: 'B' })
  ok(r.status === 200, 'typing indicator accepted')
  r = await api('GET', `/api/games/${token}/chat?since=`, { profile: 'A' })
  ok((r.json.typing || []).includes('Bob'), 'A sees Bob typing', `status=${r.status} json=${JSON.stringify(r.json).slice(0,160)}`)
  r = await api('POST', `/api/games/${token}/chat/typing`, { body: { on: false }, profile: 'B' })
  ok(r.status === 200, 'typing indicator cleared')

  // ---------- B4 alliances over the wire (before the rate-limit flood) ----------
  console.log('\n— alliances (B4) —')
  // France ↔ Germany = direct trade → the trade path; a zero offer is refused WITH reason
  r = await api('POST', `/api/games/${token}/actions`, {
    body: { action: { type: 'propose', target: bId, terms: { res: 'credits', perTurn: 0, days: 90 } } },
    profile: 'A',
  })
  ok(r.status === 200, 'propose action accepted by the route', `status=${r.status}`)
  ok((r.json.state.diplomacy?.alliances || []).length === 0, 'zero offer on the trade path forms no pact')
  ok((r.json.state.diplomacy?.log || []).some((l) => /needs a real offer/.test(l.text)),
    'refusal reason reaches the diplomacy log')

  // a real offer → pending proposal (the target is human, so THEY answer)
  r = await api('POST', `/api/games/${token}/actions`, {
    body: { action: { type: 'propose', target: bId, terms: { res: 'credits', perTurn: 5, days: 90 } } },
    profile: 'A',
  })
  const pendingId = (r.json.state.diplomacy?.proposals || []).find(
    (p) => p.status === 'pending' && p.from === aId && p.to === bId
  )?.id
  ok(r.status === 200 && pendingId !== undefined, 'valid offer to a human → pending proposal')

  // B accepts → pact forms (same rules as the AI)
  r = await api('POST', `/api/games/${token}/actions`, {
    body: { action: { type: 'respond', id: pendingId, accept: true } },
    profile: 'B',
  })
  const pact = (r.json.state.diplomacy?.alliances || []).find((al) => al.status === 'active')
  ok(r.status === 200 && pact !== undefined && pact.path === 'trade' && pact.perTurn === 5,
    'accept → active trade pact (5 cr/turn,90 days)')
  ok((r.json.state.diplomacy?.proposals || []).filter((p) => p.status === 'pending').length === 0,
    'proposal consumed')

  // B breaks it → dead at once + reparations paid to the former ally
  const bCreditsBefore = r.json.state.players[bId].res.credits
  const aCreditsBefore = r.json.state.players[aId].res.credits
  r = await api('POST', `/api/games/${token}/actions`, {
    body: { action: { type: 'breakAlliance', id: pact.id } },
    profile: 'B',
  })
  ok(r.status === 200 && r.json.state.diplomacy.alliances.find((al) => al.id === pact.id).status === 'broken',
    'break → pact dead')
  // ticks between the two calls add fractional income → tolerance, not equality
  ok(Math.abs((r.json.state.players[bId].res.credits - bCreditsBefore) + 50) <= 5 &&
    Math.abs((r.json.state.players[aId].res.credits - aCreditsBefore) - 50) <= 5,
    'breaker pays50 credits of reparations to the former ally (±tick drift)')

  // malformed payloads never reach the engine
  r = await api('POST', `/api/games/${token}/actions`, {
    body: { action: { type: 'propose', target: bId } },
    profile: 'A',
  })
  ok(r.status === 400, `propose without terms →400 (${r.status})`)

  // ---------- B5: seeded trade-flows endpoint (public, like /api/countries) ----------
  console.log('\n— trade flows (B5) —')
  r = await api('GET', '/api/trade-flows')
  ok(r.status === 200 && Array.isArray(r.json.flows) && r.json.count > 0 &&
    ['seller', 'buyer', 'goods', 'value_usd', 'year', 'source'].every((k) => k in (r.json.flows[0] || {})),
    `GET /api/trade-flows serves schema rows (${r.json?.count})`)
  r = await api('GET', '/api/trade-flows?country=France')
  ok(r.status === 200 && r.json.flows.length > 0 &&
    r.json.flows.every((f) => f.seller === 'France' || f.buyer === 'France'),
    'country filter returns only that nation’s flows')

  // ---------- security headers (B-SEC: CSP) ----------
  console.log('\n— security headers —')
  r = await api('GET', '/api/countries')
  const csp = r.headers.get('content-security-policy') || ''
  ok(r.status === 200 && csp.includes("default-src 'self'") && csp.includes("script-src 'self'") &&
    !/script-src[^;]*unsafe-inline/.test(csp),
    'CSP present with a strict script-src (no unsafe-inline)', csp.slice(0, 90))
  ok((r.headers.get('permissions-policy') || '').includes('camera=()'),
    'Permissions-Policy present (camera/mic/geo denied)')

  // ---------- rate limit (last: it blocks the profile for a minute) ----------
  console.log('\n— rate limit —')
  let limited = false
  for (let i = 0; i < 100; i++) {
    const rr = await api('POST', `/api/games/${token}/actions`, { body: { action: { type: 'advanceReport' } }, profile: 'B' })
    if (rr.status === 429) {
      limited = true
      break
    }
  }
  ok(limited, 'action flood hits the per-player rate limit (429)')
} catch (e) {
  fail += 1
  failures.push(`suite crashed: ${e.message}`)
  console.error('SUITE CRASH:', e)
} finally {
  server.kill('SIGTERM')
  await sleep(400)
  try {
    fs.rmSync(DATA_DIR, { recursive: true, force: true })
  } catch {
    /* ignore */
  }
}

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
if (fail) {
  console.log('Failures:')
  for (const f of failures) console.log(`  · ${f}`)
  process.exit(1)
}
