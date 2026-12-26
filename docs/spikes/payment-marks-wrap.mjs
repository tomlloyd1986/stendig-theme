/**
 * While a page was still coming in, a phone could be dragged sideways.
 *
 * Found 26 Dec 2026, playing the store's own pages back at the speed of a slow
 * phone. The payment marks at the foot of the page stood on one line until
 * their stylesheet came, and it comes last of all. For eight seconds the page
 * was 501px wide on a screen of 390, and whatever is pinned to its right
 * edge was pinned out there too. The layout's own rule wraps them now.
 *
 * THE BROWSER (Chromium): the footer section under liquidjs with the fifteen
 * marks the store shows, its late stylesheets held back and then let in.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/payment-marks-wrap.mjs
 */
import { chromium } from 'playwright'
import { checker, CHROMIUM, engine, ORIGIN, page, parts, serve, settings } from './lib/theme.mjs'

const { check, done } = checker()
const MARKS = 15
const US = { name: 'United States', iso_code: 'US' }, EN = { iso_code: 'en', endonym_name: 'English' }
const e = engine({
  section: { id: 'footer', settings: settings.sections.footer.settings, blocks: [] },
  localization: { country: US, language: EN, available_languages: [EN], available_countries: [US] },
  shop: { name: 'Stendig Calendars', enabled_payment_types: Array.from({ length: MARKS }, (_, i) => `mark-${i}`) },
  routes: { root_url: '/' }, request: { page_type: 'index' },
})
e.registerFilter('payment_type_svg_tag', () => '<svg class="icon icon--full-color" width="38" height="24" viewBox="0 0 38 24"><rect width="38" height="24"/></svg>')
const footer = await e.parseAndRender(parts('sections/footer.liquid').liquid)
const late = [...footer.replace(/<noscript>[\s\S]*?<\/noscript>/g, '').matchAll(/href="\/assets\/([\w-]+\.css)" media="print"/g)].map((m) => m[1])
check(late.includes('component-list-payment.css'), 'this check no longer finds the footer asking late for the styles of the payment marks')

const browser = await chromium.launch(CHROMIUM)
try {
  for (const width of [320, 390, 820, 1440]) {
    const ctx = await browser.newContext({ viewport: { width, height: 800 }, isMobile: width < 750, hasTouch: width < 750 })
    await serve(ctx, { '/': page({ template: 'index', body: `<main style="height: 900px"></main>${footer}` }) })
    let letIn
    const held = new Promise((r) => { letIn = r })
    await ctx.route((url) => late.includes(url.pathname.split('/').pop()), async (r) => { await held; return r.fallback() })
    const p = await ctx.newPage()
    await p.goto(ORIGIN, { waitUntil: 'domcontentloaded' })
    await p.waitForTimeout(150)
    const measure = () => p.evaluate(() => ({ wide: document.documentElement.scrollWidth, marks: document.querySelectorAll('.list-payment svg').length }))
    const before = await measure()
    letIn()
    await p.waitForLoadState('load')
    await p.waitForTimeout(100)
    const after = await measure()
    check(before.marks === MARKS, `the footer this check builds shows ${before.marks} payment marks`)
    check(before.wide <= width, `the page is ${before.wide}px wide on a screen of ${width} and slides sideways, until the payment marks' stylesheet comes`)
    check(after.wide <= width, `the page is ${after.wide}px wide on a screen of ${width}`)
    await ctx.close()
  }
} finally {
  await browser.close()
}
done('the payment marks wrap from the start, and no page is wider than its screen while it comes in')
