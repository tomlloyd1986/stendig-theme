/**
 * Every page on a desktop jumped down as the logo arrived.
 *
 * Found in the site review of 24 Dec 2026. The logo is as wide as its box
 * and its box is as wide as the logo, so until the file was there it was
 * nothing by nothing, and the bar was only as tall as its words. The file
 * was also marked to wait for the layout. Its width is stated now, and it is
 * asked for with the rest of the page.
 *
 * With the rest of the page was still last: a browser puts a picture behind
 * every script until told otherwise, and a slow phone showed a blank corner
 * for four seconds. It is asked for ahead of them, and is there by 2.2.
 *
 * And on a phone its room was taken. The rule that keeps the country off a
 * phone's bar came with the picker, at the end of the page, and until then
 * the country stood beside Cart and squeezed the logo to under half its size.
 * The bar has that rule itself now.
 *
 * THE BROWSER (Chromium): the whole header section under liquidjs, with the
 * logo's file held back, measured before and after it comes, and without the
 * picker, which is still to come.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/logo-keeps-its-room.mjs
 */
import { chromium } from 'playwright'
import { checker, CHROMIUM, engine, ORIGIN, page, parts, serve, settings } from './lib/theme.mjs'

const { check, done } = checker()
const header = parts('sections/header.liquid')
const saved = settings.sections.header.settings
const US = { name: 'United States', iso_code: 'US', currency: { iso_code: 'USD' }, market: { handle: 'us' } }, CA = { name: 'Canada', iso_code: 'CA', currency: { iso_code: 'CAD' }, market: { handle: 'ca' } }
const EN = { iso_code: 'en', endonym_name: 'English' }
const html = async (home) => page({
  template: home ? 'index' : 'page',
  body: `<div id="shopify-section-header" class="shopify-section section-header">${await engine({
    section: { id: 'header', settings: { ...saved, logo: { src: '/logo.svg', width: 700, height: 101, alt: 'Stendig Calendars' }, altlogo: null, resources_menu: null } },
    localization: { country: US, language: EN, available_languages: [EN], available_countries: [US, CA], market: US.market },
    request: { page_type: home ? 'index' : 'page' }, cart: { item_count: 0 }, shop: { name: 'Stendig Calendars' },
    routes: { root_url: '/', search_url: '/search', cart_url: '/cart', all_products_collection_url: '/collections/all' },
  }).parseAndRender(header.liquid)}</div><main style="height: 2000px">The page</main>`,
  scripts: `<script>${header.js}</script>`,
})
const PARTS = { 'the page': 'main', 'the logo': '.header__heading-logo', Collection: '.st-header__collection', Cart: '.st-header__cart', Menu: '.st-mmenu__toggle' }
const measure = (p) => p.evaluate((parts) => Object.fromEntries(Object.entries(parts).map(([name, s]) => {
  const e = document.querySelector(s), r = e.getBoundingClientRect()
  return [name, e.checkVisibility() ? [r.left, r.top, r.width, r.height].map(Math.round) : null]
})), PARTS)

const browser = await chromium.launch(CHROMIUM)
try {
  const home = await html(true), inner = await html(false)
  for (const width of [320, 390, 820, 1440]) for (const [path, where] of [['/', 'the home page'], ['/pages/shipping', 'an ordinary page']]) {
    const ctx = await browser.newContext({ viewport: { width, height: 800 } })
    let arrive
    const held = new Promise((r) => { arrive = r })
    await serve(ctx, { '/': home, '/pages/shipping': inner, '/logo.svg': async () => { await held; return { type: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="26"/>' } } })
    const p = await ctx.newPage()
    const cdp = await ctx.newCDPSession(p)
    let rank
    await cdp.send('Network.enable')
    cdp.on('Network.requestWillBeSent', ({ request }) => { if (new URL(request.url).pathname === '/logo.svg') rank ??= request.initialPriority })
    await p.goto(ORIGIN + path, { waitUntil: 'domcontentloaded' })
    await p.waitForTimeout(150)
    const before = await measure(p)
    arrive()
    await p.waitForFunction(() => document.querySelector('.header__heading-logo').naturalWidth > 0)
    await p.waitForTimeout(100)
    const after = await measure(p)
    for (const name of Object.keys(PARTS)) {
      const was = before[name], is = after[name]
      const moved = was && is ? Math.max(...[0, 1].map((i) => Math.abs(is[i] - was[i]))) : 0
      check(moved === 0, `${where}, ${width}px wide: ${name} jumps ${moved}px when the logo arrives`)
    }
    check(rank === 'High', `${where}, ${width}px wide: the browser ranks the logo ${rank}, behind every script, and its corner stays blank until they are in`)
    const country = await p.locator('.st-location__toggle').isVisible()
    check(country === width >= 750, `${where}, ${width}px wide: the country ${country ? 'stands on the bar until the end of the page is in, and takes the logo\'s room' : 'is not on the bar'}`)
    // the narrowest phones have always squeezed it, in proportion
    const [w, h] = after['the logo'].slice(2)
    check(w === (width < 375 ? 158 : saved.logo_width) && h === Math.round((w * 101) / 700), `${where}, ${width}px wide: the logo is drawn ${w} by ${h}`)
    await ctx.close()
  }
} finally {
  await browser.close()
}
done('the logo has its room before its file is there, nothing moves when it comes, and it is asked for ahead of the scripts')
