// Entry point bundled by server/games.js (esbuild) so the pure game
// engine can run under Node: src/game/geo.js imports world-atlas JSON,
// which Node's ESM loader rejects without import attributes.
// The bundle lands in .data/engine.bundle.mjs (gitignored).
export * from '../src/game/engine.js'
export { aiCycle } from '../src/game/ai.js'
export { SPEEDS } from '../src/game/config.js'
export { ACTION_TYPES, applyAction } from '../src/game/actions.js'
export { PLAYABLE_NAMES, neighborsOf, ADJACENCY } from '../src/game/geo.js'
export * from '../src/game/sides.js'
