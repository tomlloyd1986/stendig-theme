/**
 * Liquid under liquidjs. The facts handed to search engines and AI tools
 * (the JSON-LD blocks) are whole and true.
 *
 * As it stood: the product named its brand a "Thing", gave one picture out
 * of several, and a description with the list items run together; the
 * company block listed empty links for every social network not filled in,
 * and gave the address of whatever page was open as the company's own.
 *
 *   npm i --no-save liquidjs && node docs/spikes/structured-data.mjs
 */
import { readFileSync, existsSync } from 'node:fs'
import { Liquid } from 'liquidjs'

const path = (p) => new URL(`../../${p}`, import.meta.url)
const read = (p) => readFileSync(path(p), 'utf8')
const blocks = (src) =>
  [...src.matchAll(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g)].map((m) => m[0])

const shop = { url: 'https://stendigcalendars.com', name: 'Stendig Calendars', description: 'Created in 1966.' }
const engine = new Liquid({ globals: { shop, cart: { currency: { iso_code: 'EUR' } } } })
engine.registerFilter('img_url', (v) => `//cdn.shopify.com/${v?.src ?? 'x'}.jpg`)
engine.registerFilter('image_url', (v) => `//cdn.shopify.com/${v?.src ?? 'x'}.jpg`)

const images = [{ src: 'a', width: 2000 }, { src: 'b', width: 2000 }, { src: 'c', width: 2000 }]
const variant = (t, available) => ({
  title: t, sku: `VC27${t[0]}`, price: 8995, available, url: `/en-de/products/v-calendar?variant=${t}`,
  featured_media: { src: 'a', preview_image: { width: 2000 } },
})
const variants = [variant('Red', true), variant('Black', false)]
const product = {
  title: 'V Calendar 2027', url: '/en-de/products/v-calendar', vendor: 'Stendig Calendars', type: 'Calendar',
  description: '<p>Description</p>\n<ul>\n<li>All 365 days on a single sheet</li>\n<li>Set in Neue Haas Grotesk</li>\n</ul>',
  images, featured_media: images[0], variants, has_only_default_variant: false,
  selected_or_first_available_variant: variants[0], metafields: { global: {} },
}

let failed = 0
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++ }
const parse = async (src, scope) => {
  const html = await engine.parseAndRender(src, scope)
  return JSON.parse(blocks(html)[0].replace(/<\/?script[^>]*>/g, ''))
}

// The product: the shared snippet, or the block inside the section before there was one.
const snippet = 'snippets/product-structured-data.liquid'
for (const section of ['sections/main-product.liquid', 'sections/featured-product.liquid']) {
  const src = existsSync(path(snippet))
    ? read(snippet)
    : blocks(read(section)).find((b) => b.includes('"Product"'))
  const ld = await parse(src, { product })
  check(ld.brand?.['@type'] === 'Brand', `${section}: the brand is a Brand`)
  check(ld.image?.length === images.length, `${section}: every picture is listed (${ld.image?.length} of ${images.length})`)
  check(!/\n/.test(ld.description) && /single sheet\. /.test(ld.description), `${section}: the description reads as sentences`)
  check(ld.offers.length === 2 && ld.offers.every((o) => o.priceCurrency === 'EUR' && o.price === 89.95), `${section}: each colour has its price in the market's currency`)
  check(ld.offers.every((o) => o.name && o.itemCondition), `${section}: each offer names its colour and says it is new`)
  check(ld.offers[1].availability.endsWith('OutOfStock') && ld.offers[0].availability.endsWith('InStock'), `${section}: sold out is said per colour`)
  if (existsSync(path(snippet))) check(read(section).includes("render 'product-structured-data'"), `${section}: uses the shared snippet`)
}

// The company, on a page that is not the homepage. The block's assigns sit just above it.
const header = read('sections/header.liquid')
const from = header.indexOf('assign ld_socials')
const company = from < 0 ? blocks(header)[0] : header.slice(header.lastIndexOf('{%- liquid', from), header.indexOf('{% schema %}'))
const settings = { social_instagram_link: 'https://instagram.com/stendigcalendars', social_twitter_link: '', social_facebook_link: '' }
const org = await parse(company, {
  settings, section: { settings: { logo: { src: 'logo', width: 400 } } }, page: { url: '/pages/shipping' }, request: { page_type: 'page' },
})
check(Array.isArray(org.sameAs) && org.sameAs.length === 1 && org.sameAs.every(Boolean), `company: only the social links that exist (${JSON.stringify(org.sameAs)})`)
check(org.url === shop.url, `company: its address is the site, not the open page (${org.url})`)
const bare = await parse(company, { settings: {}, section: { settings: {} }, request: { page_type: 'page' } })
check(!('sameAs' in bare) || bare.sameAs.length === 0, 'company: no social links, no empty list entries')

console.log(failed ? `\n${failed} failed` : '\nall passed')
process.exit(failed ? 1 : 0)
