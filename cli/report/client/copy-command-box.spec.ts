import { afterEach, beforeEach, expect, test } from 'bun:test'

import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { CopyCommandBox } from './copy-command-box'

const g = globalThis as unknown as Record<string, unknown>
let saved: [unknown, PropertyDescriptor]

const all = (n: FakeNode, pred: (x: FakeNode) => boolean): FakeNode[] => [...(pred(n) ? [n] : []), ...n.children.flatMap((c) => all(c, pred))]
const clipboard = (writeText: () => Promise<void>): void => { Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText } } }) }

beforeEach(() => {
  saved = [g.document, Object.getOwnPropertyDescriptor(globalThis, 'navigator')!]
  g.document = new FakeDocument([])
})
afterEach(() => {
  g.document = saved[0]
  Object.defineProperty(globalThis, 'navigator', saved[1])
})

async function press(): Promise<{ box: FakeNode; before: string; after: string }> {
  const box = CopyCommandBox.render('npx tracemill@beta view') as unknown as FakeNode
  const button = all(box, (n) => n.nodeName === 'button')[0]!
  button.dispatch('click')
  const before = button.textContent
  for (let i = 0; i < 5; i++) await Promise.resolve()
  return { box, before, after: button.textContent }
}

test('says Copied only after the clipboard took the command', async () => {
  clipboard(() => Promise.resolve())
  expect(await press()).toMatchObject({ before: 'Copy command', after: 'Copied' })
})

test('a refused clipboard never reads Copied: the command is there to copy by hand', async () => {
  clipboard(() => Promise.reject(new Error('denied')))
  const { box, after } = await press()
  expect(after).toBe('Copy command')
  expect(box.textContent).toContain('Copy it from here')
})
