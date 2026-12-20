import { expect, test } from 'bun:test'

import { FocusMeasure } from './focus-measure'
import { task } from './task-facts.fixture'

const ctx = { medianTokensPerTask: null, medianMsPerTask: null }
const lookup = (...ok: string[]) => ({ passed: (d: string) => ok.includes(d) })

test('20 steps, 5 unfocused gives 0.75', () => {
  expect(new FocusMeasure(lookup()).taskValue(task({ steps: 20, unfocusedSteps: 5 }), ctx)).toBe(0.75)
  expect(new FocusMeasure(lookup()).taskValue(task({ steps: 0 }), ctx)).toBeNull()
  expect(new FocusMeasure(lookup()).taskValue(task({ steps: 2, unfocusedSteps: 9 }), ctx)).toBe(0)
})

test('trust checked only when loop and rework both pass', () => {
  const t = [task({ steps: 20, unfocusedSteps: 5 })]
  expect(new FocusMeasure(lookup('mode:loop', 'mode:rework')).measure(t, ctx).trust).toBe('checked')
  expect(new FocusMeasure(lookup('mode:loop')).measure(t, ctx).trust).toBe('counted')
  expect(new FocusMeasure(lookup('mode:rework')).measure(t, ctx).trust).toBe('counted')
  expect(new FocusMeasure(lookup()).measure(t, ctx).trust).toBe('counted')
})

test('evidence is the unfocused steps', () => {
  const t = task({ steps: 4, unfocusedSteps: 2, evidence: { failed: [], repeated: [], unfocused: ['u1', 'u2'], prompts: [], permission: [], reverts: [] } })
  expect(new FocusMeasure(lookup()).measure([t], ctx).evidenceRefs).toEqual(['step:u1', 'step:u2'])
})
