import { afterEach, beforeEach, expect, test } from 'bun:test'

import type { SignalKind } from './signal-queries'
import { SignalFixture } from './signal-fixture'

let fx: SignalFixture
beforeEach(async () => { fx = await SignalFixture.create() })
afterEach(async () => { await fx.close() })

const ZERO = {
  steps: 0, permission_prompts: 0, permission_allowed: 0, permission_denied: 0, permission_unknown: 0, permission_delay_ms_total: 0,
  permission_delay_ms_max: 0, hook_decisions: 0, hook_asks: 0, hook_denies: 0, mcp_calls: 0, mcp_failed: 0, cache_hit_steps: 0,
  cache_miss_steps: 0, prompts_with_delay: 0, response_delay_ms_total: 0, response_delay_ms_max: 0, interruptions: 0, test_reports: 0,
  tests_passed: 0, tests_failed: 0, thinking_steps: 0, thinking_chars: 0,
}

test('H-07 counts: every field of signalCounts equals the hand total', async () => {
  const events = SignalFixture.signalEvents()
  await fx.add(events)
  expect(fx.store.signalCounts()).toEqual({
    steps: events.length,
    permission_prompts: 5, permission_allowed: 3, permission_denied: 1, permission_unknown: 1,
    permission_delay_ms_total: 6000, permission_delay_ms_max: 3000,
    hook_decisions: 2, hook_asks: 1, hook_denies: 1,
    mcp_calls: 4, mcp_failed: 1,
    cache_hit_steps: 3, cache_miss_steps: 2,
    prompts_with_delay: 3, response_delay_ms_total: 60_000, response_delay_ms_max: 30_000,
    interruptions: 2,
    test_reports: 2, tests_passed: 15, tests_failed: 1,
    thinking_steps: 2, thinking_chars: 150,
  })
  expect(fx.store.mcpByServer()).toEqual([{ server: 'ouroboros', calls: 3, failed: 1 }, { server: 'penpot', calls: 1, failed: 0 }])
})

test('running the ingest twice changes no count', async () => {
  await fx.add(SignalFixture.signalEvents())
  const before = fx.store.signalCounts()
  await fx.ingestor().ingestAll()
  fx.store.deleteCursors()
  await fx.ingestor().ingestAll()
  expect(fx.store.signalCounts()).toEqual(before)
})

test('scope narrows by session, task plus session, case and time', async () => {
  await fx.add(SignalFixture.signalEvents('s1', 'T-1', 'c1', 0, 1_000_000))
  await fx.add(SignalFixture.signalEvents('s2', 'T-2', 'c2', 0, 9_000_000).slice(0, 5))
  expect(fx.store.signalCounts().permission_prompts).toBe(10)
  expect(fx.store.signalCounts({ sessionId: 's2' }).permission_prompts).toBe(5)
  expect(fx.store.signalCounts({ sessionId: 's1', taskId: 'T-2' }).permission_prompts).toBe(0)
  expect(fx.store.signalCounts({ sessionId: 's2', taskId: 'T-2' }).permission_prompts).toBe(5)
  expect(fx.store.signalCounts({ taskId: 'T-2' }).permission_prompts).toBe(10)   // task needs a session: ignored alone
  expect(fx.store.signalCounts({ caseName: 'c1' }).permission_prompts).toBe(5)
  expect(fx.store.signalCounts({ sinceTs: 9_000_000 }).permission_prompts).toBe(5)
  expect(fx.store.signalCounts({ sinceTs: 99_000_000 })).toEqual(ZERO)
  expect(fx.store.mcpByServer({ caseName: 'c2' })).toEqual([])
})

test('stepsBySignal returns each signal kind with its signals, newest first', async () => {
  await fx.add(SignalFixture.signalEvents())
  const want: Record<SignalKind, number> = {
    permission: 5, permission_denied: 1, hook: 2, mcp: 4, cache_hit: 3, delay: 3, interruption: 2, test_report: 2, thinking: 2,
  }
  for (const [kind, n] of Object.entries(want) as [SignalKind, number][]) {
    const rows = fx.store.stepsBySignal(kind, 50)
    expect(rows.length).toBe(n)
    expect(rows.every((r) => r.signals !== undefined)).toBe(true)
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1]!.ts).toBeGreaterThanOrEqual(rows[i]!.ts)
  }
  expect(fx.store.stepsBySignal('permission_denied', 5)[0]!.signals!.perm_answer).toBe('deny')
  expect(fx.store.stepsBySignal('test_report', 5).map((r) => r.signals!.test_framework).sort()).toEqual(['bun', 'pytest'])
  expect(fx.store.stepsBySignal('mcp', 1_000_000).length).toBe(4)
  expect(fx.store.stepsBySignal('mcp', 0).length).toBe(1)
})

test('no signals at all: zero counts, no servers, rows without signals', async () => {
  await fx.add([SignalFixture.event(0), SignalFixture.event(1)])
  expect(fx.store.signalCounts()).toEqual({ ...ZERO, steps: 2 })
  expect(fx.store.mcpByServer()).toEqual([])
  expect(fx.store.stepsBySession('s1').every((r) => r.signals === undefined && !('perm_by' in r))).toBe(true)
  expect(fx.store.signalCounts({ sessionId: 'none' })).toEqual(ZERO)
})

test('round trip: content comes back from stepContent and is not in bulk reads', async () => {
  await fx.add([
    SignalFixture.event(0, { permission: { by: 'rule', answer: 'allow', delay_ms: 1, rule: 'Bash(ls)' }, hook_decision: { hook: 'g', decision: 'ask', reason: 'why' }, thinking_chars: 3, thinking: 'abc' }),
    SignalFixture.event(1),
  ])
  expect(fx.store.stepContent('s1:0')).toEqual([{ kind: 'hook_reason', text: 'why' }, { kind: 'rule', text: 'Bash(ls)' }, { kind: 'thinking', text: 'abc' }])
  expect(fx.store.stepContent('s1:1')).toEqual([])
  expect(fx.store.stepsBySession('s1')[0]!.signals!.content).toEqual([])
})

test('fill rule: the live copy without a signal is filled by the backfill copy; a first value is kept', async () => {
  const live = SignalFixture.event(0)
  const backfill = SignalFixture.event(0, { source: 'backfill', permission: { by: 'rule', answer: 'allow', delay_ms: 500 }, mcp_server: 'first', response_delay_ms: 7 })
  await fx.add([live])
  await fx.add([backfill], 's1.backfill.jsonl')
  expect(fx.store.countSteps()).toBe(1)
  expect(fx.store.stepsBySession('s1')[0]!.signals!.perm_answer).toBe('allow')
  const later = SignalFixture.event(0, { source: 'backfill', mcp_server: 'second', permission: { by: 'hook', answer: 'deny', delay_ms: 9 } })
  await fx.add([later], 's1.backfill2.jsonl')
  const s = fx.store.stepsBySession('s1')[0]!.signals!
  expect([s.mcp_server, s.perm_answer, s.perm_by, s.perm_delay_ms]).toEqual(['first', 'allow', 'rule', 500])
})

test('hostile text is stored as text; a long perm_by-like name is cut; a secret is stored nowhere', async () => {
  const secret = 'sk-ant-api03-' + 'abcdefghijklmnopqrst'
  await fx.add([SignalFixture.event(0, {
    thinking: "'); DROP TABLE step_content;--", thinking_chars: 5, mcp_server: 'm'.repeat(300),
    permission: { by: 'rule', answer: 'allow', delay_ms: 1, rule: `rule ${secret}` },
    hook_decision: { hook: 'h', decision: 'deny', reason: secret },
  })])
  expect(fx.store.stepContent('s1:0').find((c) => c.kind === 'thinking')!.text).toBe("'); DROP TABLE step_content;--")
  expect(fx.store.stepsBySession('s1')[0]!.signals!.mcp_server.length).toBe(100)
  const { Database } = await import('bun:sqlite')
  const db = new Database(fx.dbPath, { readonly: true })
  const dump = JSON.stringify([db.query('SELECT * FROM step').all(), db.query('SELECT * FROM step_content').all()])
  db.close()
  expect(dump).not.toContain(secret)
})

test('performance: 200,000 rows, signalCounts under 2 s and stepsBySignal under 500 ms', () => {
  const { Database } = require('bun:sqlite') as typeof import('bun:sqlite')
  fx.store.close()
  const db = new Database(fx.dbPath)
  const insert = db.prepare(
    "INSERT INTO step (id, case_name, session_id, task_id, ts, stage, event_type, tool, cmd_head, cmd_sub, outcome, tokens_in, tokens_out, cache_read, cache_write, duration_ms, actor_kind, agent_type, model, friction_kind, failure_mode_id, commit_sha, src_file, src_offset, perm_answer, perm_delay_ms, mcp_server, cache_hit) " +
    "VALUES (?, 'c', ?, 'T-1', ?, '', 'tool_call', '', '', '', 'ok', 0, 0, 0, 0, 0, 'main', '', '', '', '', '', 'f', 0, ?, ?, ?, ?)",
  )
  db.transaction(() => {
    for (let i = 0; i < 200_000; i++) {
      insert.run(`s:${i}`, `s${i % 10}`, i, i % 50 === 0 ? 'allow' : '', i % 50 === 0 ? 100 : 0, i % 20 === 0 ? 'srv' : '', i % 3)
    }
  })()
  db.close()
  fx.store.open(fx.dbPath)
  let t = performance.now()
  const counts = fx.store.signalCounts()
  const countsMs = performance.now() - t
  t = performance.now()
  const rows = fx.store.stepsBySignal('permission', 50)
  const rowsMs = performance.now() - t
  console.log(`SIGNALS 200k rows: signalCounts ${countsMs.toFixed(0)}ms, stepsBySignal ${rowsMs.toFixed(0)}ms`)
  expect(counts.steps).toBe(200_000)
  expect(counts.permission_prompts).toBe(4000)
  expect(rows.length).toBe(50)
  expect(countsMs).toBeLessThan(2000)
  expect(rowsMs).toBeLessThan(500)
}, 60_000)

test('sampleSteps: same seed same rows, other seeds differ, big count returns all, 0 clamps to 1', async () => {
  await fx.add(Array.from({ length: 40 }, (_, i) => SignalFixture.event(i)))
  const ids = (n: number, seed: number): string[] => fx.store.sampleSteps(n, seed).map((r) => r.id)
  expect(ids(10, 1)).toEqual(ids(10, 1))
  expect(ids(10, 1)).not.toEqual(ids(10, 400_000))
  expect(ids(1000, 1).length).toBe(40)
  expect(new Set(ids(1000, 1)).size).toBe(40)
  expect(ids(0, 1).length).toBe(1)
})
