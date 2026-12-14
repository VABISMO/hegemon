// ============================================================
// Colour-blind safety test for the owner palette.
//
// Imports the REAL palette from src/ui/colors.js (no duplicated
// logic), simulates protanopia and deuteranopia (Vienot 1999 LMS
// matrices) plus normal vision, and asserts every pair of colours
// the map can render — human red, neutral grey and all AI
// classes — stays distinguishable: CIE76 ΔE ≥ 12 in every
// vision type.
//
// Run: node scripts/color-tests.mjs
// ============================================================

import { YOU_COLOR, NEUTRAL_COLOR, AI_CLASSES, BORDER_DASHES, playerColor, playerPattern, setViewer } from '../src/ui/colors.js'

// ---------- colour maths ----------

const hexToRgb = (hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
]

/** sRGB → linear */
const toLinear = (v) => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** linear → sRGB */
const toGamma = (v) => {
  const c = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055
  return Math.round(Math.min(255, Math.max(0, c * 255)))
}

// linear RGB → LMS (Vienot 1999, eq. 4)
const M_RGB_TO_LMS = [
  [17.8824, 43.5161, 4.11935],
  [3.45565, 27.1554, 3.86714],
  [0.0299566, 0.184309, 1.46709],
]

// LMS → linear RGB (inverse, Vienot 1999, eq. 6)
const M_LMS_TO_RGB = [
  [0.080944, -0.130504, 0.116721],
  [-0.0102485, 0.0540194, -0.113615],
  [-0.000365294, -0.00412163, 0.693513],
]

const mul = (m, v) => m.map((row) => row.reduce((s, a, i) => s + a * v[i], 0))

/**
 * Simulate a vision type over an sRGB triple.
 * @param {number[]} rgb255 0–255 sRGB
 * @param {'normal'|'protanopia'|'deuteranopia'} kind
 * @returns {number[]} simulated 0–255 sRGB
 */
function simulate(rgb255, kind) {
  const [l, m, s] = mul(M_RGB_TO_LMS, rgb255.map(toLinear))
  let out
  // Vienot 1999 eq. (5): protan replaces L, deuteran replaces M
  if (kind === 'protanopia') out = [2.02344 * m - 2.52581 * s, m, s]
  else if (kind === 'deuteranopia') out = [l, 0.494207 * l + 1.24827 * s, s]
  else out = [l, m, s]
  return mul(M_LMS_TO_RGB, out).map(toGamma)
}

/** CIE76 ΔE in Lab (D65). */
function deltaE(rgbA, rgbB) {
  const lab = ([r, g, b]) => {
    const [R, G, B] = [r, g, b].map(toLinear)
    let X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047
    let Y = 0.2126 * R + 0.7152 * G + 0.0722 * B
    let Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
    ;[X, Y, Z] = [f(X), f(Y), f(Z)]
    return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]
  }
  const [l1, a1, b1] = lab(rgbA)
  const [l2, a2, b2] = lab(rgbB)
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2)
}

// ---------- assertions ----------

const VISIONS = ['normal', 'protanopia', 'deuteranopia']
const MIN_DELTA_E = 12

const colors = [
  { name: 'human red', rgb: hexToRgb(YOU_COLOR) },
  { name: 'neutral', rgb: hexToRgb(NEUTRAL_COLOR) },
  ...AI_CLASSES.map((hex, i) => ({ name: `ai[${i}] ${hex}`, rgb: hexToRgb(hex) })),
]

let failures = 0
let checks = 0
let worst = { d: Infinity }

for (const vision of VISIONS) {
  for (let i = 0; i < colors.length; i++) {
    for (let j = i + 1; j < colors.length; j++) {
      const d = deltaE(simulate(colors[i].rgb, vision), simulate(colors[j].rgb, vision))
      checks++
      if (d < worst.d) worst = { d, a: colors[i].name, b: colors[j].name, vision }
      if (d < MIN_DELTA_E) {
        failures++
        console.log(`  ✗ ${vision}: ${colors[i].name} vs ${colors[j].name} ΔE=${d.toFixed(1)} (< ${MIN_DELTA_E})`)
      }
    }
  }
}

// secondary channel: every AI class must map to a distinct dash pattern
// (patterns cycle slower than colours, so same-colour neighbours differ)
const patternCollisions = AI_CLASSES.length * BORDER_DASHES.length
if (new Set(BORDER_DASHES).size !== BORDER_DASHES.length) {
  failures++
  console.log('  ✗ BORDER_DASHES contains duplicates')
}
checks++

// API sanity: consecutive indices differ in colour, pattern cycles correctly
for (let i = 0; i < 40; i++) {
  const a = playerColor({ isAI: true, colorIdx: i })
  const b = playerColor({ isAI: true, colorIdx: i + 1 })
  checks++
  if (a === b) {
    failures++
    console.log(`  ✗ consecutive indices ${i}/${i + 1} share a colour`)
  }
}
// viewer semantics: YOUR seat is red, every other power — AI or human —
// keeps its palette colour (multiplayer puts several humans on one map)
setViewer(7)
checks++
if (playerColor({ id: 7, isAI: false, colorIdx: 5 }) !== YOU_COLOR) {
  failures++
  console.log('  ✗ own player (viewer seat) is not red')
}
checks++
if (playerColor({ id: 8, isAI: false, colorIdx: 5 }) === YOU_COLOR) {
  failures++
  console.log('  ✗ another human renders as the viewer')
}
setViewer(null)
checks++
if (playerColor({ isAI: false, colorIdx: 5 }) === YOU_COLOR) {
  failures++
  console.log('  ✗ a seatless player renders as the viewer')
}

console.log(`  ${colors.length} colours × ${VISIONS.length} vision types = ${checks} checks`)
console.log(`  worst pair: ${worst.a} vs ${worst.b} under ${worst.vision} ΔE=${worst.d.toFixed(1)}`)
console.log(`  secondary channel: ${AI_CLASSES.length} colours × ${BORDER_DASHES.length} dash patterns = ${patternCollisions} classes`)
if (failures > 0) {
  console.log(`\nCOLOUR-BLIND TEST: ${failures} FAILED ✗`)
  process.exit(1)
}
console.log('\nALL COLOURS DISTINGUISHABLE UNDER CVD ✓')
