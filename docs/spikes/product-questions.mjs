/**
 * Liquid under liquidjs, then Chromium. The questions block on the two
 * product pages: every question on the template is on the page and in the
 * FAQPage data, all rows start closed, no bold, and the block is exactly as
 * wide as the text column above it (blog-content's body width). And every link
 * in an answer opens: Shopify prints the editor's own shopify://products/… as
 * it stands in a rich text answer, so five links in every country went nowhere
 * (the site review of 24 Dec 2026).
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/product-questions.mjs
 */
import { readFileSync } from 'node:fs'
import { Liquid } from 'liquidjs'
import { chromium } from 'playwright'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const template = (p) => JSON.parse(read(p).replace(/^\/\*[\s\S]*?\*\//, ''))
const bodyWidth = Number(read('sections/blog-content.liquid').match(/\.blogc__w-body \{ max-width: (\d+)px/)[1])

const engine = new Liquid({ strictFilters: false })
const block = (name, render) => engine.registerTag(name, {
  parse(token, remain) {
    this.tpls = []
    const s = this.liquid.parser.parseStream(remain).on(`tag:end${name}`, () => s.stop()).on('template', (t) => this.tpls.push(t)).on('end', () => { throw new Error(`${name} not closed`) })
    s.start()
  },
  * render(ctx, emitter) { if (render) { emitter.write('<style>'); yield this.liquid.renderer.renderTemplates(this.tpls, ctx, emitter); emitter.write('</style>') } },
})
block('style', true); block('schema', false)
engine.registerTag('render', {
  parse(token) { this.name = token.args },
  render(ctx, emitter) { if (this.name.includes('icon-caret')) emitter.write(read('snippets/icon-caret.liquid')) },
})

let failed = 0
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++ }
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })

for (const file of ['templates/product.stendig.json', 'templates/product.v-calendar.json']) {
  const t = template(file)
  const sec = t.sections.product_questions
  const before = t.order[t.order.indexOf('product_questions') - 1]
  const after = t.order[t.order.indexOf('product_questions') + 1]
  check(t.sections[before]?.type === 'blog-content' && t.sections[after]?.type === 'product-related', `${file}: sits after the text and photos, before "You may also like"`)
  const asked = sec.block_order.map((k) => sec.blocks[k].settings)
  const links = asked.flatMap((q) => [...q.answer.matchAll(/href="([^"]+)"/g)].map((m) => m[1]))
  check(links.every((l) => l.startsWith('shopify://')), `${file}: links are stored as Shopify's own (${links.length})`)

  const render = (root_url) => engine.parseAndRender(read('sections/product-questions.liquid'), {
    routes: { root_url },
    section: { id: 'pq', settings: sec.settings, blocks: sec.block_order.map((k) => { const st = sec.blocks[k].settings; return { settings: { ...st, article: st.article ? { url: `/blogs/${st.article}` } : '' }, shopify_attributes: '' } }) },
  })
  const html = await render('/')
  for (const [root, store] of [['/', ''], ['/en-gb', '/en-gb'], ['/de-de', '/de-de']]) {
    const printed = [...(await render(root)).matchAll(/<a href="([^"]+)">([^<]*)<\/a>/g)].filter((m) => !m[1].startsWith('/blogs/'))
    const dead = printed.filter((m) => !new RegExp(`^${store}/(products|pages|collections|blogs|policies)/[\\w-]+$`).test(m[1]))
    check(printed.length === links.length && !dead.length, `${file}: on ${store || 'the bare domain'} the answers' links open${dead.map((m) => `: "${m[2]}" goes to ${m[1]}`).join('')}`)
  }
  const article = asked.find((q) => q.article)
  if (file.includes('stendig')) check(article && html.includes(`href="/blogs/${article.article}">${article.link_label}</a>`), `${file}: the answer on removing a sheet links to the article`)
  check(!/full refund/i.test(JSON.stringify(asked)), `${file}: the returns answer does not promise a full refund`)
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])
  check(ld['@type'] === 'FAQPage' && ld.mainEntity.length === asked.length, `${file}: every question is in the FAQPage data (${ld.mainEntity.length} of ${asked.length})`)
  check(ld.mainEntity.every((q) => q.acceptedAnswer.text && !/[<>]/.test(q.acceptedAnswer.text)), `${file}: the data's answers are plain text`)

  for (const [name, width] of [['desktop', 1440], ['phone', 390]]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    await page.setContent(`<style>:root{--font-body-family:Helvetica;--font-heading-family:Helvetica}body{margin:0}</style><div id="shopify-section-pq">${html}</div>`)
    const m = await page.evaluate(() => {
      const col = document.querySelector('.pq__col'), items = [...document.querySelectorAll('.pq__item')]
      const weights = [...document.querySelectorAll('.pq *')].map((e) => Number(getComputedStyle(e).fontWeight))
      return {
        heading: document.querySelector('.pq__heading').textContent.trim(),
        headingSize: getComputedStyle(document.querySelector('.pq__heading')).fontSize,
        colWidth: col.getBoundingClientRect().width,
        rows: items.length, open: items.filter((d) => d.open).length,
        heaviest: Math.max(...weights),
      }
    })
    check(m.heading === 'Frequently asked questions', `${file} ${name}: the heading reads "${m.heading}"`)
    check(m.rows === asked.length && m.open === 0, `${file} ${name}: ${m.rows} rows, all closed`)
    check(m.heaviest === 400, `${file} ${name}: nothing is bold (heaviest ${m.heaviest})`)
    const want = name === 'desktop' ? bodyWidth : width - 40
    check(m.colWidth === want, `${file} ${name}: as wide as the text above (${m.colWidth}px, want ${want}px)`)
    check(m.headingSize === (name === 'desktop' ? '32px' : '22px'), `${file} ${name}: heading is ${m.headingSize}`)
    await page.click('.pq__q')
    check(await page.evaluate(() => document.querySelector('.pq__item').open && document.querySelector('.pq__a').getBoundingClientRect().height > 0), `${file} ${name}: a press opens the answer`)
    await page.close()
  }
}
await browser.close()
console.log(failed ? `\n${failed} failed` : '\nall passed')
process.exit(failed ? 1 : 0)
