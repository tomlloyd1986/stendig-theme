/**
 * Escape stopped closing the cart panel once plus had been pressed.
 *
 * Found in the site review of 24 Dec 2026. The panel is redrawn after every
 * change, the button just pressed went with the old drawing, and the
 * keyboard was left on the page behind, where the panel was not listening.
 * It goes on from the same button now, Escape works wherever the keyboard
 * is, and Tab goes round the panel as it stands after the change. Closing
 * hands the keyboard back to what opened the panel: opened from the header
 * it used to go to the last Add to cart, and take the page back up with it.
 *
 * THE BROWSER (Chromium): the theme's own panel against a scripted cart, by
 * keyboard alone.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/cart-panel-keyboard.mjs
 */
import { chromium } from 'playwright'
import { CALENDAR, shop, slid, STRIPS } from './lib/cart.mjs'
import { checker, CHROMIUM, DESK } from './lib/theme.mjs'

const { check, done } = checker()
const browser = await chromium.launch(CHROMIUM)
const PLUS = '[data-line-key="calendar"] [data-qty-change="1"]', REMOVE = '[data-line-key="calendar"] [data-qty-remove]'
const look = (p) => p.evaluate(() => {
  const panel = document.getElementById('cart-notification'), at = document.activeElement
  return {
    open: document.querySelector('cart-notification').classList.contains('active'), inside: panel.contains(at), on: at === panel ? 'the panel' : at.getAttribute('aria-label') || at.textContent.trim().slice(0, 30) || at.tagName,
    id: at.id || at.name, calendars: document.querySelector('[data-line-key="calendar"]')?.dataset.quantity, y: scrollY,
  }
})
const open = async (p) => { await p.locator('#cart-icon-bubble').focus({ preventScroll: true }); await p.keyboard.press('Enter'); await slid(p) }
const answered = async (p, act) => { await Promise.all([p.waitForResponse(/\/cart\/change/), act()]); await p.waitForTimeout(150) }
const press = async (p, control) => { await p.locator(control).focus(); await answered(p, () => p.keyboard.press('Enter')) }
const shut = async (p, what) => {
  await p.keyboard.press('Escape')
  await p.waitForTimeout(100)
  return check(!(await look(p)).open, `Escape does not close the cart panel ${what}`)
}
// more presses than the panel has places to stop, both ways
const round = async (p, when) => {
  for (const key of ['Tab', 'Shift+Tab']) for (let i = 1; i <= 12; i++) {
    await p.keyboard.press(key)
    const at = await look(p)
    if (!check(at.inside, `${when}, ${i} presses of ${key} leave the cart panel for "${at.on}" on the page behind it`)) return
  }
}
try {
  const two = () => ({ lines: [CALENDAR(2), STRIPS(1)] })
  await Promise.all([
    // plus, and then Escape
    async () => {
      const p = await shop(browser, DESK, two())
      await open(p)
      check((await look(p)).on === 'the panel', 'opened, the cart panel does not take the keyboard')
      await press(p, PLUS)
      const at = await look(p)
      check(at.calendars === '3', `plus makes it ${at.calendars} calendars, not 3`)
      check(await p.evaluate((s) => document.activeElement === document.querySelector(s), PLUS), `after plus the keyboard is on "${at.on}", not on plus`)
      if (await shut(p, 'after plus has been pressed')) check((await look(p)).id === 'cart-icon-bubble', `closed, the keyboard is on "${(await look(p)).on}", not back on Cart`)
    },
    // by mouse, and then Escape
    async () => {
      const p = await shop(browser, DESK, two())
      await p.locator('#cart-icon-bubble').click()
      await slid(p)
      await answered(p, () => p.locator(PLUS).click())
      await shut(p, 'after plus has been clicked')
    },
    // Tab, before a change and after one
    async () => {
      const p = await shop(browser, DESK, two())
      await open(p)
      await round(p, 'opened')
      await press(p, PLUS)
      await round(p, 'after plus')
      await press(p, REMOVE)
      const at = await look(p)
      check(!at.calendars && at.on === 'the panel', `the line has gone and the keyboard is on "${at.on}", not the panel`)
      await round(p, 'after Remove')
      await shut(p, 'after Remove has been pressed')
    },
    // opened from the header after an add further up the page
    async () => {
      const p = await shop(browser, DESK)
      await p.locator('[name="add"]').focus()
      await p.keyboard.press('Enter')
      await slid(p)
      check((await look(p)).open, 'Add to cart does not open the panel')
      await shut(p, 'straight after an add')
      check((await look(p)).id === 'add', 'closed after an add, the keyboard is not back on Add to cart')
      await p.evaluate(() => scrollTo(0, 1500))
      await open(p)
      await p.keyboard.press('Escape')
      await p.waitForTimeout(100)
      check((await look(p)).y === 1500, `closing the cart panel moves the page from 1500 to ${(await look(p)).y}`)
    },
  ].map((run) => run()))
} finally {
  await browser.close()
}
done('Escape closes the cart panel after any change, the keyboard stays on the button it pressed, Tab stays in the panel, and closing goes back to what opened it')
