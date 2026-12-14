// ============================================================
// Multiplayer end-to-end: two isolated browser sessions (separate
// cookie jars, like two homes) run the whole flow in real Chromium:
//
//   A creates a game on the home page → gets an invite link
//   B opens the link, signs up, picks a free country, joins
//   both watch the SAME live world tick
//   pause is shared: B cannot resume while A still holds it
//
// Run: node scripts/e2e-mp.mjs   (needs vite :5173 + API :4173)
// ============================================================
import puppeteer from 'puppeteer'
import fs from 'node:fs'

const OUT = '/tmp/opencode/e2e-mp'
fs.mkdirSync(OUT, { recursive: true })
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await puppeteer.launch({
  headless: true,
  ...(CHROME ? { executablePath: CHROME } : {}),
  args: ['--no-sandbox', '--disable-setuid-sandbox'],
})
const ctxA = browser.createBrowserContext
  ? await browser.createBrowserContext()
  : await browser.createIncognitoBrowserContext()
const ctxB = browser.createBrowserContext
  ? await browser.createBrowserContext()
  : await browser.createIncognitoBrowserContext()

const errors = []
async function makePage(ctx, who) {
  const p = await ctx.newPage()
  await p.setViewport({ width: 1600, height: 950 })
  p.on('pageerror', (err) => errors.push(`[${who}] pageerror: ${err.message}`))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[${who}] console: ${m.text()}`)
  })
  p.on('response', (r) => {
    if (r.status() >= 500) errors.push(`[${who}] http ${r.status()}: ${r.url()}`)
  })
  return p
}
const A = await makePage(ctxA, 'A')
const B = await makePage(ctxB, 'B')

const RUN_STARTED = Date.now()
const testEmails = []

async function register(page, name) {
  await page.evaluate(() => [...document.querySelectorAll('.auth-tabs button')].find((b) => /Create/.test(b.textContent))?.click())
  await sleep(300)
  const email = `mp${name}${Date.now()}@test.local`
  testEmails.push(email.toLowerCase()) // the server lowercases stored emails
  await page.type('#auth-name', name)
  await page.type('#auth-email', email)
  await page.type('#auth-pw', 'MpE2ePassw0rd!2026')
  await page.evaluate(() => document.querySelector('.modal form').requestSubmit())
  await sleep(3000) // scrypt hashing
}

const dayOf = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('.chrono__sub .num')
    return el ? Number(el.textContent.replace(/\D+/g, '')) : null
  })

try {
  // ---------- [1] A creates a public game from the home page ----------
  console.log('\n[1] A creates a game')
  await A.goto('http://localhost:5173/', { waitUntil: 'networkidle2', timeout: 45000 })
  await sleep(900)
  check((await A.$$('[data-entry]')).length === 2, 'entry choice offers Single player + Multiplayer')
  // the landing asks HOW to play first — pick Multiplayer to reveal the lobby
  await A.evaluate(() => document.querySelector('[data-entry="mp"]').click())
  await sleep(700)
  check(await A.$('#mp-country'), 'multiplayer section renders on the home page')
  check(
    await A.evaluate(() => document.body.textContent.includes('Play with others')),
    'landing has the multiplayer section'
  )

  // sign up first (creating requires an account) — use the header sign-in,
  // NOT "GO TO WAR" (that path would launch a solo game)
  await A.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Sign in/.test(b.textContent)).click())
  await sleep(500)
  await register(A, 'Host')
  await sleep(600)
  check(await A.evaluate(() => !document.querySelector('.auth-tabs')), 'host registered')

  await A.type('#mp-name', 'E2E War')
  await A.select('#mp-country', 'France')
  await sleep(200)
  await A.evaluate(() =>
    [...document.querySelectorAll('button')].find((b) => /Create game/.test(b.textContent))?.click()
  )
  await sleep(2500)

  const invite = await A.evaluate(() => {
    const input = [...document.querySelectorAll('.modal input')].find((i) => i.readOnly && /\/g\//.test(i.value))
    return input ? input.value : null
  })
  check(!!invite && /\/g\/[\w-]{8,}/.test(invite), 'invite link generated', invite || 'no link')
  await A.screenshot({ path: `${OUT}/1-invite.png` })

  // the host enters through their own invite (seated → straight into the war)
  await A.evaluate(() => [...document.querySelectorAll('.modal__foot .btn--primary')].pop().click())
  await A.waitForSelector('.map-svg', { timeout: 25000 })
  await sleep(1200)
  check(true, 'host enters the war from the invite modal')

  // ---------- [2] B opens the link and joins with a free country ----------
  console.log('\n[2] B joins through the invite')
  await B.goto(invite, { waitUntil: 'networkidle2', timeout: 45000 })
  await sleep(1200)
  check(await B.$('#join-country'), 'join screen renders for the invite')
  check(
    await B.evaluate(() => {
      const opt = [...document.querySelectorAll('#join-country option')].find((o) => o.value === 'France')
      return opt && opt.disabled && /taken/.test(opt.textContent)
    }),
    'France (host country) is disabled as taken'
  )
  const seated = await B.evaluate(() => document.body.textContent.match(/(\d+) joined/)?.[1])
  check(seated === '1', 'join screen shows the host as seated', `got ${seated}`)

  // sign up B, then pick Germany
  await B.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Sign in to join/.test(b.textContent)).click())
  await sleep(500)
  await register(B, 'Rival')
  await sleep(600)
  await B.select('#join-country', 'Germany')
  await sleep(200)
  await B.evaluate(() => [...document.querySelectorAll('.modal__foot .btn--primary')].pop().click())
  await B.waitForSelector('.map-svg', { timeout: 20000 })
  await sleep(1500)
  await B.screenshot({ path: `${OUT}/2-b-joined.png` })
  check(true, 'B is in the game (map rendered)')

  await A.waitForSelector('.map-svg', { timeout: 20000 })
  const inviteChip = await A.evaluate(() => document.body.textContent.includes('Invite'))
  check(inviteChip, 'A sees the invite chip in the top bar')
  const joinedLabel = await A.evaluate(() => document.body.textContent.match(/Invite · (\d+) joined/)?.[1])
  check(joinedLabel === '2', 'top bar counts both commanders', `got ${joinedLabel}`)

  // ---------- [3] both watch the same world tick ----------
  console.log('\n[3] shared world')
  const dayA = await dayOf(A)
  const dayB = await dayOf(B)
  check(dayA !== null && dayB !== null && Math.abs(dayA - dayB) <= 1, `both see the same day (A=${dayA}, B=${dayB})`)
  await sleep(3200)
  const dayA2 = await dayOf(A)
  const dayB2 = await dayOf(B)
  check(dayA2 > dayA && dayB2 > dayB, `time advances for both (A ${dayA}→${dayA2}, B ${dayB}→${dayB2})`)

  // ---------- [4] B's order reaches A's screen ----------
  console.log("\n[4] B recruits — A's world updates")
  await B.evaluate(() => [...document.querySelectorAll('.tab')].find((t) => t.textContent.includes('Country'))?.click())
  await sleep(350)
  await B.evaluate(() => {
    const cards = [...document.querySelectorAll('.card')]
    const front = cards.find(
      (c) => c.previousElementSibling?.textContent?.includes('Front lines') || c.textContent.includes('Front lines')
    )
    const btn = front && [...front.querySelectorAll('button')][0]
    if (btn) btn.click()
  })
  await sleep(350)
  const canRecruit = await B.evaluate(() => document.body.textContent.includes('Recruit troops'))
  check(canRecruit, "B's own territory shows the Recruit section")
  if (!canRecruit) {
    await B.screenshot({ path: `${OUT}/debug-b.png` })
    const dbg = await B.evaluate(() => ({
      tabs: [...document.querySelectorAll('.tab')].map((t) => t.textContent.trim()),
      hasFront: document.body.textContent.includes('Front lines'),
      frontBtns: (() => {
        const cards = [...document.querySelectorAll('.card')]
        const front = cards.find((c) => c.textContent.includes('Front lines'))
        return front ? front.querySelectorAll('button').length : -1
      })(),
      activeTab: document.querySelector('.tab--active')?.textContent?.trim() || null,
      panel: document.querySelector('.panel-scroll')?.textContent.slice(0, 160) || null,
    }))
    console.log('DEBUG [4]:', JSON.stringify(dbg))
  }
  if (canRecruit) {
    await B.evaluate(() => {
      const card = [...document.querySelectorAll('.buy-card')].find((c) => !c.querySelector('button')?.disabled)
      card?.querySelector('button')?.click()
    })
    await sleep(1200)
    // the order must show up on A's War Room too (shared state)
    await A.evaluate(() => [...document.querySelectorAll('.tab')].find((t) => t.textContent.includes('War Room'))?.click())
    await sleep(700)
    const aSeesOrder = await A.evaluate(() => /Recruit \w+/.test(document.body.textContent))
    check(aSeesOrder, "A sees B's recruit order in the War Room")
  }

  // ---------- [5] shared pause ----------
  console.log('\n[5] shared pause')
  await A.bringToFront()
  await A.keyboard.press('Space')
  await sleep(900)
  const pausedA = await A.evaluate(() => !!document.querySelector('.paused-banner'))
  check(pausedA, 'A pauses the world')
  await sleep(900)
  const pausedB = await B.evaluate(() => !!document.querySelector('.paused-banner'))
  check(pausedB, "B sees the pause (banner synced)")
  const bannerB = await B.evaluate(() => document.querySelector('.paused-banner')?.textContent || '')
  check(/Paused by/.test(bannerB), 'B banner says WHO is holding', bannerB.trim().slice(0, 60))

  // B tries to resume: A still holds → world must STAY frozen
  await B.bringToFront()
  await B.evaluate(() => document.querySelector('.paused-banner')?.click())
  await sleep(1200)
  const stillPausedA = await A.evaluate(() => !!document.querySelector('.paused-banner'))
  const stillPausedB = await B.evaluate(() => !!document.querySelector('.paused-banner'))
  check(stillPausedA && stillPausedB, "B's resume does NOT unpause while A holds")

  // A releases its hold → time flows again for everyone
  await A.bringToFront()
  await A.evaluate(() => document.querySelector('.paused-banner')?.click())
  await sleep(1500)
  const resumedA = await A.evaluate(() => !document.querySelector('.paused-banner'))
  const resumedB = await B.evaluate(() => !document.querySelector('.paused-banner'))
  check(resumedA && resumedB, 'last hold released → world resumes for both')

  await A.screenshot({ path: `${OUT}/3-a-resumed.png` })
} catch (e) {
  fail++
  console.log(`  ✗ SUITE CRASH: ${e.message}`)
  console.log(e.stack)
} finally {
  await browser.close()
  // housekeeping: never leave test accounts/games in the dev database
  // (they would pollute the landing rankings). Skipped automatically
  // when MongoDB is not reachable (CI runs on the file store).
  try {
    const { MongoClient } = await import('mongodb')
    const client = new MongoClient(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017', {
      serverSelectionTimeoutMS: 1500,
    })
    await client.connect()
    const db = client.db(process.env.MONGODB_DB || 'realrisk')
    const junk = await db.collection('users').find({ email: { $in: testEmails } }, { projection: { id: 1 } }).toArray()
    const ids = junk.map((u) => u.id)
    if (ids.length) {
      await db.collection('sessions').deleteMany({ userId: { $in: ids } })
      await db.collection('users').deleteMany({ id: { $in: ids } })
    }
    const since = new Date(RUN_STARTED).toISOString()
    const games = await db.collection('games').deleteMany({ name: 'E2E War', createdAt: { $gte: since } })
    await client.close()
    console.log(`housekeeping: removed ${ids.length} test user(s) and ${games.deletedCount} test game(s)`)
  } catch {
    /* file store or offline: nothing to clean */
  }
}

console.log(`\nCONSOLE/PAGE ERRORS: ${errors.length}`)
for (const e of [...new Set(errors)].slice(0, 10)) console.log(`  · ${e}`)
if (errors.length) fail++

console.log(`RESULT: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
