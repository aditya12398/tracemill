import { describe, expect, test } from 'bun:test'

import { DemoData } from './demo-data'
import { FlagFinder } from '../../hooks/process/analysis/flag-finder'
import { TraceBuilder } from '../../hooks/process/analysis/trace-builder'
import { ActivityMapper } from '../../hooks/process/activity-map'

const demo = DemoData.build()
const config = demo.config

describe('DemoData', () => {
  test('is the same every time', () => {
    expect(DemoData.build()).toEqual(demo)
  })

  test('has every kind of event the viewer can show', () => {
    const types = new Set(demo.events.map((e) => e.event_type))
    for (const t of ['user_prompt', 'tool_call', 'model_turn', 'stage_move', 'decision', 'commit', 'friction', 'context_loss', 'agent_spawn', 'agent_return']) expect(types.has(t as any)).toBe(true)
    expect(new Set(demo.events.map((e) => e.prompt_tag).filter(Boolean))).toEqual(new Set(['new_request', 'approval', 'correction']))
    expect(new Set(demo.events.map((e) => e.friction_kind).filter(Boolean)).size).toBeGreaterThan(1)
  })

  test('raises every kind of finding', () => {
    const flags = FlagFinder.all({
      traces: [...TraceBuilder.build(demo.events, 'task'), ...TraceBuilder.build(demo.events, 'run')],
      allEvents: demo.events,
      mapper: ActivityMapper.shared(config.mapping),
      config,
    })
    const kinds = new Set(flags.map((f) => f.kind))
    for (const k of ['loop', 'rework', 'high_cost', 'user_wait', 'context_break', 'deviation']) expect([k, kinds.has(k as any)]).toEqual([k, true])
  })

  test('has sessions on branches, with titles, and two runs to compare', () => {
    const sessions = new Set(demo.events.map((e) => e.session_id))
    expect(sessions.size).toBe(6)
    for (const s of sessions) {
      expect(demo.sessionNames[s]).toBeTruthy()
      expect(demo.sessionBranches[s]).toBeTruthy()
    }
    expect(new Set(demo.events.map((e) => e.run_id)).size).toBe(2)
    expect(new Set(demo.events.map((e) => e.actor.model).filter(Boolean)).size).toBeGreaterThanOrEqual(2)
    expect(new Set(demo.events.map((e) => e.id)).size).toBe(demo.events.length)
  })

  test('keeps why a hook or permission stopped a call only because its own settings record content, as a real recording would', () => {
    const demo = DemoData.build()
    const reasons = demo.events.filter((e) => e.event_type === 'friction' && (e.friction_kind === 'hook_block' || e.friction_kind === 'permission_denial') && (e.intent ?? '') !== '')
    expect(reasons.length).toBeGreaterThan(0)
    expect(demo.config.signals.content).toBe(true)
  })
})

test('a file the agent creates is written, not edited, as in a real session: the cart page task breaks no read-before-edit', async () => {
  const { Conformance } = await import('../../hooks/process/conformance/conformance')
  const d = DemoData.build()
  const r = Conformance.of(d.events, d.config as any).find((x) => x.id === 'read-before-edit')!
  const keys = r.broken.map((b) => b.key)
  expect(keys).not.toContain('demo-1/t1')
  expect(r.broken.find((b) => b.key === 'demo-2/t1')?.why ?? '').not.toMatch(/pay\.tsx|pay\.ts without/)
})

test('like the recorder, each demo tool error keeps the kind of error, so Evidence can say it', () => {
  const errors = DemoData.build().events.filter((e) => e.friction_kind === 'tool_error')
  expect(errors.length).toBeGreaterThan(0)
  for (const e of errors) expect(e.error_kind).toBeDefined()
})
