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
})
