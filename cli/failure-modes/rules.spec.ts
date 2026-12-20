import { describe, expect, test } from 'bun:test'

import { FailureModeContext } from './failure-mode-context'
import type { FailureModeRule } from './failure-mode-rule'
import { FailureModeTaxonomy } from './failure-mode-taxonomy'
import type { StepRow } from '../trajectory/step-row'
import { StepFixture } from './step-fixture'

const rule = (id: string): FailureModeRule => FailureModeTaxonomy.rules().find((r) => r.mode.id === id)!
const hitsOf = (id: string, rows: StepRow[]) => rule(id).find(rows, FailureModeContext.build(rows))
const hitIds = (id: string, rows: StepRow[]): string[] => hitsOf(id, rows).map((h) => h.step_id)

const bunFail = () => StepFixture.row({ tool: 'Bash', cmd_head: 'bun', cmd_sub: 'test', outcome: 'fail' })
const edit = (file: string, over: Partial<StepRow> = {}) => StepFixture.row({ tool: 'Edit', files: [file], ...over })
const check = (head: string, over: Partial<StepRow> = {}) => StepFixture.row({ tool: 'Bash', cmd_head: head, outcome: 'fail', ...over })

describe('LoopRule', () => {
  test('4 failing bun test runs in one task hit all four', () => {
    const rows = [bunFail(), bunFail(), bunFail(), bunFail()]
    const hits = hitsOf('loop', rows)
    const ids = rows.map((r) => r.id)
    expect(hits.map((h) => h.step_id)).toEqual(ids)
    expect(hits.every((h) => h.mode_id === 'loop')).toBe(true)
    expect(hits[0].evidence_step_ids).toEqual(ids)
  })

  test('3 passing runs give no hit', () => {
    const rows = [1, 2, 3].map(() => StepFixture.row({ tool: 'Bash', cmd_head: 'bun', cmd_sub: 'test' }))
    expect(hitIds('loop', rows)).toEqual([])
  })
})

describe('ReworkRule', () => {
  test('stage moves Specs, Plan, Specs hit the two Specs moves', () => {
    const specs1 = StepFixture.row({ event_type: 'stage_move', stage: 'Specs' })
    const plan = StepFixture.row({ event_type: 'stage_move', stage: 'Plan' })
    const specs2 = StepFixture.row({ event_type: 'stage_move', stage: 'Specs' })
    const hits = hitsOf('rework', [specs1, plan, specs2])
    expect(hits.map((h) => h.step_id)).toEqual([specs1.id, specs2.id])
    expect(hits.every((h) => h.mode_id === 'rework')).toBe(true)
  })

  test('no return gives no hit', () => {
    const rows = [StepFixture.row({ event_type: 'stage_move', stage: 'Specs' }), StepFixture.row({ event_type: 'stage_move', stage: 'Plan' })]
    expect(hitIds('rework', rows)).toEqual([])
  })
})

describe('CostRule', () => {
  const spend = () => [1, 2, 3, 4, 5, 6].map(() => StepFixture.row({ tool: 'Bash', cmd_head: 'node', tokens_in: 10000 }))

  test('60000 tokens with no yield hits every step', () => {
    const rows = spend()
    expect(hitIds('cost', rows)).toEqual(rows.map((r) => r.id))
    expect(hitsOf('cost', rows)[0].mode_id).toBe('cost')
  })

  test('the same tokens with a successful Edit give no hit', () => {
    const rows = [...spend(), StepFixture.row({ tool: 'Edit', files: ['/p/a.ts'], outcome: 'ok' })]
    expect(hitIds('cost', rows)).toEqual([])
  })
})

describe('friction rules', () => {
  const kinds: [string, string][] = [
    ['permission_denial', 'permission_denial'],
    ['hook_block', 'hook_block'],
    ['tool_error', 'tool_error'],
  ]

  for (const [modeId, kind] of kinds) {
    test(`${modeId}: a row with friction_kind ${kind} hits only itself`, () => {
      const hit = StepFixture.row({ friction_kind: kind, outcome: 'fail' })
      const others = [
        StepFixture.row({ friction_kind: 'retry', outcome: 'fail' }),
        StepFixture.row({ friction_kind: '', outcome: 'fail' }),
        StepFixture.row({ friction_kind: '' }),
      ]
      const hits = hitsOf(modeId, [hit, ...others])
      expect(hits.map((h) => h.step_id)).toEqual([hit.id])
      expect(hits[0].mode_id).toBe(modeId)
      expect(hits[0].evidence_step_ids).toEqual([hit.id])
    })
  }
})

describe('WrongFileRule', () => {
  test('a context_loss then a failed call within 5 calls hits the failed call, not the handoff', () => {
    const handoff = StepFixture.row({ event_type: 'context_loss', tool: '' })
    const ok = StepFixture.row({ tool: 'Read', files: ['/p/a.ts'] })
    const failed = StepFixture.row({ tool: 'Edit', files: ['/p/a.ts'], outcome: 'fail' })
    const hits = hitIds('wrong_file', [handoff, ok, failed])
    expect(hits).toEqual([failed.id])
    expect(hits).not.toContain(handoff.id)
  })

  test('no failure after the handoff gives no hit', () => {
    const handoff = StepFixture.row({ event_type: 'context_loss', tool: '' })
    expect(hitIds('wrong_file', [handoff, StepFixture.row({ tool: 'Read' })])).toEqual([])
  })
})

describe('SyntaxEditRule', () => {
  test('edit a.ts, failed tsc, edit a.ts hits the first edit with 3 evidence steps', () => {
    const e1 = edit('/p/a.ts')
    const tsc = check('tsc')
    const e2 = edit('/p/a.ts')
    const hits = hitsOf('syntax_edit', [e1, tsc, e2])
    expect(hits.map((h) => h.step_id)).toEqual([e1.id])
    expect(hits[0].mode_id).toBe('syntax_edit')
    expect(hits[0].evidence_step_ids).toEqual([e1.id, tsc.id, e2.id])
  })

  test('a failing test run is not a syntax check', () => {
    const rows = [edit('/p/a.ts'), bunFail(), edit('/p/a.ts')]
    expect(hitIds('syntax_edit', rows)).toEqual([])
  })

  test('the re-edit must be of the same file', () => {
    const rows = [edit('/p/a.ts'), check('tsc'), edit('/p/b.ts')]
    expect(hitIds('syntax_edit', rows)).toEqual([])
  })

  test('a failed check more than 3 steps after the edit gives no hit', () => {
    const e1 = edit('/p/a.ts')
    const fillers = [1, 2, 3].map(() => StepFixture.row({ tool: 'Read', files: ['/p/x.ts'] }))
    const rows = [e1, ...fillers, check('tsc'), edit('/p/a.ts')]
    expect(hitIds('syntax_edit', rows)).toEqual([])
  })
})

describe('every rule', () => {
  test('returns [] for no rows and for rows of empty strings, and never throws', () => {
    const empty = StepFixture.row({
      id: '', case_name: '', session_id: '', task_id: '', stage: '', event_type: '', tool: '', cmd_head: '', cmd_sub: '',
      outcome: 'unknown', actor_kind: '', agent_type: '', model: '', friction_kind: '', failure_mode_id: '', commit_sha: '',
      src_file: '', files: [],
    })
    const rows = [empty]
    for (const r of FailureModeTaxonomy.rules()) {
      expect(() => r.find([], FailureModeContext.build([]))).not.toThrow()
      expect(r.find([], FailureModeContext.build([]))).toEqual([])
      expect(() => r.find(rows, FailureModeContext.build(rows))).not.toThrow()
      expect(r.find(rows, FailureModeContext.build(rows))).toEqual([])
    }
  })
})
