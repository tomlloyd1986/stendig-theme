/**
 * A phone downloaded the whole of the home page's wide photo and showed less
 * than half of it.
 *
 * Found in the site review of 24 Dec 2026. The photo is 4 wide by 3 high and
 * a phone's screen is tall, so an iPhone was sent 1500 by 1125 pixels and
 * more than half of them fell outside the screen. It is sent the part it
 * shows, cut at the photo's own focus point.
 *
 * THE BROWSER (Chromium): the hero under liquidjs on real phones' screens,
 * each photo drawn on the spot from the address it is asked for by. A red
 * mark on the photo shows whether the view has moved. `was` is the width
 * each phone picked from the live store before the change.
 *
 *   npm i --no-save liquidjs playwright && node docs/spikes/home-photo-on-a-phone.mjs
 */
import { chromium } from 'playwright'
import { checker, CHROMIUM, engine, ORIGIN, page, parts, serve } from './lib/theme.mjs'

const { check, done } = checker()
const hero = parts('sections/home-hero.liquid').liquid
const photo = (width, height, x, y) => ({ src: '/photo.svg', width, height, aspect_ratio: width / height, alt: '', presentation: { focal_point: x === undefined ? undefined : { x, y, toString: () => `${x}% ${y}%` } } })
const WIDE = photo(2048, 1536, 62.0676, 41.466), PLAIN = photo(2048, 1536), TALL = photo(1200, 2000, 50, 50)
const html = async (image) => page({
  // the header measures itself, and on a phone's home page it lies over the photo
  template: 'index', css: 'body { margin: 0 } :root { --st-header-bottom: 0px }',
  body: `<div id="shopify-section-hero">${await engine({ section: { id: 'hero', settings: { image_desktop: photo(2600, 1300, 50, 50), image_mobile: image, button_label: 'Discover' } }, routes: { root_url: '/' } }).parseAndRender(hero)}</div>`,
})
// the photo as Shopify would send it: the whole, or the piece asked for
const MARK = { x: 0.6, y: 0.42, size: 40 }
const draw = (image) => (request, url) => {
  const q = Object.fromEntries(url.searchParams), cut = q.crop === 'region'
  const [x, y, w, h] = cut ? [q.crop_left, q.crop_top, q.crop_width, q.crop_height].map(Number) : [0, 0, image.width, image.height]
  if (![x, y, w, h].every(Number.isInteger) || x < 0 || x + w > image.width || y + h > image.height) check(false, `a cut that is not on the photo is asked for: ${url.search}`)
  const width = Math.min(+q.width, w), left = MARK.x * image.width - MARK.size, top = MARK.y * image.height - MARK.size
  return { type: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${Math.round((width * h) / w)}" viewBox="${x} ${y} ${w} ${h}"><path fill="#ddd" d="M0 0h9999v9999H0z"/><path fill="red" d="M${left} ${top}h${2 * MARK.size}v${2 * MARK.size}h-${2 * MARK.size}z"/></svg>` }
}
// the middle of the red mark, in the page's own pixels
const mark = async (p) => {
  const shot = (await p.screenshot()).toString('base64')
  return p.evaluate(async (shot) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob())
    const c = new OffscreenCanvas(image.width, image.height).getContext('2d')
    c.drawImage(image, 0, 0)
    const { data, width } = c.getImageData(0, 0, image.width, image.height)
    let [left, right, top, bottom] = [1e9, -1, 1e9, -1]
    for (let i = 0; i < data.length; i += 4) if (data[i] > 200 && data[i + 1] < 60) { const x = (i / 4) % width, y = Math.floor(i / 4 / width); left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1) }
    return { x: (left + right) / 2 / devicePixelRatio, y: (top + bottom) / 2 / devicePixelRatio }
  }, shot)
}

const browser = await chromium.launch(CHROMIUM)
const look = async (image, [width, height], deviceScaleFactor) => {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor, isMobile: true, hasTouch: true })
  await serve(ctx, { '/': await html(image), '/photo.svg': draw(image) })
  const p = await ctx.newPage()
  await p.goto(ORIGIN)
  await p.waitForFunction(() => document.querySelector('.hero__media img').naturalWidth > 0)
  await p.evaluate(async () => { await document.querySelector('.hero__media img').decode(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))) })
  const { src, box } = await p.evaluate(() => { const i = document.querySelector('.hero__media img'), r = i.getBoundingClientRect(); return { src: i.currentSrc, box: { x: r.x, y: r.y, width: r.width, height: r.height } } })
  const q = Object.fromEntries(new URL(src).searchParams), cut = q.crop === 'region' ? [+q.crop_width, +q.crop_height] : [image.width, image.height]
  const file = [Math.min(+q.width, cut[0]), 0]
  file[1] = Math.round((file[0] * cut[1]) / cut[0])
  const scale = Math.max(box.width / image.width, box.height / image.height)
  const [x, y] = image.presentation.focal_point ? [image.presentation.focal_point.x, image.presentation.focal_point.y] : [50, 100]
  const expected = { x: box.x + MARK.x * image.width * scale + ((box.width - image.width * scale) * x) / 100, y: box.y + MARK.y * image.height * scale + ((box.height - image.height * scale) * y) / 100 }
  const seen = await mark(p)
  await ctx.close()
  const drawn = Math.max(box.width / file[0], box.height / file[1])
  return { cut: q.crop === 'region', file, shown: (box.width * box.height) / (file[0] * file[1] * drawn ** 2), sharp: 1 / drawn, off: Math.hypot(seen.x - expected.x, seen.y - expected.y), wasSharp: (was) => 1 / Math.max(box.width / was, box.height / ((was * image.height) / image.width)) }
}
try {
  await Promise.all([
    ['an iPhone SE', [375, 553], 2, 750], ['an iPhone 14', [390, 664], 3, 1500], ['an iPhone Pro Max', [440, 790], 3, 1500],
    ['a Pixel', [412, 732], 2.625, 1100], ['a Galaxy', [360, 640], 3, 1100], ['a Galaxy Ultra', [384, 700], 3.75, 1500],
  ].map(async ([name, screen, dpr, was]) => {
    for (const [image, how] of [[WIDE, ''], [PLAIN, ' (a photo with no focus point)']]) {
      const r = await look(image, screen, dpr)
      check(r.shown > 2 / 3, `${name} downloads a photo of ${r.file.join(' by ')} pixels and shows ${Math.round(r.shown * 100)}% of it${how}`)
      check(r.sharp >= r.wasSharp(was) * 0.99, `${name}'s photo is softer than it was: ${r.sharp.toFixed(2)} pixels to the point, not ${r.wasSharp(was).toFixed(2)}${how}`)
      check(r.off < 1.5, `${name} shows a different part of the photo: the mark is ${r.off.toFixed(1)}px out${how}`)
    }
  }))
  const sideways = await look(WIDE, [667, 375], 2)
  check(!sideways.cut && sideways.off < 1.5, 'a phone held sideways is not sent the whole photo, or shows another part of it')
  const tall = await look(TALL, [390, 664], 3)
  check(!tall.cut && tall.off < 1.5, 'a photo that is tall already is cut')
} finally {
  await browser.close()
}
done('a phone is sent the part of the home photo it shows, framed the same and as sharp')
