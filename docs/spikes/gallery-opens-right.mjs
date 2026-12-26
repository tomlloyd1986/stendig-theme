/**
 * The V Calendar's photo appeared, went blank and changed; the page also
 * fetched photos nobody was looking at.
 *
 * Found in the site review of 24 Dec 2026. The page sent all 26 photos with
 * the variant's own first, and a script chose the right colour's five once
 * every other script had arrived: on a slow phone the first photo was put up,
 * taken away and replaced seconds later. That first photo carries no colour
 * in its description, so it was fetched ahead of everything else and never
 * once shown. On the Stendig page the first photo was marked to wait like
 * the ones further down, and doubled in width when the script came. And the
 * zoom, shut, was only out of sight, so its full-size photos were fetched
 * with the page.
 *
 * The page now chooses the photos itself (snippets/colour-word.liquid), and a
 * shut zoom is not laid out, so nothing in it is fetched until it is opened.
 *
 * THE BROWSER (Chromium): the section's own gallery, zoom and script under
 * liquidjs, on a page whose other script takes a second and a half.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/gallery-opens-right.mjs
 */
import { chromium } from 'playwright'
import { between, checker, CHROMIUM, DESK, engine, ORIGIN, page, parts, PHONE, serve } from './lib/theme.mjs'

const { check, done } = checker()
const { liquid, js } = parts('sections/main-product.liquid')
const styles = between(liquid, '{% style %}', '{% endstyle %}').slice(11, -14)
const at = liquid.lastIndexOf('<script>', liquid.indexOf('let var_sel = document.querySelector("variant-radios");'))
const template = [
  '<div class="page-width"><div class="product grid grid--1-col grid--2-col-tablet">',
  between(liquid, '<div class="grid__item product__media-wrapper">', '</slider-component>'), '</div>',
  '<div class="product__info-wrapper grid__item">{% for v in product.options_with_values.first.values %}<label><input type="radio" name="{{ product.options_with_values.first.name }}" value="{{ v }}">{{ v }}</label>{% endfor %}</div></div></div>',
  between(liquid, '<product-modal id=', '</product-modal>'),
  liquid.slice(at, liquid.indexOf('</script>', at) + 9),
].join('')

const photo = (id, alt) => ({ id, alt, media_type: 'image', src: `/photo/${id}`, aspect_ratio: 0.8, preview_image: { src: `/photo/${id}`, alt, width: 2048, height: 2560, aspect_ratio: 0.8 } })
const WORDS = { Black: 'Black, Noir, Schwarz, Nero, Negro, 黒', Red: 'Red, Rouge, Rot, Rosso, Rojo, 赤', White: 'White, Blanc, Weiß, Bianco, Blanco, 白' }
// As the store has it: four of each colour, one of them all, and each
// variant's own photo, whose empty description reads as the product's title.
const vCalendar = (title, option, names) => {
  const media = Object.values(WORDS).flatMap((alt, c) => [1, 2, 3, 4].map((n) => photo((c + 1) * 10 + n, alt)))
  media.push(photo(50, 'White Red Black'))
  const own = names.map((n, i) => photo(90 + i, title))
  const variants = names.map((n, i) => ({ id: i + 1, option1: n, options: [n], featured_media: own[i] }))
  return { id: 1, title, media: [...media, ...own], images: [], variants, options_with_values: [{ name: option, position: 1, values: names }], options_by_name: option === 'Colour' ? { Colour: {} } : {}, selected_or_first_available_variant: variants[0] }
}
const RED = [21, 22, 23, 24, 50]
const stendig = { id: 2, title: 'Stendig Calendar 2027', media: [1, 2, 3, 4, 5].map((n) => photo(n, 'Stendig Calendar 2027')), images: [], options_with_values: [{ name: 'Title', position: 1, values: ['Default Title'] }], options_by_name: {}, variants: [], selected_or_first_available_variant: { id: 9, option1: 'Default Title', options: ['Default Title'], featured_media: null } }

const LATE = 1500
const visit = async (browser, device, product, lang = 'en') => {
  const e = engine({ lang, product, section: { id: 's', settings: {} } })
  // the zoom's photos by another address, to tell its fetches from the gallery's
  const body = (await e.parseAndRender(template, { variantId: 1, variant_images: [], product })).replace(/<product-modal[\s\S]*<\/product-modal>/, (m) => m.replaceAll('/photo/', '/zoom/'))
  const fetched = []
  const ctx = await browser.newContext(device)
  await ctx.addInitScript(() => { window.shift = 0; new PerformanceObserver((l) => l.getEntries().forEach((x) => { if (!x.hadRecentInput) window.shift += x.value })).observe({ type: 'layout-shift', buffered: true }) })
  const pages = {
    '/products/x': page({
      template: 'product', lang, css: styles + '.product__media-wrapper{min-height:1px}', head: '<script src="/late.js" defer></script><link rel="stylesheet" href="/assets/section-main-product.css"><link rel="stylesheet" href="/assets/component-slider.css">',
      body: `<main>${body}</main>`, scripts: `<script>${js.replace(/customElements\.define\('(?!product-modal)[\s\S]*$/, '')}</script>`,
    }),
    '/late.js': () => new Promise((r) => setTimeout(() => r({ type: 'text/javascript', body: '' }), LATE)),
  }
  for (const m of product.media) for (const from of ['photo', 'zoom']) pages[`/${from}/${m.id}`] = () => { fetched.push({ id: m.id, from }); return { type: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2560"><rect width="2048" height="2560" fill="#c33"/></svg>' } }
  await serve(ctx, pages)
  const p = await ctx.newPage()
  p.on('pageerror', (err) => check(false, `a script on the page threw: ${err.message}`))
  await p.goto(ORIGIN + '/products/x', { waitUntil: 'commit' })
  await p.waitForTimeout(800)
  const early = await look(p)
  await p.waitForTimeout(LATE)
  return { p, early, later: await look(p), fetched: fetched.slice() }
}
const look = (p) => p.evaluate(() => {
  const all = [...document.querySelectorAll('.product__media-list > li')], on = all.filter((li) => li.checkVisibility())
  const lead = on[0]?.querySelector('modal-opener img')
  return { ids: on.map((li) => +li.dataset.mediaId.split('-')[1]), wide: Math.round(on[0]?.getBoundingClientRect().width), waits: lead?.loading === 'lazy', priority: lead?.fetchPriority, drawn: !!lead?.complete && lead.naturalWidth > 0, shift: +window.shift.toFixed(3) }
})
const same = (a, b) => String(a) === String(b)
const from = (list, where) => [...new Set(list.filter((f) => f.from === where).map((f) => f.id))]

const browser = await chromium.launch(CHROMIUM)
try {
  const [phone, desk, german, one, oneDesk] = await Promise.all([
    visit(browser, PHONE, vCalendar('V Calendar 2027', 'Colour', ['Red', 'Black', 'White'])),
    visit(browser, DESK, vCalendar('V Calendar 2027', 'Colour', ['Red', 'Black', 'White'])),
    visit(browser, PHONE, vCalendar('V-Kalender 2027', 'Farbe', ['Rot', 'Schwarz', 'Weiß']), 'de'),
    visit(browser, PHONE, stendig), visit(browser, DESK, stendig),
  ])

  for (const [where, v] of [['on a phone', phone], ['on a desktop', desk], ['in German', german]]) {
    check(same(v.later.ids, RED), `${where}, red is chosen and the photos shown are ${v.later.ids}, not red's ${RED}`)
    check(v.early.ids.length, `${where}, the V Calendar has no photo at all until every other script has arrived`)
    check(!v.early.ids.length || v.early.ids[0] === v.later.ids[0], `${where}, the V Calendar opens on one photo (${v.early.ids[0]}), then changes to another (${v.later.ids[0]})`)
    check(same(v.early.ids, RED), `${where}, ${v.early.ids.length} photos of every colour are on the page until every other script has arrived`)
    const wasted = from(v.fetched, 'photo').filter((id) => !RED.includes(id))
    check(!wasted.length, `${where}, photos that are never shown are fetched: ${wasted}`)
  }
  for (const [where, v] of [['the V Calendar', phone], ['the Stendig', one]]) {
    check(!v.early.waits && v.early.priority === 'high', `${where}'s first photo waits its turn behind the rest of the page`)
    check(v.early.drawn, `${where}'s first photo is not there until every other script has arrived`)
  }
  for (const [where, v] of [['the V Calendar', desk], ['the Stendig', oneDesk]]) {
    check(v.early.wide === v.later.wide, `on a desktop, ${where}'s first photo is ${v.early.wide}px wide and then ${v.later.wide}px`)
    check(v.later.shift < 0.02, `on a desktop, ${where}'s page jumps as the photos are sorted out (${v.later.shift})`)
  }
  check(same(one.later.ids, [1, 2, 3, 4, 5]), `a product with no colours shows ${one.later.ids}, not all five of its photos`)

  // the zoom: nothing fetched until it is opened, then the photo pressed
  for (const [where, v] of [['the V Calendar', desk], ['the Stendig', oneDesk]]) check(!from(v.fetched, 'zoom').length, `on a desktop, nobody has opened ${where}'s zoom and ${from(v.fetched, 'zoom').length} of its full-size photos have been fetched`)
  await desk.p.locator('.product__media-list li:visible .product__media-toggle').nth(1).click()
  await desk.p.waitForTimeout(500)
  const zoom = await desk.p.evaluate(() => {
    const all = [...document.querySelectorAll('.product-media-modal__content > [data-media-id]')].filter((e) => e.checkVisibility()), on = document.querySelector('.product-media-modal__content > .active'), b = on?.getBoundingClientRect()
    return { ids: all.map((e) => +e.dataset.mediaId), on: +on?.dataset.mediaId, inView: !!b && b.top > -5 && b.top < innerHeight / 2 && b.height > 100, drawn: !!on?.complete && on.naturalWidth > 0 }
  })
  check(zoom.on === RED[1] && zoom.inView && zoom.drawn, `pressing the second photo does not zoom in on it (${JSON.stringify(zoom)})`)
  check(same(zoom.ids, RED), `red is chosen and the zoom holds ${zoom.ids}`)

  // another colour pressed
  await german.p.locator('input[value="Schwarz"]').check()
  await german.p.waitForTimeout(400)
  const black = await look(german.p)
  check(same(black.ids, [11, 12, 13, 14, 50]) && black.drawn, `in German, black is pressed and the photos shown are ${black.ids}${black.drawn ? '' : ', the first of them blank'}`)
} finally {
  await browser.close()
}
done('the page opens on the right colour\'s photo and keeps it, in English and German; the first photo goes first; nothing unseen is fetched, the zoom\'s photos included')
