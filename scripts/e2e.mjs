// End-to-end test: exercises the real UI in Chromium and asserts behaviour.
import puppeteer from 'puppeteer'
import fs from 'node:fs'

const OUT = '/tmp/opencode/e2e'
let E2E_EMAIL = null
fs.mkdirSync(OUT, { recursive: true })
// Chrome location: CI/local override via CHROME_PATH, else puppeteer's own browser
const CHROME = process.env.CHROME_PATH || null

let pass = 0
let fail = 0
const check = (cond, label, extra = '') => {
  if (cond) {
    pass++
    console.log(`  ✓ ${label}`)
  } else {
    fail++
    console.log(`  ✗ FAIL: ${label} ${extra}`)
  }
}

const browser = await puppeteer.launch({
  headless: true,
  ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--no-sandbox', '--disable-setuid-sandbox'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1600, height: 950 })
const errors = []
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`)
})
page.on('response', (r) => {
  if (r.status() >= 500) errors.push(`http ${r.status()}: ${r.url()}`)
})

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ---------- 1. setup screen ----------
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle2', timeout: 45000 })
await sleep(800)
console.log('\n[1] Setup screen')
check(await page.$('.setup__title'), 'setup screen renders')
check((await page.$$('[data-entry]')).length === 2, 'entry choice offers Single player + Multiplayer')
// B-PIXEL: the theme toggle swaps skins without touching structure
const themeBtn = () =>
  page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Toggle the pixel theme'))
check(await themeBtn() !== null, 'theme toggle present')
await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Toggle the pixel theme').click())
await sleep(250)
check(await page.evaluate(() => document.documentElement.dataset.theme === 'pixel'), 'pixel theme applies (data-theme)')
check(await page.evaluate(() => {
  const el = document.querySelector('.btn')
  return !!el && getComputedStyle(el).borderRadius === '0px'
}), 'pixel theme squares the UI (radius0)')
await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Toggle the pixel theme').click())
await sleep(250)
check(await page.evaluate(() => document.documentElement.dataset.theme !== 'pixel'), 'toggle restores the classic theme')
// the landing asks HOW to play first — pick Single player to reveal the form
await page.evaluate(() => document.querySelector('[data-entry="sp"]').click())
await sleep(700)
check(await page.$('#country'), 'nation selector present')
check((await page.$eval('#country', (s) => s.options.length)) >= 170, 'every real nation is listed')
// B1 balance badge: super-power picks warn, normal picks stay clean
await page.select('#country', 'United States of America')
await sleep(350)
check(await page.$('.balance-badge'), 'super-power pick shows the ⚖ balance badge')
check(/−15%/.test(await page.$eval('.balance-badge', (n) => n.textContent)), 'badge states garrisons −15%')
await page.select('#country', 'Spain')
await sleep(350)
check(!(await page.$('.balance-badge')), 'ordinary pick shows no balance badge')
// B2 faction picker: grouped by type, detail card on selection, none by default
check(await page.$('#faction'), 'faction picker present')
check((await page.$eval('#faction', (s) => s.querySelectorAll('optgroup').length)) === 3, 'factions grouped by their3 types')
await page.select('#faction', 'catholic-orders')
await sleep(300)
check(await page.$('.sect-card'), 'choosing a faction shows its detail card')
check(/\+15/.test(await page.$eval('.sect-card', (n) => n.textContent)), 'card states the +15% output bonus')
await page.select('#faction', '')
await sleep(300)
check(!(await page.$('.sect-card')), 'clearing the faction hides the card (default = none)')
check(await page.evaluate(() => [...document.querySelectorAll('button')].some((b) => /Sign in/.test(b.textContent))), 'sign-in / register button present')
check((await page.$$eval('select', (n) => n.length)) >= 2, 'difficulty selector present')
check((await page.$$('.mode-pick__opt')).length === 2, 'game mode picker offers Conquest + Battle')
check(!!(await page.$('#victory-share')), 'victory share slider present (conquest default)')
check((await page.$eval('.setup__title', (n) => n.textContent)).includes('HEGEMON'), 'brand present')

// ---------- 2. start ----------
console.log('\n[2] Start game (account required)')
await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /GO TO WAR/.test(b.textContent)).click())
await sleep(700)
const authNeeded = await page.$('#auth-email')
check(!!authNeeded, 'an account is required before playing')
check(await page.evaluate(() => !!document.querySelector('.setup__title')), 'game does NOT start without login')
if (authNeeded) {
  await page.evaluate(() => [...document.querySelectorAll('.auth-tabs button')].find((b) => /Create/.test(b.textContent)).click())
  await sleep(250)
  await page.type('#auth-name', 'E2E Commander')
  E2E_EMAIL = `e2e${Date.now()}@test.local`
  await page.type('#auth-email', E2E_EMAIL)
  await page.type('#auth-pw', 'E2ePassw0rd!2026')
  await page.evaluate(() => document.querySelector('.modal form').requestSubmit())
  await sleep(2800)
}
await sleep(800)
check((await page.$$('path.country')).length === 177, '177 countries drawn')
check(await page.$('.chrono'), 'chrono clock present')
check(await page.$('.tutorial-card'), 'guided tour starts on first game')

// ---------- 3. guided tour ----------
console.log('\n[3] Guided tour')
let tourSteps = 0
for (let i = 0; i < 12; i++) {
  const next = await page.$('.tutorial-card .btn--primary')
  if (!next) break
  await next.click()
  await sleep(120)
  tourSteps++
}
check(!(await page.$('.tutorial-card')), 'tour completes and closes')
check(
  await page.evaluate(() => localStorage.getItem('rr-tour-done') === '1'),
  'tour completion persisted'
)

// ---------- 3b. session + war survive a refresh (F5) ----------
console.log('\n[3b] Refresh persistence')
await sleep(2000) // debounced save
await page.reload({ waitUntil: 'networkidle2', timeout: 45000 })
await sleep(1800)
const afterReload = await page.evaluate(() => ({
  map: !!document.querySelector('.map-svg'),
  tourBack: !!document.querySelector('.tutorial-card'),
  account: document.body.textContent.includes('E2E Commander'),
}))
check(afterReload.map, 'the war is restored after refresh')
check(!afterReload.tourBack, 'tour does not restart after refresh')
check(afterReload.account, 'session survives the refresh')

// ---------- 4. map colours ----------
console.log('\n[4] Map ownership colours')
const fills = await page.evaluate(() => {
  const out = []
  for (const p of [...document.querySelectorAll('path.country')].slice(0, 40)) {
    out.push(getComputedStyle(p).fill)
  }
  return out
})
const distinct = new Set(fills)
check(distinct.size >= 3, `country fills use owner colours (${distinct.size} distinct)`, JSON.stringify([...distinct].slice(0, 5)))
check(!fills.includes('rgb(35, 44, 64)'), 'no stale default-gray fill')

// ---------- 5. hover tooltip with resources ----------
console.log('\n[5] Hover card')
// hover the middle of the map (North Africa region — always a real country)
const mapBox = await page.evaluate(() => {
  const r = document.querySelector('.map-wrap').getBoundingClientRect()
  return { x: r.x + r.width * 0.5, y: r.y + r.height * 0.45 }
})
await page.mouse.move(mapBox.x - 60, mapBox.y - 60)
await sleep(150)
await page.mouse.move(mapBox.x, mapBox.y)
await sleep(500)
const tip = await page.evaluate(() => {
  const t = document.querySelector('.map-tooltip')
  const el = document.elementFromPoint(window.innerWidth * 0.5 - 60, window.innerHeight * 0.45)
  if (!t) return { missing: true, elementAt: el ? `${el.tagName}.${el.className?.baseVal ?? el.className}` : null }
  return {
    name: t.querySelector('.map-tooltip__name')?.textContent,
    resPills: t.querySelectorAll('.map-tooltip__res .res-pill').length,
    text: t.textContent,
  }
})
check(!!tip && !tip.missing, 'hover tooltip appears', JSON.stringify(tip))
check((tip?.resPills || 0) >= 3, `tooltip shows resource icons+amounts (${tip?.resPills})`)
check(/Armed forces/.test(tip?.text || ''), 'tooltip shows armed forces')
await page.screenshot({ path: `${OUT}/hover.png` })

// ---------- 6. train a unit ----------
console.log('\n[6] Recruitment flow')
await page.evaluate(() => [...document.querySelectorAll('.tab')].find((t) => t.textContent.includes('Country')).click())
await sleep(300)
// select the first territory from the "Front lines" list (always your own land)
await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.card')]
  const front = cards.find((c) => c.previousElementSibling?.textContent?.includes('Front lines') || c.textContent.includes('Front lines'))
  const btn = front && [...front.querySelectorAll('button')][0]
  if (btn) btn.click()
})
await sleep(300)
const hasTrain = await page.evaluate(() => document.body.textContent.includes('Recruit troops'))
check(hasTrain, 'territory panel shows Recruit section for own country')
if (hasTrain) {
  const before = await page.evaluate(() => document.querySelectorAll('.buy-card button').length)
  await page.evaluate(() => {
    const card = [...document.querySelectorAll('.buy-card')].find((c) => !c.querySelector('button').disabled)
    card?.querySelector('button').click()
  })

  // attack dialog: opens with steppers, odds and garrison note
  const opened = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.panel-scroll .btn--danger')].find((b) => /Attack/.test(b.textContent))
    if (!btn) return false
    btn.click()
    return true
  })
  await sleep(500)
  const dlg = await page.evaluate(() => {
    const d = document.querySelector('.cmd-panel')
    return {
      panel: !!d,
      steppers: document.querySelectorAll('.stepper').length,
      garrisonNote: document.body.textContent.includes('staying home as garrison'),
      odds: /win chance/.test(document.body.textContent),
      // missile block: fire buttons, treaty warning, or a guidance hint
      missiles:
        /striking breaks the pact|Missiles in range|No missiles in range|nuclear heartland invites/.test(
          document.body.textContent
        ) || [...d.querySelectorAll('button')].some((b) => /×\d+/.test(b.textContent)),
      noScroll: d ? d.scrollHeight <= d.clientHeight + 1 : false,
    }
  })
  check(opened && dlg.panel && dlg.steppers === 5 && dlg.garrisonNote && dlg.odds,
    `attack dialog renders (steppers ${dlg.steppers}, odds ${dlg.odds}, garrison ${dlg.garrisonNote})`)
  check(dlg.missiles, 'attack dialog exposes missiles (fire buttons or guidance hint)')
  check(dlg.noScroll, 'attack dialog fits without scrolling')

  const stepperBefore = await page.evaluate(() => document.querySelectorAll('.stepper__val')[0]?.textContent)
  // first stepper: click the minus button (plus may be disabled at max)
  await page.evaluate(() => document.querySelectorAll('.stepper')[0]?.querySelectorAll('button')[0]?.click())
  await sleep(250)
  const stepperAfter = await page.evaluate(() => document.querySelectorAll('.stepper__val')[0]?.textContent)
  check(stepperBefore !== stepperAfter, `stepper changes commitment (${stepperBefore} -> ${stepperAfter})`)

  await page.evaluate(() => [...document.querySelectorAll('.cmd-panel .btn')].find((b) => /Cancel/.test(b.textContent))?.click())
  await sleep(300)
  check(await page.evaluate(() => !document.querySelector('.cmd-panel')), 'cancel closes the attack dialog')
  await sleep(300)
  const orders = await page.evaluate(() => {
    const tab = [...document.querySelectorAll('.tab')].find((t) => t.textContent.includes('War Room'))
    tab.click()
    return true
  })
  await sleep(300)
  const hasOrder = await page.evaluate(() => document.body.textContent.includes('Orders in progress'))
  const orderCount = await page.evaluate(() => document.body.textContent.match(/Recruit \w+/g)?.length || 0)
  check(hasOrder && orderCount >= 0, 'orders panel reachable after training')
  const badge = await page.evaluate(() => document.querySelector('.tab__badge')?.textContent)
  check(!!badge && badge !== '0', `orders badge shows queued work (${badge})`)
}

// ---------- 7. intel dossier ----------
console.log('\n[7] Intelligence')
await page.evaluate(() => [...document.querySelectorAll('.tab')].find((t) => t.textContent.includes('Intel')).click())
await sleep(300)
const searchVal = await page.$eval('.panel-scroll input', (i) => i.value).catch(() => '')
await page.type('.panel-scroll input', 'China')
await sleep(400)
const chinaRow = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.panel-scroll .btn')].filter((b) => b.textContent.includes('China'))
  rows[0]?.click()
  return rows.length
})
check(chinaRow > 0, 'search finds China')
await sleep(300)
const dossier = await page.evaluate(() => {
  const body = document.querySelector('.panel-scroll')?.textContent || ''
  return {
    hasDossier: /DOSSIER|Dossier/.test(body),
    hasStrayDoubleZero: /\b00\b(?!\d)/.test(body) && /Beijing\s*00/.test(body),
    hasMil: /personnel/.test(body),
    hasChina: /China/.test(body),
    hasExports: /Exports to — top partners/.test(body),
    hasImports: /Imports from — top partners/.test(body),
    hasFlowValue: /\$\d+(\.\d+)?[BM]/.test(body),
  }
})
check(dossier.hasDossier, 'dossier opens')
check(!dossier.hasStrayDoubleZero, 'no stray "00" chip bug')
check(dossier.hasMil && dossier.hasChina, 'dossier shows real armed forces for China')
check(dossier.hasExports && dossier.hasImports && dossier.hasFlowValue,
  'trade lists valued top partners (B3: exports to / imports from)')
await page.screenshot({ path: `${OUT}/intel.png` })

// ---------- 7b. diplomacy flow (B4): Spain ↔ China, direct trade ----------
console.log('\n[7b] Diplomacy — propose, pact, break, locked path')
const clickByText = (sel, text) =>
  page.evaluate(
    ({ sel, text }) => {
      const el = [...document.querySelectorAll(sel)].find((b) => b.textContent.includes(text))
      if (el) el.click()
      return !!el
    },
    { sel, text }
  )
check(await clickByText('button', 'Propose alliance'), 'dossier offers the propose button (China)')
await sleep(300)
const dialogText = await page.evaluate(() => document.querySelector('.cmd-panel')?.textContent || '')
check(/Alliance — China/.test(dialogText) && /TRADE PATH/.test(dialogText),
  'proposal dialog opens with the trade path (Spain↔China direct)')
check(/Send proposal/.test(dialogText), 'dialog shows the send action')
await clickByText('.cmd-panel button', 'Send proposal')
await sleep(500)
check(await page.evaluate(() => document.body.textContent.includes('Allied with China')),
  'pact forms → dossier shows the alliance chip')

// B5: the pact is visible on the map — layer + partner badge
const layerOpts = await page.$eval('.layer-ctrl select', (sel) => [...sel.options].map((o) => o.value))
check(layerOpts.includes('allies'), 'map offers the My-alliances layer')
await page.evaluate(() => {
  const sel = document.querySelector('.layer-ctrl select')
  const set = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set
  set.call(sel, 'allies')
  sel.dispatchEvent(new Event('change', { bubbles: true }))
})
await sleep(400)
check(await page.evaluate(() => document.querySelectorAll('path[fill="#34d399"]').length >= 1),
  'allied territory glows in the My-alliances layer')
check(await page.evaluate(() => [...document.querySelectorAll('g > title')].some((t) => /Allied with you/.test(t.textContent))),
  'partner land carries the 🤝 badge')
await page.evaluate(() => {
  const sel = document.querySelector('.layer-ctrl select')
  const set = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set
  set.call(sel, 'owner')
  sel.dispatchEvent(new Event('change', { bubbles: true }))
})
await sleep(200)

await clickByText('button', 'Break (')
await sleep(500)
const afterBreak = await page.evaluate(() => document.body.textContent.includes('Allied with China'))
check(!afterBreak, 'breaking returns the dossier to the propose state')

// locked path: Bahamas shares no trade route with Spain and no sect
// (slow runners need explicit waits: filter → row → dossier → dialog)
await page.$eval('.panel-scroll input', (el) => {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  set.call(el, 'Bahamas')
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
})
await page.waitForFunction(
  () => [...document.querySelectorAll('.panel-scroll .btn')].some((b) => b.textContent.includes('Bahamas')),
  { timeout: 5000 }
)
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.panel-scroll .btn')].filter((b) => b.textContent.includes('Bahamas'))
  rows[0]?.click()
})
// the dossier must actually switch before proposing (CI runs slower)
await page.waitForFunction(
  () => (document.querySelector('.panel-scroll')?.textContent || '').includes('Dossier — Bahamas'),
  { timeout: 5000 }
)
await sleep(300)
await clickByText('button', 'Propose alliance')
await page.waitForSelector('.cmd-panel', { timeout: 5000 })
const lockedText = await page.evaluate(() => document.querySelector('.cmd-panel')?.textContent || '')
check(/No path to an alliance/.test(lockedText), 'no-route country shows the locked-path explanation')
await clickByText('.cmd-panel button', 'Close')
await sleep(200)

// ---------- 8. map data layer ----------
console.log('\n[8] Map data layers')
await page.evaluate(() => {
  const sel = document.querySelector('.layer-ctrl select')
  const set = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set
  set.call(sel, 'oil')
  sel.dispatchEvent(new Event('change', { bubbles: true }))
})
await sleep(400)
const layerFill = await page.evaluate(() => getComputedStyle(document.querySelector('path.country')).fill)
check(/rgb\(/.test(layerFill), `oil layer recolours the map (${layerFill})`)
await page.screenshot({ path: `${OUT}/layer-oil.png` })

// ---------- 9. time controls ----------
console.log('\n[9] Time controls')
// normalize: auto-pause (battle/attack) may have fired during the run
await page.evaluate(() => {
  document.activeElement?.blur?.()
  const b = document.querySelector('.paused-banner')
  if (b) b.click() // banner click resumes
})
await sleep(400)
const runningBefore = await page.evaluate(() => document.querySelector('.chrono__sub')?.textContent.includes('day'))
check(runningBefore, 'clock is running before the pause test')
await page.keyboard.press('Space')
await sleep(300)
const paused = await page.evaluate(() => document.querySelector('.paused-banner') !== null)
check(paused, 'Space pauses (banner shows)')
await page.keyboard.press('Space')
await sleep(300)
const resumed = await page.evaluate(() => document.querySelector('.paused-banner') === null)
check(resumed, 'Space resumes')

// ---------- 10. screenshots ----------
await page.screenshot({ path: `${OUT}/final-game.png` })

console.log('\n=== CONSOLE/PAGE ERRORS ===')
console.log(errors.length ? errors.slice(0, 10).join('\n') : '(none)')
check(errors.length === 0, 'no console/page errors during the whole run')

await browser.close()

// housekeeping: never leave the test account in the dev database
// (it would pollute the landing rankings). Skipped when MongoDB is
// unreachable (CI runs on the file store).
if (E2E_EMAIL) {
  try {
    const { MongoClient } = await import('mongodb')
    const client = new MongoClient(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017', {
      serverSelectionTimeoutMS: 1500,
    })
    await client.connect()
    const db = client.db(process.env.MONGODB_DB || 'realrisk')
    const junk = await db.collection('users').findOne({ email: E2E_EMAIL }, { projection: { id: 1 } })
    if (junk) {
      await db.collection('sessions').deleteMany({ userId: junk.id })
      await db.collection('users').deleteOne({ id: junk.id })
      console.log('housekeeping: test account removed from the dev database')
    }
    await client.close()
  } catch {
    /* file store or offline: nothing to clean */
  }
}

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
