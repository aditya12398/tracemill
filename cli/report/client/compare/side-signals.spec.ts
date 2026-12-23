import { describe, expect, test } from 'bun:test'

import type { ProcessEvent } from '../../../../hooks/process/event'
import { SideSignals } from './side-signals'

let n = 0
const ev = (over: Partial<ProcessEvent>): ProcessEvent => ({
  id: `e${++n}`, ts: n, session_id: 's', task_id: 't1', event_type: 'tool_call', raw_tool: 'Bash', command_head: '', command_sub: '',
  outcome: { status: 'ok' }, ...over,
}) as ProcessEvent
const test_ = (status: 'ok' | 'fail', task = 't1'): ProcessEvent => ev({ task_id: task, command_head: 'bun', command_sub: 'test', outcome: { status } })

describe('SideSignals', () => {
  test('step-ins are corrections, permission prompts and questions', () => {
    const events = [
      ev({ event_type: 'user_prompt', prompt_tag: 'correction' }),
      ev({ event_type: 'user_prompt', prompt_tag: 'new_request' }),
      ev({ permission: { by: 'rule', answer: 'allow', delay_ms: 1 } }),
      ev({ event_type: 'decision' }),
      ev({}),
    ]
    expect(SideSignals.of(events).stepIns).toBe(3)
  })

  test('quality signals are corrections, reverts and tasks whose final tests fail', () => {
    const events = [
      ev({ event_type: 'user_prompt', prompt_tag: 'correction' }),
      ev({ command_head: 'git', command_sub: 'revert' }),
      ev({ command_head: 'git', command_sub: 'restore' }),
      // failed then passed: the final test is a pass
      test_('fail', 'fixed'), test_('ok', 'fixed'),
      test_('ok', 'broken'), test_('fail', 'broken'),
    ]
    expect(SideSignals.of(events).qualitySignals).toBe(4)
  })
})
