/**
 * A page with the theme's own cart panel, header link and product form, and
 * a cart behind it that changes as the store's does. Shared by the checks on
 * the cart panel; not a check itself.
 */
import { between, engine, ORIGIN, page, read, serve } from './theme.mjs'

const AT = '/en-gb'
const form = between(read('sections/main-product.liquid'), '<product-form class="product-form">', '</product-form>')
const routes = { root_url: AT, cart_url: `${AT}/cart`, cart_add_url: `${AT}/cart/add` }

// What Liquid sees. An empty cart is `empty` to it, and still counts its items.
const forLiquid = (lines) => {
  const item_count = lines.reduce((n, l) => n + l.quantity, 0)
  if (!item_count) return Object.defineProperty({}, 'item_count', { value: 0 })
  const items = lines.map((l) => ({
    key: l.key, product_id: l.key, quantity: l.quantity, properties: l.date ? { 'Delivery Date': l.date } : {}, options_with_values: [],
    product: { title: l.title, has_only_default_variant: true, metafields: { custom: {} } }, final_line_price: l.quantity * 5000, original_line_price: l.quantity * 5000,
  }))
  return { item_count, items, total_price: item_count * 5000 }
}

export const CALENDAR = (quantity) => ({ key: 'calendar', title: 'Stendig Calendar 2027', quantity })
export const STRIPS = (quantity) => ({ key: 'strips', title: 'Hanging Strips', quantity })

/** `stock` is how many calendars the store has left to put in a cart. */
export const shop = async (browser, device, { lines = [], stock = 1000 } = {}) => {
  const draw = (liquid, data) => engine({
    cart: forLiquid(lines), routes, request: { host: 'stendigcalendars.com' }, metaobjects: { cross_sell_rule: { values: [] }, delivery_date_option: { values: [] } },
    product: { id: 1, title: 'Stendig Calendar 2027', selling_plan_groups: null, variants: [{ id: 11 }], selected_or_first_available_variant: { id: 11, available: true } },
    block: { settings: { show_dynamic_checkout: true } },
  }).parseAndRender(liquid, data)
  const sections = async () => ({
    'cart-notification-product': `<div class="shopify-section">${await draw(read('sections/cart-notification-product.liquid'))}</div>`,
    'cart-icon-bubble': `<div class="shopify-section">${await draw(read('sections/cart-icon-bubble.liquid'))}</div>`,
  })
  const put = (quantity) => {
    const line = lines.find((l) => l.key === 'calendar') ?? lines[lines.push(CALENDAR(0)) - 1]
    const room = Math.max(0, stock - line.quantity)
    line.quantity += Math.min(quantity, room)
    lines = lines.filter((l) => l.quantity)
    return Math.min(quantity, room)
  }
  const js = (body, status) => ({ type: 'application/javascript', status, body })

  const ctx = await browser.newContext(device)
  await serve(ctx, {
    [`${AT}/products/stendig-calendar`]: async (r, url) => (url.searchParams.has('sections') ? js(await sections()) : {
      body: page({
        template: 'product', at: AT,
        head: '<link rel="stylesheet" href="/assets/component-cart-notification.css">',
        css: '[hidden], .hidden { display: none !important } .product-form__submit { display: block !important } header { position: sticky; top: 0; z-index: 3; background: #fff } main { height: 3000px }',
        body: `<header><a href="${AT}/cart" id="cart-icon-bubble">${await draw(read('sections/cart-icon-bubble.liquid'))}</a></header>
          ${await draw("{% render 'cart-notification' %}")}
          <main><input name="quantity" value="1" form="product-form">${await draw(form, { product_form_id: 'product-form' })}<a href="#behind">behind</a></main>`,
        scripts: '<script src="/assets/cart-notification.js"></script><script src="/assets/product-form.js"></script>',
      }),
    }),
    [`${AT}/cart/add`]: async (r) => {
      const wanted = Number(r.postDataJSON().quantity), got = put(wanted)
      // the store's own answer to a part-filled add: an error, with some of them in the cart
      if (got < wanted) return js({ status: 422, message: 'Cart Error', description: got ? `Only ${got} items were added to your cart due to availability.` : 'Sold out.' }, 422)
      return js({ id: 11, sections: await sections() })
    },
    [`${AT}/cart/change.js`]: async (r) => {
      const { id, quantity } = r.postDataJSON()
      lines = lines.map((l) => (l.key === id ? { ...l, quantity } : l)).filter((l) => l.quantity)
      return js({ sections: await sections() })
    },
  })
  const p = await ctx.newPage()
  p.on('pageerror', (err) => { throw err })
  await p.goto(`${ORIGIN}${AT}/products/stendig-calendar`)
  return p
}

// Waits out the panel's slide, in or out, however busy the machine is. One
// that never starts is left for the check to say so in its own words.
export const slid = async (p, open = true) => {
  await p.waitForFunction((want) => document.querySelector('cart-notification').classList.contains('active') === want, open, { timeout: 3000 }).catch(() => {})
  await p.waitForTimeout(50)
  await p.waitForFunction(() => ['cart-notification', '#cart-notification'].every((s) => document.querySelector(s).getAnimations().length === 0))
  await p.waitForTimeout(50)
}
