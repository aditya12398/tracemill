import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { Theme } from './theme'
import { ThemeSwitch } from './theme-switch'
import { STYLE } from './style'
import { FakeNode } from '../fixtures/fake-dom'

const css = Theme.css()

/** WCAG relative luminance contrast of two #rrggbb colours */
function contrast(a: string, b: string): number {
  const lum = (hex: string): number => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('dark theme', () => {
  test('follows the system unless the reader chose, either way', () => {
    expect(css).toContain('@media (prefers-color-scheme: dark)')
    expect(css).toContain(':root:not([data-theme="light"])')
    expect(css).toContain(':root[data-theme="dark"]')
  })

  test('redefines every colour variable of the light style', () => {
    const light = [...STYLE.matchAll(/^ {2}(--[a-z-]+): (#|rgba|1px solid)/gm)].map((m) => m[1])
    expect(light.length).toBeGreaterThan(10)
    for (const name of light) expect(css).toContain(`${name}:`)
  })

  test('covers every colour the drawings set for themselves', () => {
    const dir = import.meta.dir
    const used = new Set(readdirSync(dir)
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts') && f !== 'style.ts' && f !== 'theme.ts')
      .flatMap((f) => readFileSync(join(dir, f), 'utf8').match(/#[0-9a-fA-F]{6}\b/g) ?? [])
      .map((c) => c.toLowerCase()))
    for (const colour of used) expect(Theme.covers(colour)).toBe(true)
  })

  test('the open list of a drop-down is coloured with the theme, not left to the browser', () => {
    const rule = /(?:^|\n)select option[^{]*\{([^}]*)\}/.exec(STYLE)?.[1] ?? ''
    expect(rule).toContain('background: var(--panel)')
    expect(rule).toContain('color: var(--ink)')
  })

  test('no drop-down is see-through: the browser paints its list from that colour, white if there is none', () => {
    const rules = STYLE.split('\n').filter((l) => /^[^{]*\bselect\b[^{]*\{/.test(l) && l.includes('background'))
    expect(rules.length).toBeGreaterThan(3)
    for (const rule of rules) expect(rule).not.toContain('background: transparent')
  })

  test('text stays readable on its background', () => {
    const { page, panel, ink, muted, accent, bad, good, warn, node, badFill } = Theme.DARK
    for (const bg of [page, panel, node, badFill]) expect(contrast(ink, bg)).toBeGreaterThan(7)
    for (const fg of [muted, accent, bad, good, warn]) {
      expect(contrast(fg, page)).toBeGreaterThan(4.5)
      expect(contrast(fg, panel)).toBeGreaterThan(4.5)
    }
  })
})

describe('theme switch', () => {
  const g = globalThis as { document?: unknown; localStorage?: unknown; matchMedia?: unknown }
  let saved: [unknown, unknown, unknown]
  let store: Record<string, string>
  let element: FakeNode

  beforeEach(() => {
    saved = [g.document, g.localStorage, g.matchMedia]
    store = {}
    element = new FakeNode('html')
    g.localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v) }
    g.document = { documentElement: element, createElement: (t: string) => new FakeNode(t), createTextNode: (t: string) => new FakeNode('#text', t) }
    g.matchMedia = () => ({ matches: false })
  })
  afterEach(() => {
    ;[g.document, g.localStorage, g.matchMedia] = saved
  })

  const button = (): FakeNode => ThemeSwitch.button() as unknown as FakeNode

  test('offers the other theme, and remembers the choice', () => {
    const b = button()
    expect(b.textContent).toBe('Dark')
    b.dispatch('click')
    expect(element.attributes['data-theme']).toBe('dark')
    expect(b.textContent).toBe('Light')
    expect(button().textContent).toBe('Light')
    b.dispatch('click')
    expect(element.attributes['data-theme']).toBe('light')
  })

  test('starts from the system’s choice', () => {
    g.matchMedia = () => ({ matches: true })
    expect(button().textContent).toBe('Light')
    expect(element.attributes['data-theme']).toBeUndefined()
  })
})
