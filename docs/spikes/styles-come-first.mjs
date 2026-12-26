/**
 * On a slow phone the calendar list, the calendar pages, the search results
 * and the cart had their words in hand and showed only the header.
 *
 * Saved from the store and played back over HTTP/2 at 1.6 Mbit/s, 150 ms
 * round trips and a processor slowed four times, 25 Dec 2026. Each page was
 * here by 2 seconds. The list showed no calendar until 4.5, the Stendig page
 * no Add to cart until 4.8, the search no result until 3.6, the cart nothing
 * until 3.8. Their sections wait for a few small stylesheets, and the header,
 * further up, had already asked for some of the same files with
 * media="print", which the browser fetches after everything else. Asked for
 * from the head they come first: 1.7, 2.0, 1.8 and 1.7 seconds.
 *
 * LIQUID: the head asks for every stylesheet each page's sections wait for,
 * and no page is asked for one it does not use. THE BROWSER (Chromium): what
 * rank it gives each, with the header's own links above the section's.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/styles-come-first.mjs
 */
import { readdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { between, CHROMIUM, checker, engine, json, ORIGIN, page, PHONE, read, serve } from './lib/theme.mjs'

const { check, done } = checker()

// What a page's sections wait for: a stylesheet asked for in the page itself
// stops the browser there. The 3D viewer's is only for a product with a 3D model.
const waits = (section) => [...read(`sections/${section}.liquid`)
  .replace(/<noscript>[\s\S]*?<\/noscript>/g, '').replace(/\{%-? if first_3d_model[\s\S]*?endif -?%\}/, '')
  .matchAll(/\{\{ '([\w-]+\.css)' \| asset_url \| stylesheet_tag \}\}/g)].map((m) => m[1])
const templates = readdirSync(new URL('../../templates/', import.meta.url))
const waitedFor = (type) => {
  const all = templates.filter((f) => new RegExp(`^${type}(\\.[\\w-]+)?\\.json$`).test(f)).flatMap((f) => {
    const { sections, order } = json(`templates/${f}`)
    return order.filter((k) => !sections[k].disabled).flatMap((k) => { try { return waits(sections[k].type) } catch { return [] } })
  })
  return [...new Set(all)]
}
const PAGES = { product: 'its photos and Add to cart', collection: 'the calendars in the list', search: 'the results', cart: 'what is in it' }

const layout = between(read('layout/theme.liquid'), "{{ 'base.css' | asset_url | stylesheet_tag }}", 'NeueHaasGrotDisp-45Light.woff2?v=1754861408" type="font/woff2" crossorigin>')
const head = (page_type) => engine({ request: { page_type } }).parseAndRender(layout)
const early = (html) => [...html.matchAll(/<link rel="preload" as="style" href="\/assets\/([^"]+)">/g)].map((m) => m[1])
for (const type of ['index', 'page', 'blog', 'article', '404']) check(early(await head(type)).length === 0, `the head of a page that needs none (${type}) asks early for ${early(await head(type)).join(', ')}`)

// The header's links as the store serves them, with its logo below them.
const header = (await engine().parseAndRender(between(read('sections/header.liquid'), '<link rel="stylesheet"', '{%- endif -%}'))) + '<header><img src="/logo.png" width="180" height="20" alt="Stendig"></header>'
check(/component-price\.css" media="print"/.test(header), 'this check no longer finds the header asking late for component-price.css')

const browser = await chromium.launch(CHROMIUM)
try {
  for (const [type, what] of Object.entries(PAGES)) {
    const files = waitedFor(type), html = await head(type)
    check(files.length >= 4, `this check found only ${files.length} stylesheets that a ${type} page waits for`)
    for (const file of early(html)) check(files.includes(file), `the head of a ${type} page asks early for ${file}, which nothing on it waits for`)
    const ctx = await browser.newContext(PHONE)
    await serve(ctx, { '/': page({ template: type, head: html, body: `${header}<main>${files.map((f) => `<link rel="stylesheet" href="/assets/${f}">`).join('')}<p>${what}</p></main>` }) })
    const p = await ctx.newPage()
    const cdp = await ctx.newCDPSession(p)
    await cdp.send('Network.enable')
    const rank = {}, asked = {}
    cdp.on('Network.requestWillBeSent', ({ request }) => { const f = request.url.split('/').pop(); rank[f] ??= request.initialPriority; asked[f] = (asked[f] ?? 0) + 1 })
    await p.goto(ORIGIN, { waitUntil: 'load' })
    for (const file of files) {
      check(rank[file] === 'VeryHigh', `a ${type} page shows ${what} only once it has ${file}, and the browser ranks that ${rank[file]}${rank[file] === 'VeryLow' ? ', behind every other file' : ''}`)
      check(asked[file] === 1, `a ${type} page fetches ${file} ${asked[file]} times`)
    }
    await ctx.close()
  }
} finally {
  await browser.close()
}
done('product, list, search and cart pages ask first, and once, for the styles they wait for; other pages for none')
