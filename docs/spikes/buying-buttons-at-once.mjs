/**
 * On a slow phone there was no Add to cart for about 7 seconds.
 *
 * Found in the site review of 24 Dec 2026. The buying buttons are hidden in
 * the stylesheet, and the script that shows them (or Join waitlist) waited
 * for the page's every other script to arrive first, although all it reads
 * is printed in the page above it. It runs where it stands now, and again
 * once the rest has arrived.
 *
 * And a date pressed in those seconds was thrown away: the second look put
 * the first date back.
 *
 * THE BROWSER (Chromium): the section's own form and its own availability
 * script under liquidjs, on a page whose other script takes two seconds.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/buying-buttons-at-once.mjs
 */
import { chromium } from 'playwright'
import { between, checker, CHROMIUM, engine, ORIGIN, page, PHONE, read, serve } from './lib/theme.mjs'

const { check, done } = checker()
const section = read('sections/main-product.liquid')
const LATE = 2000

const visit = async (browser, { out = [], dates = ['7 Jan', 'By Xmas'] } = {}) => {
  const product = {
    id: 1, title: 'Stendig Calendar 2027', selling_plan_groups: null, variants: [{ id: 11, available: true, metafields: { custom: {} } }],
    selected_or_first_available_variant: { id: 11, available: true }, metafields: { custom: { oos_warehouses: { value: out } } },
  }
  const wh = { location: { value: 'UK 3PL' }, domains: { value: ['main', 'gb'] }, is_default: { value: true }, sell_regardless: { value: false } }
  const e = engine({ product, routes: { root_url: '/en-gb', cart_add_url: '/en-gb/cart/add' }, section: { id: 's' }, block: { settings: { show_dynamic_checkout: true } } })
  e.options.globals.settings = { ...e.options.globals.settings, warehouses: [wh] }
  const render = (src) => e.parseAndRender(src, { product_form_id: 'product-form' })
  const styles = between(section, '{% style %}', '{% endstyle %}').replace(/\{%[^%]*%\}/g, '')
  const buttons = await render(between(section, '<product-form class="product-form">', '</product-form>'))
  const script = await render(section.slice(section.lastIndexOf('<script>', section.indexOf('window.variantNativeAvailable = {')), section.indexOf('</script>', section.indexOf('window.variantNativeAvailable = {')) + 9))
  const pills = dates.length ? `<div class="delivery-date-wrapper-custom"><input type="hidden" id="delivery-date-input-custom">${dates.map((d, i) => `<button type="button" class="delivery-date-button-custom${i ? '' : ' active-custom'}" data-date="${d}">${d}</button>`).join('')}</div>` : ''
  const ctx = await browser.newContext(PHONE)
  await serve(ctx, {
    '/en-gb/products/stendig-calendar': page({ template: 'product', at: '/en-gb', head: `<script src="/late.js" defer></script>`, css: styles, body: `<main>${pills}${buttons}</main>${script}` }),
    '/late.js': () => new Promise((r) => setTimeout(() => r({ type: 'text/javascript', body: 'window.lateIsHere = true' }), LATE)),
  })
  const p = await ctx.newPage()
  p.on('pageerror', (err) => check(false, `a script on the page threw: ${err.message}`))
  await p.goto(ORIGIN + '/en-gb/products/stendig-calendar', { waitUntil: 'commit' })
  await p.waitForTimeout(700)
  return p
}
const look = (p) => p.evaluate(() => {
  const seen = (s) => { const e = document.querySelector(s); return !!e && e.checkVisibility() }
  return {
    late: !!window.lateIsHere, add: seen('[name="add"]'), ready: document.querySelector('[name="add"]')?.disabled === false,
    buy: seen('.ctm-buy-btn'), wallet: seen('.custom-payment-btn'), waitlist: seen('.custom-join-waitlist-btns'), date: document.getElementById('delivery-date-input-final')?.value,
  }
})

const browser = await chromium.launch(CHROMIUM)
try {
  const [inStock, soldOut, noDates] = await Promise.all([visit(browser), visit(browser, { out: ['uk 3pl'] }), visit(browser, { dates: [] })])

  let s = await look(inStock)
  check(!s.late, 'the slow script is already in, so this proves nothing')
  check(s.add && s.buy, 'the page is there and there is no Add to cart on it: it waits for every other script to arrive')
  check(s.ready, 'Add to cart is there but cannot be pressed')
  check(s.wallet, 'the Apple Pay / Shop Pay button has gone')
  check(s.date === '7 Jan', `the date that goes with the order is "${s.date}", not the first one offered`)
  await inStock.tap('.delivery-date-button-custom:nth-of-type(2)')

  s = await look(soldOut)
  check(s.waitlist && !s.add && !s.buy && !s.wallet, `sold out: the page ${s.add ? 'offers Add to cart' : 'shows neither Add to cart nor Join waitlist'} until every other script has arrived`)
  s = await look(noDates)
  check(s.add && s.ready, 'a product with no dates to choose has no Add to cart until every other script has arrived')

  await inStock.waitForTimeout(LATE)
  s = await look(inStock)
  check(s.late, 'the slow script never arrived')
  check(s.add && s.buy && s.ready, 'the buttons went away again once the other scripts had arrived')
  check(s.date === 'By Xmas', `a date chosen while the page was still loading was thrown away: the order would say "${s.date}"`)
  check(await inStock.evaluate(() => document.querySelector('.active-custom').dataset.date) === s.date, 'the date marked is not the date that goes with the order')
  s = await look(soldOut)
  check(s.waitlist && !s.add, 'sold out: Join waitlist went away once the other scripts had arrived')
} finally {
  await browser.close()
}
done('Add to cart, Buy it now and the wallet button, or Join waitlist, are there without waiting for the other scripts, and a date chosen meanwhile is kept')
