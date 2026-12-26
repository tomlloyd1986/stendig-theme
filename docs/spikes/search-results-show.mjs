/**
 * The search results page said "3 results" and showed none of them, on every
 * screen and in every language.
 *
 * Found on the staging theme and on the live store, 25 Dec 2026, once phones
 * had a search again. The header brings the cart's stylesheet to every page,
 * and one of its rules hid whatever comes after a loading cover. It was meant
 * for a price in the cart that is being worked out. The search page has a
 * loading cover of its own, and its results come after it.
 *
 * With the results there to see, the label on a story or a page among them
 * was black on black: the theme's labels are all black, and these two alone
 * had kept their dark words.
 *
 * THE BROWSER (Chromium): the search page's own section, with the stylesheets
 * the header brings, and a row of the cart page, whose price still has to give
 * way to the spinner.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/search-results-show.mjs
 */
import { chromium } from 'playwright'
import { between, CHROMIUM, checker, DESK, engine, ORIGIN, page, parts, PHONE, read, serve, settings } from './lib/theme.mjs'

const { check, done } = checker()
const photo = { src: '/photo.svg', width: 1200, height: 1500, aspect_ratio: 0.8, alt: '' }
const PRODUCTS = ['Stendig Calendar 2027', 'V Calendar 2027', 'Hanging Strips (for Stendig)']
  .map((title, i) => ({ object_type: 'product', title, url: `/products/${i}`, price: 7000, available: true, featured_media: photo, media: [photo], variants: [], metafields: {} }))
const STORIES = [{ object_type: 'article', title: 'How to remove a sheet', url: '/blogs/journal/1', image: { src: photo }, published_at: '2026-05-06', author: 'Stendig' }, { object_type: 'page', title: 'Shipping', url: '/pages/shipping' }]
const item = { index: 0, url: '/products/0', url_to_remove: '#', image: photo, quantity: 1, original_line_price: 7000, final_line_price: 7000, properties: [], product: { title: PRODUCTS[0].title, has_only_default_variant: true, selected_or_first_available_variant: { price: 7000 } }, variant: { available: true } }

const section = { id: 'main', settings: Object.fromEntries(parts('sections/main-search.liquid').schema.settings.filter((s) => s.id).map((s) => [s.id, s.default])) }
const e = engine({ settings, section, shop: {}, routes: { root_url: '/', search_url: '/search' } })
e.registerTag('paginate', {
  parse(token, rest) { this.tpls = []; const s = this.liquid.parser.parseStream(rest).on('tag:endpaginate', () => s.stop()).on('template', (t) => this.tpls.push(t)); s.start() },
  * render(ctx, emitter) { ctx.push({ paginate: { pages: 1 } }); yield this.liquid.renderer.renderTemplates(this.tpls, ctx, emitter); ctx.pop() },
})
const brought = await e.parseAndRender(read('sections/header.liquid').split('<style>')[0])
const results = await e.parseAndRender(parts('sections/main-search.liquid').liquid, { search: { performed: true, terms: 'calendar', results: [...PRODUCTS, ...STORIES], results_count: 5, filters: [], sort_by: 'relevance' } })
const row = await e.parseAndRender(between(read('sections/main-cart-items.liquid'), '<tr class="cart-item"', '</tr>'), { item, cart: { items: [item] } })

const browser = await chromium.launch(CHROMIUM)
try {
  for (const [name, device] of [['phone', PHONE], ['desktop', DESK]]) {
    const ctx = await browser.newContext(device)
    await serve(ctx, {
      '/search': page({ template: 'search', body: `${brought}<main>${results}</main>` }),
      '/cart': page({ template: 'cart', body: `${brought}<main><table class="cart-items"><tbody>${row}</tbody></table></main>` }),
      '/photo.svg': () => ({ type: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1500"><rect width="1200" height="1500"/></svg>' }),
    })
    const p = await ctx.newPage()
    const seen = (selector) => p.evaluate((s) => [...document.querySelectorAll(s)].filter((x) => x.checkVisibility({ visibilityProperty: true, opacityProperty: true })).length, selector)

    await p.goto(`${ORIGIN}/search`, { waitUntil: 'load' })
    check(await p.locator('.product-grid > li').count() === 5, `${name}: the page this check builds does not hold five results`)
    const labels = await p.evaluate(() => {
      const light = (c) => c.match(/[\d.]+/g).slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
      return [...document.querySelectorAll('.product-grid .badge')].map((x) => { const s = getComputedStyle(x), [a, b] = [light(s.color), light(s.backgroundColor)].sort((m, n) => n - m); return { says: x.textContent.trim(), contrast: +((a + 0.05) / (b + 0.05)).toFixed(1) } })
    })
    check(labels.length === 2, `${name}: a story and a page carry ${labels.length} labels between them`)
    for (const { says, contrast } of labels) check(contrast >= 4.5, `${name}: the label "${says}" cannot be read, its words against its own black are ${contrast} to 1`)
    for (const [what, selector] of [['name', '.product-grid h3 a'], ['price', '.product-grid .price__regular .price-item'], ['photo', '.product-grid .card:not(.card--search) img']]) {
      const n = await seen(selector)
      check(n === 3, `${name}: a search finds 3 products and the results page shows the ${what} of ${n}`)
    }
    // sorting them covers them for a moment; they do not blink out
    await p.evaluate(() => document.querySelector('.collection').classList.add('loading'))
    check(await seen('.product-grid h3 a') === 3, `${name}: the results vanish while they are being sorted`)
    check(await seen('.collection .loading-overlay') === 1, `${name}: sorting the results shows no cover over them`)

    // the cart keeps what the rule was for
    await p.goto(`${ORIGIN}/cart`, { waitUntil: 'load' })
    const price = '.cart-item__price-wrapper', spinner = '.cart-item .loading-overlay__spinner'
    check(await seen(price) === 1 && await seen(spinner) === 0, `${name}: a row of the cart at rest does not show its price alone`)
    await p.evaluate(() => document.querySelectorAll('.cart-item .loading-overlay').forEach((x) => x.classList.remove('hidden')))
    check(await seen(price) === 0 && await seen(spinner) === 1, `${name}: while a row of the cart is being worked out, its old price stays beside the spinner`)
    await ctx.close()
  }
} finally {
  await browser.close()
}
done('every result shows its photo, name and price, its label can be read, and the cart still hides a price that is being worked out')
