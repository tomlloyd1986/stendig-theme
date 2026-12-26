/**
 * The V Calendar's waitlist said "The Stendig" and "The 2026 edition is
 * sold out", and Tab wandered out of the pop-up to the page behind it.
 *
 * Found in the site review of 24 Dec 2026. The pop-up is one box for every
 * product, and its words were settings: right on the page they were typed
 * for, and wrong everywhere else, in eight languages. The product's own name
 * stands above the heading now, and the sold-out line and the confirmation
 * are theme text that fits whichever product is sold out. Three lines went,
 * so three translations in Translate & Adapt have nothing left to attach to
 * and cannot bring the old words back.
 *
 * THE LIQUID (liquidjs, with the real locale files): the words, in every
 * language, for a calendar and for what is not one.
 * THE BROWSER (Chromium): they fit the panel, which is a fixed size, in
 * every state; Tab stays inside; shutting it gives the keyboard back.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/waitlist-names-the-product.mjs
 */
import { chromium } from 'playwright'
import { checker, CHROMIUM, DESK, engine, LANGUAGES, ORIGIN, page, parts, PHONE, serve, settings } from './lib/theme.mjs'

const { check, done } = checker()
const { liquid } = parts('sections/waitlist-modal.liquid')
const saved = settings.sections['waitlist-modal'].settings
// The names as each store shows them, 25 Dec 2026
const V = { en: 'V Calendar 2027', de: 'V-Kalender 2027', es: 'Calendario V 2027', fr: 'Calendrier V 2027', it: 'Calendario V 2027', ja: 'Vカレンダー 2027', ko: 'V 캘린더 2027', 'zh-TW': '2027 V 年曆' }

const render = (lang, handle, title) => engine({
  lang, template: { name: 'product' }, request: { design_mode: false }, routes: { root_url: '/en-gb' }, localization: { language: { iso_code: lang } },
  product: { handle, title, variants: [{ id: 1, sku: 'VC27R' }], selected_or_first_available_variant: { sku: 'VC27R' } },
}).parseAndRender(liquid, { section: { settings: saved } })
const words = (html) => html.replace(/<(style|script)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, '\n').replace(/&#39;/g, "'").split('\n').map((s) => s.trim()).filter(Boolean)

for (const lang of Object.keys(LANGUAGES)) {
  const said = words(await render(lang, 'v-calendar', V[lang]))
  check(!said.some((s) => /missing/.test(s)), `${lang}: the waitlist prints "${said.find((s) => /missing/.test(s))}"`)
  check(said[0] === V[lang], `${lang}: the waitlist on the V Calendar is headed "${said[0]}"`)
  const year = said.find((s) => /2026|next year/.test(s))
  check(!year, `${lang}: the waitlist on the V Calendar 2027 says "${year}"`)
}
const strips = words(await render('en', 'hanging-strips', 'Hanging Strips (for Stendig)'))
check(!/calendar/i.test(strips[2]), `the waitlist on the Hanging Strips says "${strips[2]}"`)

const browser = await chromium.launch(CHROMIUM)
try {
  const visit = async (device, lang) => {
    const ctx = await browser.newContext(device)
    await serve(ctx, { '/p': page({ template: 'product', lang, body: `<main><a href="#before">before</a><button type="button" id="join" data-waitlist-trigger>Join waitlist</button><a href="#after">after</a></main>${await render(lang, 'v-calendar', V[lang])}<footer><a href="#foot">foot</a></footer>` }) })
    const p = await ctx.newPage()
    p.on('pageerror', (err) => check(false, `a script on the page threw: ${err.message}`))
    await p.goto(ORIGIN + '/p')
    return p
  }
  const panel = (p) => p.evaluate(() => { const e = document.querySelector('[data-stw-panel]'); return { over: e.scrollHeight - e.clientHeight, inside: e.contains(document.activeElement), at: document.activeElement.textContent.trim() || document.activeElement.name || document.activeElement.tagName, say: [...e.querySelectorAll('.stw__state')].find((s) => s.checkVisibility())?.className.split('--')[1] } })
  // round the panel and back again, more presses than it has places to stop
  const round = async (p, state) => {
    for (const key of ['Tab', 'Shift+Tab']) for (let i = 0; i < 6; i++) {
      await p.keyboard.press(key)
      const at = await panel(p)
      if (!check(at.inside, `${state}: ${i + 1} presses of ${key} leave the pop-up for "${at.at}" on the page behind it`)) return
    }
  }

  await Promise.all([PHONE, DESK].flatMap((device) => Object.keys(LANGUAGES).map(async (lang) => {
    const p = await visit(device, lang), where = `${lang}, ${device === PHONE ? 'phone' : 'desktop'}`
    await p.locator('#join').focus()
    await p.keyboard.press('Enter')
    await p.waitForTimeout(400)
    const seen = [await panel(p)]
    if (lang === 'en') await round(p, 'signing up')
    await p.locator('input[name="EMAIL"]').fill('someone@example.com')
    await p.keyboard.press('Enter')
    await p.waitForTimeout(250)
    seen.push(await panel(p))
    if (lang === 'en') await round(p, 'asked for a number')
    await p.locator('[data-stw-skip]').press('Enter')
    seen.push(await panel(p))
    check(seen[2].inside, `${where}: on the confirmation the keyboard is nowhere`)
    if (lang === 'en') await round(p, 'the confirmation')
    check(seen.map((s) => s.say).join() === 'signup,phone,thanks', `${where}: the pop-up went ${seen.map((s) => s.say)}`)
    for (const s of seen) check(s.over <= 0, `${where}: the ${s.say} words run ${s.over}px past the panel`)
    await p.keyboard.press('Escape')
    await p.waitForTimeout(300)
    check(await p.evaluate(() => document.activeElement.id === 'join' && !document.querySelector('.stw.is-open')), `${where}: Escape shuts the pop-up and the keyboard is not back on Join waitlist`)
    await p.context().close()
  })))
} finally {
  await browser.close()
}
done('the waitlist names the product it is for and says nothing untrue of it, in 8 languages; its words fit; Tab stays inside and Escape hands the keyboard back')
