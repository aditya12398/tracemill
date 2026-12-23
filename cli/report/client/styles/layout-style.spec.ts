import { expect, test } from 'bun:test'
import { LAYOUT_STYLE } from './layout-style'
import { UI_STYLE } from './ui-style'
import { REPORT_STYLE } from '../report-style'

const rule = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`)
  return start < 0 ? '' : css.slice(start, css.indexOf('}', start) + 1)
}

test('layout tokens hold the approved page width and body size', () => {
  expect(LAYOUT_STYLE).toContain('--w-page: 1600px')
  expect(LAYOUT_STYLE).toContain('--fs-body: 15px')
})

test('the report style includes the layout tokens and classes', () => {
  expect(REPORT_STYLE).toContain(LAYOUT_STYLE)
  expect(rule(LAYOUT_STYLE, '.tm-num')).toContain('font-weight: 400')
  expect(rule(LAYOUT_STYLE, '.tm-h1')).toContain('font-size: var(--fs-h1)')
  expect(rule(LAYOUT_STYLE, '.tm-h2')).toContain('font-size: var(--fs-h2)')
  expect(rule(LAYOUT_STYLE, '.tm-num-label')).toContain('font-size: var(--fs-label)')
})

const token = (name: string): string => {
  const m = LAYOUT_STYLE.match(new RegExp(`${name}: ([^;]+);`))
  if (!m) throw new Error(`token ${name} missing`)
  return m[1]
}

// Margin at a viewport width, from the token's clamp(min, vw, max).
const margin = (vw: number): number => {
  const [, lo, mid, hi] = token('--w-margin').match(/clamp\((\d+)px, ([\d.]+)vw, (\d+)px\)/)!
  return Math.min(Number(hi), Math.max(Number(lo), (Number(mid) * vw) / 100))
}

// Inner content width (inside the padding) at a viewport width, from the rule's real max-width,
// with border-box sizing as the report sets it globally.
const contentWidth = (vw: number): number => {
  const expr = rule(REPORT_STYLE, '.tm-content').match(/max-width: ([^;]+);/)![1]
    .replace(/var\(--w-page\)/g, token('--w-page').replace('px', ''))
    .replace(/var\(--w-margin\)/g, String(margin(vw)))
    .replace(/calc\(|\)/g, '')
    .replace(/px/g, '')
  const cap = Function(`return (${expr})`)() as number
  return Math.min(vw, cap) - 2 * margin(vw)
}

test('the content column is 1600 wide at 1920 and 1360 at 1440, as board 1 shows', () => {
  expect(margin(1440)).toBe(40)
  expect(contentWidth(1920)).toBe(1600)
  expect(contentWidth(1440)).toBe(1360)
})

// Left edge of the inner column, from the bars' padding rule and from .tm-content's max-width.
const evalAt = (expr: string, vw: number): number => {
  const js = expr
    .replace(/var\(--w-margin\)/g, String(margin(vw)))
    .replace(/var\(--w-page\)/g, token('--w-page').replace('px', ''))
    .replace(/100%/g, String(vw))
    .replace(/max\(/g, 'Math.max(')
    .replace(/calc\(/g, '(')
    .replace(/px/g, '')
  return Function(`return (${js})`)() as number
}

test('the top bars centre their contents on the same column as the page', () => {
  const BARS = 'max(var(--w-margin), calc((100% - var(--w-page)) / 2))'
  for (const sel of ['.tm-top-brand', '.tm-tabs', '.tm-sections']) {
    expect(rule(REPORT_STYLE, sel)).toContain(BARS)
  }
  // The header popovers sit on the same inner edge: their right offset is the bars' expression.
  expect(rule(REPORT_STYLE, '.tm-popover')).toContain(`right: ${BARS}`)
  const contentMax = rule(REPORT_STYLE, '.tm-content').match(/max-width: ([^;]+);/)![1]
  for (const vw of [1280, 1440, 1920]) {
    const contentInnerLeft = (vw - Math.min(vw, evalAt(contentMax, vw))) / 2 + margin(vw)
    expect(evalAt(BARS, vw)).toBe(contentInnerLeft)
    expect(vw - evalAt(BARS, vw)).toBe(vw - contentInnerLeft)
  }
  expect(evalAt(BARS, 1920)).toBe(160)
  expect(evalAt(BARS, 1440)).toBe(40)
  expect(1920 - evalAt(BARS, 1920)).toBe(1760)
  expect(1440 - evalAt(BARS, 1440)).toBe(1400)
})

test('no UI style rule sets a font size below 13px', () => {
  const sizes = [...UI_STYLE.matchAll(/font(?:-size)?:[^;}]*?(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]))
  expect(sizes.length).toBeGreaterThan(0)
  for (const size of sizes) expect(size).toBeGreaterThanOrEqual(13)
})

test('no number class sets weight 600 or more', () => {
  const css = LAYOUT_STYLE + UI_STYLE
  const blocks = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
  for (const sel of ['.tm-num', '.tm-meter-value', '.tm-db-val']) {
    const own = blocks.filter((b) => new RegExp(`\\${sel}(?![\\w-])`).test(b[1]))
    expect(own.length).toBeGreaterThan(0)
    for (const b of own) {
      for (const w of b[2].matchAll(/font(?:-weight)?:\s*(\d{3})/g)) expect(Number(w[1])).toBeLessThan(600)
    }
  }
})

// The header's height from its own rules: brand row, tab row, the nav bar's line, and the section row.
test('--hdr-h is the real header height, with and without the section row', () => {
  const px = (css: string, re: RegExp): number => Number(css.match(re)![1])
  const line = px(REPORT_STYLE, /\.tm-app \{[^}]*font: 400 14px\/([\d.]+)/)
  const tab = rule(REPORT_STYLE, '.tm-tab')
  const brand = px(rule(REPORT_STYLE, '.tm-top-brand'), /min-height: (\d+)px/)
  const tabs = 2 * px(tab, /padding: (\d+)px 0/) + px(tab, /font-size: (\d+)px/) * line
  const bare = brand + tabs + px(rule(REPORT_STYLE, '.tm-nav-bar'), /border-bottom: (\d+)px/)
  const sections = px(rule(REPORT_STYLE, '.tm-sections'), /min-height: (\d+)px/)
  expect(parseFloat(LAYOUT_STYLE.match(/:root \{[^}]*--hdr-h: ([\d.]+)px/)![1])).toBeCloseTo(bare, 1)
  expect(parseFloat(LAYOUT_STYLE.match(/\.tm-app:has\(\.tm-sections\) \{ --hdr-h: ([\d.]+)px/)![1])).toBeCloseTo(bare + sections, 1)
})
