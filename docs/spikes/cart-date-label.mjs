/**
 * The cart page said "Delivery Date" in English on the German store, and in
 * every other language.
 *
 * Found in the site review of 24 Dec 2026. The page printed the line's
 * property by its stored name. The name and the date stay English in the
 * cart, on the order and on the 3PL's paperwork, which reads the exact words;
 * only the label is said in the shopper's language, as the cart panel does.
 *
 * THE LIQUID (liquidjs, with the real locale files).
 *
 *   npm i --no-save liquidjs && node docs/spikes/cart-date-label.mjs
 */
import { checker, engine, LANGUAGES, parts } from './lib/theme.mjs'

const { check, done } = checker()
const { liquid } = parts('sections/main-cart-items.liquid')
const LABEL = { en: 'Delivery Date', de: 'Lieferdatum', es: 'Fecha de entrega', fr: 'Date de livraison', it: 'Data di consegna', ja: '配送日', ko: '배송 날짜', 'zh-TW': '送貨日期' }
const items = [{
  index: 0, quantity: 1, url: '/x', options_with_values: [], discounts: [], product: { title: 'Stendig Calendar 2027', has_only_default_variant: true }, variant: { available: true },
  final_line_price: 5000, original_line_price: 5000, properties: { 'Delivery Date': '7 Jan', _st_market: 'de', Engraving: 'For Ana' },
}]
for (const lang of Object.keys(LANGUAGES)) {
  const html = await engine({ lang, cart: { item_count: 1, items }, routes: {} }).parseAndRender(liquid, { section: { settings: {} } })
  const said = Array.from(html.matchAll(/<dt>([^<]*)<\/dt>\s*<dd>([^<]*)<\/dd>/g)).map((m) => `${m[1].trim()} ${m[2].trim()}`)
  check(said.includes(`${LABEL[lang]}: 7 Jan`), `${lang}: the cart page says "${said[0]}", not "${LABEL[lang]}: 7 Jan"`)
  check(said.includes('Engraving: For Ana') && said.length === 2, `${lang}: the cart page prints ${said.join(' / ')}`)
}
done('the cart page says "Delivery Date" in the shopper\'s language, over the date as it is stored')
