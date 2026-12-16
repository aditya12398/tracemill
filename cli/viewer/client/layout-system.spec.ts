import { describe, expect, test } from 'bun:test'

import { STYLE } from './style'

interface Rule { selector: string; decls: [string, string][] }

function rules(css: string): Rule[] {
  const out: Rule[] = []
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decls = m[2]
      .split(';')
      .map((d) => d.trim())
      .filter((d) => d.includes(':'))
      .map((d): [string, string] => {
        const i = d.indexOf(':')
        return [d.slice(0, i).trim(), d.slice(i + 1).trim()]
      })
    out.push({ selector: m[1].trim(), decls })
  }
  return out
}

const ALL = rules(STYLE)
const SCALE = new Set([4, 8, 12, 16, 24, 32])
const SPACING = /^(margin|padding|gap|row-gap|column-gap)/

function decl(selector: string, prop: string): string | undefined {
  for (const r of ALL) {
    if (r.selector !== selector) continue
    const found = r.decls.filter(([p]) => p === prop)
    if (found.length > 0) return found[found.length - 1][1]
  }
  return undefined
}

describe('style tokens', () => {
  test('the spacing scale, borders and surfaces are CSS variables', () => {
    for (const [name, value] of [
      ['--space-4', '4px'], ['--space-8', '8px'], ['--space-12', '12px'],
      ['--space-16', '16px'], ['--space-24', '24px'], ['--space-32', '32px'],
      ['--border', '1px solid #DDD2BD'], ['--panel', '#FBF8F1'], ['--page', '#F6F1E7'],
      ['--node-outline', '#CDBFA3'], ['--problem', '#C8432B'], ['--focus', '#2F4B6E'],
      ['--key-col', '156px'],
    ]) {
      expect(STYLE).toContain(`${name}: ${value}`)
    }
  })

  test('the only border is the hairline token (1px solid #ddd2bd)', () => {
    const allowed = new Set(['0', 'none', '1px solid var(--hairline)', '1px solid var(--border)', '1px solid #DDD2BD'])
    for (const r of ALL) {
      for (const [prop, value] of r.decls) {
        if (!/^border(-(top|right|bottom|left))?$/.test(prop)) continue
        expect({ selector: r.selector, prop, value: allowed.has(value) }).toEqual({ selector: r.selector, prop, value: true })
      }
    }
  })

  test('focus ring is 2px #2f4b6e and nothing else uses an outline', () => {
    for (const r of ALL) {
      for (const [prop, value] of r.decls) {
        if (prop !== 'outline') continue
        expect(value === '2px solid #2F4B6E' || value === '2px solid var(--focus)').toBe(true)
      }
    }
  })

  test('every margin, padding and gap value is 0 or on the 4/8/12/16/24/32 scale', () => {
    for (const r of ALL) {
      for (const [prop, value] of r.decls) {
        if (!SPACING.test(prop)) continue
        for (const token of value.split(/\s+/)) {
          if (token === '0' || token === 'auto') continue
          const px = /^-?(\d+)px$/.exec(token)
          expect({ selector: r.selector, prop, token, ok: px !== null && SCALE.has(Number(px[1])) })
            .toEqual({ selector: r.selector, prop, token, ok: true })
        }
      }
    }
  })

  test('nothing is laid out at a fixed pixel width', () => {
    for (const r of ALL) {
      for (const [prop, value] of r.decls) {
        // a timeline bar's 6px minimum is a legibility floor, not a layout width
        if (r.selector === '.time-bar' && prop === 'min-width') continue
        if (prop === 'width' || prop === 'min-width' || prop === 'max-width' || prop === 'flex-basis') {
          expect({ selector: r.selector, prop, value: /^\d+px$/.test(value) }).toEqual({ selector: r.selector, prop, value: false })
        }
      }
    }
  })
})

describe('shell layout', () => {
  test('html and body fill the window with no margin', () => {
    expect(STYLE).toMatch(/html,\s*body\s*\{[^}]*height:\s*100%/)
    expect(decl('html,body', 'margin')).toBe('0')
  })

  test('the app is a 100vh grid: header 64px, filter row 48px, content minmax(0,1fr)', () => {
    expect(decl('.app', 'height')).toBe('100vh')
    expect(decl('.app', 'display')).toBe('grid')
    expect(decl('.app', 'grid-template-rows')).toBe('64px 48px minmax(0, 1fr)')
    expect(decl('.app', 'overflow')).toBe('hidden')
  })

  test('the header and filter row keep their 1px bottom rule', () => {
    expect(decl('.top', 'border-bottom')).toBe('1px solid var(--hairline)')
    expect(decl('.filters', 'border-bottom')).toBe('1px solid var(--hairline)')
  })

  test('the graph pane and the side panel each scroll on their own', () => {
    expect(decl('.graph', 'overflow')).toBe('auto')
    expect(decl('.side', 'overflow-y')).toBe('auto')
    expect(decl('.main', 'min-height')).toBe('0')
  })

  test('the side panel is clamp(320px, 30vw, 429px)', () => {
    expect(decl('.side', 'flex-basis')).toBe('clamp(320px, 30vw, 429px)')
  })

  test('below 1100px the side panel stacks under the main pane', () => {
    expect(STYLE).toMatch(/@media \(max-width: 1100px\)\s*\{[\s\S]*\.main\s*\{\s*flex-direction:\s*column/)
  })

  test('the graph legend is pinned to the bottom of its pane', () => {
    expect(decl('.legend-bar', 'position')).toBe('sticky')
  })
})
