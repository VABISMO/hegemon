// ============================================================
// Real-world alliances & solidarities (curated from official
// treaty lists — NATO, CSTO, EU, ANZUS, Arab League, AU…).
//
// Tier 'treaty'    → mutual defence: an AI nation NEVER attacks.
// Tier 'solidarity'→ political/cultural bloc (Arab League, AU, SCO):
//                    attacking is possible but heavily penalised.
//
// Used by the AI (attack scoring) and shown in dossiers/dialogs.
// ============================================================

/** @typedef {'treaty'|'solidarity'} AllianceTier */

export const BLOCS = [
  {
    name: 'NATO',
    tier: 'treaty',
    members: [
      'United States of America', 'Canada', 'United Kingdom', 'France', 'Germany', 'Italy',
      'Spain', 'Portugal', 'Belgium', 'Netherlands', 'Denmark', 'Norway', 'Iceland',
      'Turkey', 'Greece', 'Poland', 'Czechia', 'Hungary', 'Bulgaria', 'Romania',
      'Slovakia', 'Slovenia', 'Croatia', 'Albania', 'Montenegro', 'Estonia', 'Latvia',
      'Lithuania', 'Luxembourg', 'Macedonia',
    ],
  },
  {
    name: 'European Union',
    tier: 'treaty',
    members: [
      'Austria', 'Belgium', 'Bulgaria', 'Croatia', 'Cyprus', 'Czechia', 'Denmark', 'Estonia',
      'Finland', 'France', 'Germany', 'Greece', 'Hungary', 'Ireland', 'Italy', 'Latvia',
      'Lithuania', 'Luxembourg', 'Netherlands', 'Poland', 'Portugal', 'Romania', 'Slovakia',
      'Slovenia', 'Spain', 'Sweden',
    ],
  },
  {
    name: 'CSTO',
    tier: 'treaty',
    members: ['Russia', 'Belarus', 'Armenia', 'Kazakhstan', 'Kyrgyzstan', 'Tajikistan'],
  },
  {
    name: 'ANZUS / AUKUS',
    tier: 'treaty',
    members: ['United States of America', 'Australia', 'New Zealand', 'United Kingdom'],
  },
  {
    name: 'US mutual-defence pacts',
    tier: 'treaty',
    members: ['Japan', 'South Korea', 'Philippines', 'Israel', 'Thailand'],
  },
  {
    name: 'ECOWAS',
    tier: 'treaty',
    members: [
      'Benin', 'Burkina Faso', "Côte d'Ivoire", 'Gambia', 'Ghana', 'Guinea',
      'Guinea-Bissau', 'Liberia', 'Mali', 'Niger', 'Nigeria', 'Senegal',
      'Sierra Leone', 'Togo',
    ],
  },
  {
    name: 'Five Eyes',
    tier: 'solidarity',
    members: ['United States of America', 'United Kingdom', 'Canada', 'Australia', 'New Zealand'],
  },
  {
    name: 'Shanghai Cooperation Org.',
    tier: 'solidarity',
    members: [
      'China', 'Russia', 'India', 'Pakistan', 'Iran', 'Kazakhstan', 'Kyrgyzstan',
      'Tajikistan', 'Uzbekistan', 'Mongolia',
    ],
  },
  {
    name: 'Arab League',
    tier: 'solidarity',
    members: [
      'Algeria', 'Djibouti', 'Egypt', 'Iraq', 'Jordan', 'Kuwait', 'Lebanon', 'Libya',
      'Mauritania', 'Morocco', 'Oman', 'Palestine', 'Qatar', 'Saudi Arabia', 'Somalia',
      'Sudan', 'Syria', 'Tunisia', 'United Arab Emirates', 'Yemen', 'W. Sahara',
    ],
  },
  {
    name: 'African Union',
    tier: 'solidarity',
    members: [
      'Algeria', 'Angola', 'Benin', 'Botswana', 'Burkina Faso', 'Burundi', 'Cameroon',
      'Cape Verde', 'Central African Rep.', 'Chad', 'Comoros', 'Congo', 'Dem. Rep. Congo',
      'Djibouti', 'Egypt', 'Eq. Guinea', 'Eritrea', 'Eswatini', 'Ethiopia', 'Gabon',
      'Gambia', 'Ghana', 'Guinea', 'Guinea-Bissau', 'Ivory Coast', 'Kenya', 'Lesotho',
      'Liberia', 'Libya', 'Madagascar', 'Malawi', 'Mali', 'Mauritania', 'Mauritius',
      'Morocco', 'Mozambique', 'Namibia', 'Niger', 'Nigeria', 'Rwanda', 'Sahrawi Rep.',
      'Sao Tome', 'Senegal', 'Seychelles', 'Sierra Leone', 'Somalia', 'South Africa',
      'South Sudan', 'Sudan', 'Tanzania', 'Togo', 'Tunisia', 'Uganda', 'Zambia', 'Zimbabwe',
      'W. Sahara',
    ],
  },
]

/**
 * Bilateral alliances that are not blocs (defence treaties and
 * close strategic partnerships between two nations).
 * @type {Array<[string, string, AllianceTier]>}
 */
export const PAIRS = [
  ['Algeria', 'W. Sahara', 'treaty'], // Algeria hosts & backs the SADR
  ['Algeria', 'Niger', 'treaty'], // bilateral defence & security cooperation
  ['Turkey', 'Azerbaijan', 'treaty'], // "one nation, two states" + mutual defence
  ['Saudi Arabia', 'Pakistan', 'solidarity'], // defence agreement & troop hosting
  ['Argentina', 'Brazil', 'solidarity'], // Mercosur core partnership
  ['China', 'North Korea', 'treaty'], // 1961 mutual defence treaty
  ['Russia', 'North Korea', 'treaty'], // 2024 comprehensive pact
  ['India', 'Russia', 'solidarity'], // major defence buyer/partner
  ['Iran', 'Syria', 'solidarity'],
  ['Venezuela', 'Cuba', 'solidarity'],
  ['Serbia', 'Russia', 'solidarity'],
  ['Pakistan', 'Turkey', 'solidarity'],
  ['Qatar', 'Turkey', 'solidarity'],
]

// ------------------------------------------------------------
// Lookup index (built once)
// ------------------------------------------------------------
/** @type {Map<string, {treaty: Set<string>, solidarity: Set<string>, blocs: Array<{name:string, tier:AllianceTier}>}>} */
const INDEX = new Map()

function entry(name) {
  if (!INDEX.has(name)) INDEX.set(name, { treaty: new Set(), solidarity: new Set(), blocs: [] })
  return INDEX.get(name)
}

for (const bloc of BLOCS) {
  for (const m of bloc.members) {
    const e = entry(m)
    e.blocs.push({ name: bloc.name, tier: bloc.tier })
    for (const other of bloc.members) {
      if (other !== m) e[bloc.tier].add(other)
    }
  }
}
for (const [a, b, tier] of PAIRS) {
  entry(a)[tier].add(b)
  entry(b)[tier].add(a)
  entry(a).blocs.push({ name: `${b} partnership`, tier })
  entry(b).blocs.push({ name: `${a} partnership`, tier })
}

/**
 * Relation between two nations (null when there is none).
 * @param {string} a country name
 * @param {string} b country name
 * @returns {AllianceTier|null}
 */
export function relationBetween(a, b) {
  if (!a || !b || a === b) return null
  const e = INDEX.get(a)
  if (!e) return null
  if (e.treaty.has(b)) return 'treaty'
  if (e.solidarity.has(b)) return 'solidarity'
  return null
}

/**
 * All blocs/partnerships a nation belongs to (for dossiers).
 * @param {string} name country name
 * @returns {Array<{name: string, tier: AllianceTier}>}
 */
export function blocsOf(name) {
  return INDEX.get(name)?.blocs || []
}
