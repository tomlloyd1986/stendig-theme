/**
 * On a slow phone White was pressed and Red was bought, and two taps bought
 * two.
 *
 * Found in the second reading of 26 Dec 2026, before the site review's fixes
 * went live. The buying buttons no longer wait for the page's other scripts
 * (buying-buttons-at-once.mjs), so they can be pressed in the seconds before
 * those arrive. A colour pressed in those seconds was marked and nothing
 * else: the form, the photos and Join waitlist stayed with the first colour,
 * for good. And a press on Add to cart was a plain post with nothing to show
 * for it, so a second tap added a second calendar.
 *
 * The section's own script now takes the marked colour, moves the photos,
 * spins the button that was pressed and lets one press through. The price is
 * left to global.js, which is asked for it as soon as it arrives.
 *
 * THE BROWSER (Chromium): the section's own photos, colours, form and scripts
 * under liquidjs, with the theme's real files held back until the check lets them in.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/pressed-early.mjs
 */
import { chromium } from 'playwright'
import { between, checker, CHROMIUM, engine, hurry, ORIGIN, page, parts, PHONE, serve, stop } from './lib/theme.mjs'

const { check, done } = checker()
const { liquid } = parts('sections/main-product.liquid')
const script = (holding) => { const at = liquid.lastIndexOf('<script>', liquid.indexOf(holding)); return liquid.slice(at, liquid.indexOf('</script>', at) + 9) }
const template = [
  '<div class="page-width"><div class="product grid grid--1-col grid--2-col-tablet">',
  between(liquid, '<div class="grid__item product__media-wrapper">', '</slider-component>'), '</div>',
  '<div class="product__info-wrapper grid__item">', between(liquid, '<variant-radios', '</variant-radios>'), between(liquid, '<product-form class="product-form">', '</product-form>'), '</div></div></div>',
  between(liquid, '<product-modal id=', '</product-modal>'),
  script('window.variantNativeAvailable = {'), script('let var_sel = document.querySelector("variant-radios");'),
].join('')
const styles = between(liquid, '{% style %}', '{% endstyle %}').slice(11, -14)

const NAMES = ['Red', 'Black', 'White'], RED = 1, WHITE = 3
const photo = (id, alt) => ({ id, alt, media_type: 'image', src: `/photo/${id}`, aspect_ratio: 0.8, preview_image: { src: `/photo/${id}`, alt, width: 2048, height: 2560, aspect_ratio: 0.8 } })
const media = NAMES.flatMap((name, c) => [1, 2].map((n) => photo((c + 1) * 10 + n, name)))
const vCalendar = (soldOut) => {
  const variants = NAMES.map((n, i) => ({ id: i + 1, option1: n, options: [n], available: n !== soldOut, featured_media: media[i * 2], metafields: { custom: { oos_warehouses: { value: n === soldOut ? ['uk 3pl'] : [] } } } }))
  return {
    id: 7, title: 'V Calendar 2027', url: '/en-gb/products/v-calendar', media, images: [], variants, selling_plan_groups: null, metafields: { custom: {} },
    options_with_values: [{ name: 'Colour', position: 1, values: NAMES, selected_value: 'Red' }], options_by_name: { Colour: {} }, selected_or_first_available_variant: variants[0],
  }
}

const visit = async (browser, { soldOut, addTakes = 0, after = '', never, hurried } = {}) => {
  const product = vCalendar(soldOut)
  const e = engine({ product, routes: { root_url: '/en-gb', cart_add_url: '/en-gb/cart/add' }, section: { id: 's', settings: {} }, block: { settings: { show_dynamic_checkout: true } } })
  e.options.globals.settings = { ...e.options.globals.settings, warehouses: [{ location: { value: 'UK 3PL' }, domains: { value: ['main', 'gb'] }, is_default: { value: true }, sell_regardless: { value: false } }] }
  const body = (await e.parseAndRender(template, { variantId: 1, variant_images: [], product, product_form_id: 'product-form-s' })).replace('id="product-form"', 'id="product-form-s"')
  const posts = []
  const cart = []
  const take = ({ id, quantity = 1, properties = {} }) => { const line = cart.find((l) => l.variant_id === +id); if (line) line.quantity += +quantity; else cart.push({ key: `${id}:x`, variant_id: +id, quantity: +quantity, properties }) }
  const ctx = await browser.newContext(PHONE)
  const pages = {
    '/en-gb/products/v-calendar': (r, url) => (url.searchParams.has('section_id') ? { type: 'text/html', body: `<div id="price-s">what ${NAMES[url.searchParams.get('variant') - 1]} costs</div>` } : { type: 'text/html', body: page({
      template: 'product', at: '/en-gb', head: '<link rel="stylesheet" href="/assets/section-main-product.css"><link rel="stylesheet" href="/assets/component-loading-overlay.css">', css: styles,
      body: `<main><div id="price-s">what Red costs</div>${body}</main><cart-notification><div id="cart-notification" inert><div id="cart-notification-content"></div></div></cart-notification>
        <script>window.variantStrings = { addToCart: 'Add to cart', soldOut: 'Sold out', unavailable: 'Unavailable' }</script>`,
      scripts: '<script src="/assets/cart-notification.js"></script><script src="/assets/product-form.js"></script>',
    }) }),
    '/en-gb/cart/add': async (r) => {
      const plain = r.isNavigationRequest(), data = r.postData() ?? ''
      const sent = plain ? Object.fromEntries(new URLSearchParams(data)) : JSON.parse(data)
      posts.push({ plain, sent }); take(sent)
      await new Promise((go) => setTimeout(go, addTakes))
      return plain ? { body: `after a plain post to ${sent.return_to ?? 'the cart'}` } : { type: 'application/json', body: { id: +sent.id, sections: {} } }
    },
    '/en-gb/cart.js': () => ({ type: 'application/json', body: { item_count: cart.length, items: cart, attributes: {} } }),
    '/en-gb/cart/change.js': (r) => { const { id, quantity } = JSON.parse(r.postData()); const at = cart.findIndex((l) => l.key === id); if (quantity) cart[at].quantity = quantity; else cart.splice(at, 1); return { type: 'application/json', body: {} } },
    '/en-gb/cart': () => ({ body: 'the checkout' }),
  }
  for (const m of media) pages[`/photo/${m.id}`] = () => ({ type: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2560"></svg>' })
  if (hurried) await hurry(ctx)
  await serve(ctx, pages)
  // the theme's files, for as long as it takes
  let letIn
  const gate = new Promise((go) => { letIn = go })
  await ctx.route(/\/assets\/(global|cart-notification|product-form)\.js/, async (r) => { await gate; return never && /product-form/.test(r.request().url()) ? r.abort() : r.fallback() })
  const p = await ctx.newPage()
  p.on('pageerror', (err) => check(false, `a script on the page threw: ${err.message}`))
  await p.goto(`${ORIGIN}/en-gb/products/v-calendar${after}`, { waitUntil: 'commit' })
  await p.waitForTimeout(700)
  check(!(await p.evaluate(() => !!customElements.get('product-form'))), 'the theme\'s scripts are already in, so this proves nothing')
  return { p, posts, cart, letIn, arrive: () => { letIn(); return p.waitForFunction(() => !!customElements.get('product-form') && document.readyState !== 'loading').then(() => p.waitForTimeout(500)) } }
}
const look = (p) => p.evaluate(() => {
  const seen = (s) => !!document.querySelector(s)?.checkVisibility()
  return {
    marked: document.querySelector('variant-radios input:checked').value, sends: +document.querySelector('#product-form-s [name="id"]').value, address: location.search,
    photos: [...document.querySelectorAll('.product__media-list > li')].filter((li) => li.checkVisibility()).map((li) => +li.dataset.mediaId.split('-')[1]),
    zoom: [...document.querySelectorAll('.product-media-modal__content > [data-media-id]')].filter((x) => x.style.display !== 'none').map((x) => +x.dataset.mediaId),
    add: seen('[name="add"]'), says: document.querySelector('[name="add"] > span').textContent.trim(), buy: seen('.ctm-buy-btn'), waitlist: seen('.custom-join-waitlist-btns'), price: document.getElementById('price-s').textContent,
  }
})
// A finger, which does not wait to see where the press leads as p.tap does.
const touching = async (p, s) => {
  await p.locator(s).scrollIntoViewIfNeeded()
  const b = await p.locator(s).boundingBox()
  return async () => { await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(300) }
}
// On the page a plain post leads to, there to go Back from.
const landed = (p) => p.waitForFunction(() => document.readyState === 'complete' && /after a plain post/.test(document.body.textContent), null, { timeout: 8000 }).then(() => p.waitForTimeout(100), () => {})
const held = (cart) => cart.reduce((n, line) => n + line.quantity, 0)
const colour = (p, name) => p.locator('variant-radios label', { hasText: name }).tap()
const white = (p) => colour(p, 'White')
const same = (a, b) => String(a) === String(b)
const WHITES = [31, 32]

const browser = await chromium.launch(CHROMIUM)
try {
  await Promise.all([
    // nothing pressed: nothing changes, the address included
    (async () => {
      const { p, arrive } = await visit(browser, { after: '?utm_source=mail' })
      const s = await look(p); await arrive(); const t = await look(p)
      for (const [when, x] of [['before', s], ['after', t]]) check(x.sends === RED && same(x.photos, [11, 12]) && x.address === '?utm_source=mail' && x.add, `nobody has pressed anything and, ${when} the scripts arrive, the page is ${JSON.stringify(x)}`)
    })(),

    // White, then Buy it now, both early
    (async () => {
      const { p, posts } = await visit(browser, { after: '?utm_source=mail' })
      await white(p); await p.waitForTimeout(400)
      const s = await look(p)
      check(s.marked === 'White', 'White was pressed and is not marked, so this proves nothing')
      check(same(s.photos, WHITES) && same(s.zoom, WHITES), `White is pressed while the page is still loading and the photos stay on ${s.photos}, not White's ${WHITES}`)
      check(/variant=3/.test(s.address) && /utm_source=mail/.test(s.address), `White is pressed while the page is still loading and the address says "${s.address}": Join waitlist would take down the wrong colour, or the visit lose where it came from`)
      await p.tap('.ctm-buy-btn'); await p.waitForTimeout(500)
      check(posts[0]?.plain && +posts[0].sent.id === WHITE && posts[0].sent.return_to === '/en-gb/checkout', `White is marked and Buy it now sends ${NAMES[posts[0]?.sent.id - 1]} to ${posts[0]?.sent.return_to}`)
    })(),

    // White early, and the rest once the scripts are in
    (async () => {
      const { p, posts, arrive } = await visit(browser)
      await white(p); await arrive()
      const s = await look(p)
      check(s.sends === WHITE, `White was pressed while the page was loading: it is still marked, and the order would still say ${NAMES[s.sends - 1]}`)
      check(same(s.photos, WHITES), `White was pressed while the page was loading and the photos went back to ${s.photos}`)
      check(s.price === 'what White costs', `White was pressed while the page was loading and the price still says ${s.price}`)
      await p.tap('[name="add"]'); await p.waitForTimeout(500)
      check(posts.length === 1 && !posts[0].plain && +posts[0].sent.id === WHITE, `White is marked and Add to cart adds ${NAMES[posts[0]?.sent.id - 1]}`)
      // and the ordinary way still works, back to Red
      await p.locator('variant-radios label', { hasText: 'Red' }).tap(); await p.waitForTimeout(600)
      const t = await look(p)
      check(t.sends === RED && same(t.photos, [11, 12]) && t.address === '?variant=1' && t.add, `Red pressed afterwards: ${JSON.stringify(t)}`)
    })(),

    // a colour that has sold out
    (async () => {
      const { p, arrive } = await visit(browser, { soldOut: 'White' })
      check((await look(p)).add, 'Red is in stock and cannot be bought, so this proves nothing')
      await white(p); await p.waitForTimeout(400)
      const s = await look(p); await arrive(); const t = await look(p)
      for (const [when, x] of [['before', s], ['after', t]]) check(x.waitlist && !x.add && !x.buy, `White has sold out and is pressed: ${when} the scripts arrive the page ${x.add ? 'still offers Add to cart' : 'shows no Join waitlist'}`)
    })(),

    // and the other way: a link to a colour that has sold out, and one that has not
    (async () => {
      const { p, posts, arrive } = await visit(browser, { soldOut: 'Red' })
      const r = await look(p)
      check(r.waitlist && !r.add && r.says !== 'Add to cart', 'Red has sold out and can be bought, so this proves nothing')
      await white(p); await p.waitForTimeout(400)
      const s = await look(p); await arrive(); const t = await look(p)
      for (const [when, x] of [['before', s], ['after', t]]) check(x.add && x.buy && !x.waitlist && x.says === 'Add to cart', `White can be bought and is pressed: ${when} the scripts arrive the page ${x.add ? `has a button that adds it to the cart and reads "${x.says}"` : 'offers no Add to cart'}`)
      check(t.price === 'what White costs', `White is pressed and the page goes on saying ${t.price}`)
      await p.tap('[name="add"]'); await p.waitForTimeout(500)
      check(posts.length === 1 && +posts[0].sent.id === WHITE, `White is marked and Add to cart adds ${NAMES[posts[0]?.sent.id - 1]}`)
    })(),

    // two taps, and a third much later. (Once a post is under way the browser
    // stops fetching the page's scripts, so there is only the section's own.)
    ...['[name="add"]', '.ctm-buy-btn'].map(async (button) => {
      const { p, cart } = await visit(browser, { addTakes: 6000 })
      const finger = await touching(p, button)
      await finger(); await finger(); await p.waitForTimeout(3000); await finger()
      check(held(cart) === 1, `${button === '.ctm-buy-btn' ? 'Buy it now' : 'Add to cart'} tapped again while the page is loading: the cart holds ${held(cart)}`)
    }),

    // the press shows; and some browsers show a page they come Back to as it was left
    ...['[name="add"]', '.ctm-buy-btn'].map(async (button) => {
      const name = button === '.ctm-buy-btn' ? 'Buy it now' : 'Add to cart'
      const { p, posts, arrive } = await visit(browser)
      await p.evaluate(() => addEventListener('submit', (e) => e.preventDefault()))
      await (await touching(p, button))()
      const ring = await p.evaluate((b) => { const e = document.querySelector(b), r = e.querySelector('.spinner .path'), box = r.getBoundingClientRect(), all = e.getBoundingClientRect(); return { seen: r.checkVisibility(), wide: Math.round(box.width), inside: box.width > 8 && box.width < 30 && box.left > all.left && box.right < all.right && box.top > all.top && box.bottom < all.bottom, spinning: document.querySelectorAll('.loading').length } }, button)
      check(ring.seen && ring.inside && ring.spinning === 1, `${name} is pressed while the page is loading and nothing shows that it was (${JSON.stringify(ring)})`)
      await arrive(); await (await touching(p, button))()
      check(!posts.length, `${name} is still working on the first press and product-form.js, just in, adds another`)
      await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
      check(!(await p.evaluate(() => !!document.querySelector('.loading, [type="submit"][aria-disabled], .loading-overlay__spinner:not(.hidden)'))), `back on the page, ${name} is still spinning and cannot be pressed`)
    }),

    // pressed, and the browser's Stop: the buttons come back, though not at once
    (async () => {
      const { p, posts } = await visit(browser, { addTakes: 6000, hurried: true })
      const finger = await touching(p, '.ctm-buy-btn')
      await finger(); await stop(p); await p.waitForTimeout(700); await finger()
      check(posts.length === 1, `pressed while the page is loading, and again a second later: it is sent ${posts.length} times`)
      await p.waitForTimeout(2500); await finger(); await p.waitForTimeout(300)
      check(posts.length === 2, 'Buy it now is pressed while the page is loading, then Stop, and half a minute later both buttons are still dead')
    })(),

    // White bought early, Back, and Red added early: the cart page has shown both, and both stay
    (async () => {
      const { p, cart, letIn, arrive } = await visit(browser)
      await white(p); await p.tap('.ctm-buy-btn'); await landed(p)
      await p.goBack({ waitUntil: 'commit' }); await p.waitForTimeout(700)
      await colour(p, 'Red'); await p.tap('[name="add"]'); await landed(p)
      const says = () => cart.map((l) => `${l.quantity} x ${NAMES[l.variant_id - 1]}`).join(' and ')
      check(says() === '1 x White and 1 x Red', `Add to cart left the cart with ${says()}, so this proves nothing`)
      letIn(); await p.goBack({ waitUntil: 'commit' }); await arrive()
      await colour(p, 'Red'); await p.waitForTimeout(300); await (await touching(p, '.ctm-buy-btn'))()
      await p.waitForFunction(() => /the checkout/.test(document.body.textContent), null, { timeout: 5000 }).catch(() => {})
      check(says() === '1 x White and 2 x Red', `the cart page showed White and Red, Buy it now was pressed for Red, and the checkout holds ${says()}`)
    })(),

    // Buy it now early, Back, and again: once the scripts are there, and before
    ...['once the page has loaded', 'before the page has loaded', 'and product-form.js never arrives'].map(async (when) => {
      const never = /never/.test(when)
      const { p, cart, letIn, arrive } = await visit(browser, { never })
      await white(p); await p.tap('.ctm-buy-btn'); await landed(p)
      check(/after a plain post/.test(await p.textContent('body')), 'Buy it now never left the page, so this proves nothing')
      if (when.startsWith('once')) letIn()
      await p.goBack({ waitUntil: 'commit' })
      if (when.startsWith('once')) await arrive()
      else {
        await p.waitForTimeout(700)
        check(!(await p.evaluate(() => !!customElements.get('product-form'))), 'the scripts are already in, so this proves nothing')
      }
      await (await touching(p, '.ctm-buy-btn'))()
      letIn()
      await p.waitForFunction(() => /the checkout|after a plain post/.test(document.body.textContent), null, { timeout: 8000 }).catch(() => {})
      check(/the checkout|after a plain post/.test(await p.textContent('body')), `Buy it now pressed early, Back, and pressed again ${when}: it never reaches the checkout`)
      if (never) return // nothing on the page can take the first one out
      check(cart.length === 1 && cart[0].quantity === 1, `Buy it now pressed early, Back, and pressed again ${when}: the checkout holds ${cart.map((l) => `${l.quantity} x ${NAMES[l.variant_id - 1]}`).join(' and ')}`)
    }),
  ])
} finally {
  await browser.close()
}
done('a colour pressed while the page is loading is the one shown, bought and waited for; the button shows it was pressed; however many taps, one calendar')
