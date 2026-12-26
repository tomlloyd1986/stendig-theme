/**
 * Search did nothing on a phone, and was missing altogether on a tablet held
 * upright.
 *
 * Found in the site review of 24 Dec 2026. Tapping Menu and then Search on
 * stendigcalendars.com shut the menu and showed nothing, for two reasons that
 * each hid the other:
 *
 *  1. The menu's Search row opens the box by pressing the hidden "Search"
 *     word. The same tap then carried on up to the page, where the box's own
 *     "a tap outside shuts me" took it for one, and shut it again.
 *  2. base.css hides the search below 990px on any header without Dawn's own
 *     menu, and out-specified the header's rule to show it. So from 750px to
 *     989px, where the bar has no Menu, there was no search of any kind.
 *
 * With both put right the box was 76px wide and its suggestions ran off the
 * screen: the row it sits in is moved by a transform, which made that row the
 * box's frame. So up to 989px the box takes the whole bar. And with one more
 * word on an upright tablet's bar the logo was squeezed, by a third in German
 * and to almost nothing beside a long country name: now the gaps close up and
 * the country is cut short first.
 *
 * THE BROWSER (Chromium): the whole header section under liquidjs, with the
 * theme's own styles and scripts, on the home page (where the bar floats over
 * the hero) and on an ordinary one, tapped as a shopper taps it.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/phone-search.mjs
 */
import { chromium } from 'playwright'
import { between, CHROMIUM, checker, DESK, engine, ORIGIN, page, parts, PHONE, read, serve, settings } from './lib/theme.mjs'

const { check, done } = checker()
const header = parts('sections/header.liquid')
const UK = { name: 'United Kingdom', iso_code: 'GB', currency: { iso_code: 'GBP' }, market: { handle: 'gb' } }
const US = { name: 'United States', iso_code: 'US', currency: { iso_code: 'USD' }, market: { handle: 'us' } }
const EN = { iso_code: 'en', endonym_name: 'English' }
const globals = (home, { lang = 'en', country = US, labels = {} } = {}) => ({
  lang,
  section: { id: 'header', settings: { ...settings.sections.header.settings, ...labels, logo: { src: '/logo.png', width: 700, height: 101, alt: 'Stendig Calendars' }, altlogo: null, journal_url: '/blogs/journal', resources_menu: null } },
  localization: { country, language: EN, available_languages: [EN], available_countries: [UK, US], market: { handle: 'us' } },
  request: { page_type: home ? 'index' : 'page' },
  routes: { root_url: '/', search_url: '/search', cart_url: '/cart', all_products_collection_url: '/collections/all' },
  cart: { item_count: 0 }, shop: { name: 'Stendig Calendars' },
})

const products = ['Stendig Calendar 2027', 'V Calendar 2027', 'Hanging Strips (for Stendig)', 'The Stendig Calendar Wall Mounting Rail'].map((title, i) => ({
  title, url: `/products/p${i}`, price: 7000, price_min: 7000, price_max: 7000, available: true, variants: [], featured_media: { src: '/p.png', alt: title, preview_image: { aspect_ratio: 0.8 } },
}))
const suggestions = async (q) => `<div id="shopify-section-predictive-search">${await engine({ predictive_search: { performed: true, terms: q, resources: { products } }, search: { results_count: 4 } }).parseAndRender(parts('sections/predictive-search.liquid').liquid)}</div>`

// A keyboard covers the page without shrinking the window: only the visual
// viewport knows, so the check stands one in that it can shrink.
const KEYBOARD = 336
const viewport = `window.__kb = 0; const vv = new EventTarget();
Object.defineProperties(vv, { height: { get: () => innerHeight - window.__kb }, width: { get: () => innerWidth }, offsetTop: { get: () => 0 }, scale: { get: () => 1 } });
Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });`

// The picker's own styles, after the header as in the layout, take its link
// off the bar on a phone.
const PICKER = between(read('snippets/location-picker.liquid'), '<style>', '</style>')
const html = async (home, words) => page({
  template: home ? 'index' : 'page',
  head: `<script>${viewport}</script>`,
  body: `<div id="shopify-section-announcement-bar" class="shopify-section"></div>
    <div id="shopify-section-header" class="shopify-section section-header">${await engine(globals(home, words)).parseAndRender(header.liquid)}</div>
    ${PICKER}
    <main style="height:3000px;background:#ddd">The page</main>`,
  scripts: `<link rel="stylesheet" href="/assets/component-predictive-search.css"><script src="/assets/predictive-search.js"></script><script>${header.js}</script>`,
})

const box = (p, s) => p.evaluate((s) => { const e = document.querySelector(s); if (!e || !e.checkVisibility()) return null; const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width } }, s)
const seen = (p, s) => p.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!at && (e.contains(at) || at.contains(e)) }, s)

const browser = await chromium.launch(CHROMIUM)
try {
  const home = await html(true), inner = await html(false)
  // German has the longest words; the live store's own, from Translate & Adapt
  const german = (name) => html(false, { lang: 'de', country: { ...UK, name }, labels: { collection_label: 'Kollektion', resources_label: 'Wissenswertes' } })
  const germany = await german('Deutschland'), emirates = await german('Vereinigte Arabische Emirate')
  const visit = async (options, path) => {
    const ctx = await browser.newContext(options)
    await serve(ctx, { '/': home, '/pages/shipping': inner, '/de': germany, '/de-long': emirates, '/logo.png': () => ({ type: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="26"/>' }), '/search/suggest': async (r, url) => ({ body: await suggestions(url.searchParams.get('q')) }), '/search': '<!doctype html><title>results</title>' })
    const p = await ctx.newPage()
    p.on('pageerror', (e) => check(false, `a script on ${path} threw: ${e.message}`))
    await p.goto(ORIGIN + path)
    await p.waitForTimeout(150)
    return p
  }

  for (const path of ['/', '/pages/shipping']) {
    const where = `on a phone, on ${path === '/' ? 'the home page' : 'an ordinary page'},`
    let p = await visit(PHONE, path)
    await p.tap('.st-mmenu__toggle')
    await p.tap('.st-mmenu__searchrow')
    await p.waitForTimeout(400)
    const field = await box(p, '#Search-In-Modal')
    if (!check(field && field.width > 0, `${where} tapping Menu and then Search does nothing: there is no search box on the screen`)) continue
    check(field.width >= 300 && field.left >= 0 && field.right <= 390, `${where} the search box is ${Math.round(field.width)}px wide, from ${Math.round(field.left)}px to ${Math.round(field.right)}px`)
    check(await seen(p, '#Search-In-Modal'), `${where} something covers the search box`)
    check(await p.evaluate(() => document.activeElement.id) === 'Search-In-Modal', `${where} the search box is not ready to type in`)
    const close = await box(p, '.search-modal__close-button')
    check(close && close.left >= field.right - 0.5 && close.right <= 390, `${where} the ✕ is not beside the box: it runs from ${Math.round(close?.left)}px to ${Math.round(close?.right)}px, the box ends at ${Math.round(field.right)}px`)

    // raising the keyboard can scroll the page a little; the box must stay
    await p.evaluate(() => { const b = document.body; b.classList.remove('overflow-hidden'); scrollTo(0, 220); b.classList.add('overflow-hidden') })
    await p.waitForTimeout(700)
    check((await box(p, '#Search-In-Modal'))?.top >= 0, `${where} a scroll as the keyboard comes up shuts the search box`)
    await p.evaluate((kb) => { window.__kb = kb; visualViewport.dispatchEvent(new Event('resize')) }, KEYBOARD)

    await p.fill('#Search-In-Modal', 'stendig')
    await p.waitForTimeout(500)
    const list = await box(p, '.predictive-search--header')
    check(list && list.left >= 0 && list.right <= 390.5 && list.width >= 385, `${where} the suggestions run from ${Math.round(list?.left)}px to ${Math.round(list?.right)}px on a 390px screen`)
    const cut = await p.evaluate(() => [...document.querySelectorAll('.predictive-search__item-heading, .predictive-search__item--term')].filter((e) => e.getBoundingClientRect().right > innerWidth || e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim()))
    check(cut.length === 0, `${where} these suggestions are cut off: ${cut.join('; ')}`)
    check(list && list.bottom <= 844 - KEYBOARD + 0.5, `${where} with the keyboard up the suggestions reach ${Math.round(list?.bottom)}px, behind the keyboard at ${844 - KEYBOARD}px`)
    const last = await p.evaluate(() => { const l = document.querySelector('.predictive-search--header'); l.scrollTop = 9999; const r = [...l.querySelectorAll('li')].pop().getBoundingClientRect(); return r.bottom })
    check(last <= 844 - KEYBOARD + 0.5, `${where} with the keyboard up the last suggestion cannot be reached: it ends at ${Math.round(last)}px`)
    check(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, `${where} the open search makes the page scroll sideways`)

    // the ✕ shuts it and hands the focus to Menu
    await p.tap('.search-modal__close-button')
    await p.waitForTimeout(150)
    check(await box(p, '#Search-In-Modal') === null, `${where} the ✕ does not shut the search box`)
    check(await p.evaluate(() => document.activeElement.classList.contains('st-mmenu__toggle')), `${where} shutting the search box leaves the focus nowhere`)
    check(!(await p.evaluate(() => document.body.classList.contains('overflow-hidden'))), `${where} the page cannot scroll once the search box is shut`)

    // open again, a tap on the page shuts it, and Enter goes to the results
    const reopen = async () => { await p.tap('.st-mmenu__toggle'); await p.tap('.st-mmenu__searchrow'); await p.waitForTimeout(250) }
    await reopen()
    check(await box(p, '#Search-In-Modal'), `${where} Search opens once and not again`)
    await p.touchscreen.tap(195, 700)
    await p.waitForTimeout(150)
    check(await box(p, '#Search-In-Modal') === null, `${where} a tap on the page does not shut the search box`)
    await reopen()
    await p.fill('#Search-In-Modal', 'strips')
    await Promise.all([p.waitForURL('**/search?**'), p.press('#Search-In-Modal', 'Enter')])
    check(new URL(p.url()).searchParams.get('q') === 'strips', `${where} Enter does not search`)
    await p.context().close()
  }

  for (const width of [750, 820, 989]) {
    const where = `on a ${width}px screen (a tablet held upright)`
    const p = await visit({ viewport: { width, height: 1100 }, hasTouch: true }, '/pages/shipping')
    const word = await box(p, '.st-header__search summary')
    if (!check(word, `${where} there is no search anywhere on the page`)) continue
    const gaps = await p.evaluate(() => { const r = ['.header__heading-logo', '.st-header__collection', '.st-location__toggle', '.st-resources__toggle', '.st-header__search summary', '.st-header__cart'].map((s) => document.querySelector(s).getBoundingClientRect()); return r.slice(1).map((b, i) => b.left - r[i].right) })
    check(Math.min(...gaps) >= 12, `${where} the words on the bar run into each other (gaps ${gaps.map(Math.round).join(', ')})`)
    await p.tap('.st-header__search summary')
    await p.waitForTimeout(300)
    await p.fill('#Search-In-Modal', 'stendig')
    await p.waitForTimeout(500)
    const field = await box(p, '#Search-In-Modal'), list = await box(p, '.predictive-search--header')
    check(field && field.width >= 400 && field.right <= width, `${where} the search box is ${Math.round(field?.width)}px wide`)
    check(list && list.left >= 0 && list.right <= width, `${where} the suggestions run from ${Math.round(list?.left)}px to ${Math.round(list?.right)}px`)
    await p.context().close()
  }

  // the words give way on a narrow bar, never the logo
  for (const [path, country] of [['/pages/shipping', 'in English'], ['/de', 'in German'], ['/de-long', 'in German with a long country name']]) {
    const p = await visit({ viewport: { width: 750, height: 1100 }, hasTouch: true }, path)
    for (const width of [750, 768, 800, 819, 820, 989]) {
      const where = `on a ${width}px screen, ${country},`
      await p.setViewportSize({ width, height: 1100 })
      const bar = await p.evaluate(() => ['.header__heading-logo', '.st-header__collection', '.st-location__toggle', '.st-resources__toggle', '.st-header__search summary', '.st-header__cart'].map((s) => { const e = document.querySelector(s), r = e.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width, cut: e.scrollWidth > e.clientWidth + 1 } }))
      check(Math.round(bar[0].width) === 180, `${where} the logo is squeezed to ${Math.round(bar[0].width)}px of its 180px`)
      const gaps = bar.slice(1).map((b, i) => b.left - bar[i].right)
      check(Math.min(...gaps) >= 11.5, `${where} the words on the bar run into each other (gaps ${gaps.map(Math.round).join(', ')})`)
      check(bar[5].right <= width - 20 + 0.5, `${where} the cart runs off the bar, to ${Math.round(bar[5].right)}px`)
      check(!bar.some((b, i) => i !== 2 && b.cut), `${where} a word other than the country is cut short`)
      check(bar[2].width >= 100, `${where} only ${Math.round(bar[2].width)}px of the country is left`)
    }
    await p.context().close()
  }

  // the desk is as it was: the word on the bar opens a box beside it
  const p = await visit(DESK, '/pages/shipping')
  check(await box(p, '.st-header__search summary'), 'on a desktop the Search word is gone from the bar')
  await p.click('.st-header__search summary')
  await p.waitForTimeout(300)
  check((await box(p, '#Search-In-Modal'))?.width > 150, 'on a desktop Search does not open')
  await p.keyboard.press('Escape')
  await p.waitForTimeout(150)
  check(await box(p, '#Search-In-Modal') === null, 'on a desktop Escape does not shut the search box')
  check(await p.evaluate(() => document.activeElement.tagName) === 'SUMMARY', 'on a desktop shutting the search box does not hand the focus back to Search')
} finally {
  await browser.close()
}
done('on a phone and an upright tablet Search opens across the bar, stays open, takes typing, shows every suggestion above the keyboard, and shuts; no tablet squeezes the logo; the desktop is as it was')
