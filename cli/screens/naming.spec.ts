import { describe, expect, test } from 'bun:test'

import { Naming } from '../../scripts/capture/naming'

describe('Naming', () => {
  test('formats spec examples', () => {
    expect(Naming.file({ board: 3, name: 'overview', state: 'default' }, 'light'))
      .toBe('03-overview-default-light.png')
    expect(Naming.file({ board: 1, name: 'shell', state: 'menu_search' }, 'dark'))
      .toBe('01-shell-menu_search-dark.png')
    expect(Naming.file({ board: 4, name: 'score', state: 'mode_research' }, 'light'))
      .toBe('04-score-mode_research-light.png')
    expect(Naming.file({ board: 0, name: 'site_map', state: 'state_01' }, 'dark'))
      .toBe('00-site_map-state_01-dark.png')
    expect(Naming.file({ board: 99, name: 'last', state: 'default' }, 'light'))
      .toBe('99-last-default-light.png')
  })

  test('parse round trips 200 generated entries', () => {
    for (let i = 0; i < 200; i++) {
      const board = i % 100
      const name = `page_${i % 17}`
      const state = `state_${i}`
      const theme = i % 2 === 0 ? 'light' : 'dark'
      const file = Naming.file({ board, name, state }, theme)
      const parsed = Naming.parse(file)
      expect(parsed).toEqual({ board, name, state, theme })
    }
  })

  test('rejects invalid names, states, boards, and themes', () => {
    expect(() => Naming.file({ board: 3, name: 'over-view', state: 'default' }, 'light')).toThrow()
    expect(() => Naming.file({ board: 3, name: 'overview', state: 'my-state' }, 'light')).toThrow()
    expect(() => Naming.file({ board: 3, name: 'Overview', state: 'default' }, 'light')).toThrow()
    expect(() => Naming.file({ board: 3, name: 'overview', state: 'Default' }, 'light')).toThrow()
    expect(() => Naming.file({ board: 3, name: 'over view', state: 'default' }, 'light')).toThrow()
    expect(() => Naming.file({ board: 3, name: 'overview', state: 'my state' }, 'light')).toThrow()
    expect(() => Naming.file({ board: 100, name: 'overview', state: 'default' }, 'light')).toThrow()
    expect(() => Naming.file({ board: -1, name: 'overview', state: 'default' }, 'light')).toThrow()
    expect(() => Naming.file({ board: 3.5, name: 'overview', state: 'default' }, 'light')).toThrow()
    expect(() => Naming.file({ board: 3, name: '', state: 'default' }, 'light')).toThrow()
    expect(() => Naming.file({ board: 3, name: 'overview', state: '' }, 'light')).toThrow()
    expect(() => Naming.file({ board: 3, name: 'overview', state: 'default' }, 'sepia')).toThrow()
  })

  test('parse returns null for invalid filenames', () => {
    expect(Naming.parse('3-overview-default-light.png')).toBeNull()
    expect(Naming.parse('100-overview-default-light.png')).toBeNull()
    expect(Naming.parse('03-over-view-default-light.png')).toBeNull()
    expect(Naming.parse('03-Overview-default-light.png')).toBeNull()
    expect(Naming.parse('03-overview-default-blue.png')).toBeNull()
    expect(Naming.parse('03-overview-default-light.jpg')).toBeNull()
    expect(Naming.parse('03-overview-default-light-full.png')).toBeNull()
    expect(Naming.parse('')).toBeNull()
  })
})
