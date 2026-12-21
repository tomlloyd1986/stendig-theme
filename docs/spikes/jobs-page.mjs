/**
 * Liquid under liquidjs, then Chromium. The job page (templates/page.jobs.json,
 * sections/main-jobs.liquid, assets/jobs.css, assets/jobs.js): the job the
 * admin holds is drawn in two columns under the header's edges, one column on
 * a phone; the form says what is missing before anything is sent, and sends
 * what the admin's route reads. The admin's answers are stubbed here; the
 * real route is proved in stendig-admin, tests/people/apply.test.ts.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/jobs-page.mjs
 */
import { readFileSync, existsSync } from 'node:fs'
import { Liquid } from 'liquidjs'
import { chromium } from 'playwright'

const at = (p) => new URL(`../../${p}`, import.meta.url)
const read = (p) => readFileSync(at(p), 'utf8')

let failed = 0
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++ }
const done = () => { console.log(failed ? `\n${failed} failed` : '\nall passed'); process.exit(failed ? 1 : 0) }

for (const f of ['templates/page.jobs.json', 'sections/main-jobs.liquid', 'assets/jobs.css', 'assets/jobs.js']) check(existsSync(at(f)), `${f} is there`)
if (failed) done()

check(JSON.parse(read('templates/page.jobs.json')).sections.main.type === 'main-jobs', 'the jobs template draws the jobs section')

const engine = new Liquid({ strictFilters: false })
engine.registerFilter('asset_url', (v) => `/assets/${v}`)
engine.registerFilter('stylesheet_tag', (v) => `<link rel="stylesheet" href="${v}">`)
engine.registerTag('schema', {
  parse(token, remain) { const s = this.liquid.parser.parseStream(remain).on('tag:endschema', () => s.stop()); s.start() },
  render() {},
})
const section = (root) => engine.parseAndRender(read('sections/main-jobs.liquid'), { routes: { root_url: root } })

const marketHtml = await section('/en-de')
check(marketHtml.includes('href="/en-de/blogs/journal"') && marketHtml.includes('href="/en-de/pages/contact-us"'), 'on a market the links keep the market')
const html = await section('/')
check(html.includes('href="/blogs/journal"') && !html.includes('href="//'), 'on the main store the links start at the root')
check(html.includes('PDF or Word, up to 5 MB'), 'the CV line says 5 MB, the size the admin takes')

const JOB = {
  id: 'job-1', title: 'Growth lead <img src=x onerror="window.hit=1">', team: 'Growth', hours: 'Full-time', location: 'Lisbon',
  parts: [
    { key: 'about', name: 'About the job', bullets: false, text: 'We make one calendar.\n\nWe need someone to help more people find it.' },
    { key: 'where', name: 'Location and hours', bullets: false, text: 'Lisbon, four days a week.' },
    { key: 'does', name: "What you'll do", bullets: true, text: 'Run the ads\n\nWrite the emails\nLook after retailers' },
    { key: 'pay', name: 'Pay', bullets: false, text: 'We will tell you at the first call.' },
  ],
}
const row = ({ id, title, team, hours, location }) => ({ id, title, team, hours, location })

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })

/** A page on a made-up shop: the theme's files from disk, the admin's answers from `jobs`. */
async function open({ width, jobs = [JOB], path = '/pages/jobs', apply }) {
  const page = await browser.newPage({ viewport: { width, height: 900 } })
  const posts = []
  await page.route('https://shop.test/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (url.pathname.startsWith('/assets/')) {
      return route.fulfill({ contentType: url.pathname.endsWith('.css') ? 'text/css' : 'text/javascript', body: read(url.pathname.slice(1)) })
    }
    if (url.pathname === '/apps/add/jobs') return json(200, { ok: true, jobs: jobs.map(row) })
    const m = url.pathname.match(/^\/apps\/add\/jobs\/([^/]+)(\/apply)?$/)
    if (m) {
      const job = jobs.find((j) => j.id === decodeURIComponent(m[1]))
      if (!job) return json(404, { ok: false, reason: 'This job is no longer open.' })
      if (!m[2]) return json(200, { ok: true, job })
      posts.push(JSON.parse(req.postData()))
      const [status, body] = apply ? apply(posts.length) : [200, { ok: true }]
      return json(status, body)
    }
    /* The base colours come from layout/theme.liquid; base.css derives the rest from them. */
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html><head><title>Jobs – Stendig Calendars</title><style>
        :root{--font-body-family:Helvetica;--font-heading-family:Helvetica;--color-base-text:18,18,18;--color-base-background-1:255,255,255;
          --color-base-solid-button-labels:255,255,255;--color-base-outline-button-labels:18,18,18;--color-base-accent-1:18,18,18;--alpha-button-background:1;--alpha-button-border:1;--duration-short:.1s}
        html{font-size:62.5%}body{margin:0;font-size:1.5rem;font-family:Helvetica}
      </style><link rel="stylesheet" href="/assets/base.css"></head><body><div class="color-background-1 gradient">${html}</div></body></html>`,
    })
  })
  await page.goto(`https://shop.test${path}`)
  await page.waitForFunction(() => !document.querySelector('[data-jobs-wait]') || document.querySelector('[data-jobs-wait]').hidden)
  return { page, posts }
}
const box = (page, sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, w: r.width, h: r.height } }, sel)
const css = (page, sel, prop) => page.evaluate(([s, p]) => getComputedStyle(document.querySelector(s))[p], [sel, prop])

/* ---- the job, at a desk ---- */
{
  const { page } = await open({ width: 1440, path: '/pages/jobs?job=job-1' })
  check(await page.evaluate(() => !document.querySelector('[data-jobs-job]').hidden), 'desk: the job the address names is drawn')
  check(await page.evaluate(() => !window.hit && !document.querySelector('.jobs__title img') && document.querySelector('[data-jobs-title]').textContent.includes('<img')), 'desk: the job\'s words are drawn as words, never as markup')
  check((await page.textContent('[data-jobs-meta]')) === 'Full-time (Lisbon)', 'desk: hours and place read "Full-time (Lisbon)"')
  check((await page.title()).startsWith('Growth lead'), 'desk: the tab is named after the job')

  const title = await box(page, '[data-jobs-title]'), right = await box(page, '.jobs__right'), apply = await box(page, '.jobs__apply'), lead = await box(page, '.jobs__lead')
  check(title.l === 20, `desk: the title starts under the header's left edge (${title.l}px)`)
  check(right.l === 720, `desk: the words start at the middle of the page (${right.l}px)`)
  check(lead.r <= 1440 - 20 - 48 && apply.r === 1440 - 20 - 48, `desk: the words and the form stop 48px short of the header's right edge (${apply.r}px)`)
  check(Math.abs(lead.t - title.t) < 40, `desk: the opening words sit level with the title (${Math.round(lead.t - title.t)}px apart)`)
  check((await css(page, '[data-jobs-title]', 'fontSize')) === '40px' && (await css(page, '[data-jobs-title]', 'fontWeight')) === '400', 'desk: the title is 40px, regular')

  const heads = await page.$$eval('[data-jobs-parts] h2', (hs) => hs.map((h) => h.textContent))
  check(JSON.stringify(heads) === JSON.stringify(['Location and hours', "What you'll do", 'Pay']), `desk: a heading per box with words, none over the opening (${heads.join(', ')})`)
  check((await page.$$eval('[data-jobs-parts] ul li', (ls) => ls.map((l) => l.textContent))).join('|') === 'Run the ads|Write the emails|Look after retailers', 'desk: a bulleted box is a list, blank lines dropped')
  check(await page.evaluate(() => document.querySelectorAll('.jobs__lead').length === 1 && document.querySelector('.jobs__lead').textContent === 'We make one calendar.'), 'desk: only the first opening paragraph is the large one')

  const applyLink = await box(page, '.jobs__applylink')
  check(applyLink.h === 45 && (await css(page, '.jobs__applylink', 'borderRadius')) === '0px', `desk: Apply is the site's button (${applyLink.h}px, square)`)
  const seg = await page.$$eval('.jobs__seg button', (bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return { t: r.top, h: r.height, ink: getComputedStyle(b).color, on: b.getAttribute('aria-pressed') } }))
  check(seg.length === 3 && seg.every((s) => s.t === seg[0].t && s.h === 48), 'desk: three places side by side, 48px high')
  check(seg[0].on === 'true' && seg[0].ink === 'rgb(18, 18, 18)' && seg[1].ink === 'rgba(18, 18, 18, 0.6)', 'desk: Portugal is picked first; every choice states its ink (never the phone\'s blue)')
  const fields = await page.$$eval('.jobs__field input:not([type=file])', (is) => is.map((i) => i.getBoundingClientRect().height))
  check(fields.length === 4 && fields.every((h) => h === 44), `desk: four fields, 44px high (${fields.join(', ')})`)
  const fileH = (await box(page, '.jobs__file')).h, areaH = (await box(page, '.jobs__field textarea')).h
  check(fileH === 48 && areaH >= 128, `desk: the CV press is 48px, the text box at least 128px (${fileH}, ${areaH})`)
  const send = await box(page, '.jobs__submit')
  check(send.h === 45 && send.w === apply.w - 50 && (await css(page, '.jobs__submit', 'color')) === 'rgb(255, 255, 255)' && (await css(page, '.jobs__submit', 'backgroundColor')) === 'rgb(18, 18, 18)', 'desk: Submit is black with white words, as wide as the form')
  check((await box(page, '.jobs__website')).r < 0, 'desk: the robot\'s field is off the page')
  await page.close()
}

/* ---- the job, on a phone ---- */
{
  const { page } = await open({ width: 390 })
  check(await page.evaluate(() => !document.querySelector('[data-jobs-job]').hidden), 'phone: with one job open and none named, that job is drawn')
  const title = await box(page, '[data-jobs-title]'), right = await box(page, '.jobs__right'), apply = await box(page, '.jobs__apply')
  check(title.l === 12 && right.l === 12 && right.r === 378, `phone: one column, 12px in at both sides (${right.l} to ${right.r})`)
  check(right.t > title.t + title.h, 'phone: the words come under the title')
  check(apply.w === 366, `phone: the form is the column's width (${apply.w}px)`)
  const seg = await page.$$eval('.jobs__seg button', (bs) => bs.map((b) => b.getBoundingClientRect().top))
  check(seg[0] < seg[1] && seg[1] < seg[2], 'phone: the three places stack')
  check((await css(page, '.jobs__field input', 'fontSize')) === '16px', 'phone: a field is 16px, so the page does not zoom on a tap')
  check(await page.evaluate(() => document.documentElement.scrollWidth === 390), 'phone: nothing scrolls sideways')
  await page.close()
}

/* ---- which job the address gets ---- */
{
  const second = { ...JOB, id: 'job-2', title: 'Studio assistant', team: 'Studio' }
  let o = await open({ width: 1440, jobs: [JOB, second] })
  const rows = await o.page.$$eval('[data-jobs-rows] a', (as) => as.map((a) => [a.getAttribute('href'), a.firstChild.textContent]))
  check(await o.page.evaluate(() => !document.querySelector('[data-jobs-list]').hidden) && rows.length === 2 && rows[1][0] === '?job=job-2' && rows[1][1] === 'Studio assistant', 'two jobs open and none named: a list, each row a link to its job')
  await o.page.close()

  o = await open({ width: 1440, jobs: [] })
  check((await o.page.textContent('[data-jobs-none]')) === 'We have no open jobs at the moment.' && await o.page.evaluate(() => document.querySelector('[data-jobs-job]').hidden), 'no job open: one sentence, and no form')
  await o.page.close()

  o = await open({ width: 1440, jobs: [second], path: '/pages/jobs?job=gone' })
  check((await o.page.textContent('[data-jobs-title]')) === 'Studio assistant', 'a job that has closed gives way to the one that is open')
  await o.page.close()
}

/* ---- the form ---- */
{
  const pdf = Buffer.from('%PDF-1.4 a small cv')
  const { page, posts } = await open({ width: 1440, apply: (n) => (n === 1 ? [409, { ok: false, reason: 'You have already applied for this job. We have your application.' }] : [200, { ok: true }]) })
  const says = () => page.evaluate(() => { const e = document.querySelector('[data-jobs-error]'); return e.hidden ? '' : e.textContent })
  const press = () => page.click('.jobs__submit')

  await press()
  check((await says()) === 'Please give your full name.' && posts.length === 0, 'an empty form is told what is missing, and nothing is sent')
  await page.fill('[name=name]', 'Ana Silva')
  await page.fill('[name=email]', 'ana@')
  await press()
  check((await says()) === 'Please give an email address we can reach you at.', 'a bad email is said in words')
  await page.fill('[name=email]', 'ana@example.com')
  await press()
  check((await says()) === 'Please give the link to your LinkedIn profile.', 'LinkedIn is asked for')
  await page.fill('[name=linkedin]', 'linkedin.com/in/anasilva')
  await press()
  check((await says()) === 'Please attach your CV.', 'the CV is asked for')
  await page.setInputFiles('[name=cv]', { name: 'cv.png', mimeType: 'image/png', buffer: pdf })
  await press()
  check((await says()) === 'Your CV needs to be a PDF or a Word file.', 'a picture is refused as a CV')
  await page.setInputFiles('[name=cv]', { name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(5 * 1024 * 1024 + 1, 1) })
  await press()
  check((await says()) === 'Your CV is larger than 5 MB.' && posts.length === 0, 'a CV over 5 MB is refused before it is sent')
  await page.setInputFiles('[name=cv]', { name: 'Ana Silva CV.pdf', mimeType: 'application/pdf', buffer: pdf })
  check((await page.textContent('[data-jobs-filename]')) === 'Ana Silva CV.pdf', 'the chosen file is named on the press')
  await page.click('.jobs__seg button[data-from="Rest of Europe"]')
  await page.fill('[name=why]', 'I have the calendar on my wall.')

  await press()
  await page.waitForFunction(() => !document.querySelector('[data-jobs-error]').hidden)
  check((await says()) === 'You have already applied for this job. We have your application.', 'the admin\'s own reason is shown as it was said')
  const sent = posts[0]
  check(JSON.stringify(Object.keys(sent).sort()) === JSON.stringify(['cv', 'email', 'from', 'linkedin', 'name', 'phone', 'website', 'why']), `the form sends what the admin reads (${Object.keys(sent).sort().join(', ')})`)
  check(sent.name === 'Ana Silva' && sent.email === 'ana@example.com' && sent.from === 'Rest of Europe' && sent.linkedin === 'linkedin.com/in/anasilva' && sent.why === 'I have the calendar on my wall.' && sent.phone === '' && sent.website === '', 'each answer is sent under its own name; the place is the one pressed')
  check(sent.cv.name === 'Ana Silva CV.pdf' && Buffer.from(sent.cv.data, 'base64').equals(pdf), 'the CV arrives whole, with its name')

  await press()
  await page.waitForFunction(() => !document.querySelector('[data-jobs-thanks]').hidden)
  check((await page.textContent('[data-jobs-thanks]')) === 'Thank you. Your application has been sent.' && await page.evaluate(() => document.querySelector('[data-jobs-form]').hidden), 'sent: the thank-you stands where the form was')
  check(posts.length === 2, 'two presses, two sends, no more')
  await page.close()
}

await browser.close()
done()
