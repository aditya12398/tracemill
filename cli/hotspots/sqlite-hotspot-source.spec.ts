import { expect, test } from 'bun:test'

import { HotspotFixture, type FxStep } from './hotspot-fixture'
import type { FileTally, SessionTally } from './hotspot-types'
import { SqliteHotspotSource } from './sqlite-hotspot-source'

function tallies(fx: HotspotFixture, caseName = 'demo', since: number | null = null): SessionTally[] {
  return new SqliteHotspotSource(fx.path).tallies(caseName, since)
}

function file(ts: SessionTally[], session: string, path: string): FileTally {
  const t = ts.find((s) => s.sessionId === session)!.files.get(path)!
  expect(t).toBeDefined()
  return t
}

const edit = (id: string, ts: number, path: string, o: Partial<FxStep> = {}): FxStep => ({ id, ts, tool: 'Edit', files: [path], ...o })
const bunTest = (id: string, ts: number, outcome: 'ok' | 'fail', files: string[] = []): FxStep =>
  ({ id, ts, tool: 'Bash', head: 'bun', sub: 'test', outcome, files })

test('H-06: touches, sessions, time and tokens per file equal hand-computed values', () => {
  const fx = new HotspotFixture().add([
    { id: 'a1', ts: 1, session: 's1', files: ['src/a.ts'], ms: 100, tin: 10, tout: 5 },
    { id: 'a2', ts: 2, session: 's1', files: ['src/a.ts', 'src/b.ts'], ms: 40, tin: 1, tout: 2 },
    { id: 'a3', ts: 3, session: 's2', files: ['src/a.ts'], ms: 60, tin: 3, tout: 4 },
    { id: 'a4', ts: 4, session: 's3', files: ['src/b.ts'], ms: 7, tin: 0, tout: 1 },
  ])
  const ts = tallies(fx)
  expect(ts.map((t) => t.sessionId).sort()).toEqual(['s1', 's2', 's3'])
  expect(file(ts, 's1', 'src/a.ts')).toMatchObject({ touches: 2, ms: 140, tokens: 18 })
  expect(file(ts, 's1', 'src/b.ts')).toMatchObject({ touches: 1, ms: 40, tokens: 3 }) // a step on two files adds to both
  expect(file(ts, 's2', 'src/a.ts')).toMatchObject({ touches: 1, ms: 60, tokens: 7 })
  expect(file(ts, 's3', 'src/b.ts')).toMatchObject({ touches: 1, ms: 7, tokens: 1 })
})

test('H-06: two overlapping agent steps on one file are summed', () => {
  const fx = new HotspotFixture().add([
    { id: 'x1', ts: 5, files: ['f.ts'], ms: 30 },
    { id: 'x2', ts: 5, files: ['f.ts'], ms: 70 },
  ])
  expect(file(tallies(fx), 's1', 'f.ts').ms).toBe(100)
})

test('sessions without file touches and other cases are left out', () => {
  const fx = new HotspotFixture().add([
    { id: 'n1', ts: 1, session: 'quiet' },
    { id: 'o1', ts: 1, session: 'other', case: 'other', files: ['z.ts'] },
    { id: 'd1', ts: 1, session: 'mine', files: ['z.ts'] },
  ])
  expect(tallies(fx).map((t) => t.sessionId)).toEqual(['mine'])
})

test('loops and rework come from failure_mode_id; one step is one trouble event but shows in each line', () => {
  const fx = new HotspotFixture().add([
    { id: 'l1', ts: 1, files: ['f.ts'], mode: 'loop' },
    { id: 'r1', ts: 2, files: ['f.ts'], mode: 'rework' },
    { id: 'lf', ts: 3, files: ['f.ts'], mode: 'loop', outcome: 'fail' },
  ])
  const f = file(tallies(fx), 's1', 'f.ts')
  expect(f.breakdown.loops).toEqual({ count: 2, evidence: ['step:l1', 'step:lf'] })
  expect(f.breakdown.rework).toEqual({ count: 1, evidence: ['step:r1'] })
  expect(f.breakdown.toolErrors).toEqual({ count: 1, evidence: ['step:lf'] })
  expect(f.troubleEvents).toBe(3)
})

test('a failed non-test step is a tool error; a failed bun test step is a failed test', () => {
  const fx = new HotspotFixture().add([
    { id: 'e1', ts: 1, tool: 'Bash', head: 'ls', outcome: 'fail', files: ['f.ts'] },
    { id: 'e2', ts: 2, files: ['f.ts'], friction: 'tool_error' },
    bunTest('t1', 3, 'fail', ['f.ts']),
    { id: 'fine', ts: 4, files: ['f.ts'] },
  ])
  const f = file(tallies(fx), 's1', 'f.ts')
  expect(f.breakdown.toolErrors).toEqual({ count: 2, evidence: ['step:e1', 'step:e2'] })
  expect(f.breakdown.failedTests).toEqual({ count: 1, evidence: ['step:t1'] })
  expect(f.troubleEvents).toBe(3)
  expect(f.touches).toBe(4)
})

test('attributed failed test: edit A, edit B, test fails, edit A, test passes', () => {
  const fx = new HotspotFixture().add([
    edit('e1', 1, 'A'), edit('e2', 2, 'B'), bunTest('t1', 3, 'fail'), edit('e3', 4, 'A'), bunTest('t2', 5, 'ok'),
  ])
  const ts = tallies(fx)
  for (const p of ['A', 'B']) {
    const f = file(ts, 's1', p)
    expect(f.breakdown.failedTests).toEqual({ count: 1, evidence: ['step:t1'] })
    expect(f.breakdown.testOutcome.last).toBe('pass')
    expect(f.breakdown.testOutcome.evidence).toEqual(['step:t2'])
    expect(f.troubleEvents).toBe(1)
  }
  expect(file(ts, 's1', 'A').touches).toBe(2)
})

test('a passing test clears the set; a file edited after the last test has outcome none', () => {
  const fx = new HotspotFixture().add([
    edit('e1', 1, 'A'), bunTest('t1', 2, 'ok'), edit('e2', 3, 'B'), bunTest('t2', 4, 'fail'), edit('e3', 5, 'C'),
  ])
  const ts = tallies(fx)
  expect(file(ts, 's1', 'A').breakdown.failedTests.count).toBe(0)
  expect(file(ts, 's1', 'A').breakdown.testOutcome.last).toBe('pass')
  expect(file(ts, 's1', 'B').breakdown.failedTests.count).toBe(1)
  expect(file(ts, 's1', 'B').breakdown.testOutcome.last).toBe('fail')
  expect(file(ts, 's1', 'C').breakdown.testOutcome).toEqual({ last: 'none', evidence: [] })
})

test('a failed test that lists the file itself counts once, not twice', () => {
  const fx = new HotspotFixture().add([edit('e1', 1, 'A'), bunTest('t1', 2, 'fail', ['A'])])
  const f = file(tallies(fx), 's1', 'A')
  expect(f.breakdown.failedTests).toEqual({ count: 1, evidence: ['step:t1'] })
  expect(f.troubleEvents).toBe(1)
})

test('edit sets are per task', () => {
  const fx = new HotspotFixture().add([
    edit('e1', 1, 'A', { task: 't1' }), edit('e2', 2, 'B', { task: 't2' }), { ...bunTest('t1', 3, 'fail'), task: 't2' },
  ])
  const ts = tallies(fx)
  expect(file(ts, 's1', 'A').breakdown.failedTests.count).toBe(0)
  expect(file(ts, 's1', 'B').breakdown.failedTests.count).toBe(1)
})

test('correction naming src/a.ts credits it', () => {
  const fx = new HotspotFixture().add([
    { id: 'u1', ts: 1, files: ['src/a.ts'] },
    { id: 'u2', ts: 2, files: ['lib/a.ts'] },
    { id: 'c1', ts: 3, event: 'user_prompt', tool: '', tag: 'correction', intent: 'no, fix src/a.ts instead' },
  ])
  const ts = tallies(fx)
  expect(file(ts, 's1', 'src/a.ts').breakdown.corrections).toEqual({ count: 1, evidence: ['step:c1'] })
  expect(file(ts, 's1', 'lib/a.ts').breakdown.corrections.count).toBe(0)
  expect(file(ts, 's1', 'src/a.ts').troubleEvents).toBe(1)
})

test('a basename credits every path of that name touched in the session, and none from other sessions', () => {
  const fx = new HotspotFixture().add([
    { id: 'u1', ts: 1, files: ['src/a.ts'] },
    { id: 'u2', ts: 2, files: ['lib/a.ts'] },
    { id: 'u3', ts: 3, session: 's2', files: ['other/a.ts'] },
    { id: 'c1', ts: 4, event: 'user_prompt', tool: '', tag: 'correction', intent: 'a.ts is wrong' },
  ])
  const ts = tallies(fx)
  expect(file(ts, 's1', 'src/a.ts').breakdown.corrections.count).toBe(1)
  expect(file(ts, 's1', 'lib/a.ts').breakdown.corrections.count).toBe(1)
  expect(file(ts, 's2', 'other/a.ts').breakdown.corrections.count).toBe(0)
})

test('corrections: no file token, other session without touches, or a non-correction tag credit none', () => {
  const fx = new HotspotFixture().add([
    { id: 'u1', ts: 1, files: ['src/a.ts'] },
    { id: 'c1', ts: 2, event: 'user_prompt', tool: '', tag: 'correction', intent: 'that is wrong' },
    { id: 'c2', ts: 3, session: 'quiet', event: 'user_prompt', tool: '', tag: 'correction', intent: 'fix a.ts' },
    { id: 'c3', ts: 4, event: 'user_prompt', tool: '', tag: 'new_request', intent: 'fix a.ts' },
  ])
  const ts = tallies(fx)
  expect(ts.map((t) => t.sessionId)).toEqual(['s1'])
  expect(file(ts, 's1', 'src/a.ts').breakdown.corrections.count).toBe(0)
})

test('reverts are counted in the breakdown but not as trouble', () => {
  const fx = new HotspotFixture().add([
    { id: 'v1', ts: 1, tool: 'Bash', head: 'git', sub: 'revert', files: ['f.ts'] },
    { id: 'v2', ts: 2, tool: 'Bash', head: 'git', sub: 'restore', files: ['f.ts'] },
    { id: 'v3', ts: 3, tool: 'Bash', head: 'git', sub: 'status', files: ['f.ts'] },
  ])
  const f = file(tallies(fx), 's1', 'f.ts')
  expect(f.breakdown.reverts).toEqual({ count: 2, evidence: ['step:v1', 'step:v2'] })
  expect(f.troubleEvents).toBe(0)
})

test('churn is edits beyond the first, per session', () => {
  const fx = new HotspotFixture().add([
    edit('e1', 1, 'A'), edit('e2', 2, 'A'), edit('e3', 3, 'A'),
    edit('e4', 4, 'A', { session: 's2' }),
    { id: 'w1', ts: 5, tool: 'Write', files: ['A'], session: 's3' },
    { id: 'm1', ts: 6, tool: 'MultiEdit', files: ['A'], session: 's3' },
  ])
  const ts = tallies(fx)
  expect(file(ts, 's1', 'A').breakdown.edits).toEqual({ total: 3, churn: 2, evidence: ['step:e1', 'step:e2', 'step:e3'] })
  expect(file(ts, 's2', 'A').breakdown.edits.churn).toBe(0)
  expect(file(ts, 's3', 'A').breakdown.edits).toMatchObject({ total: 2, churn: 1 })
})

test('evidence holds at most 20 ids of the form step:<id>', () => {
  const steps: FxStep[] = Array.from({ length: 30 }, (_, i) => ({ id: `l${i}`, ts: i, files: ['f.ts'], mode: 'loop' }))
  const f = file(tallies(new HotspotFixture().add(steps)), 's1', 'f.ts')
  expect(f.breakdown.loops.count).toBe(30)
  expect(f.breakdown.loops.evidence.length).toBe(20)
  expect(f.breakdown.loops.evidence[0]).toBe('step:l0')
  expect(f.breakdown.loops.evidence.every((e) => /^step:l\d+$/.test(e))).toBe(true)
})

test('since keeps a step exactly at the limit and drops one millisecond older', () => {
  const fx = new HotspotFixture().add([{ id: 'in', ts: 1000, files: ['f.ts'] }, { id: 'out', ts: 999, files: ['f.ts'] }])
  expect(file(tallies(fx, 'demo', 1000), 's1', 'f.ts').touches).toBe(1)
})

test('a version 1 database throws the migration error', () => {
  const fx = new HotspotFixture({ version: 1 })
  expect(() => new SqliteHotspotSource(fx.path)).toThrow('database needs migration: run migrate')
})

test('signalsMissing lists corrections when the prompt columns are absent', () => {
  const missing = new HotspotFixture({ promptColumns: false }).add([{ id: 'a', ts: 1, files: ['f.ts'] }])
  const src = new SqliteHotspotSource(missing.path)
  expect(src.signalsMissing()).toEqual(['corrections'])
  expect(src.tallies('demo', null).length).toBe(1)
  expect(new SqliteHotspotSource(new HotspotFixture().path).signalsMissing()).toEqual([])
})

test('a hostile case name is data: empty result and the tables survive', () => {
  const fx = new HotspotFixture().add([{ id: 'a', ts: 1, files: ['../../etc/passwd'] }])
  const src = new SqliteHotspotSource(fx.path)
  expect(src.tallies("'; DROP TABLE step;--", null)).toEqual([])
  expect(src.tallies('demo', null)[0]!.files.has('../../etc/passwd')).toBe(true)
})

test('paths with spaces, unicode, newlines and 4 KB are carried unchanged', () => {
  const paths = ['a b/ü.ts', 'x\ny.ts', 'p/' + 'q'.repeat(4096)]
  const fx = new HotspotFixture().add([{ id: 'a', ts: 1, files: paths }])
  expect([...tallies(fx)[0]!.files.keys()].sort()).toEqual([...paths].sort())
})
