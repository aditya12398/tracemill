import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import { DotField } from './dot-field'

const g = globalThis as Record<string, unknown>
let savedDoc: unknown
let savedMedia: unknown

const all = (root: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] => [
  ...(pred(root) ? [root] : []),
  ...root.children.flatMap((c) => all(c, pred)),
]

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

const dots = (el: unknown): FakeNode[] => all(el as FakeNode, (n) => n.nodeName === 'circle')

describe('DotField', () => {
  test('5/2/1 gives 8 circles, outlines before play and matching classes after', () => {
    const f = DotField.render({ yes: 5, no: 2, unsure: 1, label: '8 steps checked' })
    const circles = dots(f.el)
    expect(circles.length).toBe(8)
    expect(circles.every((c) => c.attributes.class === 'tm-dotfield-dot')).toBe(true)
    f.play()
    const kinds = circles.map((c) => c.attributes.class.split(' ')[1])
    expect(kinds).toEqual(['good', 'good', 'good', 'good', 'good', 'bad', 'bad', 'node'])
  })

  test('has role img with the label, and the counts as text before play', () => {
    const f = DotField.render({ yes: 5, no: 2, unsure: 1, label: '8 steps checked' })
    const img = all(f.el as unknown as FakeNode, (n) => n.attributes.role === 'img')[0]
    expect(img.attributes['aria-label']).toBe('8 steps checked')
    expect(f.el.textContent).toContain('5 yes, 2 no, 1 unsure')
  })

  test('the Replay button plays again', () => {
    const f = DotField.render({ yes: 1, no: 0, unsure: 0, label: 'x' })
    const btn = all(f.el as unknown as FakeNode, (n) => n.nodeName === 'button')[0]
    expect(btn.textContent).toBe('Replay')
    btn.dispatch('click')
    expect(dots(f.el)[0].attributes.class).toContain('good')
  })
})
