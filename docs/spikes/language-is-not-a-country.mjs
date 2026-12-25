/**
 * A shopper in India reading the store in German was treated as if they were
 * in Germany: the cart asked the EU warehouse what was in stock, the delivery
 * dates and the pop-up were the EU's, and Brevo was told Germany. French,
 * Spanish and Italian went the same way, and Japanese, Korean and Chinese
 * were filed under countries that do not exist.
 *
 * Found in the site review of 24 Dec 2026. The rest-of-world store is the
 * bare domain in English and /de, /fr, /es, /it, /ja, /ko and /zh in the
 * others; a country's folder has two halves (/de-de). Seven places took the
 * last part of the folder for the country, so with one half they took the
 * language.
 *
 * Every place that works it out is asked here about every kind of folder, in
 * its own code: six in Liquid (liquidjs), two in the page's script.
 *
 *   npm i --no-save liquidjs && node docs/spikes/language-is-not-a-country.mjs
 */
import { between, checker, engine, parts, read } from './lib/theme.mjs'

const { check, done } = checker()

// The folders the live store has, and what each is: the market in Shopify's
// token, in our name for it, and the warehouse that serves it (25 Dec 2026).
const WORLD = ['primary', 'primary', 'uk 3pl']
const FOLDERS = {
  '/': WORLD, '/de': WORLD, '/es': WORLD, '/fr': WORLD, '/it': WORLD, '/ja': WORLD, '/ko': WORLD, '/zh': WORLD,
  '/en-gb': ['gb', 'uk', 'uk 3pl'], '/en-de': ['de', 'eu', 'eu 3pl'], '/de-de': ['de', 'eu', 'eu 3pl'], '/fr-fr': ['fr', 'eu', 'eu 3pl'],
  '/es-es': ['es', 'eu', 'eu 3pl'], '/it-it': ['it', 'eu', 'eu 3pl'], '/en-eu': ['eu', 'eu', 'eu 3pl'], '/fr-ch': ['ch', 'uk', 'uk 3pl'],
  '/es-mx': ['mx', 'us', 'us 3pl'], '/ja-jp': ['jp', 'jp', 'jp 3pl'], '/ko-kr': ['kr', 'kr', 'kr 3pl'], '/zh-tw': ['tw', 'tw', 'tw 3pl'],
}
const wh = (handle, location, domains, main) => ({ system: { handle }, location: { value: location }, domains: { value: domains }, is_default: { value: !!main }, sell_regardless: { value: false } })
const warehouses = [
  wh('uk-3-pl', 'UK 3PL', ['gb', 'no', 'ch', 'main'], true), wh('us-3-pl', 'US 3PL', ['us', 'mx']), wh('jp-3-pl', 'JP 3PL', ['jp']),
  wh('kr-3-pl', 'KR 3PL', ['kr']), wh('tw-3-pl', 'TW 3PL', ['tw']), wh('eu-3-pl', 'EU 3PL', ['de', 'dk', 'es', 'eu', 'fr', 'it']),
]
const ALL = warehouses.map((w) => w.location.value)

const popup = read('sections/popup-signup.liquid')
const footer = parts('sections/footer.liquid').liquid
const delivery = read('snippets/delivery-date-buttons.liquid')
const cart = read('snippets/cart-notification-content.liquid')
const product = read('sections/main-product.liquid')
const context = between(read('snippets/market-context.liquid'), '<script>', '</script>', 'endcomment').slice(8, -9)

for (const [folder, [market, ours, warehouse]] of Object.entries(FOLDERS)) {
  const iso_code = { ...{ '/zh': 'zh-TW', '/zh-tw': 'zh-TW' } }[folder] ?? (folder === '/' ? 'en' : folder.slice(1, 3))
  const lang = iso_code.slice(0, 2), path = folder === '/' ? '' : folder
  const e = engine({
    settings: { warehouses }, routes: { root_url: folder }, request: { host: 'stendigcalendars.com', path: `${path}/products/v-calendar` },
    localization: { language: { iso_code } }, template: { name: 'product' }, product: { variants: [], title: 'V Calendar 2027', handle: 'v-calendar' },
  })
  const ask = (liquid, data) => e.parseAndRender(liquid, data).then((s) => s.trim())
  const same = (what, got, want) => check(got === want, `${folder}: ${what} takes the shopper for "${got}", not "${want}"`)

  // the stock label: out of stock everywhere but one warehouse is in stock only for that one's shoppers
  const label = read('snippets/stock-state.liquid')
  for (const only of ALL) {
    const out = await ask(label, { product: { metafields: { custom: { oos_warehouses: { value: ALL.filter((w) => w !== only) } } }, variants: [], available: true } })
    if (!out.includes('sold_out')) same('the stock label', only.toLowerCase(), warehouse)
  }
  // the cart panel's suggestion
  same('the cart panel', await ask(between(cart, '{%- liquid', '-%}') + '{{ current_wh }}'), warehouse)
  // the delivery dates
  same('the delivery date list', await ask(delivery.slice(0, delivery.indexOf("{% comment %}\n  This product's SKUs")) + '{{ market_code }}'), ours)
  // the pop-up: what it tells Brevo, and which markets' version it shows
  const [mk, mc, prefix, popupWh] = (await ask(between(popup, '{%- liquid', '-%}') + '{{ market_key }}|{{ market_code }}|{{ path_prefix }}|{{ popup_wh }}', { section: { settings: {} } })).split('|')
  same('the pop-up', mk, market)
  same("the pop-up's warehouse", popupWh.slice(0, 2), warehouse.slice(0, 2))
  check(prefix === path, `${folder}: the pop-up says the folder is "${prefix}"`)
  if (market !== 'primary') same("the pop-up's own name for the market", mc, ours)
  // the waitlist
  const waitlist = await ask(parts('sections/waitlist-modal.liquid').liquid, { section: { settings: { enabled: true, brevo_form_url: 'x' } } })
  same('the waitlist', /data-market="([^"]*)"/.exec(waitlist)?.[1], market)
  check(/data-path-prefix="([^"]*)"/.exec(waitlist)?.[1] === path, `${folder}: the waitlist says the folder is "${/data-path-prefix="([^"]*)"/.exec(waitlist)?.[1]}"`)
  // the newsletter box in the footer
  const tags = await ask(between(footer, '# Same market/language/path capture', '-%}').replace(/^/, '{%- liquid\n') + between(footer, '<input type="hidden" name="contact[tags]"', '>'))
  same('the newsletter box', /market:([^,]*)/.exec(tags)[1], market)
  check(tags.includes(`lang:${lang},path:${folder}"`), `${folder}: the newsletter box says ${tags}`)

  // the page's script: the note on every order and signup, and the buying buttons
  const window = { location: { pathname: `${path}/products/v-calendar`, host: 'stendigcalendars.com' } }
  new Function('window', await ask(context))(window)
  const said = window.STMarket()
  same('the note on the order', said.market, market)
  check(said.path === path && said.language === lang, `${folder}: the note on the order says ${JSON.stringify(said)}`)
  new Function('window', await ask(between(product, 'window.warehouseByDomain = {', 'window.defaultWarehouse = {{ default_warehouse | json }} || null;') + between(product, 'window.currentWarehouse = ', '})();')))(window)
  same('the buying buttons', window.currentWarehouse, warehouse)
}
done('a language is not a country: the eight places that ask who a shopper is agree in all 20 kinds of folder, and /de is the rest of the world in German')
