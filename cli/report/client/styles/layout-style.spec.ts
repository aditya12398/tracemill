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

test('the content column is capped at the page width token', () => {
  expect(rule(REPORT_STYLE, '.tm-content')).toContain('max-width: var(--w-page)')
})

test('no UI style rule sets a font size below 12px', () => {
  const sizes = [...UI_STYLE.matchAll(/font(?:-size)?:[^;}]*?(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]))
  expect(sizes.length).toBeGreaterThan(0)
  for (const size of sizes) expect(size).toBeGreaterThanOrEqual(12)
})
