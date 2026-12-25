/**
 * Every page downloaded the three brand fonts twice.
 *
 * Found in the site review of 24 Dec 2026. The page asks for them early from
 * cdn.shopify.com, but Shopify rewrites that address in the stylesheets it
 * serves, to /cdn/shop/files/ on the shop's own domain, and a font asked for
 * at two addresses is downloaded from both. The page now uses the address
 * the stylesheet ends up with.
 *
 * THE BROWSER (Chromium): layout/theme.liquid's font links and base.css with
 * its addresses rewritten as Shopify rewrites them, on a page that uses all
 * three fonts, with every request for a font counted.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/fonts-once.mjs
 */
import { chromium } from 'playwright'
import { checker, CHROMIUM, ORIGIN, read } from './lib/theme.mjs'

const { check, done } = checker()
const links = read('layout/theme.liquid').match(/<link rel="preload" as="font"[^>{]*>/g) ?? []
const css = read('assets/base.css').match(/@font-face\s*\{[^}]*\}/g).join('\n').replace(/https:\/\/cdn\.shopify\.com\/s\/files\/(?:\d+\/)+files\//g, '/cdn/shop/files/')
const fonts = Array.from(css.matchAll(/font-family:\s*([^;]+);[\s\S]*?\/files\/([\w.-]+)[\s\S]*?font-weight:\s*(\d+)/g)).map((m) => ({ family: m[1], file: m[2], weight: m[3] }))
check(fonts.length === 3, `base.css names ${fonts.length} brand fonts, not 3`)

const browser = await chromium.launch(CHROMIUM)
try {
  const p = await browser.newPage()
  const asked = []
  await p.route('**/*', (r) => {
    const url = new URL(r.request().url())
    if (url.pathname === '/') return r.fulfill({ contentType: 'text/html', body: `<!doctype html>${links.join('')}<style>${css}</style>${fonts.map((f) => `<p style='font: ${f.weight} 16px ${f.family}'>Stendig</p>`).join('')}` })
    if (/\.woff2$/.test(url.pathname)) asked.push(url.href)
    return r.fulfill({ contentType: 'font/woff2', headers: { 'access-control-allow-origin': '*' }, body: 'x' })
  })
  await p.goto(ORIGIN)
  await p.waitForTimeout(500)
  for (const { file } of fonts) {
    const times = asked.filter((href) => href.includes(file))
    check(times.length === 1, `${file} is downloaded ${times.length} times: ${times.join(' and ')}`)
    check(links.some((l) => l.includes(file)), `${file} is not asked for early`)
  }
} finally {
  await browser.close()
}
done('each brand font is asked for early, and downloaded once')
