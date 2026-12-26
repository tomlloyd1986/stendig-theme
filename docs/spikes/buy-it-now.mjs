/**
 * "Buy it now" only added to the cart.
 *
 * Found in the site review of 24 Dec 2026, and noted in the theme's own
 * comments before that. The button carried one class and its handler looked
 * for another, so being a bare button inside the product form it submitted
 * as an ordinary Add to cart and opened the cart panel.
 *
 * It adds, with the date and the number chosen, and then goes to the
 * checkout the way the cart panel's own Checkout button does: a post to the
 * cart. The market stamp goes in that post (layout/theme.liquid), because
 * the write that normally carries it comes a moment too late. The button
 * also names the checkout as `return_to`, which is where Shopify goes after
 * a plain form post, so a press before the script has arrived gets there too.
 * (Asked of the store on 25 Dec 2026: /en-gb, /de and the bare domain each
 * answer that post with their own /checkout, and the cart post saves the
 * attributes sent with it.)
 *
 * And it is one purchase however often it is pressed. In the second reading
 * of 26 Dec 2026, Back from the checkout and pressed again it sent two
 * calendars, one for each date when another had been chosen. What its last
 * press added comes out first, and nothing else in the cart is touched.
 * Once Add to cart has shown the shopper the cart with that one in it, it
 * stays: Red bought, Black added and Black bought used to lose the Red one.
 * And Stop, pressed on the way to the checkout, left both buttons dead.
 *
 * THE BROWSER (Chromium): the section's own form with the theme's own
 * product-form.js and cart-notification.js, against a scripted cart.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/buy-it-now.mjs
 */
import { chromium } from 'playwright'
import { between, checker, CHROMIUM, engine, hurry, ORIGIN, page, PHONE, read, serve, stop } from './lib/theme.mjs'

const { check, done } = checker()
const form = between(read('sections/main-product.liquid'), '<product-form class="product-form">', '</product-form>')
const stamp = between(read('layout/theme.liquid'), '/* st-market-stamp-start */', '/* st-market-stamp-end */')
const resolver = between(read('snippets/market-context.liquid'), '<script>', '</script>').slice(8, -9)
const count = (n) => `<div class="shopify-section"><span class="st-header__cart-count">${n}</span></div>`

// A cart that keeps what it is sent, a line to each variant and date, from a
// store with `left` of everything.
const basket = (left = 100, ...lines) => {
  const line = (id, date, quantity) => ({ key: `${id}:${date}`, variant_id: +id, quantity, properties: date ? { 'Delivery Date': date } : {} })
  const cart = { lines: lines.map((l) => line(...l)), says: () => cart.lines.map((l) => `${l.quantity} x ${l.key}`).join(' and ') || 'nothing' }
  const add = (r) => {
    const { id, quantity, properties } = JSON.parse(r.postData())
    const inCart = cart.lines.filter((l) => l.variant_id === +id).reduce((n, l) => n + l.quantity, 0)
    if (inCart + +quantity > left) return { status: 422, body: { status: 422, description: 'You can\'t add more to the cart.' } }
    const more = line(id, properties['Delivery Date'], +quantity), same = cart.lines.find((l) => l.key === more.key)
    if (same) same.quantity += more.quantity; else cart.lines.push(more)
    return { body: { id: +id, sections: {} } }
  }
  const change = (r) => {
    const { id, quantity } = JSON.parse(r.postData())
    cart.lines = cart.lines.map((l) => (l.key === id ? { ...l, quantity } : l)).filter((l) => l.quantity)
    return { type: 'application/json', body: {} }
  }
  return Object.assign(cart, { add, change })
}

const visit = async (browser, { at = '/en-gb', cart, checkout = () => {}, hurried, add = () => ({ body: { id: 11, sections: { 'cart-notification-product': '<div class="shopify-section">1 calendar</div>', 'cart-icon-bubble': count(1) } } }), scripts = true } = {}) => {
  if (cart) add = cart.add
  const product = { id: 1, title: 'Stendig', selling_plan_groups: null, variants: [{ id: 11 }], selected_or_first_available_variant: { id: 11, available: true } }
  const e = engine({ product, routes: { root_url: at || '/', cart_add_url: `${at}/cart/add` }, block: { settings: { show_dynamic_checkout: true } } })
  const js = [resolver, `(${'function () {'}${stamp}})()`].join('\n').replace('{{ routes.root_url | json }}', JSON.stringify(at || '/')).replace("{{ localization.language.iso_code | downcase | split: '-' | first | json }}", '"en"')
  const posts = []
  const log = (r) => posts.push({ path: new URL(r.url()).pathname, method: r.method(), data: r.postData() ?? '', page: r.isNavigationRequest() })
  const ctx = await browser.newContext(PHONE)
  if (hurried) await hurry(ctx)
  await serve(ctx, {
    [`${at}/products/stendig-calendar`]: async (r, url) => ({
      ...(url.searchParams.has('sections') ? { type: 'application/json', body: { 'cart-notification-product': '<div class="shopify-section">26 calendars</div>', 'cart-icon-bubble': count(26) } } : {
        body: page({
          template: 'product', at,
          css: '[hidden], .hidden { display: none !important }',
          body: `<a href="${at}/cart" id="cart-icon-bubble"><span class="st-header__cart-count">0</span></a>
            <link rel="stylesheet" href="/assets/section-main-product.css"><input name="quantity" value="2" form="product-form">
            ${await e.parseAndRender(form, { product_form_id: 'product-form' })}
            <cart-notification><div id="cart-notification" class="cart-drawer" tabindex="-1" inert><div id="cart-notification-content"></div></div></cart-notification>
            <script>${js}</script><script>document.getElementById('delivery-date-input-final').value = '7 Jan'</script>`,
          scripts: scripts ? '<script src="/assets/cart-notification.js"></script><script src="/assets/product-form.js"></script>' : '',
        }),
      }),
    }),
    [`${at}/cart/add`]: async (r) => { log(r); return r.isNavigationRequest() ? { body: 'after a plain post' } : { type: 'application/javascript', ...(await add(r)) } },
    [`${at}/cart`]: async (r) => { log(r); await checkout(); return { body: 'the checkout' } },
    '/cart.js': () => ({ type: 'application/json', body: { item_count: 0, attributes: {} } }),
    [`${at}/cart.js`]: () => (cart ? { type: 'application/json', body: { items: cart.lines } } : { status: 500 }),
    [`${at}/cart/change.js`]: (r) => cart.change(r),
  })
  const p = await ctx.newPage()
  p.on('pageerror', (err) => check(false, `a script on the page threw: ${err.message}`))
  await p.goto(`${ORIGIN}${at}/products/stendig-calendar`)
  return { p, posts }
}
const shown = (p, s) => p.evaluate((s) => !!document.querySelector(s)?.checkVisibility(), s)
const fields = (data) => Object.fromEntries(new URLSearchParams(data))
// The section's stylesheet hides both until the availability script has run.
const press = async (p, s) => { await p.evaluate(() => document.querySelectorAll('.product-form__submit').forEach((b) => { b.style.display = 'block' })); await p.locator(s).click(); await p.waitForTimeout(500) }

const browser = await chromium.launch(CHROMIUM)
try {
  // it adds what was chosen, once, and goes to the checkout
  for (const at of ['/en-gb', '']) {
    const where = `on ${at || 'the bare domain'},`
    const { p, posts } = await visit(browser, { at })
    check(await p.evaluate(() => !!document.querySelector('.custom-payment-btn .shopify-payment-button')), `${where} the Apple Pay / Shop Pay button is no longer asked for`)
    await press(p, '.ctm-buy-btn')
    const added = posts.filter((x) => x.path === `${at}/cart/add`)
    const left = posts.find((x) => x.path === `${at}/cart` && x.page)
    check(added.length === 1, `${where} Buy it now added ${added.length} times`)
    const sent = JSON.parse(added[0]?.data || '{}')
    check(sent.quantity === '2' && sent.properties?.['Delivery Date'] === '7 Jan', `${where} Buy it now lost the number or the date: ${added[0]?.data}`)
    if (!check(left && left.method === 'POST' && 'checkout' in fields(left.data), `${where} pressing Buy it now only adds to the cart: it never goes to the checkout`)) continue
    const f = fields(left.data)
    check(f['attributes[_st_market]'] === (at ? 'gb' : 'primary') && f['attributes[_st_lang]'] === 'en' && f['attributes[_st_path]'] === at, `${where} the order would not say which market it came from: ${left.data}`)
    await p.context().close()
  }

  // the press shows, and it can be pressed only once
  {
    let answer
    const { p, posts } = await visit(browser, { add: () => new Promise((r) => { answer = () => r({ body: { id: 11, sections: {} } }) }) })
    await press(p, '.ctm-buy-btn')
    await p.locator('.ctm-buy-btn').click({ force: true })
    await p.locator('[name="add"]').click({ force: true })
    check(posts.length === 1, `pressed again while it works, Buy it now adds ${posts.length} times`)
    const look = await p.evaluate(() => { const b = document.querySelector('.ctm-buy-btn'), s = b.querySelector('.spinner'); return { on: !!s?.checkVisibility(), ink: s && getComputedStyle(s.querySelector('.path')).stroke, paper: getComputedStyle(b).backgroundColor, other: document.querySelector('[name="add"]').classList.contains('loading') } })
    check(look.on && look.ink !== look.paper, `nothing shows that Buy it now was pressed (spinner ${look.on ? `${look.ink} on ${look.paper}` : 'hidden'})`)
    check(!look.other, 'the spinner turns on Add to cart, not on the button that was pressed')
    // some browsers show a page they come Back to as it was left
    await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
    check(!(await p.evaluate(() => document.querySelector('.ctm-buy-btn').classList.contains('loading'))), 'back from the checkout, Buy it now is still spinning and cannot be pressed')
    answer()
    await p.context().close()
  }

  // turned down: stays, and says why
  {
    const { p, posts } = await visit(browser, { add: () => ({ status: 422, body: { status: 422, description: 'Only 26 items were added to your cart due to availability.' } }) })
    await press(p, '.ctm-buy-btn')
    check(!posts.some((x) => x.page), 'turned down for stock, Buy it now went to the checkout all the same')
    check((await p.locator('.product-form__error-message').textContent()).startsWith('Only 26') && await shown(p, '.product-form__error-message'), 'turned down for stock, Buy it now does not say why')
    check(!(await p.evaluate(() => document.querySelector('.ctm-buy-btn').classList.contains('loading'))), 'turned down for stock, Buy it now goes on spinning')
    await p.context().close()
  }

  // Back from the checkout and pressed again: still the one purchase (2 of
  // them, the number on the page), even with no more than that in stock
  const back = async (p, date) => { await p.goBack(); if (date) await p.evaluate((d) => { document.getElementById('delivery-date-input-final').value = d }, date); await press(p, '.ctm-buy-btn') }
  const atCheckout = (p) => new URL(p.url()).pathname.endsWith('/cart')
  await Promise.all([
    ['with nothing changed', null, basket(2), '2 x 11:7 Jan'],
    ['for another date', '14 Feb', basket(2), '2 x 11:14 Feb'],
    ['with the same calendar in the cart already', null, basket(100, [11, '7 Jan', 1]), '3 x 11:7 Jan'],
    ['for another date, with other things in the cart', '14 Feb', basket(100, [12, '', 1], [11, 'By Xmas', 1]), '1 x 12: and 1 x 11:By Xmas and 2 x 11:14 Feb'],
  ].map(async ([how, date, cart, right]) => {
    const { p } = await visit(browser, { cart })
    await press(p, '.ctm-buy-btn')
    check(atCheckout(p), `Buy it now stopped short of the checkout, so this proves nothing (${cart.says()})`)
    await back(p, date)
    check(cart.says() === right, `Buy it now, Back, and Buy it now again ${how}: the checkout holds ${cart.says()}, not ${right}`)
    if (!check(atCheckout(p), `Buy it now, Back, and pressed again ${how}: it stays on the page and says "${await p.evaluate(() => document.querySelector('.product-form__error-message')?.textContent)}"`)) return
    await back(p, date)
    check(cart.says() === right, `pressed a third time ${how}: the checkout holds ${cart.says()}, not ${right}`)
    await p.context().close()
  }))

  // bought, and the same again: a new purchase, not a change to the old one
  {
    const cart = basket()
    const { p } = await visit(browser, { cart })
    await press(p, '.ctm-buy-btn'); cart.lines = []
    await back(p)
    check(cart.says() === '2 x 11:7 Jan' && atCheckout(p), `bought, and Buy it now pressed again for more: the checkout holds ${cart.says()}`)
    // and with the cart out of reach it goes ahead, rather than leave a shopper stuck
    cart.change = () => ({ status: 500 })
    await back(p)
    check(atCheckout(p), 'the cart cannot be changed just now, and Buy it now does nothing at all')
    await p.context().close()
  }

  // bought, Back, and another added beside it: the panel has shown both, and both stay
  {
    const cart = basket()
    const { p } = await visit(browser, { cart })
    await press(p, '.ctm-buy-btn')
    await p.goBack(); await p.evaluate(() => { document.getElementById('delivery-date-input-final').value = '14 Feb' })
    await press(p, '[name="add"]'); await p.keyboard.press('Escape')
    check(cart.says() === '2 x 11:7 Jan and 2 x 11:14 Feb', `Add to cart left the cart with ${cart.says()}, so this proves nothing`)
    await press(p, '.ctm-buy-btn')
    check(/^2 x 11:7 Jan and/.test(cart.says()) && atCheckout(p), `the cart panel showed two different calendars, Buy it now was pressed for one of them, and the other was gone: the checkout holds ${cart.says()}`)
    await p.context().close()
  }

  // stopped on the way to the checkout: the buttons come back, though not while
  // it may only be slow, and it is still one purchase
  {
    const cart = basket()
    let slow = true
    const { p } = await visit(browser, { cart, hurried: true, checkout: () => slow && new Promise(() => {}) })
    await press(p, '.ctm-buy-btn'); await stop(p)
    const spinning = () => p.evaluate(() => document.querySelectorAll('.loading, [type="submit"][aria-disabled]').length > 0)
    check(cart.says() === '2 x 11:7 Jan' && !atCheckout(p), `Stop was pressed too late (${cart.says()}, ${p.url()}), so this proves nothing`)
    await p.waitForTimeout(1000)
    check(await spinning(), 'on a slow line the button gives up in a few seconds, and a second press could empty the cart as the checkout opens')
    await p.waitForTimeout(2500)
    if (check(!(await spinning()), 'Stop was pressed on the way to the checkout, and half a minute later both buttons are still dead')) {
      slow = false
      await press(p, '.ctm-buy-btn')
      check(cart.says() === '2 x 11:7 Jan' && atCheckout(p), `stopped, and Buy it now pressed again: the checkout holds ${cart.says()}`)
    }
    await p.context().close()
  }

  // Add to cart is as it was: the panel, and nobody leaves the page
  {
    const { p, posts } = await visit(browser)
    await press(p, '[name="add"]')
    check(posts.length === 1 && !posts[0].page, 'Add to cart left the page')
    check(await p.evaluate(() => document.querySelector('cart-notification').classList.contains('active')), 'Add to cart no longer opens the cart panel')
    await p.context().close()
  }

  // pressed before the scripts have arrived
  for (const at of ['/en-gb', '']) {
    const { p, posts } = await visit(browser, { at, scripts: false })
    await press(p, '.ctm-buy-btn')
    const f = fields(posts[0]?.data)
    check(posts[0]?.page && f.return_to === `${at}/checkout` && f['properties[Delivery Date]'] === '7 Jan', `pressed before the page's scripts arrive, Buy it now asks for "${f.return_to}" and not for ${at}/checkout`)
    await p.context().close()
  }
} finally {
  await browser.close()
}
done('Buy it now adds what was chosen and goes to the checkout, marked with its market, even pressed early, and once however often it is pressed; Add to cart still opens the panel; the wallet button stays')
