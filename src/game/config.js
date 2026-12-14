// ============================================================
// HEGEMON — Central game configuration
// ============================================================

// Turn phases
export const PHASES = [
  { key: 'recruit', name: 'Recruitment', icon: '🎖️', desc: 'Deploy new units and improve territories with the production you control.' },
  { key: 'move', name: 'Movement', icon: '🚚', desc: 'Move units between connected friendly territories (each territory can ship troops out once per turn).' },
  { key: 'attack', name: 'Attack', icon: '⚔️', desc: 'Attack neighboring enemy territories. Every battle is resolved in rounds until one side is wiped out.' },
]

// Victory: control this share of all world territories
export const VICTORY_SHARE = 0.5

// After ten years of world war the leading power wins (keeps games
// finishing even when frontlines stall into stalemates).
export const MAX_DAYS = 3600

// Army upkeep: credits per unit per month (wages, fuel, repairs) —
// anti-snowball: empires must pay for the armies they field.
export const UPKEEP_PER_UNIT = 1

// Regional bonuses: extra mobilization credits each turn if you control 100% of the region
export const REGION_BONUS = {
  'North America': 30,
  'South America': 22,
  'Europe': 30,
  'Africa': 28,
  'Middle East': 18,
  'Central Asia': 13,
  'South Asia': 14,
  'Southeast Asia': 16,
  'East Asia': 12,
  'Oceania': 12,
}

// Market: price per point (in credits)
export const MARKET_PRICES = {
  oil: { buy: 3, sell: 2 },
  gas: { buy: 2, sell: 1 },
  cereal: { buy: 2, sell: 1 },
  livestock: { buy: 3, sell: 2 },
  fisheries: { buy: 2, sell: 1 },
  water: { buy: 1, sell: 1 },
  steel: { buy: 3, sell: 2 },
  minerals: { buy: 3, sell: 2 },
  labor: { buy: 4, sell: 2 },
  credits: null, // credits are the currency
}

// Territory upgrades (once per territory)
export const UPGRADES = {
  fort: {
    key: 'fort',
    name: 'Fortification',
    icon: 'fort',
    cost: { steel: 60, credits: 120 },
    desc: '+25% defense while the territory is yours.',
  },
  dev: {
    key: 'dev',
    name: 'Infrastructure',
    icon: 'factory',
    cost: { credits: 150, steel: 40, oil: 30 },
    desc: '+15% resource output of that country.',
  },
  power: {
    key: 'power',
    name: 'Power plant',
    icon: 'bolt',
    cost: { steel: 70, credits: 120 },
    desc: '+8% output of every resource in this country.',
  },
  refinery: {
    key: 'refinery',
    name: 'Oil refinery',
    icon: 'oil',
    cost: { steel: 50, credits: 100, oil: 20 },
    desc: '+25% oil and gas output of this country.',
  },
  hydro: {
    key: 'hydro',
    name: 'Hydroelectric dam',
    icon: 'water',
    cost: { steel: 60, credits: 140 },
    desc: '+6% output of every resource in this country.',
  },
}

// AI tuning
export const AI = {
  cycleDays: 5,          // game-days between AI strategic cycles
  attackWinMin: 0.68,    // minimum win probability to attack
  powerRatioMin: 1.45,
  maxAttacks: 6,         // per cycle
  maxMoves: 4,           // per cycle
}

// ------------------------------------------------------------
// TIME: everything costs time. One game-day passes per second
// at 1x speed; the player can pause at any moment (BG3-style)
// to issue orders without the world moving.
// ------------------------------------------------------------
export const SPEEDS = [
  { key: 0, label: 'Pause', icon: 'pause', daysPerSec: 0 },
  { key: 1, label: '1×', icon: 'play', daysPerSec: 1 },
  { key: 2, label: '2×', icon: 'ff', daysPerSec: 2 },
  { key: 3, label: '4×', icon: 'ff', daysPerSec: 4 },
]

export const START_DATE = { year: 2027, month: 0 } // 1 Jan 2027
export const DAYS_PER_MONTH = 30
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// time costs (game-days) — calibrated to real-world training pipelines
// (basic infantry ~8–12 weeks; crew training ~3–4 months; pilot
// qualification 1–2 years — compressed ≈ 3× for playability)
export const TRAINING_DAYS = { inf: 30, art: 45, tank: 45, air: 150, naval: 90 }
export const UPGRADE_DAYS = { fort: 60, dev: 150, power: 120, refinery: 150, hydro: 180 }
export const BATTLE_ROUND_DAYS = 4 // one combat cycle ≈ 4 days of intense fighting
export const TRAINING_SLOTS = 60 // concurrent training seats per power (real training capacity)

export const AUTO_PAUSE_DEFAULT = { myBattle: true, underAttack: true, queueDone: false, report: true, autoPass: true }
