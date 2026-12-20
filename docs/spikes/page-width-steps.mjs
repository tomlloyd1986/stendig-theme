/**
 * The page steps with the screen as Avant Arte's does, up to 1440px.
 *
 * The owner, 20 Dec 2026: "update staging to have the same max width as the
 * avant arte website I want to see what that looks like", and after seeing
 * it: "Let's do like avant arte but with 1440px the max even on bigger
 * screens". Before this, the page grew with the screen up to one cap of
 * 1440px.
 *
 * Avant Arte's rule, read from avantarte.com's own stylesheet on 20 Dec 2026
 * (its .wrapper-website) and measured there in Chromium: the page box is the
 * screen's width, but no wider than a step that rises with the screen —
 * 480px, then 640px from a 640px screen, 768 from 768, 1024 from 1024, 1280
 * from 1280 and 1536 from 1536 — with 20px inside each edge. Ours is the
 * same but for the last step, which stops at 1440px: a 1440px laptop shows a
 * 1280px page, and any screen from 1536px up a 1440px one.
 *
 * THE BROWSER (Chromium): theme.liquid's page cap (its Liquid rendered with
 * liquidjs and the theme's page-width setting), all of base.css, and every
 * hand-built section's own capped wrapper, read out of sections/. Each box is
 * measured with getBoundingClientRect() at screen widths from a phone to a
 * 2560px monitor. The home hero's crop thresholds and image sizes are tied to
 * the widest page, so they are checked against it too.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/page-width-steps.mjs
 */
import { readFileSync, readdirSync } from 'node:fs'
import { Liquid } from 'liquidjs'
import { chromium } from 'playwright'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')

let failures = 0
const check = (ok, msg) => { if (!ok) { failures++; console.log('FAIL', msg) } }

// The page box at a given screen width: Avant Arte's steps, the last one
// 1440px where theirs is 1536px.
const STEPS = [[1536, 1440], [1280, 1280], [1024, 1024], [768, 768], [640, 640], [0, 480]]
const wantBox = (w) => Math.min(w, STEPS.find(([from]) => w >= from)[1])

// theme.liquid: every line from the :root block that sets the cap to the
// last line near it that names --st-page-max (the media queries after it).
const theme = read('layout/theme.liquid')
const start = theme.lastIndexOf(':root {', theme.indexOf('--st-page-max:'))
const lines = theme.split('\n')
const firstLine = theme.slice(0, start).split('\n').length - 1
let lastLine = firstLine
lines.forEach((l, i) => { if (i >= firstLine && i < firstLine + 40 && l.includes('--st-page-max')) lastLine = i })
const closeLine = lines.findIndex((l, i) => i >= firstLine && l.trim() === '}')
const capCss = lines.slice(firstLine, Math.max(lastLine, closeLine) + 1).join('\n')

const schema = JSON.parse(read('config/settings_schema.json'))
const data = JSON.parse(read('config/settings_data.json').replace(/^\s*\/\*[\s\S]*?\*\//, ''))
const pageWidthSetting = schema.flatMap((g) => g.settings || []).find((s) => s.id === 'page_width')
const settings = { page_width: data.current?.page_width ?? pageWidthSetting.default }
const engine = new Liquid()
const cap = await engine.parseAndRender(capCss, { settings })
// theme.liquid also makes every box border-box; without it a padded box
// measures wider than its max-width.
const boxSizing = [/\*,\s*\*::before,\s*\*::after\s*\{[^}]*\}/, /html\s*\{[^}]*box-sizing[^}]*\}/]
  .map((re) => re.exec(theme)[0]).join('\n')

// Every hand-built section's capped wrapper: "#shopify-section-{{ section.id }} .x {"
// whose block sets max-width from --st-page-max.
const wrappers = []
for (const f of readdirSync(new URL('../../sections/', import.meta.url))) {
  const src = read(`sections/${f}`)
  const re = /#shopify-section-\{\{ section\.id \}\} \.([\w-]+) \{([^}]*)\}/g
  for (const m of src.matchAll(re)) {
    if (/(^|[^-])max-width:\s*var\(--st-page-max/.test(m[2])) {
      // The element as the section writes it, with all its classes
      // (the header's is "header page-width st-header").
      const classes = new RegExp(`class="([^"{]*\\b${m[1]}\\b[^"{]*)"`).exec(src)?.[1] ?? m[1]
      wrappers.push({ id: f.replace('.liquid', ''), cls: m[1], classes, css: `#shopify-section-${f.replace('.liquid', '')} .${m[1]} {${m[2]}}` })
    }
  }
}
check(wrappers.length >= 10, `expected the hand-built sections' wrappers, found ${wrappers.length}`)

const page = `<!doctype html><html><head><meta charset="utf-8"><style>
${cap}
${boxSizing}
${read('assets/base.css')}
${wrappers.map((w) => w.css).join('\n')}
body { margin: 0; }
.probe { height: 1px; overflow: hidden; } /* base.css hides an empty div (div:empty), hence the &nbsp; */
</style></head><body>
<div class="page-width probe" id="dawn">&nbsp;</div>
${wrappers.map((w) => `<div id="shopify-section-${w.id}"><div class="${w.classes} probe">&nbsp;</div></div>`).join('\n')}
</body></html>`

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
for (const w of [390, 500, 700, 800, 1000, 1100, 1279, 1280, 1440, 1512, 1536, 1680, 1920, 2560]) {
  const p = await browser.newPage({ viewport: { width: w, height: 800 } })
  await p.setContent(page)
  const boxes = await p.evaluate(() => [...document.querySelectorAll('.probe')].map((el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return { name: el.id || `${el.parentElement.id.replace('shopify-section-', '')} .${el.className.split(' ')[0]}`,
      left: r.left, width: r.width, inner: r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
      dawn: el.classList.contains('page-width') }
  }))
  const want = wantBox(w)
  for (const b of boxes) {
    check(Math.abs(b.width - want) < 0.5,
      `at ${w}px wide, ${b.name} is ${Math.round(b.width)}px wide; it should be ${want}px`)
    check(Math.abs(b.left - (w - want) / 2) < 0.5,
      `at ${w}px wide, ${b.name} is not centred (starts at ${Math.round(b.left)}px)`)
  }
  // Inside the edges: 20px each side, as Avant Arte's has, on every hand-built
  // section, and on Dawn's .page-width areas (the header is one) from 750px:
  // below that Dawn keeps its own phone gutter, which this change leaves be.
  for (const b of boxes.filter((b) => !b.dawn || w >= 750)) {
    check(Math.abs(b.inner - (want - 40)) < 0.5,
      `at ${w}px wide, ${b.name}'s content is ${Math.round(b.inner)}px; it should be ${want - 40}px`)
  }
  await p.close()
}
await browser.close()

// The home hero's crop thresholds and image sizes assume the widest page.
const widest = Math.max(...STEPS.map(([, v]) => v)) - 40
const hero = read('sections/home-hero.liquid')
for (const m of hero.matchAll(/assign shape_[tm]_h = ([\d.]+) \| divided_by/g)) {
  check(Number(m[1]) === widest, `the hero's crop thresholds assume a ${m[1]}px box; the widest is ${widest}px`)
}
for (const m of hero.matchAll(/media="\(min-width: 990px\)[^"]*"[\s\S]*?sizes="([^"]*)"/g)) {
  check(m[1].startsWith(`(min-width: 1536px) ${widest}px`), `the hero's large-screen image size is "${m[1]}"; the widest box is ${widest}px`)
}

console.log(failures ? `${failures} failed` : 'All page-width checks passed.')
process.exit(failures ? 1 : 0)
