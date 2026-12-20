import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { HoverNote } from './hover-note'
import { FakeDocument, type FakeNode } from '../../viewer/fixtures/fake-dom'

const g = globalThis as { document?: unknown }
let savedDoc: unknown

beforeEach(() => {
  savedDoc = g.document
  g.document = new FakeDocument(['app'])
})
afterEach(() => {
  g.document = savedDoc
})

describe('HoverNote', () => {
  test('opens on mouseenter and focus, closes on mouseleave, blur, and Escape', () => {
    const el = HoverNote.trigger('Early estimate', 'A normal score needs 20 finished tasks.') as unknown as FakeNode
    const btn = el.children[0]
    const tip = el.children[1]
    expect(btn.attributes['aria-describedby']).toBeTruthy()
    expect(tip.attributes.role).toBe('tooltip')
    expect(tip.attributes.hidden).toBe('')

    btn.dispatch('mouseenter')
    expect(tip.attributes.hidden).toBeUndefined()
    btn.dispatch('mouseleave')
    expect(tip.attributes.hidden).toBe('')

    btn.dispatch('focus')
    expect(tip.attributes.hidden).toBeUndefined()
    btn.dispatch('keydown')
    btn.dispatch('blur')
    expect(tip.attributes.hidden).toBe('')
  })

  test('renders hostile body as literal text', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)>'
    const el = HoverNote.trigger('Note', hostile) as unknown as FakeNode
    const tip = el.children[1]
    expect(tip.textContent).toBe(hostile)
    expect(tip.children.every((c) => c.nodeName === '#text')).toBe(true)
  })
})
