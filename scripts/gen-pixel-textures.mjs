// ============================================================
// Pixel-theme texture generator —32×32 tile PNGs, zero license
// (fully ours), deterministic (seeded PRNG) so rebuilds are stable.
//
// Run: node scripts/gen-pixel-textures.mjs
// ============================================================
import zlib from 'node:zlib'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'public', 'textures', 'pixel')
fs.mkdirSync(OUT, { recursive: true })

const SIZE = 32

// ---- tiny deterministic PRNG (mulberry32) ----
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---- minimal PNG writer (RGBA8, no filter) ----
function crc32(buf) {
  let c
  const table = crc32.table || (crc32.table = (() => {
    const t = []
    for (let n = 0; n < 256; n++) {
      c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      t[n] = c >>> 0
    }
    return t
  })())
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function writePng(file, pixels /* Uint8Array RGBA */) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(SIZE, 0)
  ihdr.writeUInt32BE(SIZE, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  // raw scanlines with filter byte0
  const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE)
  for (let y = 0; y < SIZE; y++) {
    raw[y * (SIZE * 4 + 1)] = 0
    for (let x = 0; x < SIZE * 4; x++) raw[y * (SIZE * 4 + 1) + 1 + x] = pixels[y * SIZE * 4 + x]
  }
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
  fs.writeFileSync(file, png)
  return png.length
}

const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)))
function set(px, x, y, r, g, b) {
  const i = (y * SIZE + x) * 4
  px[i] = clamp(r)
  px[i + 1] = clamp(g)
  px[i + 2] = clamp(b)
  px[i + 3] = 255
}

// ---- tiles ----
function stone(seed = 7) {
  const px = new Uint8Array(SIZE * SIZE * 4)
  const rand = rng(seed)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const n = (rand() - 0.5) * 14
      const speck = rand() < 0.05 ? -22 : 0
      set(px, x, y, 86 + n + speck, 92 + n + speck, 100 + n + speck)
    }
  }
  // a few darker "cracks"
  for (let i = 0; i < 5; i++) {
    let x = Math.floor(rand() * SIZE)
    let y = Math.floor(rand() * SIZE)
    for (let s = 0; s < 7; s++) {
      set(px, (x + SIZE) % SIZE, (y + SIZE) % SIZE, 58, 62, 69)
      x += rand() < 0.5 ? 1 : 0
      y += 1
    }
  }
  return px
}
function dirt(seed = 13) {
  const px = new Uint8Array(SIZE * SIZE * 4)
  const rand = rng(seed)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const n = (rand() - 0.5) * 18
      const pebble = rand() < 0.07 ? 14 : 0
      set(px, x, y, 122 + n + pebble, 88 + n + pebble * 0.6, 58 + n * 0.7)
    }
  }
  return px
}
function planks(seed = 21) {
  const px = new Uint8Array(SIZE * SIZE * 4)
  const rand = rng(seed)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const band = y % 8 === 0 || y % 8 === 7 // dark seams between boards
      const grain = Math.sin((y * 3 + (x >> 2)) * 1.7) * 5 + (rand() - 0.5) * 6
      if (band) set(px, x, y, 74, 50, 30)
      else set(px, x, y, 156 + grain, 111 + grain, 66 + grain)
    }
  }
  // vertical plank joints, offset per band
  for (let band = 0; band < 4; band++) {
    const jx = [10, 24, 6, 18][band]
    for (let y = band * 8 + 1; y < band * 8 + 7; y++) set(px, jx, y, 88, 60, 36)
  }
  return px
}
function obsidian(seed = 31) {
  const px = new Uint8Array(SIZE * SIZE * 4)
  const rand = rng(seed)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const n = (rand() - 0.5) * 10
      const fleck = rand() < 0.04 ? 26 : 0
      set(px, x, y, 24 + n + fleck, 18 + n + fleck * 0.7, 38 + n + fleck * 1.4)
    }
  }
  return px
}

const tiles = { stone: stone(), dirt: dirt(), planks: planks(), obsidian: obsidian() }
for (const [name, px] of Object.entries(tiles)) {
  const bytes = writePng(path.join(OUT, `${name}.png`), px)
  console.log(`  · ${name}.png ${bytes} B`)
}
console.log(`textures → ${path.relative(ROOT, OUT)} (${Object.keys(tiles).length} tiles)`)
