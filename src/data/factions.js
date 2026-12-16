// ============================================================
// Factions / sects (B2) — real organizations, real footprints.
//
// Every entry is a real network with documented presence in the
// territories listed (grand lodges, monastic/political movements,
// faith networks, party families). `territories` = countries
// where the organisation actually operates — the game uses that
// footprint for bonuses and (later) alliance paths.
//
// Curated snapshot (like military.js / arms.js): presence is
// broad-strokes real, not a registry of every local chapter.
//
// Bonus by TYPE (src/game/sects.js holds the numbers):
//   religious → +15 % output in matching territories
//   esoteric  → −10 % upgrade costs in matching territories
//   political → −10 % recruitment costs in matching territories
//
// Colours are decorative only — every UI surface pairs the dot
// with the faction's NAME (text carries the information, so the
// colour-blind contract of colour-tests stays intact).
// ============================================================

/** Faction types (taxonomy agreed in BACKLOG B2). */
export const FACTION_TYPES = {
  esoteric: { name: 'Esoteric orders', icon: 'eye' },
  religious: { name: 'Faith networks', icon: 'globe' },
  political: { name: 'Political movements', icon: 'users' },
}

/**
 * @typedef {object} Faction
 * @property {string} key stable id (used in state.players[].sect)
 * @property {string} name display name
 * @property {'esoteric'|'religious'|'political'} type
 * @property {string} color decorative dot colour
 * @property {string} blurb one real-world line (shown in pickers/dossiers)
 * @property {string[]} territories countries where it operates (playable names)
 */

/** @type {Faction[]} */
export const FACTIONS = [
  // ---------------- esoteric ----------------
  {
    key: 'freemasonry',
    name: 'Freemasonry',
    type: 'esoteric',
    color: '#7dd3fc',
    blurb: 'Grand lodges across the Atlantic world — charity, ritual and quiet influence since1717.',
    territories: [
      'United States of America', 'Canada', 'United Kingdom', 'France', 'Germany', 'Italy',
      'Spain', 'Portugal', 'Belgium', 'Netherlands', 'Switzerland', 'Austria', 'Sweden',
      'Norway', 'Denmark', 'Finland', 'Greece', 'Poland', 'Czechia', 'Hungary', 'Ireland',
      'Iceland', 'Brazil', 'Argentina', 'Chile', 'Colombia', 'Mexico', 'Peru', 'Uruguay',
      'Australia', 'New Zealand', 'South Africa', 'India', 'Japan', 'Israel', 'Turkey',
    ],
  },
  {
    key: 'theosophy',
    name: 'Theosophical Society',
    type: 'esoteric',
    color: '#c4b5fd',
    blurb: 'Esoteric scholarship founded1875 — world headquarters at Adyar, Chennai; lodges on five continents.',
    territories: [
      'India', 'United States of America', 'United Kingdom', 'Netherlands', 'Germany',
      'France', 'Australia', 'New Zealand', 'Sweden', 'Mexico', 'Brazil', 'Chile',
    ],
  },
  {
    key: 'rosicrucian',
    name: 'Rosicrucian orders (AMORC)',
    type: 'esoteric',
    color: '#f0abfc',
    blurb: 'Rosicrucian study orders — the AMORC world headquarters sits in San José.',
    territories: [
      'United States of America', 'Canada', 'United Kingdom', 'France', 'Spain', 'Portugal',
      'Germany', 'Switzerland', 'Netherlands', 'Belgium', 'Brazil', 'Mexico', 'Argentina',
      'Australia', 'South Africa', 'Japan',
    ],
  },

  // ---------------- religious ----------------
  {
    key: 'catholic-orders',
    name: 'Catholic orders (Jesuits, Opus Dei…)',
    type: 'religious',
    color: '#fbbf24',
    blurb: 'The largest religious order network on Earth — schools, parishes and social teaching.',
    territories: [
      'Italy', 'Spain', 'Portugal', 'France', 'Germany', 'Poland', 'Ireland', 'Austria',
      'Belgium', 'Netherlands', 'Hungary', 'Czechia', 'Croatia', 'Slovenia', 'Slovakia',
      'United Kingdom', 'United States of America', 'Canada', 'Mexico', 'Guatemala',
      'El Salvador', 'Honduras', 'Nicaragua', 'Costa Rica', 'Panama', 'Colombia',
      'Venezuela', 'Ecuador', 'Peru', 'Bolivia', 'Chile', 'Argentina', 'Paraguay',
      'Uruguay', 'Brazil', 'Philippines', 'Cuba', 'Haiti', 'Dominican Rep.', 'Australia',
      'New Zealand', 'Japan', 'South Korea', 'India', 'Congo', 'Dem. Rep. Congo',
      'Nigeria', 'Kenya', 'Uganda', 'South Africa',
    ],
  },
  {
    key: 'orthodox-brotherhoods',
    name: 'Orthodox brotherhoods',
    type: 'religious',
    color: '#60a5fa',
    blurb: 'Monasteries and lay brotherhoods of the Orthodox world — Athos to the Balkans.',
    territories: [
      'Russia', 'Greece', 'Bulgaria', 'Serbia', 'Romania', 'Ukraine', 'Georgia',
      'Macedonia', 'Cyprus', 'Belarus', 'Montenegro', 'Moldova',
    ],
  },
  {
    key: 'sufi-tariqas',
    name: 'Sufi orders (tariqas)',
    type: 'religious',
    color: '#f472b6',
    blurb: 'Sufi brotherhoods from Senegal to Indonesia — shrines, lodges and pilgrim routes.',
    territories: [
      'Turkey', 'Pakistan', 'Egypt', 'Morocco', 'Algeria', 'Tunisia', 'Libya', 'Syria',
      'Jordan', 'Iraq', 'Indonesia', 'Malaysia', 'Bangladesh', 'India', 'Kazakhstan',
      'Uzbekistan', 'Kyrgyzstan', 'Tajikistan', 'Turkmenistan', 'Senegal', 'Mali',
      'Nigeria', 'Niger', 'Mauritania', 'Guinea', 'Ethiopia', 'Somalia', 'Afghanistan',
    ],
  },
  {
    key: 'islamist-networks',
    name: 'Muslim Brotherhood-style networks',
    type: 'religious',
    color: '#34d399',
    blurb: 'Islamist brotherhoods and party offshoots — from Cairo1928 across the Sunni world.',
    territories: [
      'Egypt', 'Jordan', 'Syria', 'Lebanon', 'Turkey', 'Tunisia', 'Algeria', 'Libya',
      'Sudan', 'Iraq', 'Qatar', 'Kuwait', 'Yemen', 'Pakistan', 'Bangladesh', 'Morocco',
      'Mauritania', 'Indonesia', 'Malaysia', 'Afghanistan', 'Somalia',
    ],
  },
  {
    key: 'rabbinic-networks',
    name: 'Rabbinic networks',
    type: 'religious',
    color: '#a5b4fc',
    blurb: 'Yeshivas and community federations linking Israel with the diaspora.',
    territories: [
      'Israel', 'United States of America', 'Canada', 'United Kingdom', 'France', 'Germany',
      'Argentina', 'Australia', 'Belgium', 'Netherlands', 'Brazil', 'Mexico', 'South Africa',
      'Russia',
    ],
  },
  {
    key: 'evangelical-reformed',
    name: 'Evangelical & Reformed churches',
    type: 'religious',
    color: '#fb923c',
    blurb: 'Protestant networks — state churches in the north, fast-growing congregations worldwide.',
    territories: [
      'United States of America', 'United Kingdom', 'Germany', 'Sweden', 'Norway', 'Denmark',
      'Finland', 'Netherlands', 'Switzerland', 'Canada', 'Australia', 'New Zealand',
      'South Korea', 'Nigeria', 'Ghana', 'Kenya', 'Ethiopia', 'Uganda', 'Brazil', 'Chile',
      'Guatemala', 'Honduras',
    ],
  },
  {
    key: 'buddhist-sanghas',
    name: 'Buddhist sanghas',
    type: 'religious',
    color: '#facc15',
    blurb: 'Monastic sanghas of Theravada and Mahayana Asia — ordination lineages and temples.',
    territories: [
      'Thailand', 'Myanmar', 'Cambodia', 'Laos', 'Sri Lanka', 'Vietnam', 'Japan',
      'Taiwan', 'South Korea', 'Mongolia', 'Bhutan', 'Nepal', 'China',
    ],
  },
  {
    key: 'hindu-organizations',
    name: 'Hindu organizations',
    type: 'religious',
    color: '#fda4af',
    blurb: 'Sanghs and temple networks from the Ganges to the diaspora.',
    territories: ['India', 'Nepal', 'Fiji', 'Bangladesh', 'Sri Lanka'],
  },
  {
    key: 'sikh-institutions',
    name: 'Sikh institutions (gurdwaras)',
    type: 'religious',
    color: '#fdba74',
    blurb: 'Gurdwaras and the Akal Takht — a close-knit global sangat.',
    territories: ['India', 'United Kingdom', 'Canada', 'United States of America', 'Australia'],
  },

  // ---------------- political ----------------
  {
    key: 'communist-parties',
    name: 'Communist & workers’ parties',
    type: 'political',
    color: '#f87171',
    blurb: 'Ruling and historical Marxist-Leninist parties — from Beijing to Havana.',
    territories: [
      'China', 'Vietnam', 'Cuba', 'Laos', 'North Korea', 'Venezuela', 'Bolivia', 'Nepal',
      'South Africa', 'Chile', 'Uruguay', 'Iraq', 'Iran', 'Eritrea', 'Moldova',
    ],
  },
  {
    key: 'baathist-nationalism',
    name: 'Ba’athist & Arab nationalist movements',
    type: 'political',
    color: '#86efac',
    blurb: 'Pan-Arab socialist movements — one-party rule in Damascus, deep roots across the region.',
    territories: ['Syria', 'Iraq', 'Egypt', 'Algeria', 'Libya', 'Sudan', 'Yemen', 'Jordan'],
  },
]

/** Map key → faction for O(1) lookups. */
export const FACTION_BY_KEY = Object.fromEntries(FACTIONS.map((f) => [f.key, f]))

/** Every valid faction key (server-side validation). */
export const FACTION_KEYS = FACTIONS.map((f) => f.key)
