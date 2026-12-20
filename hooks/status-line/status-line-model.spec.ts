import { expect, test } from 'bun:test'

import type { RankLookup } from './status-view'
import { StatusLineModel } from './status-line-model'

const ok = (entry: { rank: number | null; low: boolean } | null, ranked = 12): RankLookup => ({ kind: 'ok', ranked, entry })
const view = (o: Partial<Parameters<typeof StatusLineModel.view>[0]>) =>
  StatusLineModel.view({ recorderOn: true, friction: 0, file: '/w/src/a.ts', cache: ok({ rank: 3, low: false }), ...o })

test('H-13 working: file ranked 3 of 12', () => {
  expect(view({ friction: 7 })).toEqual({ state: 'working', text: 'friction 7 · a.ts hotspot #3 of 12' })
})
test('rank 1 of 1', () => {
  expect(view({ cache: ok({ rank: 1, low: false }, 1) }).text).toBe('friction 0 · a.ts hotspot #1 of 1')
})
test('H-13 low confidence, also when a rank value is present', () => {
  const t = 'friction 0 · a.ts low confidence (needs 3 sessions, 5 touches)'
  expect(view({ cache: ok({ rank: null, low: true }) })).toEqual({ state: 'low-confidence', text: t })
  expect(view({ cache: ok({ rank: 2, low: true }) })).toEqual({ state: 'low-confidence', text: t })
  expect(view({ cache: ok({ rank: null, low: false }) }).state).toBe('low-confidence')
})
test('H-13 no history: missing, unreadable, absent entry, no file', () => {
  expect(view({ cache: { kind: 'missing' } })).toEqual({ state: 'no-history', text: 'friction 0 · no hotspot history yet' })
  expect(view({ cache: { kind: 'unreadable' } }).text).toBe('friction 0 · no hotspot history yet')
  expect(view({ cache: ok(null) })).toEqual({ state: 'no-history', text: 'friction 0 · a.ts has no history' })
  expect(view({ file: null })).toEqual({ state: 'no-history', text: 'friction 0 · no file yet' })
})
test('H-13 recorder off wins over everything', () => {
  expect(view({ recorderOn: false, friction: 9 })).toEqual({ state: 'recorder-off', text: 'Tracemill: recorder off' })
})
test('null friction shows friction ?', () => {
  expect(view({ friction: null }).text).toBe('friction ? · a.ts hotspot #3 of 12')
})
test('base: 40 characters kept, 41 cut with an ellipsis', () => {
  const n40 = 'a'.repeat(40)
  expect(view({ file: `/x/${n40}` }).text).toContain(` · ${n40} hotspot`)
  expect(view({ file: `/x/${n40}b` }).text).toContain(` · ${n40}… hotspot`)
})
test('base: control characters removed, only-control name becomes file', () => {
  expect(view({ file: '/x/a\nb\u001b[31m.ts' }).text).toBe('friction 0 · ab[31m.ts hotspot #3 of 12')
  expect(view({ file: '/x/\u0001\u007f\n' }).text).toBe('friction 0 · file hotspot #3 of 12')
  // eslint-disable-next-line no-control-regex
  expect(view({ file: `/x/${'z\u001b'.repeat(4000)}` }).text).not.toMatch(/[\u0000-\u001f\u007f]/)
})
test('base: right-to-left letters kept, override marks removed', () => {
  expect(view({ file: '/x/שלום\u202e.ts' }).text).toContain('שלום.ts')
})
