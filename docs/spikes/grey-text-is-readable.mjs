/**
 * Some of the grey words were too pale to read easily.
 *
 * Found in the site review of 24 Dec 2026. Words this size need a contrast of
 * 4.5 to 1. The labels on the bar and in the footer had 4.1, the cart panel's
 * second lines 3, and the names of the magazines on the home page 2. They
 * now share one grey, the text colour at 60%.
 *
 * THE BROWSER (Chromium): each kind of grey word with the theme's own styles
 * on it, its colour read off the page and set against what is behind it.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/grey-text-is-readable.mjs
 */
import { chromium } from 'playwright'
import { checker, CHROMIUM, DESK, engine, ORIGIN, page, read, serve, settings } from './lib/theme.mjs'

const { check, done } = checker()
// a file's own styles, for a section whose id is "x"
const styles = async (file) => engine({ section: { id: 'x', settings: settings.sections.header.settings } }).parseAndRender((read(file).match(/<style>[\s\S]*?<\/style>|\{%-? style -?%\}[\s\S]*?\{%-? endstyle -?%\}/g) ?? []).join('\n'))
const FILES = ['sections/header.liquid', 'snippets/location-picker.liquid', 'sections/blog-journal.liquid', 'sections/popup-signup.liquid', 'sections/waitlist-modal.liquid', 'sections/support-page.liquid', 'sections/home-press-no-image.liquid', 'sections/home-press.liquid']
const CSS = ['section-footer', 'component-cart-notification', 'component-facets']
const WORDS = {
  'the Location label': '<span class="st-location__label">w</span>',
  'a language in the location picker': '<button class="st-location__language">w</button>',
  'the hint in the country search': '<input class="st-location__filter-input" placeholder="w">',
  'the picker’s "no country found"': '<p class="st-location__none">w</p>',
  'the picker’s way back': '<button class="st-location__back">w</button>',
  'the footer’s headings': '<h2 class="footer-block__heading">w</h2>',
  'the copyright line': '<div class="footer__copyright"><small class="copyright__content">w</small></div>',
  'the Journal’s labels': '<p class="jrn__label">w</p>',
  'the phone menu’s smaller links': '<a class="st-mmenu__sublink">w</a>',
  'the sign-up box’s hint': '<input class="stp__input" placeholder="w">',
  'the sign-up box’s small print': '<p class="stp__smallprint">w</p>',
  'the waitlist’s hint': '<input class="stw__input" placeholder="w">',
  'the waitlist’s small print': '<p class="stw__smallprint">w</p>',
  'the cart panel’s second lines': '<p class="cart-drawer__item-meta">w</p>',
  'the cart panel’s old price': '<p class="cart-drawer__item-price"><s>w</s></p>',
  'the cart panel’s suggestion': '<p class="drawer-upsell__benefit">w</p>',
  'the suggestion’s old price': '<p class="drawer-upsell__price"><s>w</s></p>',
  'the cart panel’s note by the total': '<p class="cart-drawer__totals-muted">w</p>',
  'the page you are on in the support menu': '<nav class="sup__nav"><a aria-current="page">w</a></nav>',
  'the magazines’ names on the home page': '<button class="press__pub">w</button>',
  'the number of results': '<div class="product-count light"><p class="product-count__text">w</p></div>',
}

const browser = await chromium.launch(CHROMIUM)
try {
  const ctx = await browser.newContext(DESK)
  await serve(ctx, { '/': page({
    head: CSS.map((f) => `<link rel="stylesheet" href="/assets/${f}.css">`).join(''),
    body: `${(await Promise.all(FILES.map(styles))).join('')}<div id="shopify-section-x">${Object.values(WORDS).map((w) => `<div data-word>${w}</div>`).join('')}</div>`,
  }) })
  const p = await ctx.newPage()
  await p.goto(ORIGIN)
  const found = await p.evaluate(() => {
    const rgba = (s) => { const [r, g, b, a = 1] = s.match(/[\d.]+/g).map(Number); return [r, g, b, a] }
    const over = (top, under) => under.map((c, i) => top[i] * top[3] + c * (1 - top[3]))
    const light = (c) => [0.2126, 0.7152, 0.0722].reduce((t, k, i) => { const v = c[i] / 255; return t + k * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) }, 0)
    return Array.from(document.querySelectorAll('[data-word]')).map((box) => {
      let e = box.querySelector('input') ?? box.firstElementChild
      while (e.firstElementChild) e = e.firstElementChild
      const ink = rgba(getComputedStyle(e, e.matches('input') ? '::placeholder' : null).color)
      const chain = []
      for (let n = e; n; n = n.parentElement) chain.push(getComputedStyle(n))
      ink[3] *= chain.reduce((o, s) => o * s.opacity, 1)
      const paper = chain.reverse().reduce((under, s) => over(rgba(s.backgroundColor), under), [255, 255, 255])
      const [hi, lo] = [light(paper), light(over(ink, paper))]
      return (hi + 0.05) / (lo + 0.05)
    })
  })
  Object.keys(WORDS).forEach((what, i) => {
    check(found[i] >= 4.5, `${what}: too pale, ${found[i].toFixed(1)} to 1`)
    check(found[i] < 7, `${what}: no longer grey, ${found[i].toFixed(1)} to 1`)
  })
} finally {
  await browser.close()
}
done('every kind of grey word is at least 4.5 to 1, and still grey')
