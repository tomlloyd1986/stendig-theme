/**
 * In Chinese, Japanese and Korean the search box showed a spinner that never
 * stopped.
 *
 * Found on the staging theme, 25 Dec 2026, once phones had a search again.
 * Shopify has no suggestions in those languages and answers 417 to every
 * letter typed. The script shut the list but left it marked as loading, so
 * the spinner turned for as long as the box was open.
 *
 * THE BROWSER (Chromium): the header's own search form, in a shop that
 * answers as Shopify does.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/search-without-suggestions.mjs
 */
import { chromium } from 'playwright'
import { between, CHROMIUM, checker, DESK, engine, ORIGIN, page, read, serve } from './lib/theme.mjs'

const { check, done } = checker()
const LIST = '<div id="shopify-section-predictive-search"><div data-predictive-search-live-region-count-value>1</div><ul class="predictive-search__results-list"><li>Stendig Calendar 2027</li></ul></div>'
// the only conditions inside the form ask whether suggestions are switched on: they are
const form = await engine({ routes: { root_url: '/', search_url: '/search' } })
  .parseAndRender(between(read('sections/header.liquid'), '<predictive-search', '</predictive-search>').replace(/\{%-? (if settings\.predictive_search_enabled|endif) -?%\}/g, ''))

const browser = await chromium.launch(CHROMIUM)
try {
  const visit = async (answer) => {
    const ctx = await browser.newContext(DESK)
    const asked = [], threw = []
    await serve(ctx, {
      '/': page({ body: `<div id="shopify-section-header">${form}</div>`, scripts: '<link rel="stylesheet" href="/assets/component-predictive-search.css"><script src="/assets/predictive-search.js"></script>' }),
      '/search/suggest': (r, url) => { asked.push(url.searchParams.get('q')); return answer(asked.length) },
      '/search': '<!doctype html><title>results</title>',
    })
    const p = await ctx.newPage()
    p.on('pageerror', (e) => threw.push(e.message))
    await p.goto(ORIGIN)
    const type = async (letters) => { await p.locator('#Search-In-Modal').pressSequentially(letters); await p.waitForTimeout(700) }
    const spins = () => p.evaluate(() => document.querySelector('.predictive-search__loading-state').checkVisibility())
    return { p, type, spins, asked, threw }
  }

  const t = await visit(() => ({ status: 417, body: 'Unsupported shop primary locale' }))
  await t.type('月')
  check(t.asked.length === 1, `the first letter asked for suggestions ${t.asked.length} times`)
  check(!(await t.spins()), 'where Shopify has no suggestions, the spinner under the search box never stops')
  await t.type('曆')
  check(!(await t.spins()), 'the spinner comes back with the next letter')
  check(t.asked.length === 1, `it goes on asking for suggestions that will not come: ${t.asked.length} times`)
  check(t.threw.length === 0, `a script on the page threw: ${t.threw[0]}`)
  await Promise.all([t.p.waitForURL('**/search?**', { timeout: 3000 }).catch(() => {}), t.p.press('#Search-In-Modal', 'Enter')])
  check(new URL(t.p.url()).searchParams.get('q') === '月曆', 'Enter does not search')

  // one bad answer is not the end of it: the next letter asks again
  const u = await visit((n) => (n === 1 ? { status: 500, body: 'no' } : { body: LIST }))
  await u.type('c')
  check(!(await u.spins()), 'after one failed answer the spinner never stops')
  await u.type('a')
  check(u.asked.length === 2 && await u.p.evaluate(() => document.querySelector('.predictive-search li')?.checkVisibility()), 'after one failed answer the suggestions never come back')
} finally {
  await browser.close()
}
done('the spinner stops when there are no suggestions, Enter still searches, and one failed answer is asked again')
