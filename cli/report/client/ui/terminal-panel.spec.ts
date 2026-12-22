import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import { TerminalPanel } from './terminal-panel'

const g = globalThis as Record<string, unknown>
let savedDoc: unknown
let savedMedia: unknown

beforeEach(() => {
  savedDoc = g.document
  savedMedia = g.matchMedia
  g.document = new FakeDocument([])
  g.matchMedia = () => ({ matches: true })
})
afterEach(() => {
  g.document = savedDoc
  g.matchMedia = savedMedia
})

const make = () => {
  const action = (g.document as FakeDocument).createElement('button')
  action.textContent = 'Copy it'
  return TerminalPanel.render({
    title: 'The fix',
    lines: [
      [{ text: 'help', tone: 'good' }, { text: ': add a hook', tone: 'ink' }],
      [{ text: 'because it keeps failing', tone: 'muted' }],
    ],
    action: action as unknown as HTMLElement,
  })
}

describe('TerminalPanel', () => {
  test('all line text is in the DOM before play, with the action', () => {
    const t = make()
    expect(t.el.attributes.class).toBe('tm-term')
    expect(t.el.textContent).toContain('help: add a hook')
    expect(t.el.textContent).toContain('because it keeps failing')
    expect(t.el.textContent).toContain('Copy it')
  })

  test('the full text is still in the DOM after play', () => {
    const t = make()
    t.play()
    expect(t.el.textContent).toContain('help: add a hook')
    expect(t.el.textContent).toContain('because it keeps failing')
  })

  test('mid-typing keeps all text in the DOM and shows the action only at the end', () => {
    g.matchMedia = () => ({ matches: false })
    const frames: Array<(ts: number) => void> = []
    const saved = [g.requestAnimationFrame, g.cancelAnimationFrame]
    g.requestAnimationFrame = (cb: (ts: number) => void) => frames.push(cb)
    g.cancelAnimationFrame = () => {}
    try {
      const t = make()
      t.play()
      frames.shift()!(0)
      expect(t.el.textContent).toContain('because it keeps failing')
      const find = (n: FakeNode): FakeNode[] => [n, ...n.children.flatMap(find)]
      const action = find(t.el as unknown as FakeNode).find((n) => n.attributes.class === 'tm-term-action')!
      expect(action.attributes['data-wait']).toBe('')
      frames.shift()!(60_000)
      expect(action.attributes['data-wait']).toBeUndefined()
    } finally {
      ;[g.requestAnimationFrame, g.cancelAnimationFrame] = saved
    }
  })
})
