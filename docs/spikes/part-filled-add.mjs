/**
 * Asked for more calendars than there are, the store put 26 in the cart and
 * the page went on saying "Cart (0)" until it was loaded again.
 *
 * Found in the site review of 24 Dec 2026. Shopify answers a part-filled add
 * as an error ("Only 26 items were added to your cart due to availability."),
 * and the page showed the message and took nothing else from it. It asks for
 * the cart as it now is as well, so the count and the panel agree with the
 * message.
 *
 * THE BROWSER (Chromium): the theme's own form, count and panel against a
 * scripted cart that answers as the store does.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/part-filled-add.mjs
 */
import { chromium } from 'playwright'
import { shop, SLIDE } from './lib/cart.mjs'
import { checker, CHROMIUM, DESK, PHONE } from './lib/theme.mjs'

const { check, done } = checker()
const browser = await chromium.launch(CHROMIUM)
const look = (p) => p.evaluate(() => ({
  says: document.getElementById('cart-icon-bubble').innerText.replace(/\s+/g, ' ').trim(),
  error: document.querySelector('.product-form__error-message-wrapper').checkVisibility() && document.querySelector('.product-form__error-message').textContent,
  open: document.querySelector('cart-notification').classList.contains('active'),
  panel: document.querySelector('.cart-drawer__qty-value')?.textContent,
  held: document.activeElement.getAttribute('name'),
}))
try {
  for (const device of [PHONE, DESK]) {
    const p = await shop(browser, device, { stock: 26 })
    await p.locator('[name="quantity"]').fill('99999')
    await p.locator('[name="add"]').click()
    await p.waitForTimeout(300)
    let now = await look(p)
    check(/^Only 26 items/.test(now.error), `the page does not say that only 26 were added: ${now.error}`)
    check(/\b26\b/.test(now.says) && !/\(0\)/.test(now.says), `26 calendars are in the cart and the page still says "${now.says}"`)
    check(!now.open, 'the cart panel opened over the message')
    check(now.held === 'add', `the keyboard was moved from Add to cart to ${now.held}`)
    await p.locator('#cart-icon-bubble').click()
    await p.waitForTimeout(SLIDE)
    now = await look(p)
    check(now.open && now.panel === '26', `the panel shows ${now.panel} calendars, not 26`)
    await p.context().close()
  }
} finally {
  await browser.close()
}
done('asked for more than there is, the page says how many it added, and the count and the panel say the same')
