import { describe, expect, test } from 'bun:test'

import { ConfigLoader } from '../config'
import type { ProcessEvent } from '../event'
import { StageInferrer } from './stage-inferrer'

let n = 0
const ev = (over: Partial<ProcessEvent> = {}): ProcessEvent => ({
  v: 1, id: `s:${++n}`, ts: n, run_id: 'app:2026-12-17', session_id: 's', task_id: 'T-1', case: 'app', stage: 'Requirements',
  event_type: 'tool_call', raw_tool: '', command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '',
  outcome: { status: 'ok' }, tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '',
  source: 'live', approximate: false, ...over,
})
const read = (over = {}) => ev({ raw_tool: 'Read', file_paths: ['/a/src/x.ts'], ...over })
const edit = (path = '/a/src/x.ts', over = {}) => ev({ raw_tool: 'Edit', file_paths: [path], ...over })
const run = (status: 'ok' | 'fail', over = {}) => ev({ raw_tool: 'Bash', command_head: 'bun', command_sub: 'test', outcome: { status }, ...over })
const git = (sub: string) => ev({ raw_tool: 'Bash', command_head: 'git', command_sub: sub })
const prompt = (over = {}) => ev({ event_type: 'user_prompt', ...over })

const stages = (events: ProcessEvent[], user: unknown = null) => StageInferrer.apply(events, ConfigLoader.merge(user)).map((e) => e.stage)

describe('StageInferrer', () => {
  test('follows a request from reading to shipping', () => {
    expect(stages([prompt(), read(), edit(), run('fail'), edit(), run('ok'), git('commit'), git('push')]))
      .toEqual(['Explore', 'Explore', 'Build', 'Test', 'Fix', 'Test', 'Ship', 'Ship'])
  })

  test('Ship covers the commit or push only; later work returns to what came before', () => {
    expect(stages([edit(), git('commit'), read(), git('push'), ev({ event_type: 'model_turn' })])).toEqual(['Build', 'Ship', 'Build', 'Ship', 'Build'])
  })

  test('using a browser after an edit is testing, before one it is not', () => {
    const browser = () => ev({ raw_tool: 'mcp__claude-in-chrome__computer' })
    const playwright = () => ev({ raw_tool: 'mcp__playwright__browser_click' })
    expect(stages([browser(), edit(), browser(), edit(), playwright()])).toEqual(['Explore', 'Build', 'Test', 'Build', 'Test'])
  })

  test('browser checks handed to a new task or agent still count as testing', () => {
    expect(stages([edit(), ev({ raw_tool: 'mcp__claude-in-chrome__computer', task_id: 'T-2' })])).toEqual(['Build', 'Test'])
  })

  test('reading after the first edit does not go back to Explore', () => {
    expect(stages([edit(), read()])).toEqual(['Build', 'Build'])
  })

  test('questions, plan mode and plan files are Plan', () => {
    expect(stages([read(), ev({ raw_tool: 'AskUserQuestion' }), ev({ raw_tool: 'ExitPlanMode' }), edit('/a/docs/specs/x.md'), edit()]))
      .toEqual(['Explore', 'Plan', 'Plan', 'Plan', 'Build'])
  })

  test('a new task starts again, but a failed test still makes the next edit a Fix', () => {
    expect(stages([edit(), run('fail'), prompt({ task_id: 'T-2' }), edit('/a/src/x.ts', { task_id: 'T-2' })]))
      .toEqual(['Build', 'Test', 'Explore', 'Fix'])
  })

  test('a mapped command sets the stage for the rest of its task', () => {
    const skill = ev({ raw_tool: 'Skill', command_head: 'superpowers:code-review' })
    expect(stages([skill, read(), read({ task_id: 'T-2' })], { stages: { detect: 'done', commands: { 'code-review': 'Review' } } }))
      .toEqual(['Review', 'Review', 'Explore'])
  })

  test('sessions of a project with a manifest or a tracker keep their stages', () => {
    const manifest = read({ run_id: 'app:run-1', stage: 'Backend' })
    const moved = [ev({ session_id: 't', event_type: 'stage_move', stage: 'Design' }), read({ session_id: 't', stage: 'Design' })]
    expect(stages([manifest, ...moved])).toEqual(['Backend', 'Design', 'Design'])
  })

  test('returns the events in the order given, without changing the originals', () => {
    const late = edit('/a/src/x.ts', { ts: 20 })
    const early = read({ ts: 10 })
    expect(stages([late, early])).toEqual(['Build', 'Explore'])
    expect(late.stage).toBe('Requirements')
  })

  test('the stage order gains the inferred and tracker names', () => {
    const config = ConfigLoader.merge({ stages: { detect: 'done', tracker: { file: 'PLAN.md', prefix: 'Phase:', names: ['Design'] } } })
    expect(StageInferrer.order(config).slice(-7)).toEqual(['Design', 'Explore', 'Plan', 'Build', 'Test', 'Fix', 'Ship'])
    expect(StageInferrer.order(config)[0]).toBe('Requirements')
  })
})
