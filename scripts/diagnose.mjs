// Headless diagnostic: loads the app, captures console/page errors,
// inspects the map DOM and takes screenshots.
import puppeteer from 'puppeteer'
import fs from 'node:fs'

const OUT = '/tmp/opencode/rr'
fs.mkdirSync(OUT, { recursive: true })

const browser = await puppeteer.launch({
  headless: true,
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  args: ['--no-sandbox', '--disable-setuid-sandbox'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1600, height: 950, deviceScaleFactor: 1 })

const errors = []
page.on('console', (msg) => {
  if (msg.type() === 'error' || msg.type() === 'warning') errors.push(`[${msg.type()}] ${msg.text()}`)
})
page.on('pageerror', (err) => errors.push(`[pageerror] ${err.message}\n${err.stack || ''}`))
page.on('requestfailed', (req) => errors.push(`[net] ${req.url()} ${req.failure()?.errorText}`))

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle2', timeout: 45000 })
await new Promise((r) => setTimeout(r, 1500))

// --- setup screen ---
await page.screenshot({ path: `${OUT}/01-setup.png` })

// --- start a game ---
const started = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('START THE WORLD'))
  if (!btn) return false
  btn.click()
  return true
})
console.log('start clicked:', started)
await new Promise((r) => setTimeout(r, 2500))

const dom = await page.evaluate(() => {
  const wrap = document.querySelector('.map-wrap')
  const svg = document.querySelector('.map-svg')
  const paths = svg ? svg.querySelectorAll('path.country').length : -1
  const badges = svg ? svg.querySelectorAll('.army-badge').length : -1
  const chrono = document.querySelector('.chrono')
  const sidebar = document.querySelector('.sidebar')
  const firstPath = svg ? svg.querySelector('path.country') : null
  const bbox = firstPath ? (() => { const b = firstPath.getBBox(); return { x: b.x, y: b.y, w: b.width, h: b.height } })() : null
  const svgBox = svg ? (() => { const b = svg.getBoundingClientRect(); return { w: b.width, h: b.height } })() : null
  const wrapBox = wrap ? (() => { const b = wrap.getBoundingClientRect(); return { w: b.width, h: b.height } })() : null
  const gTransform = svg?.querySelector('g')?.getAttribute('transform')
  const ocean = svg?.querySelector('path.ocean')
  const oceanLen = ocean ? ocean.getTotalLength?.() : null
  return { paths, badges, hasChrono: !!chrono, hasSidebar: !!sidebar, bbox, svgBox, wrapBox, gTransform, oceanLen }
})
console.log('DOM:', JSON.stringify(dom, null, 2))

await page.screenshot({ path: `${OUT}/02-game.png` })

// click a country if any
const clicked = await page.evaluate(() => {
  const p = document.querySelector('path.country')
  if (!p) return false
  p.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return true
})
await new Promise((r) => setTimeout(r, 800))
console.log('country clicked:', clicked)
await page.screenshot({ path: `${OUT}/03-selected.png` })

// open intel tab
await page.evaluate(() => {
  const tab = [...document.querySelectorAll('.tab')].find((t) => t.textContent.includes('Intel'))
  if (tab) tab.click()
})
await new Promise((r) => setTimeout(r, 800))
await page.screenshot({ path: `${OUT}/04-intel.png` })

console.log('\n=== CONSOLE ISSUES ===')
if (errors.length === 0) console.log('(none)')
for (const e of errors.slice(0, 30)) console.log(e)

await browser.close()
