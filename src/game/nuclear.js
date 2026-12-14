// ============================================================
// Nuclear-armed states (official status):
//   NPT nuclear-weapon states: USA, Russia, China, France, UK
//   Outside the NPT: India, Pakistan (tested), Israel (undeclared),
//   North Korea (withdrew, tested)
//
// Gameplay: invading a nuclear power's HEARTLAND triggers a nuclear
// response that annihilates the assault (deterrence), and the AI
// never plans such a war.
// ============================================================

const NUCLEAR_STATES = new Set([
  'United States of America',
  'Russia',
  'China',
  'France',
  'United Kingdom',
  'India',
  'Pakistan',
  'Israel',
  'North Korea',
])

/**
 * Is this nation nuclear-armed?
 * @param {string} name country name
 * @returns {boolean}
 */
export function isNuclear(name) {
  return NUCLEAR_STATES.has(name)
}

/** All nuclear-armed nations (for dossiers/displays). */
export const NUCLEAR_LIST = [...NUCLEAR_STATES]
