/**
 * What the checks of 25 Dec 2026 share. Not a check itself.
 *
 * The theme's own files, read and rendered under liquidjs (which proves the
 * branching and the markup, not Shopify's objects), and a page with the
 * theme's own base styles to put them in, served from the theme's own
 * assets folder to a real browser.
 */
import { existsSync, readFileSync } from 'node:fs'
import { Liquid } from 'liquidjs'

const root = new URL('../../../', import.meta.url)
export const read = (p) => readFileSync(new URL(p, root), 'utf8')
export const json = (p) => JSON.parse(read(p).replace(/^\s*\/\*[\s\S]*?\*\//, ''))
// What is saved, over what the schema gives where nothing has been saved.
const defaults = (list) => Object.fromEntries(list.filter((x) => x.id && x.default !== undefined).map((x) => [x.id, x.default]))
export const settings = { ...defaults(json('config/settings_schema.json').flatMap((g) => g.settings ?? [])), ...json('config/settings_data.json').current }
export const LANGUAGES = { en: 'en.default', de: 'de', es: 'es', fr: 'fr', it: 'it', ja: 'ja', ko: 'ko', 'zh-TW': 'zh-TW' }

// Counts what fails and says it; `done` ends the run in one line either way.
export const checker = () => {
  let failures = 0
  return {
    check(ok, msg) { if (!ok) { failures++; console.log('FAIL', msg) } return ok },
    done(msg) { if (failures) { console.log(`${failures} failed`); process.exit(1) } console.log(`ok — ${msg}`) },
  }
}

// A section or snippet with the parts Shopify lifts out lifted out here too.
export const parts = (p) => {
  const src = read(p)
  const block = (tag) => new RegExp(`\\{%-?\\s*${tag}\\s*-?%\\}([\\s\\S]*?)\\{%-?\\s*end${tag}\\s*-?%\\}`, 'g')
  const lift = (tag) => Array.from(src.matchAll(block(tag))).map((m) => m[1]).join('\n')
  return {
    js: lift('javascript'),
    css: lift('stylesheet'),
    schema: JSON.parse(lift('schema') || 'null'),
    liquid: ['javascript', 'stylesheet', 'schema'].reduce((s, tag) => s.replace(block(tag), ''), src),
  }
}

// The piece of a file from `a` up to and including `b`, looking on from `after`.
export const between = (src, a, b, after = '') => {
  const from = src.indexOf(a, after ? src.indexOf(after) : 0)
  const to = src.indexOf(b, from + a.length)
  if (from < 0 || to < 0) throw new Error(`not found in the theme: ${from < 0 ? a : b}`)
  return src.slice(from, to + b.length)
}

/**
 * An engine for one shopper: their language, and the globals every snippet
 * can read (`{% render %}` is scope-isolated under liquidjs, so Shopify's
 * globals are handed to the engine itself).
 */
export const engine = ({ lang = 'en', ...globals } = {}) => {
  const words = json(`locales/${LANGUAGES[lang]}.json`)
  const e = new Liquid({
    root: [new URL('snippets/', root).pathname],
    extname: '.liquid',
    strictFilters: false,
    globals: { settings, ...globals },
  })
  const pairs = (args) => Object.fromEntries(args.filter(Array.isArray))
  e.registerFilter('t', (key, ...args) => {
    const named = pairs(args)
    let s = String(key).split('.').reduce((o, k) => o?.[k], words)
    if (s && typeof s === 'object') s = (named.count === 1 && s.one) || s.other
    if (s === undefined) return `translation missing: ${lang}.${key}`
    return Object.entries(named).reduce((out, [k, v]) => out.replaceAll(`{{ ${k} }}`, v), s)
  })
  e.registerFilter('asset_url', (name) => `/assets/${name}`)
  e.registerFilter('stylesheet_tag', (href) => `<link rel="stylesheet" href="${href}">`)
  e.registerFilter('preload_tag', (href, ...a) => `<link rel="preload" as="${pairs(a).as}" href="${href}">`)
  e.registerFilter('json', (v) => JSON.stringify(v ?? null))
  e.registerFilter('money', (v) => `$${(v / 100).toFixed(2)}`)
  e.registerFilter('money_with_currency', (v) => `$${(v / 100).toFixed(2)} USD`)
  e.registerFilter('img_url', (v, size) => `${v?.src ?? v}?width=${parseInt(size)}`)
  e.registerFilter('image_url', (v, ...a) => `${v?.src ?? v}?${new URLSearchParams(pairs(a))}`)
  e.registerTag('style', wrap('style', '<style>', '</style>'))
  // Shopify closes a product's form with the product's own number.
  e.registerTag('form', wrap('form', `<form method="post" action="${globals.routes?.cart_add_url ?? '/cart/add'}" id="product-form" class="form" novalidate>`, `${globals.product ? `<input type="hidden" name="product-id" value="${globals.product.id}">` : ''}</form>`))
  // The wallet button's own markup is Shopify's; that it is asked for is ours.
  e.registerFilter('payment_button', () => '<div data-shopify="payment-button" class="shopify-payment-button"></div>')
  return e
}
const wrap = (tag, open, close) => ({
  parse(token, rest) {
    this.tpls = []
    const stream = this.liquid.parser.parseStream(rest)
      .on(`tag:end${tag}`, () => stream.stop())
      .on('template', (t) => this.tpls.push(t))
      .on('end', () => { throw new Error(`${tag} not closed`) })
    stream.start()
  },
  * render(ctx, emitter) {
    emitter.write(open)
    if (tag === 'form') ctx.push({ form: { id: 'product-form' } })
    yield this.liquid.renderer.renderTemplates(this.tpls, ctx, emitter)
    if (tag === 'form') ctx.pop()
    emitter.write(close)
  },
})

// layout/theme.liquid's page rules, its variables filled in by hand: base.css
// derives every colour FROM --color-base-text, so it has to have a value.
const pageRules = /\{% style %\}([\s\S]*?)\{% endstyle %\}/.exec(read('layout/theme.liquid'))[1]
  .replace(/:root \{[\s\S]*?\n {10}\}/, '').replace(/\{\{[\s\S]*?\}\}/g, '')
const variables = `:root {
  --color-base-text: 18, 18, 18; --color-base-background-1: 255, 255, 255; --color-base-background-2: 243, 243, 243;
  --color-base-solid-button-labels: 255, 255, 255; --color-base-outline-button-labels: 18, 18, 18;
  --color-base-accent-1: 18, 18, 18; --color-base-accent-2: 51, 79, 180;
  --gradient-base-background-1: #fff; --gradient-base-background-2: #f3f3f3; --gradient-base-accent-1: #121212; --gradient-base-accent-2: #334fb4;
  --font-body-family: Assistant, sans-serif; --font-body-style: normal; --font-body-weight: 400;
  --font-heading-family: Assistant, sans-serif; --font-heading-style: normal; --font-heading-weight: 400;
  --st-page-max: 1440px; --page-width: 1440px; --page-width-margin: 0rem;
}`

// `at` is the store's folder: '' on the bare domain, '/en-gb' and so on.
export const page = ({ template = 'page', lang = 'en', at = '', css = '', head = '', body = '', scripts = '' }) => `<!doctype html>
<html class="js" lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${head}<style>${variables}${pageRules}</style>
<link rel="stylesheet" href="/assets/base.css"><link rel="stylesheet" href="/assets/mw.style.css"><style>${css}</style></head>
<body class="gradient template-${template}">${body}
<script>window.routes = { cart_add_url: '${at}/cart/add', cart_change_url: '${at}/cart/change', cart_update_url: '${at}/cart/update', cart_url: '${at}/cart', predictive_search_url: '${at}/search/suggest' }</script>
<script src="/assets/global.js"></script>${scripts}</body></html>`

const TYPES = { css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', html: 'text/html' }
export const ORIGIN = 'https://stendig.test'

/**
 * Serves the theme's assets, and `pages` by path (a string of HTML, or a
 * function of the request that gives { status, type, body }), to a browser
 * context. Anything else is answered empty, and nothing leaves the machine.
 */
export const serve = (ctx, pages) => ctx.route('**/*', async (r) => {
  const url = new URL(r.request().url())
  if (url.origin !== ORIGIN) return r.fulfill({ status: 204, body: '' })
  const asset = /^\/assets\/([\w.-]+)$/.exec(url.pathname)
  if (asset) {
    const file = new URL(`assets/${asset[1]}`, root)
    if (!existsSync(file)) return r.fulfill({ status: 404, body: '' })
    return r.fulfill({ contentType: TYPES[asset[1].split('.').pop()] ?? 'application/octet-stream', body: readFileSync(file) })
  }
  const answer = pages[url.pathname]
  if (answer === undefined) return r.fulfill({ status: 404, body: '' })
  if (typeof answer === 'string') return r.fulfill({ contentType: 'text/html', body: answer })
  const { status = 200, type = 'text/html', body = '' } = await answer(r.request(), url)
  return r.fulfill({ status, contentType: type, body: typeof body === 'string' ? body : JSON.stringify(body) })
})

// For what the theme does after half a minute, in a tenth of the time.
export const hurry = (ctx) => ctx.addInitScript(() => { const wait = window.setTimeout; window.setTimeout = (f, ms, ...rest) => wait(f, ms >= 20000 ? ms / 10 : ms, ...rest) })
// The browser's own Stop button.
export const stop = async (p) => (await p.context().newCDPSession(p)).send('Page.stopLoading')

export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }
export const DESK = { viewport: { width: 1440, height: 900 } }
// Offline: the pages are answered by `serve`, and nothing may leave the machine.
export const CHROMIUM = { executablePath: '/opt/pw-browsers/chromium', args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND'] }
