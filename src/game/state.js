// ============================================================
// State utilities — the pure heart every game module shares:
// deep copy, logs, reports, pause holds, dates and small helpers.
// No engine imports here: engine.js and arsenal.js both depend
// on this module, so it must stay a leaf (no cycles).
// ============================================================
import { UNIT_KEYS } from './units.js'
import { START_DATE, MONTHS } from './config.js'
import { centroidFor } from './geo.js'

export function clone(s) {
  return {
    ...s,
    players: s.players.map((p) => ({ ...p, res: { ...p.res } })),
    territories: Object.fromEntries(
      Object.entries(s.territories).map(([k, t]) => [k, { ...t, army: { ...t.army } }])
    ),
    orders: s.orders.map((o) => ({ ...o, army: o.army ? { ...o.army } : undefined })),
    reportQueue: (s.reportQueue || []).map((r) => ({ ...r })),
    battles: Object.fromEntries(Object.entries(s.battles).map(([k, b]) => [k, { ...b, a: { ...b.a }, rounds: [...b.rounds] }])),
    log: [...s.log],
    history: [...(s.history || [])],
    aiNext: { ...s.aiNext },
    income: Object.fromEntries(Object.entries(s.income).map(([k, v]) => [k, { ...v }])),
    autoPause: { ...s.autoPause },
    clock: { ...s.clock, holds: [...(s.clock.holds || [])] }, // holds is mutable — never share the array
  }
}

export function pushLog(s, kind, text, playerId = null) {
  s.log.unshift({ id: s.logSeq++, day: s.clock.day, player: playerId, text, kind })
  if (s.log.length > 300) s.log.length = 300
}

/**
 * Queue a battle report. Reports of the human's own battles pause the
 * clock (auto-pause setting) so they can be read; the queue means
 * simultaneous battles never overwrite each other.
 */
export function pushReport(s, rep) {
  // a report is "human" when any human power took part (multiplayer: not
  // just the first human) and pauses attributed to that player.
  // AI-vs-AI battles never reach the modal — the battle history already
  // records them and nobody is meant to read them.
  // B4 shared vision: humans ALLIED to a participant see the report too
  // (queued for reading; pause stays with the participating humans only).
  const participants = [rep.attacker, rep.defender].filter((id) => s.players[id])
  const viewers = new Set()
  for (const id of participants) {
    if (!s.players[id].isAI) viewers.add(id)
    for (const p of s.players) {
      if (!p.isAI && p.id !== id && areAllied(s, p.id, id)) viewers.add(p.id)
    }
  }
  rep.human = viewers.size > 0
  if (!rep.human) return
  rep.viewers = [...viewers]
  s.reportQueue.push(rep)
  if (s.reportQueue.length > 20) s.reportQueue.shift()
  const involved = participants.find((id) => !s.players[id].isAI)
  if (involved !== undefined && s.autoPause.report && s.clock.speed !== 0 && s.winner === null) {
    pauseFor(s, 'report', involved)
  }
}

/**
 * Human-readable army summary for logs and reports.
 * @param {Record<string, number>} army unit counts
 * @returns {string} `8 inf · 1 art` (or `—` when empty)
 */
export function armyStr(army) {
  const short = { inf: 'inf', art: 'art', tank: 'arm', air: 'air', naval: 'nav' }
  const parts = UNIT_KEYS.filter((k) => army[k] > 0).map((k) => `${army[k]} ${short[k]}`)
  return parts.join(' · ') || '—'
}

/**
 * Format a fractional game-day as a calendar date (30-day months,
 * campaign starts 1 Jan 2027).
 * @param {number} day game-day (fractional days are floored)
 * @returns {string} e.g. `14 March 2027`
 */
export function formatDate(day) {
  const total = Math.floor(day)
  const year = START_DATE.year + Math.floor((START_DATE.month * 30 + total) / 360)
  const monthIdx = Math.floor(((START_DATE.month * 30 + total) % 360) / 30)
  const dom = ((START_DATE.month * 30 + total) % 30) + 1
  return `${dom} ${MONTHS[monthIdx]} ${year}`
}

/**
 *1-based day number of a (possibly fractional) game-day.
 * @param {number} day game-day counter
 * @returns {integer} display day (day0 →1)
 */
export function dayOf(day) {
  return Math.floor(day) + 1
}

/** Travel time in game-days between two territories.
 *  ≈ 3× real strategic ground rates (a mechanized army covers
 *  ~40–60 km/day on the march; the map runs ~40 km per pixel). */
export function travelDays(from, to) {
  const a = centroidFor(from)
  const b = centroidFor(to)
  const d = Math.hypot(a[0] - b[0], a[1] - b[1])
  return Math.max(1, Math.round((d / 30) * 3))
}


export function humanId(s) {
  const h = s.players.find((p) => !p.isAI)
  return h ? h.id : -1
}

export function canAfford(res, cost) {
  return Object.entries(cost).every(([k, v]) => (res[k] || 0) >= v)
}

/**
 * Which resources a stock is short on (for disabled-button hints).
 * @param {Record<string, number>} res resource stock
 * @param {Record<string, number>} cost required amounts
 * @returns {string[]} resource keys that are insufficient (may be empty)
 */
export function missingResources(res, cost) {
  return Object.entries(cost)
    .filter(([k, v]) => (res[k] || 0) < v)
    .map(([k]) => k)
}

export function pay(res, cost) {
  for (const [k, v] of Object.entries(cost)) res[k] -= v
}


export function pauseFor(n, by, playerId = null) {
  n.clock.speed = 0
  n.clock.pausedBy = by
  if (!Array.isArray(n.clock.holds)) n.clock.holds = []
  if (!n.clock.holds.some((h) => h.by === playerId && h.reason === by)) {
    n.clock.holds.push({ by: playerId, reason: by })
  }
}

/**
 * Are two powers on the same battle-mode side? (Conquest → never.)
 * @param {object} s game state
 * @param {number|null} a player id
 * @param {number|null} b player id
 * @returns {boolean} true when both have the same non-null side
 */
export function sameSide(s, a, b) {
  if (s.mode !== 'battle' || a == null || b == null || a === b) return false
  const pa = s.players[a]
  const pb = s.players[b]
  return !!pa && !!pb && !!pa.side && pa.side === pb.side
}

/**
 * Is there a live non-aggression pact between two powers? (B4 —
 * state predicate living beside `sameSide` so diplomacy and the
 * report queue never import each other.)
 * @param {object} s game state
 * @param {number|null} a player id
 * @param {number|null} b player id
 * @returns {boolean}
 */
export function areAllied(s, a, b) {
  if (a === null || b === null || a === b) return false
  const d = s.diplomacy
  if (!d?.alliances?.length) return false
  const day = s.clock?.day ?? 0
  return d.alliances.some(
    (al) =>
      al.status === 'active' &&
      day < al.untilDay &&
      ((al.a === a && al.b === b) || (al.a === b && al.b === a))
  )
}
