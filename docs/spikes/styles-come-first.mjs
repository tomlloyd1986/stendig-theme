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
 * Shopify sends word of ten such files ahead of a page and no more. Three are
 * its own and base.css's: an eighth of ours pushes one of those out, and the
 * first words of the page came a third of a second later for it.
 *
 * The header asks late for what only a tap calls up, and late was last. A tap
 * on Add to cart before ten seconds added the calendar and showed nothing;
 * Search opened with no box and a stray shape across the page. They still hold
 * nothing up, but come ahead of the pictures now, by 2.8 seconds.
 *
 * LIQUID: the head asks for every stylesheet each page's sections wait for,
 * no page is asked for one it does not use, and nothing waits for the styles
 * of stars and store pick-up that are not shown. THE BROWSER (Chromium): what
 * rank it gives each, with the header's own links above the section's, and
 * what rank it gives the styles a tap calls for.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/styles-come-first.mjs
 */
import { readdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { between, CHROMIUM, checker, engine, json, ORIGIN, page, PHONE, read, serve } from './lib/theme.mjs'

const { check, done } = checker()

// What a page's sections wait for: a stylesheet asked for in the page itself
// stops the browser there. The 3D viewer's is only for a product with a 3D model.
// The product card's come with it, and no template shows a card's stars.
const asks = (src) => [...src.matchAll(/\{\{ '([\w-]+\.css)' \| asset_url \| stylesheet_tag \}\}/g)].map((m) => m[1])
const card = read('snippets/product-card.liquid').replace(/\{%-? if show_rating -?%\}[\s\S]*?\{%-? endif -?%\}/, '')
const waits = (section) => {
  const src = read(`sections/${section}.liquid`).replace(/<noscript>[\s\S]*?<\/noscript>/g, '')
    .replace(/\{%-? if first_3d_model[\s\S]*?endif -?%\}/, '').replace(/\{%-? when 'rating' -?%\}[\s\S]*?\{%-? (?:when|endcase)/, '')
  return [...asks(src), ...(/render 'product-card'/.test(src) ? asks(card) : [])]
}
const templates = readdirSync(new URL('../../templates/', import.meta.url))
const waitedFor = (type) => {
  const all = templates.filter((f) => new RegExp(`^${type}(\\.[\\w-]+)?\\.json$`).test(f)).flatMap((f) => {
    const { sections, order } = json(`templates/${f}`)
    return order.filter((k) => !sections[k].disabled).flatMap((k) => { try { return waits(sections[k].type) } catch { return [] } })
  })
  return [...new Set(all)]
}
for (const f of templates.filter((f) => f.endsWith('.json'))) check(!/"show_rating": ?true/.test(read(`templates/${f}`)) && !Object.values(json(`templates/${f}`).sections).some((s) => Object.values(s.blocks ?? {}).some((b) => b.type === 'rating')), `${f} shows stars now, so their styles belong among the first`)
const PAGES = { product: 'its photos and Add to cart', collection: 'the calendars in the list', search: 'the results', cart: 'what is in it' }

const layout = between(read('layout/theme.liquid'), "{{ 'base.css' | asset_url | stylesheet_tag }}", 'NeueHaasGrotDisp-45Light.woff2?v=1754861408" type="font/woff2" crossorigin>')
const head = (page_type) => engine({ request: { page_type } }).parseAndRender(layout)
const early = (html) => [...html.matchAll(/<link rel="preload" as="style" href="\/assets\/([^"]+)">/g)].map((m) => m[1])
for (const type of ['index', 'page', 'blog', 'article', '404']) check(early(await head(type)).length === 0, `the head of a page that needs none (${type}) asks early for ${early(await head(type)).join(', ')}`)

// The header's links as the store serves them, with its logo below them.
const header = (await engine().parseAndRender(between(read('sections/header.liquid'), '<link rel="stylesheet"', '{%- endif -%}'))) + '<header><img src="/logo.png" width="180" height="20" alt="Stendig"></header>'
check(/component-price\.css" media="print"/.test(header), 'this check no longer finds the header asking late for component-price.css')

// What a tap in the header calls up, on any page.
const suggestions = await engine().parseAndRender(between(read('layout/theme.liquid'), '{%- if settings.predictive_search_enabled -%}', '{%- endif -%}'))
const search = 'Search opens with no box and a stray shape across the page'
const TAPS = {
  'component-cart-notification.css': 'a tap on Add to cart shows nothing', 'component-search.css': search, 'component-predictive-search.css': search,
  'component-loading-overlay.css': 'Search has no spinner to show', 'component-price.css': 'the prices Search suggests are not set out',
}

const browser = await chromium.launch(CHROMIUM)
try {
  {
    const ctx = await browser.newContext(PHONE)
    await serve(ctx, { '/': page({ body: `${suggestions}${header}<main><p>an ordinary page</p></main>` }) })
    const p = await ctx.newPage()
    const cdp = await ctx.newCDPSession(p)
    await cdp.send('Network.enable')
    const rank = {}
    cdp.on('Network.requestWillBeSent', ({ request }) => { rank[request.url.split('/').pop()] ??= request.initialPriority })
    await p.goto(ORIGIN, { waitUntil: 'load' })
    for (const [file, without] of Object.entries(TAPS)) {
      check(rank[file] === 'High', `${without} until ${file} is in, and the browser ranks that ${rank[file]}${rank[file] === 'VeryLow' ? ', behind every other file' : ''}`)
      check((suggestions + header).includes(`${file}" media="print"`), `${file} is only for what a tap calls up, and the page waits for it`)
    }
    await ctx.close()
  }
  for (const [type, what] of Object.entries(PAGES)) {
    const files = waitedFor(type), html = await head(type)
    check(files.length >= 4, `this check found only ${files.length} stylesheets that a ${type} page waits for`)
    check(files.length <= 7, `a ${type} page has ${files.length} stylesheets to ask for ahead of itself, and Shopify has room for seven`)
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
done('product, list, search and cart pages ask first, and once, for the styles they wait for, other pages for none, and what a tap calls up comes ahead of the pictures')
