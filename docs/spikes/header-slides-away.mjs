/**
 * The header slides away on scroll down, and back on scroll up, on every
 * page, the home page included.
 *
 * The owner, 19 Dec 2026: "you see the way the asket header animates out
 * when you scroll down? I want that on our site — except for home page,
 * that has full on sticky header." Before this, on a product page the
 * header scrolled off with the page and then vanished in one frame; it
 * only slid (0.15s) after it had once been brought back by scrolling up.
 * Then, 20 Dec 2026: "make the home page header beahaviour the same as rest
 * of site". Until then the home page header never moved.
 *
 * On the home page up to 990px, mw.style.css floats the bar over the hero
 * (position: absolute), so the header section is 0px tall there; that rule
 * is read in too, and the bar itself is what is watched.
 *
 * THE BROWSER (Chromium): the header's own sticky rules and StickyHeader
 * class, read out of sections/header.liquid, with base.css's section-header
 * rules and mw.style.css's home-page rule, laid out on a product page and
 * on the home page at 1440px and at a phone's 390px. The header's position is read on every frame after each
 * scroll, so a slide shows as frames part-way out and a jump as none. The
 * slide must last about as long as Asket's, 0.5s each way.
 *
 *   npm i --no-save playwright && node docs/spikes/header-slides-away.mjs
 */
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const header = read('sections/header.liquid')
const base = read('assets/base.css')
const mw = read('assets/mw.style.css')

let failures = 0
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL', msg) } }

// The header's sticky block (enable_sticky_header is on in settings_data),
// with the section id filled in, and base.css's section-header rules.
const style = header.slice(header.indexOf('<style>'), header.indexOf('</style>'))
const sticky = /\{%\s*if section\.settings\.enable_sticky_header\s*%\}([\s\S]*?)\{%\s*endif\s*%\}/.exec(style)[1]
  .replaceAll('{{ section.id }}', 'header')
const baseRules = base.slice(base.indexOf('/* section-header */'), base.indexOf('/* Main Header Layout */'))
// mw.style.css: on the home page up to 990px the bar floats over the hero.
const homeFloat = /@media only screen and \(max-width: 990px\) \{\s*\.template-index #shopify-section-header \[data-sticky="true"\] > header \{[^}]*\}/.exec(mw)[0] + ' }'
const script = /class StickyHeader[\s\S]*?customElements\.define\('sticky-header', StickyHeader\);/.exec(header)[0]

const page = (home) => `<!doctype html><html><head><meta charset="utf-8"><style>
${baseRules}
${sticky}
${homeFloat}
body { margin: 0; } .header { height: 57px; display: flex; align-items: center; gap: 20px; padding: 0 20px; background: #fff; }
.page { height: 4000px; background: linear-gradient(#ddd, #888); }
</style></head>
<body class="${home ? 'template-index' : 'template-product'}">
<div id="shopify-section-announcement-bar" class="shopify-section"></div>
<div id="shopify-section-header" class="shopify-section section-header">
  <sticky-header class="header-wrapper" data-sticky="true">
    <header class="header st-header"><a class="st-header__logo" href="#">Stendig Calendars</a><a class="st-header__link" href="#">Products</a></header>
  </sticky-header>
</div>
<main class="page"><a id="body-link" href="#">A link in the page</a></main>
<script>${script}</script>
</body></html>`

// Scroll to y, then read the bar's top and bottom on every frame for ms.
const scrollAndWatch = (p, y, ms = 900) => p.evaluate(([y, ms]) => new Promise((done) => {
  const s = document.querySelector('#shopify-section-header .st-header')
  const frames = []
  const t0 = performance.now()
  window.scrollTo(0, y)
  const tick = () => {
    const r = s.getBoundingClientRect()
    frames.push({ t: performance.now() - t0, top: r.top, bottom: r.bottom })
    if (performance.now() - t0 < ms) requestAnimationFrame(tick)
    else done(frames)
  }
  requestAnimationFrame(tick)
}), [y, ms])

const partWay = (frames) => frames.filter((f) => f.top < -1 && f.bottom > 1).length
const end = (frames) => frames[frames.length - 1]
const took = (frames, test) => { const f = frames.find(test); return f ? Math.round(f.t) : null }

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const timings = []
try {
  for (const width of [1440, 390]) {
    // Every page, the home page too: pinned at first, slides away, slides back.
    for (const home of [false, true]) {
      const where = `on ${home ? 'the home page' : 'a product page'} at ${width}px`
      const p = await browser.newPage({ viewport: { width, height: 800 } })
      await p.setContent(page(home))
      await p.waitForTimeout(100)

      let f = await scrollAndWatch(p, 30, 300)
      check(end(f).top === 0, `${where}, a 30px scroll moved the header to ${end(f).top}px: it should stay put until the page has scrolled past it`)

      f = await scrollAndWatch(p, 600)
      check(end(f).bottom <= 0, `${where}, scrolling down left the header in view (its foot at ${end(f).bottom}px)`)
      check(partWay(f) >= 3, `${where}, the header did not slide out when scrolling down: ${partWay(f)} frames part-way out, so it vanished in one jump`)
      timings.push({ where, way: 'out', ms: took(f, (x) => x.bottom <= 0) })

      f = await scrollAndWatch(p, 540)
      check(end(f).top === 0, `${where}, scrolling up did not bring the header back (its top at ${end(f).top}px)`)
      check(partWay(f) >= 3, `${where}, the header did not slide back in when scrolling up: ${partWay(f)} frames part-way in`)
      timings.push({ where, way: 'back', ms: took(f, (x) => x.top >= 0) })

      f = await scrollAndWatch(p, 900)
      check(end(f).bottom <= 0 && partWay(f) >= 3, `${where}, the header did not slide out a second time`)

      // Tabbing into the header while it is away brings it back. Watched
      // where focus leaves the page: a scroll down here would rightly hide it.
      await p.focus('.st-header__link')
      f = await scrollAndWatch(p, await p.evaluate(() => window.scrollY), 700)
      check(end(f).top === 0, `${where}, focusing a header link left the header out of sight`)
      await p.focus('#body-link')

      f = await scrollAndWatch(p, 0, 700)
      check(end(f).top === 0, `${where}, back at the top the header is at ${end(f).top}px`)
      await p.close()
    }
  }

  // Asket's slide takes 0.5s each way (measured on asket.com, 19 Dec 2026).
  for (const t of timings) {
    if (t.ms === null) continue // already reported as not sliding
    check(t.ms >= 400 && t.ms <= 650, `${t.where}, the slide ${t.way} took ${t.ms}ms; Asket's takes about 500ms`)
  }

  // Reduced motion: it still goes and comes back, with no slide.
  for (const [home, width] of [[false, 1440], [true, 390]]) {
    const where = `with reduced motion on, ${home ? 'on the home page' : 'on a product page'} at ${width}px`
    const ctx = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: 'reduce' })
    const p = await ctx.newPage()
    await p.setContent(page(home))
    await p.waitForTimeout(100)
    let f = await scrollAndWatch(p, 600, 500)
    check(end(f).bottom <= 0, `${where}, scrolling down left the header in view`)
    check(partWay(f) === 0, `${where}, the header slid out (${partWay(f)} frames part-way): it should go without moving`)
    f = await scrollAndWatch(p, 540, 500)
    check(end(f).top === 0 && partWay(f) === 0, `${where}, scrolling up did not bring the header straight back`)
    await ctx.close()
  }
} finally {
  await browser.close()
}

if (failures) { console.log(`${failures} fault${failures === 1 ? '' : 's'}`); process.exit(1) }
console.log(`ok — the header slides away and back on every page, the home page included (${timings.map((t) => t.ms).join('/')}ms)`)
