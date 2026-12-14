import fs from 'node:fs'
import postcss from 'postcss'

const file = 'src/styles.css'
const original = fs.readFileSync(file, 'utf8')
const lines = original.split('\n')

function tryParse(css, label) {
  try {
    postcss.parse(css, { from: 'probe.css' })
    console.log(`OK   ${label}`)
    return null
  } catch (e) {
    console.log(`FAIL ${label} :: ${e.message}`)
    return e
  }
}

// 1. full file
tryParse(original, 'full')

// 2. remove .res-pill block (lines 596-600 → idx 595..599)
const noResPill = [...lines.slice(0, 595), ...lines.slice(600)].join('\n')
tryParse(noResPill, 'without .res-pill')

// 3. section584+ alone
tryParse(lines.slice(583).join('\n'), 'section 584+')

// 4. section 584+ with .res-pill removed
tryParse([...lines.slice(583, 595), ...lines.slice(600)].join('\n'), 'section 584+ w/o res-pill')

// 5. just lines 1..583 (before my append) — expect unclosed blocks? no: file was complete then
tryParse(lines.slice(0, 583).join('\n'), 'prefix 1..583')

// 6. dump any non-ascii or odd chars in lines 584..610
for (let i = 583; i < Math.min(612, lines.length); i++) {
  const odd = [...lines[i]].filter((c) => c.charCodeAt(0) > 126 || (c.charCodeAt(0) < 32 && c !== '\t'))
  if (odd.length) console.log(`line ${i + 1} odd chars:`, JSON.stringify(odd), '->', lines[i])
}
