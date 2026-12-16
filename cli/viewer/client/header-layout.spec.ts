import { describe, expect, test } from 'bun:test'

import { STYLE } from './style'

function decl(selector: string, prop: string): string | undefined {
  let found: string | undefined
  // base rules only: the media queries below may override them
  for (const m of STYLE.split('@media')[0].matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].trim() !== selector) continue
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':')
      if (i > 0 && d.slice(0, i).trim() === prop) found = d.slice(i + 1).trim()
    }
  }
  return found
}

describe('header and filter row', () => {
  test('the header is exactly 64px high, items centred, tabs inside it', () => {
    expect(decl('.top', 'height')).toBe('64px')
    expect(decl('.top', 'align-items')).toBe('center')
    expect(decl('.tab', 'padding')).toBe('8px 0')
    expect(decl('.tab.active::after', 'bottom')).toBe('0')
  })

  test('a long subtitle or tab list is cut inside the header, not pushed out of it', () => {
    expect(decl('.subtitle', 'overflow')).toBe('hidden')
    expect(decl('.subtitle', 'text-overflow')).toBe('ellipsis')
    expect(decl('.tabs', 'overflow-x')).toBe('auto')
    expect(decl('.top h1', 'flex')).toBe('0 0 auto')
  })

  test('the filter row is 48px high with its items centred on one line', () => {
    expect(decl('.filters', 'height')).toBe('48px')
    expect(decl('.filters', 'align-items')).toBe('center')
    expect(decl('.controls', 'flex-wrap')).toBe('nowrap')
  })

  test('the Rules link sits at the right end of the filter row and its text panel is out of the flow', () => {
    expect(decl('.controls .link[data-control="rules"]', 'margin-left')).toBe('auto')
    expect(decl('.rules:empty', 'display')).toBe('none')
    expect(decl('.rules', 'position')).toBe('absolute')
  })

  test('below 1100px the filter row may wrap to a second line and takes its height from its content', () => {
    expect(STYLE).toMatch(/@media \(max-width: 1100px\)\s*\{[\s\S]*\.filters\s*\{[^}]*height:\s*auto/)
    expect(STYLE).toMatch(/@media \(max-width: 1100px\)\s*\{[\s\S]*\.controls\s*\{[^}]*flex-wrap:\s*wrap/)
  })
})
