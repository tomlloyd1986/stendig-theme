/**
 * Google was told about the products in English on every language's pages,
 * and told nothing at all about the product lists and the Journal.
 *
 * Found in the site review of 24 Dec 2026. The product facts took the search
 * description from a field Shopify does not translate; the page itself has
 * the translated one. The lists and the Journal have no description in
 * Shopify, so the theme gives them one until somebody types it there.
 *
 * LIQUID (liquidjs): the head of layout/theme.liquid and the shared product
 * snippet, as each kind of page in each language would render them.
 *
 *   npm i --no-save liquidjs && node docs/spikes/google-descriptions.mjs
 */
import { between, checker, engine, LANGUAGES, read } from './lib/theme.mjs'

const { check, done } = checker()
const SHARED = "{% render 'meta-tags' %}"
const head = between(read('layout/theme.liquid'), '<title>', SHARED).replace(SHARED, '')
const facts = read('snippets/product-structured-data.liquid')
const shop = { name: 'Stendig Calendars', url: 'https://stendigcalendars.com' }
const described = async (lang, globals) => {
  const html = await engine({ lang, shop, current_page: 1, page_title: 'A page', ...globals }).parseAndRender(head)
  return /<meta name="description" content="([^"]*)">/.exec(html)?.[1] ?? ''
}

const PAGES = {
  '/collections/range': { request: { page_type: 'collection' }, collection: { handle: 'range' } },
  '/collections/all': { request: { page_type: 'collection' }, collection: { handle: 'all' } },
  '/blogs/journal': { request: { page_type: 'blog' }, blog: { handle: 'journal' } },
}
for (const [path, globals] of Object.entries(PAGES)) {
  const said = new Set()
  for (const lang of Object.keys(LANGUAGES)) {
    const text = await described(lang, globals)
    if (!check(text && !text.includes('translation missing'), `${path} in ${lang} gives Google no description`)) continue
    said.add(text)
    const most = ['ja', 'ko', 'zh-TW'].includes(lang) ? 90 : 160
    check(text.length <= most, `${path} in ${lang} has a description of ${text.length} characters: Google cuts it at about ${most}`)
    check(/[.。]$/.test(text), `${path} in ${lang} has a description that does not end as a sentence: ${text}`)
  }
  if (said.size) check(said.size === Object.keys(LANGUAGES).length, `${path} has the same description in ${Object.keys(LANGUAGES).length - said.size + 1} languages`)
  check(await described('en', { ...globals, page_description: 'Typed in the admin' }) === 'Typed in the admin', `${path} does not use the description typed for it in Shopify`)
}
for (const [what, globals] of Object.entries({
  'another collection': { request: { page_type: 'collection' }, collection: { handle: 'offers' } },
  'an article in the Journal': { request: { page_type: 'article' }, blog: { handle: 'journal' }, article: { title: 'One' } },
  'a product reached through the list': { request: { page_type: 'product' }, collection: { handle: 'range' }, product: { title: 'One' } },
})) check(await described('en', globals) === '', `${what} is described as if it were the whole list`)

// The product facts: Shopify's untranslated field, and what the page itself has.
const ENGLISH = 'The V Calendar brings the look to a smaller format.', GERMAN = 'Der V-Kalender überträgt den Look in ein kleineres Format.'
const product = (tag) => ({
  title: 'V-Kalender 2027', url: '/de-de/products/v-calendar', vendor: 'Stendig Calendars', type: 'Calendar', description: '<ul><li>Alle 365 Tage</li><li>In Rot</li></ul>',
  images: [], variants: [], selected_or_first_available_variant: {}, metafields: { global: { description_tag: tag } },
})
const told = async (tag, page_type, page_description) => JSON.parse(/<script[^>]*>([\s\S]*?)<\/script>/.exec(await engine({ lang: 'de', shop, cart: { currency: { iso_code: 'EUR' } }, request: { page_type }, page_description }).parseAndRender(facts, { product: product(tag) }))[1]).description
check(await told(ENGLISH, 'product', GERMAN) === GERMAN, `the German product page tells Google in English: “${await told(ENGLISH, 'product', GERMAN)}”`)
// Shopify hands page_description over coded for HTML. These facts are not HTML, so Google would read the code.
const CODED = 'Le format de l&#39;original &amp; le &quot;V&quot;', PLAIN = `Le format de l'original & le "V"`
check(await told(ENGLISH, 'product', CODED) === PLAIN, `the product page tells Google “${await told(ENGLISH, 'product', CODED)}”, with the code for a quote mark in place of the mark`)
check(await told(undefined, 'product', 'Alle 365 TageIn Rot') === 'Alle 365 Tage. In Rot.', `a product with no search description of its own reads “${await told(undefined, 'product', 'Alle 365 TageIn Rot')}”`)
check(await told(ENGLISH, 'index', 'The home page') === ENGLISH, 'a product shown on another page is given that page’s description')
done('the product facts are in the page’s language, and the lists and the Journal are described in all eight')
