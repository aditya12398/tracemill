import { expect, test } from 'bun:test'

import { MistakeMiner } from './mistake-miner'
import { call, frictionOf, trace } from './mining-test-data'

test('mistake: clean logs give nothing', () => {
  const t = trace('task-a', [call({ tool: 'Edit', path: 'a.ts' }), call({ tool: 'Read', path: 'a.ts' })])
  expect(MistakeMiner.mine([t])).toEqual([])
})

test('mistake: a one-off mistake is not listed', () => {
  const t = trace('task-a', [call({ tool: 'Edit', path: 'a.ts', status: 'fail', tokens: 15 }), call({ tool: 'Edit', path: 'a.ts', tokens: 3 })])
  expect(MistakeMiner.mine([t])).toEqual([])
})

test('mistake: the same mistake in 3 tasks counts tasks, tokens and evidence exactly', () => {
  // each task: the failed edit (15), a read in between (100), the edit that works (3) = 118 tokens
  const made = ['a', 'b', 'c'].map((name) => {
    const fail = call({ tool: 'Edit', path: 'src/x.ts', status: 'fail', tokens: 15, session: `session-${name}` })
    const read = call({ tool: 'Read', path: 'src/x.ts', tokens: 100, session: `session-${name}` })
    const ok = call({ tool: 'Edit', path: 'src/x.ts', tokens: 3, session: `session-${name}` })
    return { fail, read, ok, t: trace(`task-${name}`, [fail, read, ok]) }
  })
  const found = MistakeMiner.mine(made.map((m) => m.t))
  expect(found).toEqual([{
    signature: 'failed|Edit|||ts',
    kind: 'failed',
    label: 'Edit on .ts files failed',
    occurrences: 3,
    tasksHit: 3,
    sessionsHit: 3,
    firstSeen: made[0].fail.ts,
    lastSeen: made[2].fail.ts,
    tokensSpent: 354,
    evidence: made.map((m) => m.fail.id),
    tasks: ['task-a', 'task-b', 'task-c'],
  }])
})

test('mistake: overlapping spans in one task are not double counted', () => {
  const fail1 = call({ tool: 'Edit', path: 'a.ts', status: 'fail', tokens: 15 })
  const fail2 = call({ tool: 'Edit', path: 'a.ts', status: 'fail', tokens: 15 })
  const ok = call({ tool: 'Edit', path: 'a.ts', tokens: 3 })
  const found = MistakeMiner.mine([trace('task-a', [fail1, fail2, ok])], 1)
  expect(found[0].occurrences).toBe(2)
  expect(found[0].tokensSpent).toBe(33)
})

test('mistake: a kind comes from the friction kind', () => {
  const made = ['a', 'b'].map((name) => trace(`task-${name}`, [call({ tool: 'Bash', head: 'git', sub: 'push', status: 'fail', friction: 'permission_denial' }), call({ tool: 'Bash', head: 'git', sub: 'push' })]))
  const found = MistakeMiner.mine(made)
  expect(found.map((p) => [p.kind, p.signature])).toEqual([['denied', 'denied|Bash|git|push|']])
})

test('mistake: a path never appears in a signature or label', () => {
  const t1 = trace('task-a', [call({ tool: 'Edit', path: '/clients/acme-secret/ledger.ts', status: 'fail' }), call({ tool: 'Edit', path: '/clients/acme-secret/ledger.ts' })])
  const t2 = trace('task-b', [call({ tool: 'Edit', path: '/clients/acme-secret/ledger.ts', status: 'fail' }), call({ tool: 'Edit', path: '/clients/acme-secret/ledger.ts' })])
  const text = JSON.stringify(MistakeMiner.mine([t1, t2]))
  expect(text).toContain('Edit on .ts files failed')
  expect(text).not.toContain('acme-secret')
  expect(text).not.toContain('ledger')
})

test('mistake: 20,000 events mine under 2 seconds', () => {
  const traces = Array.from({ length: 200 }, (_, i) => trace(`task-${i}`, Array.from({ length: 100 }, (_v, k) => (
    k % 7 === 0 ? call({ tool: 'Edit', path: `f${k % 5}.ts`, status: 'fail', tokens: 5 }) : call({ tool: 'Read', path: `f${k % 3}.ts`, tokens: 2 })
  ))))
  const started = performance.now()
  MistakeMiner.mine(traces)
  expect(performance.now() - started).toBeLessThan(2000)
})

test('mistake: a failed call and its friction line are one mistake, named after the call', () => {
  const made = ['a', 'b'].map((name) => {
    const push = call({ tool: 'Bash', head: 'git', sub: 'push', status: 'fail' })
    const edit = call({ tool: 'Edit', path: 'a.ts', status: 'fail' })
    return trace(`task-${name}`, [push, frictionOf(push, 'permission_denial'), edit, frictionOf(edit, 'tool_error'), frictionOf(edit, 'retry')])
  })
  expect(MistakeMiner.mine(made).map((p) => [p.label, p.occurrences])).toEqual([['Bash git push was denied', 2], ['Edit on .ts files failed', 2]])
})

test('mistake: when it never worked again only the failed call is counted, not the rest of the task', () => {
  const made = ['a', 'b'].map((name) => trace(`task-${name}`, [call({ tool: 'Bash', head: 'foo', status: 'fail', tokens: 10 }), call({ tool: 'Read', path: 'a.ts', tokens: 9000 })]))
  expect(MistakeMiner.mine(made)[0].tokensSpent).toBe(20)
})

test('mistake: a command is the same mistake whatever file it names, and an MCP tool reads as server and tool', () => {
  const tasks = [['a', 'x.ts'], ['b', 'y.md']].map(([name, path]) => trace(`task-${name}`, [
    call({ tool: 'Bash', head: 'cat', path, status: 'fail' }), call({ tool: 'mcp__maps__find_place', status: 'fail' })]))
  expect(MistakeMiner.mine(tasks).map((p) => p.label).sort()).toEqual(['Bash cat failed', 'maps: find_place failed'])
})

test('mistake: the same tool failing for two reasons is two mistakes', () => {
  const made = ['a', 'b'].map((name) => trace(`task-${name}`, [
    call({ tool: 'Edit', path: 'a.ts', status: 'fail', error: 'file_not_read' }),
    call({ tool: 'Edit', path: 'a.ts', status: 'fail', error: 'text_not_found' }),
    call({ tool: 'Edit', path: 'a.ts' }),
  ]))
  const found = MistakeMiner.mine(made)
  expect(found.map((p) => [p.signature, p.label]).sort()).toEqual([
    ['failed|Edit|||ts|file_not_read', 'Edit on .ts files: the file was not read first'],
    ['failed|Edit|||ts|text_not_found', 'Edit on .ts files: the text to replace was not there'],
  ])
})

test('mistake: a pattern with an error kind finds the next success of its step', () => {
  const made = ['a', 'b'].map((name) => trace(`task-${name}`, [
    call({ tool: 'Edit', path: 'src/x.ts', status: 'fail', tokens: 15, error: 'file_not_read' }),
    call({ tool: 'Read', path: 'src/x.ts', tokens: 100 }),
    call({ tool: 'Edit', path: 'src/x.ts', tokens: 3 }),
  ]))
  const found = MistakeMiner.mine(made)
  expect(found.map((p) => [p.signature, p.tokensSpent])).toEqual([['failed|Edit|||ts|file_not_read', 236]])
})

test('mistake: a cancelled call is the user choice, not a mistake', () => {
  const made = ['a', 'b'].map((name) => trace(`task-${name}`, [
    call({ tool: 'Edit', path: 'a.ts', status: 'fail', friction: 'tool_error', error: 'cancelled' }),
    call({ tool: 'Edit', path: 'a.ts' }),
  ]))
  expect(MistakeMiner.mine(made)).toEqual([])
})

test('mistake: a denied call with the permission kind keeps the words it always had', () => {
  const made = ['a', 'b'].map((name) => trace(`task-${name}`, [
    call({ tool: 'Bash', head: 'git', sub: 'push', status: 'fail', friction: 'permission_denial', error: 'permission' }),
    call({ tool: 'Bash', head: 'git', sub: 'push' }),
  ]))
  expect(MistakeMiner.mine(made).map((p) => [p.signature, p.label])).toEqual([['denied|Bash|git|push||permission', 'Bash git push was denied']])
})
