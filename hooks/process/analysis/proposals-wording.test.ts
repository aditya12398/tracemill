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

test('the long-wait finding states its limit in minutes, not raw milliseconds', () => {
  const [p] = ProposalMaker.make([wait('W1'), wait('W2'), wait('W3')], [], [])
  expect(p.finding).toBe('3 waits over 20 min, idle or waiting on the user.')
  expect(p.finding).not.toContain(' ms')
})
