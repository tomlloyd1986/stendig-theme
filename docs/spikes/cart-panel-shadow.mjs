/**
 * A faint grey haze ran down the right edge of every page on a desktop.
 *
 * Found in the site review of 24 Dec 2026. The closed cart panel is parked
 * just past the right edge, and its shadow reaches 56px back on to the page.
 * It is parked further out by more than that; the shadow is still there when
 * the panel is open, and still part of the panel's own layer, so the slide
 * costs what it did.
 *
 * (Headless Chromium draws no scrollbar but keeps its width free, so the
 * page's right edge is taken from where a fixed box stands against it.)
 *
 * THE BROWSER (Chromium): the pixels of the page's right edge, closed, open
 * and closed again, and before the panel's stylesheet has arrived.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/cart-panel-shadow.mjs
 */
import { chromium } from 'playwright'
import { CALENDAR, shop, SLIDE } from './lib/cart.mjs'
import { checker, CHROMIUM, DESK } from './lib/theme.mjs'

const { check, done } = checker()
const browser = await chromium.launch(CHROMIUM)
// the darkest grey in a strip of the page (255 is white)
const darkest = async (p, clip) => {
  const shot = (await p.screenshot({ clip })).toString('base64')
  return p.evaluate(async (shot) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob())
    const c = new OffscreenCanvas(image.width, image.height).getContext('2d')
    c.drawImage(image, 0, 0)
    return c.getImageData(0, 0, image.width, image.height).data.reduce((d, v, i) => (i % 4 === 3 ? d : Math.min(d, v)), 255)
  }, shot)
}
try {
  const p = await shop(browser, DESK, { lines: [CALENDAR(1)] })
  const wide = await p.evaluate(() => { const i = document.body.appendChild(document.createElement('i')); i.style.cssText = 'position: fixed; right: 0'; const { right } = i.getBoundingClientRect(); i.remove(); return right })
  const edge = { x: wide - 60, y: 300, width: 60, height: 200 }
  const clean = async (when) => {
    const grey = await darkest(p, edge)
    check(grey === 255, `${when}, the right edge of the page is tinted grey (${grey} of 255)`)
    check(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${when}, the page scrolls sideways`)
  }
  await clean('with the cart closed')
  await p.locator('#cart-icon-bubble').click()
  await p.waitForTimeout(SLIDE)
  const panel = await p.locator('#cart-notification').boundingBox()
  check(panel.x + panel.width === wide && panel.width === 480, `the open panel stands at ${panel.x}, ${panel.width} wide, on a page of ${wide}`)
  // base.css takes the shadow off whatever the keyboard is on, so not the panel itself
  await p.locator('.cart-drawer__close').focus()
  const beside = await darkest(p, { x: panel.x - 20, y: 300, width: 18, height: 200 }), away = await darkest(p, { x: 200, y: 300, width: 18, height: 200 })
  check(beside < away, `the open panel has lost its shadow (${beside} beside it, ${away} away from it)`)
  await p.locator('.cart-drawer__close').click()
  await p.waitForTimeout(SLIDE)
  await clean('closed again')
  await p.evaluate(() => document.querySelector('link[href*="component-cart-notification"]').remove())
  await clean("before the panel's stylesheet has arrived")
} finally {
  await browser.close()
}
done('closed, the cart panel leaves nothing on the page; open, it has its shadow')
