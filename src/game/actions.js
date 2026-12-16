// ============================================================
// Multiplayer action layer — the ONLY way a client may mutate
// a server-hosted game. Every action is whitelisted, type-checked
// and applied with the acting player's id, so one player can never
// act as another (the *For engine functions enforce ownership).
//
// applyAction(state, playerId, action) → { state, error? }
//   error === undefined  → action applied (state may be unchanged
//                          when the engine refuses it)
//   error === 'unknown'  → action not whitelisted
//   error === 'bad-args' → malformed payload
// ============================================================
import {
  queueRecruitFor, queueUpgradeFor, queueMoveFor, startAttackFor,
  abandonAttack, withdrawDefense, queueMissileFor,
  queueMissileBuildFor, queueBmdBuildFor, tradeFor,
  advanceReportFor, setAutoPause, setSpeed, togglePause,
  proposeAllianceFor, respondProposalFor, breakAllianceFor,
} from './engine.js'

const isStr = (v, max = 64) => typeof v === 'string' && v.length > 0 && v.length <= max
const isId = (v) => Number.isInteger(v) && v >= 0 && v < 1e6
const isAmount = (v) => Number.isFinite(v) && v > 0 && v <= 1e9

/** @returns {Record<string, (s, playerId, a) => object>} whitelist */
const ACTIONS = {
  recruit: (s, me, a) => (isStr(a.name) && isStr(a.unit, 16) ? queueRecruitFor(s, a.name, a.unit, me) : null),
  upgrade: (s, me, a) => (isStr(a.name) && isStr(a.up, 16) ? queueUpgradeFor(s, a.name, a.up, me) : null),
  move: (s, me, a) =>
    isStr(a.from) && isStr(a.to) && a.army && typeof a.army === 'object'
      ? queueMoveFor(s, a.from, a.to, a.army, me)
      : null,
  // commitment is a PER-UNIT counts object ({inf:5, art:2, …}), not a number
  attack: (s, me, a) =>
    isStr(a.from) &&
    isStr(a.to) &&
    a.commitment &&
    typeof a.commitment === 'object' &&
    Object.values(a.commitment).every((v) => Number.isFinite(v))
      ? startAttackFor(s, a.from, a.to, a.commitment, me)
      : null,
  abandon: (s, me, a) => (isStr(a.id, 160) ? abandonAttack(s, a.id, me) : null),
  withdraw: (s, me, a) => (isStr(a.id, 160) && isStr(a.to) ? withdrawDefense(s, a.id, a.to, me) : null),
  missile: (s, me, a) =>
    isStr(a.from) && isStr(a.to) && isStr(a.tier, 16) ? queueMissileFor(s, a.from, a.to, a.tier, me) : null,
  missileBuild: (s, me, a) => (isStr(a.name) && isStr(a.tier, 16) ? queueMissileBuildFor(s, a.name, a.tier, me) : null),
  bmdBuild: (s, me, a) => (isStr(a.name) ? queueBmdBuildFor(s, a.name, me) : null),
  trade: (s, me, a) =>
    isStr(a.res, 16) && (a.dir === 'buy' || a.dir === 'sell') && isAmount(a.amount)
      ? tradeFor(s, a.res, a.dir, a.amount, me)
      : null,
  // report queue is shared but each commander only dismisses THEIRS
  advanceReport: (s, me, a) => advanceReportFor(s, !!a.close, me),
  // auto-pause settings are a shared world setting (v1) — only known
  // boolean flags may enter the state (no arbitrary key injection)
  setAutoPause: (s, _me, a) => {
    if (!a.opts || typeof a.opts !== 'object') return null
    const ALLOWED = ['myBattle', 'underAttack', 'queueDone', 'report', 'autoPass']
    const clean = {}
    for (const k of ALLOWED) if (typeof a.opts[k] === 'boolean') clean[k] = a.opts[k]
    if (Object.keys(clean).length === 0) return null
    return setAutoPause(s, clean)
  },
  // shared pause: each player holds/releases their own pause
  pause: (s, me) => setSpeed(s, 0, 'manual', me),
  resume: (s, me) => setSpeed(s, 1, 'manual', me),
  toggle: (s, me) => togglePause(s, 'manual', me),
  speed: (s, me, a) => (Number.isInteger(a.speed) && a.speed >= 1 && a.speed <= 3 ? setSpeed(s, a.speed, 'manual', me) : null),
  // B4 diplomacy — the engine re-checks every rule (paths, terms,
  // capacity, ownership); a valid proposal can still be refused by
  // the rules, which returns the state with the reason in the log
  propose: (s, me, a) =>
    isId(a.target) && a.terms && typeof a.terms === 'object' ? proposeAllianceFor(s, a.target, a.terms, me) : null,
  respond: (s, me, a) => (isId(a.id) && typeof a.accept === 'boolean' ? respondProposalFor(s, a.id, a.accept, me) : null),
  breakAlliance: (s, me, a) => (isId(a.id) ? breakAllianceFor(s, a.id, me) : null),
}

/**
 * Apply one client action for `playerId`.
 * @param {object} s current game state
 * @param {number} playerId acting player id
 * @param {{type: string} & object} action
 * @returns {{state: object, error?: 'unknown'|'bad-args'}}
 */
export function applyAction(s, playerId, action) {
  if (!action || typeof action !== 'object' || !isStr(action.type, 32)) return { state: s, error: 'bad-args' }
  const fn = ACTIONS[action.type]
  if (!fn) return { state: s, error: 'unknown' }
  let next
  try {
    next = fn(s, playerId, action)
  } catch {
    return { state: s, error: 'bad-args' }
  }
  if (!next) return { state: s, error: 'bad-args' }
  return { state: next }
}

/** Names of every supported action (for docs/tests). */
export const ACTION_TYPES = Object.keys(ACTIONS)
