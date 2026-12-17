import { expect, test } from 'claude-code/testing'

import type { Flag } from './flags'
import { ProposalMaker } from './proposals'

const wait = (trace: string): Flag => ({
  id: `user_wait:${trace}:a`,
  kind: 'user_wait',
  trace_id: trace,
  label: 'wait',
  evidence: [`${trace}:a`, `${trace}:b`],
  at: 0,
  measure: 1300000,
  unit: 'ms',
})

test('long waits are shown as findings but make no rule: there is nothing to change', () => {
  expect(ProposalMaker.make([wait('W1'), wait('W2'), wait('W3')], [], [])).toEqual([])
})
