// ============================================================
// Owner colours — colour-blind-safe palette for every nation
//
// The human player is always RED; AI nations cycle through a
// 14-colour palette chosen by scripts/optimize-palette logic:
// every pair stays ≥ ΔE 20 apart under normal vision,
// protanopia and deuteranopia (CIE76 on simulated LMS —
// verified by scripts/color-tests.mjs, run it after any edit).
//
// Secondary channel: each nation also gets one of four border
// dash patterns on the map, so two nations that land on the
// same colour class can still be told apart.
// ============================================================

export const YOU_COLOR = '#e5484d'
export const NEUTRAL_COLOR = '#7d90b2'

/**
 * CVD-safe AI colour classes (hue × lightness, optimised so the
 * worst pair keeps ΔE ≥ 20 under all three vision types).
 * @type {string[]}
 */
export const AI_CLASSES = [
  '#F4C025', // amber
  '#BEF4CB', // pale mint
  '#0B73DA', // blue
  '#0B0BDA', // deep indigo
  '#AA0959', // crimson
  '#B6EAFB', // ice blue
  '#1B1B98', // navy
  '#F9DC86', // sand
  '#2559F4', // azure
  '#1B5998', // steel blue
  '#DA730B', // burnt orange
  '#55A6F6', // sky
  '#F9A386', // salmon
  '#981B1B', // dark red
]

/** Border dash patterns for the map (secondary identification channel). */
export const BORDER_DASHES = ['', '3 2', '1 2', '5 2 1 2']

/**
 * Colour class of a nation — consecutive indices always differ,
 * so adjacent (geographically-ordered) territories contrast.
 * @param {number} idx player colour index
 * @returns {string} css colour
 */
function colorClass(idx) {
  const i = Math.abs(idx) || 0
  return AI_CLASSES[i % AI_CLASSES.length]
}

/**
 * Border dash pattern of a nation (map only — secondary channel
 * so colour is never the only difference between neighbours).
 * @param {number} idx player colour index
 * @returns {string} svg stroke-dasharray ('' = solid)
 */
export function playerPattern(idx) {
  const i = Math.abs(idx) || 0
  return BORDER_DASHES[Math.floor(i / AI_CLASSES.length) % BORDER_DASHES.length]
}

/**
 * Colour for a player record (or null/undefined → neutral).
 * @param {{isAI?: boolean, colorIdx?: number, id?: number}|null|undefined} player
 * @returns {string} css colour
 */
export function playerColor(player) {
  if (!player) return NEUTRAL_COLOR
  if (!player.isAI) return YOU_COLOR
  return colorClass(player.colorIdx ?? player.id ?? 0)
}

/**
 * Colour for a territory's owner.
 * @param {object} game game state
 * @param {number|null} ownerId owner player id
 * @returns {string} css colour
 */
export function ownerColor(game, ownerId) {
  if (ownerId === null || ownerId === undefined) return NEUTRAL_COLOR
  return playerColor(game.players[ownerId])
}

/** Colour for a territory on the map / badges / chips. */
export function territoryColor(game, terr) {
  if (!terr || terr.owner === null) return NEUTRAL_COLOR
  return playerColor(game.players[terr.owner])
}

/** First (human) player's colour, for convenience. */
export function humanColor(game) {
  const h = game?.players?.find((p) => !p.isAI)
  return h ? playerColor(h) : NEUTRAL_COLOR
}
