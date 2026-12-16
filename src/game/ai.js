// ============================================================
// AI — runs on its own strategic cycle (every few game-days):
// recruit to the fronts, manage live battles, march reinforcements,
// strike when the odds are good.
// ============================================================
import { UNITS, UNIT_KEYS, armyCount, armyValue } from './units.js'
import { defenseBonus, estimateWin } from './formulas.js'
import { ADJACENCY } from './geo.js'
import {
  queueRecruitFor, queueUpgradeFor, queueMoveFor, startAttackFor,
  abandonAttack, withdrawDefense, setAiSchedule,
  areAllied, alliancePathFor, proposeAllianceFor, alliancesOf, MAX_ACTIVE,
} from './engine.js'
import { AI, UPGRADES } from './config.js'
import { relationBetween } from './alliances.js'
import { tradeBetween } from './tradeflows.js'
import { isNuclear } from './nuclear.js'
import { queueMissileFor } from './engine.js'
import { MISSILE_TIERS_LIST, strikeOptions } from './missiles.js'

const DIFF = {
  easy: { cycleDays: 6, noAttackBefore: 15, maxIter: 40, attackWinMin: 0.85, maxAttacks: 2, maxMoves: 2, upgrades: false, reinforce: false },
  normal: { cycleDays: 4, noAttackBefore: 10, maxIter: 130, attackWinMin: AI.attackWinMin, maxAttacks: 4, maxMoves: AI.maxMoves, upgrades: true, reinforce: true },
  hard: { cycleDays: 3, noAttackBefore: 6, maxIter: 220, attackWinMin: 0.58, maxAttacks: 6, maxMoves: 6, upgrades: true, reinforce: true },
}

// ------------------------------------------------------------
// distance to the nearest enemy territory (BFS)
// ------------------------------------------------------------
function frontierDist(s, playerId) {
  const dist = {}
  const queue = []
  for (const t of Object.values(s.territories)) {
    if (t.owner !== playerId) {
      dist[t.name] = 0
      queue.push(t.name)
    }
  }
  let head = 0
  while (head < queue.length) {
    const cur = queue[head++]
    for (const nb of ADJACENCY[cur] || []) {
      if (dist[nb] === undefined) {
        dist[nb] = dist[cur] + 1
        queue.push(nb)
      }
    }
  }
  return dist
}

function battleAt(s, name) {
  return Object.values(s.battles).find((b) => b.state === 'active' && (b.from === name || b.to === name))
}

// ------------------------------------------------------------
// Recruitment: keep spending on the most useful fronts
// ------------------------------------------------------------
function aiRecruit(s, playerId, diff) {
  let n = s
  const owned = () => Object.values(n.territories).filter((t) => t.owner === playerId)
  const list = owned()
  if (!list.length) return n

  const scoreOf = (t) => {
    const nbs = (ADJACENCY[t.name] || []).map((x) => n.territories[x]).filter(Boolean)
    const enemies = nbs.filter((x) => x.owner !== playerId)
    const enemyPower = enemies.reduce((a, x) => a + armyValue(x.army), 0)
    const ownPower = armyValue(t.army)
    const threat = enemyPower - ownPower
    const opportunity = enemies.length
      ? Math.max(...enemies.map((e) => ownPower / Math.max(1, armyValue(e.army) * (1 + defenseBonus(e)))))
      : 0
    return { threat, opportunity }
  }

  const sorted = [...list].sort(
    (a, b) => Math.max(scoreOf(b).threat, scoreOf(b).opportunity * 40) - Math.max(scoreOf(a).threat, scoreOf(a).opportunity * 40)
  )

  let cursor = 0
  let bought = 0
  while (bought < diff.maxIter) {
    const t = sorted[cursor % Math.min(sorted.length, 8)]
    cursor++
    const sc = scoreOf(t)
    const defending = sc.threat > 0
    const order = defending ? ['inf', 'tank', 'art', 'naval', 'air'] : ['air', 'naval', 'tank', 'art', 'inf']
    const res = n.players[playerId].res
    const affordable = order.filter((k) => Object.entries(UNITS[k].cost).every(([rk, v]) => (res[rk] || 0) >= v))
    if (!affordable.length) {
      if (cursor > sorted.length * 2) break
      continue
    }
    let pick = affordable[0]
    if (!defending && affordable.includes('inf') && Math.random() < 0.25) pick = 'inf'
    const before = n.players[playerId].res
    n = queueRecruitFor(n, t.name, pick, playerId)
    if (n.players[playerId].res === before) break
    bought++
  }

  if (diff.upgrades) {
    for (const t of owned()) {
      const sc = scoreOf(t)
      if (!t.fort && sc.threat > 0 && canPay(n, playerId, UPGRADES.fort.cost)) {
        n = queueUpgradeFor(n, t.name, 'fort', playerId)
      }
      if (!t.dev && t.data.gdp > 200 && canPay(n, playerId, UPGRADES.dev.cost)) {
        n = queueUpgradeFor(n, t.name, 'dev', playerId)
      }
      if (!t.power && t.data.gdp > 300 && canPay(n, playerId, UPGRADES.power.cost)) {
        n = queueUpgradeFor(n, t.name, 'power', playerId)
      }
      if (!t.hydro && (t.data.water || 0) > 200 && canPay(n, playerId, UPGRADES.hydro.cost)) {
        n = queueUpgradeFor(n, t.name, 'hydro', playerId)
      }
      if (!t.refinery && ((t.data.oil || 0) > 200 || (t.data.gas || 0) > 20) && canPay(n, playerId, UPGRADES.refinery.cost)) {
        n = queueUpgradeFor(n, t.name, 'refinery', playerId)
      }
    }
  }
  return n
}

function canPay(s, playerId, cost) {
  const res = s.players[playerId].res
  return Object.entries(cost).every(([k, v]) => (res[k] || 0) >= v)
}

// ------------------------------------------------------------
// Live battle management: reinforce, cut losses
// ------------------------------------------------------------
function aiManageBattles(s, playerId, diff) {
  let n = s
  for (const b of Object.values(n.battles)) {
    if (b.state !== 'active') continue

    if (b.attacker === playerId) {
      // retreat if the assault is bleeding out
      const spentRatio = armyValue(b.a) / Math.max(1, armyValue(b.aStart))
      if (spentRatio < 0.32 && b.roundNo >= 2) {
        n = abandonAttack(n, b.id)
        continue
      }
      // pour reinforcements in
      if (diff.reinforce && b.roundNo >= 1 && Math.random() < 0.75) {
        const src = Object.values(n.territories)
          .filter((t) => t.owner === playerId && t.name !== b.from && armyCount(t.army) >= 5 && !battleAt(n, t.name))
          .filter((t) => (ADJACENCY[t.name] || []).includes(b.to))
          .sort((a, x) => armyValue(x.army) - armyValue(a.army))[0]
        if (src) {
          const send = { ...src.army }
          for (const k of [...UNIT_KEYS].sort((a, x) => UNITS[x].hp - UNITS[a].hp)) {
            if (send[k] > 1) {
              send[k] = Math.ceil(send[k] / 2)
              break
            }
          }
          n = queueMoveFor(n, src.name, b.to, send, playerId)
        }
      }
    }

    if (b.defender === playerId) {
      const garrison = n.territories[b.to]?.army
      if (!garrison) continue
      const holdChance = 1 - estimateWin(b.a, garrison, b.defBonus, 60)
      const routes = (ADJACENCY[b.to] || []).filter((x) => {
        const t = n.territories[x]
        return t && t.owner === playerId && !battleAt(n, x)
      })
      // bail out of a hopeless defense, saving the army
      if (holdChance < 0.25 && b.roundNo >= 2 && routes.length > 0) {
        const best = routes.sort((a, x) => armyValue(n.territories[x].army) - armyValue(n.territories[a].army))[0]
        n = withdrawDefense(n, b.id, best)
        continue
      }
      if (diff.reinforce && Math.random() < 0.9) {
        const src = routes
          .filter((x) => armyCount(n.territories[x].army) >= 4)
          .sort((a, x) => armyValue(n.territories[x].army) - armyValue(n.territories[a].army))[0]
        if (src) {
          const send = { ...n.territories[src].army }
          for (const k of [...UNIT_KEYS].sort((a, x) => UNITS[x].hp - UNITS[a].hp)) {
            if (send[k] > 1) {
              send[k] = Math.ceil(send[k] / 2)
              break
            }
          }
          n = queueMoveFor(n, src, b.to, send, playerId)
        }
      }
    }
  }
  return n
}

// ------------------------------------------------------------
// Marching: push reserves from the back lines to the front
// ------------------------------------------------------------
function aiMove(s, playerId, diff) {
  let n = s
  const dist = frontierDist(n, playerId)
  let moves = 0
  const used = new Set()

  while (moves < diff.maxMoves) {
    let best = null
    for (const t of Object.values(n.territories)) {
      if (t.owner !== playerId || used.has(t.name) || battleAt(n, t.name)) continue
      const d = dist[t.name] ?? 99
      if (d < 2) continue
      if (armyCount(t.army) < 4) continue
      for (const nb of ADJACENCY[t.name] || []) {
        const x = n.territories[nb]
        if (!x || x.owner !== playerId || used.has(nb)) continue
        const nd = dist[nb] ?? 99
        if (nd >= d) continue
        const send = { ...t.army }
        let kept = false
        for (const k of [...UNIT_KEYS].sort((a, b2) => UNITS[b2].hp - UNITS[a].hp)) {
          if (send[k] > 0 && !kept) {
            send[k] -= 1
            kept = true
          }
        }
        const moved = Object.values(send).reduce((a, b2) => a + b2, 0)
        if (moved < 3) continue
        const score = moved * (d - nd)
        if (!best || score > best.score) best = { from: t.name, to: nb, army: send, score }
      }
    }
    if (!best) break
    const before = n
    n = queueMoveFor(n, best.from, best.to, best.army, playerId)
    if (n === before) break
    used.add(best.from)
    used.add(best.to)
    moves++
  }
  return n
}

// ------------------------------------------------------------
// Offense: strike the most promising target — but respect the
// economy: nobody bites its best customer, and nobody goes to war
// for fun: a nation strikes when it LACKS something the target has.
// ------------------------------------------------------------

/**
 * Trade ties of a player's home nation.
 * @param {object} s game state
 * @param {number} playerId
 * @returns {{exp: Array, imp: Array}|null}
 */
function homeTradeOf(s, playerId) {
  const home = s.players[playerId]?.home
  return home ? s.territories[home]?.data?.trade || null : null
}

/**
 * Highest share (%) this nation trades with `country` (exports or imports).
 * @param {{exp: Array, imp: Array}|null} trade
 * @param {string} country partner name
 * @returns {number} percentage0-100
 */
function partnerShare(trade, country) {
  if (!trade) return 0
  const e = trade.exp.find((p) => p.name === country)?.share || 0
  const i = trade.imp.find((p) => p.name === country)?.share || 0
  return Math.max(e, i)
}

/**
 * Wars of necessity: does the target own a strategic resource the
 * attacker can barely produce (oil/gas/steel/minerals)?
 * @param {object} s game state
 * @param {number} playerId potential attacker
 * @param {object} target territory record
 * @returns {boolean}
 */
function resourcePrize(s, playerId, target) {
  const inc = s.income[playerId]?.resources || {}
  const MAJOR = { oil: 500, gas: 40, steel: 20, minerals: 400 }
  for (const [res, threshold] of Object.entries(MAJOR)) {
    if ((inc[res] || 0) < 12 && (target.data[res] || 0) >= threshold) return true
  }
  return false
}

function aiAttack(s, playerId, diff) {
  let n = s
  let attacks = 0
  // mobilisation period: nations do not start wars in the first days
  if (s.clock.day < (diff.noAttackBefore ?? 10)) return n

  // balance of power: everybody is more interested in the leader
  const counts = {}
  for (const t of Object.values(n.territories)) {
    if (t.owner !== null) counts[t.owner] = (counts[t.owner] || 0) + 1
  }
  const leaderId = Number(
    Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0]
  )
  const humanId = n.players.find((p) => !p.isAI)?.id
  const weightFor = (owner) => {
    if (owner === leaderId && owner !== playerId) return owner === humanId ? 2.0 : 1.6
    return 1.0
  }
  // the home nation's commercial ties (customers & suppliers)
  const trade = homeTradeOf(n, playerId)

  while (attacks < diff.maxAttacks) {
    const candidates = []
    for (const from of Object.values(n.territories)) {
      if (from.owner !== playerId || battleAt(n, from.name)) continue
      const ownVal = armyValue(from.army)
      if (ownVal < 10) continue
      // self-preservation: never strip a border — compare against the
      // strongest single enemy next door (a sum would paralyse big
      // powers that naturally have many neighbors)
      const localThreat = Math.max(
        0,
        ...(ADJACENCY[from.name] || [])
          .map((x) => n.territories[x])
          .filter((x) => x && x.owner !== playerId)
          .map((x) => armyValue(x.army))
      )
      if (localThreat > ownVal * 0.8) continue
      for (const nb of ADJACENCY[from.name] || []) {
        const to = n.territories[nb]
        if (!to || to.owner === playerId || battleAt(n, nb)) continue
        // never invade a nuclear power's heartland — it ends in a response
        if (n.players[to.owner] && isNuclear(n.players[to.owner].home) && n.players[to.owner].home === nb) continue
        const ratio = ownVal / Math.max(1, armyValue(to.army) * (1 + defenseBonus(to)))
        if (ratio < AI.powerRatioMin) continue

        // alliances: nations with an encoded relation (defence treaty or
        // political bloc) NEVER fight each other
        const home = n.players[playerId].home
        if (relationBetween(home, nb)) continue
        // B4: live non-aggression pacts are hard for the AI too
        if (areAllied(n, playerId, to.owner)) continue
        // commercial interests: never bite your best customer/supplier
        const share = partnerShare(trade, nb)
        if (share >= 12) continue
        let score = ratio * weightFor(to.owner)
        if (share >= 6) score *= 0.45 // significant tie — real reluctance
        // wars of necessity: the target owns something we cannot produce
        if (resourcePrize(n, playerId, to)) score *= 1.35

        candidates.push({ from: from.name, to: nb, score })
      }
    }
    if (!candidates.length) break
    candidates.sort((a, b) => b.score - a.score)

    // strategic strike: soften the best candidate with a missile
    // before committing ground forces (finite stock — don't spam)
    if (attacks === 0 && s.clock.day >= (diff.noAttackBefore ?? 10)) {
      const c0 = candidates[0]
      const opts = strikeOptions(n, playerId, c0.to)
      if (opts.length && Math.random() < 0.6) {
        // prefer the cheapest tier that reaches
        const pick = MISSILE_TIERS_LIST.map((t) => opts.find((o) => o.tier === t)).find(Boolean)
        if (pick) n = queueMissileFor(n, pick.from, c0.to, pick.tier, playerId)
      }
    }

    let fired = false
    for (const c of candidates.slice(0, 6)) {
      const fromT = n.territories[c.from]
      const send = { ...fromT.army }
      if (armyCount(send) > 6) {
        for (const k of [...UNIT_KEYS].sort((a, b) => UNITS[b].hp - UNITS[a].hp)) {
          if (send[k] > 1) {
            send[k] -= 1
            break
          }
        }
      }
      if (armyCount(send) === 0) continue
      const win = estimateWin(send, n.territories[c.to].army, defenseBonus(n.territories[c.to]), 60)
      if (win >= diff.attackWinMin) {
        const before = n
        n = startAttackFor(n, c.from, c.to, send, playerId)
        if (n !== before) {
          attacks++
          fired = true
          break
        }
      }
    }
    if (!fired) break
  }
  return n
}

// ------------------------------------------------------------
// Driver used by the app loop
// ------------------------------------------------------------
/**
 * Run one full strategic cycle for an AI nation:
 * recruit to the fronts → manage live battles → march reserves →
 * strike the most promising target (never allies, never best
 * customers, never a nuclear heartland).
 * @param {object} s game state
 * @param {number} playerId the AI nation
 * @returns {object} new game state
 */
export function aiCycle(s, playerId) {
  const p = s.players[playerId]
  if (!p || !p.isAI || p.eliminated || s.winner !== null) return s
  const diff = DIFF[p.difficulty] || DIFF.normal

  // weak micro-states run a lighter, less frequent cycle (performance
  // with175 nations + they realistically stay quiet)
  let ownPower = 0
  for (const t of Object.values(s.territories)) if (t.owner === playerId) ownPower += armyValue(t.army)
  const weak = ownPower < 15

  let n = setAiSchedule(s, playerId, s.clock.day + diff.cycleDays * (weak ? 2.5 : 1))
  n = aiDiplomacy(n, playerId) // B4: one proposal per nation per month
  n = aiRecruit(n, playerId, diff)
  n = aiManageBattles(n, playerId, diff)
  if (!weak) n = aiMove(n, playerId, diff)
  n = aiAttack(n, playerId, diff)
  return n
}

// ------------------------------------------------------------
// B4 diplomacy — monthly: propose to the strongest-affinity
// partner with an open path, by the SAME rules humans obey
// (path + minimum offer + capacity — `proposeAllianceFor` runs
// the full gauntlet either way).
// ------------------------------------------------------------
function aiDiplomacy(s, playerId) {
  const d = s.diplomacy
  if (!d || s.clock.day < 30) return s // let the world settle first
  const months = d.aiMonth || (d.aiMonth = {})
  const month = Math.floor(s.clock.day / 30)
  if ((months[playerId] ?? -1) === month) return s
  months[playerId] = month
  const me = s.players[playerId]
  if (!me || me.eliminated) return s
  if (d.proposals.some((p) => p.status === 'pending' && p.from === playerId)) return s // one outbound at a time
  const live = (id) =>
    alliancesOf(s, id).filter((al) => al.status === 'active' && s.clock.day < al.untilDay).length
  if (live(playerId) >= MAX_ACTIVE) return s

  const aData = s.territories[me.home]?.data
  let best = null
  for (const other of s.players) {
    if (other.id === playerId || other.eliminated) continue
    if (areAllied(s, playerId, other.id)) continue
    if (live(other.id) >= MAX_ACTIVE) continue
    if (d.proposals.some((p) => p.status === 'pending' && ((p.from === playerId && p.to === other.id) || (p.from === other.id && p.to === playerId)))) continue
    const path = alliancePathFor(s, playerId, other.id)
    if (!path.ok) continue
    const bData = s.territories[other.home]?.data
    const { direct, shared } = tradeBetween(aData, bData)
    // affinity: kindred sect first, then real trade ties; humans get a
    // nudge so players actually receive proposals (ties break by id → stable)
    const score = (path.path === 'sect' ? 120 : 0) + direct.length * 35 + shared.length * 10 + (other.isAI ? 0 : 8)
    if (!best || score > best.score || (score === best.score && other.id < best.other.id)) {
      best = { other, path, score }
    }
  }
  if (!best) return s

  const perTurn = best.path.path === 'sect'
    ? 0 // kindred pacts can be free
    : Math.max(1, Math.min(15, Math.floor((me.res.credits || 0) / 60)))
  const terms = { res: 'credits', perTurn, days: 180 }
  return proposeAllianceFor(s, best.other.id, terms, playerId)
}
