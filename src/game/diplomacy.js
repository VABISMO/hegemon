// ============================================================
// Interactive alliances (B4) — proposals gated by two paths.
//
//   TRADE path  → you already trade with them (direct flow) or
//                 share a trade partner (B3 `tradeBetween`)
//   SECT path   → you both belong to the SAME faction (B2);
//                 different sects close this path, so cross-sect
//                 alliances must go through trade instead
//
// An alliance = periodic resource exchange + non-aggression +
// shared battle intel (allied reports reach your queue). Either
// side may BREAK it, paying reparations. AI proposes/accepts by
// the exact same rules (`aiAccepts`), so nothing is player-only.
//
// Pure module (leaf): imports state utils, formulas, tradeflows
// and sects — no engine import, no cycle.
// ============================================================
import { clone, pushLog, areAllied } from './state.js'
import { RESOURCES, RESOURCE_KEYS } from './formulas.js'
import { tradeBetween } from './tradeflows.js'
import { factionFor } from './sects.js'

export { areAllied } from './state.js'

/** Offer durations offered by the UI (days). */
export const DURATION_CHOICES = [30, 90, 180, 360]

/** One power keeps at most this many active alliances (capacity = a rejection reason). */
export const MAX_ACTIVE = 3

/** Flat reparations (credits) paid by whoever breaks a pact. */
export const BREAK_FEE = 50

/** @typedef {{res: string, perTurn: number, days: number}} AllianceTerms */

const validRes = (k) => RESOURCE_KEYS.includes(k)

/** @returns {AllianceTerms|null} normalised terms or null when malformed */
export function normalizeTerms(t) {
  if (!t || typeof t !== 'object') return null
  if (!validRes(t.res)) return null
  const perTurn = Number(t.perTurn)
  const days = Number(t.days)
  if (!Number.isFinite(perTurn) || perTurn < 0 || perTurn > 1e6) return null
  if (!DURATION_CHOICES.includes(days)) return null
  return { res: t.res, perTurn: Math.floor(perTurn), days }
}

/** Empty diplomacy container (createGame + migrateSave). */
export function emptyDiplomacy() {
  return { alliances: [], proposals: [], log: [], seq: 1, lastMonth: -1, aiMonth: {} }
}

/**
 * Which alliance path (if any) is open between two powers — the
 * single rule BOTH humans and the AI obey.
 * @param {object} s game state
 * @param {number} aId player id
 * @param {number} bId player id
 * @returns {{ok: boolean, path: 'sect'|'trade'|null, reason: string}}
 */
export function alliancePathFor(s, aId, bId) {
  const A = s.players[aId]
  const B = s.players[bId]
  if (!A || !B || aId === bId) return { ok: false, path: null, reason: 'No valid partner.' }
  if (s.mode === 'battle') {
    return { ok: false, path: null, reason: 'Battle mode: the other side is the enemy — no pacts.' }
  }
  // sect path: same faction (their sect decides which path is open)
  if (A.sect && A.sect === B.sect) {
    return { ok: true, path: 'sect', reason: `Both serve the ${factionFor(A.sect)?.name}.` }
  }
  // trade path: direct flow or a shared trade partner (B3)
  const aData = s.territories[A.home]?.data
  const bData = s.territories[B.home]?.data
  const { direct, shared } = tradeBetween(aData, bData)
  if (direct.length > 0) {
    return { ok: true, path: 'trade', reason: `Direct trade worth $${Math.round(direct.reduce((x, f) => x + f.value_usd, 0) / 1e6)}M/yr.` }
  }
  if (shared.length > 0) {
    return { ok: true, path: 'trade', reason: `Shared trade partner: ${shared[0]}.` }
  }
  const crossSect = A.sect && B.sect && A.sect !== B.sect
  return {
    ok: false,
    path: null,
    reason: crossSect
      ? 'Different sects and no trade route — cross-sect pacts need trade.'
      : 'No trade route and no shared sect — no path to an alliance.',
  }
}

/**
 * Smallest per-turn offer the rules accept for a path: sect
 * alliances can be free, a trade pact needs a real offer.
 * @param {'sect'|'trade'} path alliance path
 * @returns {number} minimum per-turn amount
 */
export function minOfferFor(path) {
  return path === 'sect' ? 0 : 1
}

function pushDiplo(s, kind, text) {
  const d = s.diplomacy
  d.log.unshift({ id: d.seq++, day: s.clock.day, kind, text })
  if (d.log.length > 60) d.log.length = 60
}

/**
 * Public game-log gate: diplomacy lines reach the Activity log only
 * when a HUMAN sits on either side — AI↔AI paperwork lives in the
 * diplomacy ledger alone (the game log stays readable; smoke counts
 * conquests in a capped log). Always write `pushDiplo` regardless.
 */
function involvesHuman(s, ...ids) {
  return ids.some((id) => {
    const p = s.players[id]
    return p && !p.isAI
  })
}

function pendingBetween(s, aId, bId) {
  return s.diplomacy.proposals.some(
    (p) =>
      p.status === 'pending' &&
      ((p.from === aId && p.to === bId) || (p.from === bId && p.to === aId))
  )
}

function activeCount(s, id) {
  return s.diplomacy.alliances.filter(
    (al) =>
      al.status === 'active' &&
      s.clock.day < al.untilDay &&
      (al.a === id || al.b === id)
  ).length
}

/**
 * The AI's acceptance rule — the same rules humans see, nothing
 * player-only: path must be open, offer must meet the path's
 * minimum, and capacity must be free.
 * @param {object} s game state
 * @param {number} fromId proposer
 * @param {number} toId acceptor (the AI)
 * @param {AllianceTerms} terms normalised terms
 * @param {'sect'|'trade'} path path the proposal travels on
 * @returns {{accepts: boolean, reason: string}}
 */
export function aiAccepts(s, fromId, toId, terms, path) {
  if (areAllied(s, fromId, toId)) return { accepts: false, reason: 'already allied' }
  if (activeCount(s, toId) >= MAX_ACTIVE) return { accepts: false, reason: 'already at capacity' }
  if (terms.perTurn < minOfferFor(path)) {
    return { accepts: false, reason: path === 'trade' ? 'the trade path needs a real offer' : 'offer rejected' }
  }
  return { accepts: true, reason: 'terms accepted' }
}

function createAlliance(s, fromId, toId, terms, path) {
  const d = s.diplomacy
  const al = {
    id: d.seq++,
    a: fromId,
    b: toId,
    path,
    res: terms.res,
    perTurn: terms.perTurn,
    days: terms.days,
    since: s.clock.day,
    untilDay: s.clock.day + terms.days,
    paidThrough: Math.floor(s.clock.day / 30),
    status: 'active',
  }
  d.alliances.push(al)
  const name = (id) => s.players[id]?.name || '?'
  const resName = RESOURCES.find((r) => r.key === terms.res)?.name || terms.res
  const offer = terms.perTurn > 0 ? ` — ${terms.perTurn} ${resName.toLowerCase()}/turn` : ' (free)'
  const line = `🤝 ${name(fromId)} and ${name(toId)} are allied via the ${path} path${offer}, ${terms.days} days`
  if (involvesHuman(s, fromId, toId)) pushLog(s, 'diplomacy', line)
  pushDiplo(s, 'accepted', line)
  return al
}

/**
 * Propose an alliance (human → AI or AI → human target seat).
 * Validation failures return the state unchanged; a RULE rejection
 * (no path / weak offer / capacity) logs the reason so the player
 * learns why.
 * @param {object} s game state
 * @param {number} targetId proposed partner
 * @param {AllianceTerms} terms raw terms
 * @param {number} meId proposer
 * @returns {object} new game state (unchanged when malformed)
 */
export function proposeAllianceFor(s, targetId, terms, meId) {
  if (s.winner !== null) return s
  const me = s.players[meId]
  const target = s.players[targetId]
  if (!me || !target || meId === targetId || me.eliminated || target.eliminated) return s
  const t = normalizeTerms(terms)
  if (!t) return s
  if (areAllied(s, meId, targetId) || pendingBetween(s, meId, targetId)) return s
  if (activeCount(s, meId) >= MAX_ACTIVE) return s
  if (t.perTurn > 0) {
    const cost = { [t.res]: t.perTurn }
    if (!RESOURCE_KEYS.every((k) => (me.res[k] || 0) >= (cost[k] || 0))) return s // never offer what you lack
  }
  const n = clone(s)
  const path = alliancePathFor(n, meId, targetId)
  if (!path.ok) {
    const line = `❌ ${target.name} refused: ${path.reason}`
    if (involvesHuman(n, meId, targetId)) pushLog(n, 'diplomacy', line)
    pushDiplo(n, 'rejected', line)
    return n
  }
  // AI targets decide NOW by the same rules (incl. capacity); human
  // targets get a pending proposal — but only a valid OFFER is worth
  // their time, so the minimum rides along (capacity stays their choice)
  const verdict = target.isAI
    ? aiAccepts(n, meId, targetId, t, path.path)
    : t.perTurn >= minOfferFor(path.path)
      ? { accepts: true, reason: '' }
      : { accepts: false, reason: path.path === 'trade' ? 'the trade path needs a real offer' : 'offer rejected' }
  if (!verdict.accepts) {
    const line = `❌ ${target.name} rejected your proposal — ${verdict.reason}.`
    if (involvesHuman(n, meId, targetId)) pushLog(n, 'diplomacy', line)
    pushDiplo(n, 'rejected', line)
    return n
  }
  // target is human → park a pending proposal for their answer;
  // target is AI → decided right now by the same rule
  if (!target.isAI) {
    n.diplomacy.proposals.push({
      id: n.diplomacy.seq++,
      from: meId,
      to: targetId,
      path: path.path,
      terms: t,
      at: n.clock.day,
      status: 'pending',
    })
    const line = `📨 You proposed an alliance to ${target.name} (${path.path} path).`
    pushLog(n, 'diplomacy', line)
    pushDiplo(n, 'proposed', line)
    return n
  }
  createAlliance(n, meId, targetId, t, path.path)
  return n
}

/**
 * Accept or decline a proposal addressed to you (only the target
 * may answer; acceptance re-checks every rule — parity with AI).
 * @param {object} s game state
 * @param {number} proposalId pending proposal id
 * @param {boolean} accept accept or reject
 * @param {number} meId responder
 * @returns {object} new game state (unchanged when not yours)
 */
export function respondProposalFor(s, proposalId, accept, meId) {
  const d = s.diplomacy
  const p = d?.proposals?.find((x) => x.id === proposalId && x.status === 'pending')
  if (!p || p.to !== meId) return s
  const n = clone(s)
  const from = n.players[p.from]
  const me = n.players[meId]
  const consume = (kind, text) => {
    n.diplomacy.proposals = n.diplomacy.proposals.filter((x) => x.id !== p.id)
    pushDiplo(n, kind, text)
  }
  if (!accept) {
    const line = `❌ ${me.name} declined the alliance offered by ${from.name}.`
    if (involvesHuman(n, meId, p.from)) pushLog(n, 'diplomacy', line)
    consume('rejected', line)
    return n
  }
  const path = alliancePathFor(n, p.from, meId)
  // acceptance re-checks every rule — path and offer parity with the AI;
  // capacity stays the human's own choice (the AI alone is limited)
  const verdict = path.ok
    ? p.terms.perTurn >= minOfferFor(path.path)
      ? { accepts: true, reason: '' }
      : { accepts: false, reason: path.path === 'trade' ? 'the trade path needs a real offer' : 'offer rejected' }
    : { accepts: false, reason: path.reason }
  if (!verdict.accepts) {
    const line = `❌ ${me.name} declined — ${verdict.reason}.`
    if (involvesHuman(n, meId, p.from)) pushLog(n, 'diplomacy', line)
    consume('rejected', line)
    return n
  }
  createAlliance(n, p.from, meId, p.terms, path.path)
  consume('proposed', `${from.name} → ${me.name}: alliance accepted.`)
  return n
}

/**
 * Break an active alliance as either party: the pact ends at once
 * and the breaker pays reparations (credits) to the former ally.
 * @param {object} s game state
 * @param {number} allianceId alliance id
 * @param {number} meId breaker
 * @returns {object} new game state (unchanged when not your pact)
 */
export function breakAllianceFor(s, allianceId, meId) {
  const d = s.diplomacy
  const al = d?.alliances?.find((x) => x.id === allianceId)
  if (!al || (al.a !== meId && al.b !== meId) || al.status !== 'active') return s
  if (s.clock.day >= al.untilDay) return s
  const n = clone(s)
  const other = al.a === meId ? al.b : al.a
  const me = n.players[meId]
  const partner = n.players[other]
  al.status = 'broken'
  al.untilDay = n.clock.day
  al.brokenBy = meId
  // reparations: flat fee, capped by what the breaker actually holds
  const owed = Math.min(BREAK_FEE, Math.max(0, Math.floor(me.res.credits || 0)))
  if (owed > 0) {
    me.res.credits -= owed
    partner.res.credits += owed
  }
  const line = `💥 ${me.name} BROKE the alliance with ${partner.name} — ${owed} credits in reparations.`
  if (involvesHuman(n, meId, other)) pushLog(n, 'diplomacy', line)
  pushDiplo(n, 'broken', line)
  return n
}

/**
 * Month boundary work: pay every due exchange installment (each
 * crossed month), expire finished pacts, log both. Cheap no-op
 * when no month was crossed.
 * @param {object} s game state (already mutated with the new day)
 * @param {number} prevDay day before this tick
 * @returns {object} the same state, exchanged & swept
 */
export function applyDiplomacyMonth(s, prevDay) {
  const d = s.diplomacy
  if (!d?.alliances?.length) return s
  const from = Math.floor(prevDay / 30)
  const to = Math.floor(s.clock.day / 30)
  if (to <= from) return s
  for (const al of d.alliances) {
    if (al.status !== 'active') continue
    if (s.clock.day >= al.untilDay) {
      al.status = 'expired'
      const line = `⏳ The ${s.players[al.a]?.name}–${s.players[al.b]?.name} alliance ran its course (${al.days} days).`
      if (involvesHuman(s, al.a, al.b)) pushLog(s, 'diplomacy', line)
      pushDiplo(s, 'expired', line)
      continue
    }
    // due installments for every month crossed since last payment
    const due = Math.min(Math.floor(s.clock.day / 30) - al.paidThrough, Math.floor((al.untilDay - 1) / 30) - al.paidThrough + 1)
    if (due <= 0) continue
    const payer = s.players[al.a]
    const payee = s.players[al.b]
    if (!payer || !payee || payer.eliminated || payee.eliminated) {
      al.paidThrough = Math.floor(s.clock.day / 30)
      continue
    }
    const amount = al.perTurn * due
    if (amount > 0) {
      const have = Math.max(0, payer.res[al.res] || 0)
      const paid = Math.min(have, amount)
      payer.res[al.res] -= paid
      payee.res[al.res] = (payee.res[al.res] || 0) + paid
      if (paid < amount) {
        const line = `⚠ ${payer.name} could not cover the full alliance transfer to ${payee.name}.`
        if (involvesHuman(s, al.a, al.b)) pushLog(s, 'diplomacy', line)
        pushDiplo(s, 'transfer', line)
      }
    }
    al.paidThrough = Math.floor(s.clock.day / 30)
  }
  return s
}

/**
 * Which alliances a power belongs to (UI lists).
 * @param {object} s game state
 * @param {number} id player id
 * @returns {object[]} alliances touching that power
 */
export function alliancesOf(s, id) {
  return (s.diplomacy?.alliances || []).filter((al) => al.a === id || al.b === id)
}

/** Pending proposals addressed to a power (UI badge/list). */
export function proposalsFor(s, id) {
  return (s.diplomacy?.proposals || []).filter((p) => p.status === 'pending' && p.to === id)
}
