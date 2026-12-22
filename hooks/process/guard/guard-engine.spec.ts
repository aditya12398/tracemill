import { describe, expect, test } from 'bun:test'

import { GuardEngine, type GuardVerdict } from './guard-engine'
import { GuardHistory, type GuardCall } from './guard-history'
import type { GuardRule } from './guard-rule'

function call(o: Partial<GuardCall> = {}): GuardCall {
  return { tool: 'Read', head: '', sub: '', files: [], ok: true, ...o }
}

function history(...calls: GuardCall[]): GuardHistory {
  const h = new GuardHistory()
  for (const c of calls) h.add(c)
  return h
}

function step(o: Partial<Omit<GuardCall, 'ok'>> = {}): Omit<GuardCall, 'ok'> {
  return { tool: 'Edit', head: '', sub: '', files: ['src/a.ts'], ...o }
}

function rule(o: Partial<GuardRule> = {}): GuardRule {
  return {
    v: 1,
    id: 'rule-one',
    title: 'Rule one',
    on: { tools: ['Edit'] },
    condition: { kind: 'needs', before: { tools: ['Read'] }, sameFile: true, since: 'session' },
    action: 'deny',
    message: 'Read this file first.',
    fromMistakes: [],
    ...o,
  }
}

const readBeforeEdit = (o: Partial<GuardRule> = {}): GuardRule => rule(o)

const testBeforeCommit = (): GuardRule => rule({
  id: 'test-first',
  on: { tools: ['Bash'], heads: ['git'], subs: ['commit'] },
  condition: { kind: 'needs', before: { heads: ['bun'], subs: ['test'] }, sameFile: false, since: 'last-edit' },
  action: 'ask',
  message: 'No test ran since the last edit.',
})

const repeatBash = (times = 2): GuardRule => rule({
  id: 'stop-repeat',
  on: { tools: ['Bash'] },
  condition: { kind: 'repeat', times },
  action: 'deny',
  message: 'Change something first.',
})

function decide(rules: GuardRule[], next: Omit<GuardCall, 'ok'>, h: GuardHistory): GuardVerdict | null {
  return new GuardEngine(rules).decide(next, h)
}

describe('needs', () => {
  test('fires when no ok read of the same file came before in the session', () => {
    expect(decide([readBeforeEdit()], step(), history())?.ruleId).toBe('rule-one')
    expect(decide([readBeforeEdit()], step(), history(call({ files: ['src/a.ts'], ok: false })))?.ruleId).toBe('rule-one')
    expect(decide([readBeforeEdit()], step(), history(call({ files: ['src/a.ts'], ok: null })))?.ruleId).toBe('rule-one')
  })

  test('does not fire after an ok read of the same file', () => {
    expect(decide([readBeforeEdit()], step(), history(call({ files: ['src/a.ts'] })))).toBeNull()
  })

  test('with sameFile a read of another file does not satisfy it', () => {
    expect(decide([readBeforeEdit()], step(), history(call({ files: ['src/b.ts'] })))?.ruleId).toBe('rule-one')
  })

  test('without sameFile any ok read satisfies it', () => {
    const r = readBeforeEdit({ condition: { kind: 'needs', before: { tools: ['Read'] }, sameFile: false, since: 'session' } })
    expect(decide([r], step(), history(call({ files: ['src/b.ts'] })))).toBeNull()
  })

  test('a call with no file never satisfies sameFile', () => {
    expect(decide([readBeforeEdit()], step({ files: [] }), history(call({ files: [] })))?.ruleId).toBe('rule-one')
  })

  test('since last-edit: an ok edit after the test makes it fire again', () => {
    const h = history(call({ tool: 'Bash', head: 'bun', sub: 'test' }), call({ tool: 'Edit', files: ['src/a.ts'] }))
    expect(decide([testBeforeCommit()], step({ tool: 'Bash', head: 'git', sub: 'commit', files: [] }), h)?.action).toBe('ask')
  })

  test('since last-edit: a failed edit after the test does not make it fire again', () => {
    const h = history(call({ tool: 'Bash', head: 'bun', sub: 'test' }), call({ tool: 'Edit', files: ['src/a.ts'], ok: false }))
    expect(decide([testBeforeCommit()], step({ tool: 'Bash', head: 'git', sub: 'commit', files: [] }), h)).toBeNull()
  })

  test('since last-edit: a test after the last ok edit satisfies it', () => {
    const h = history(call({ tool: 'Edit', files: ['src/a.ts'] }), call({ tool: 'Bash', head: 'bun', sub: 'test' }))
    expect(decide([testBeforeCommit()], step({ tool: 'Bash', head: 'git', sub: 'commit', files: [] }), h)).toBeNull()
  })
})

describe('on', () => {
  test('tools, heads and subs are exact; exts reads the extension of a file', () => {
    expect(decide([rule({ on: { tools: ['Write'] } })], step({ tool: 'Edit' }), history())).toBeNull()
    expect(decide([rule({ on: { exts: ['md'] } })], step(), history())).toBeNull()
    expect(decide([rule({ on: { exts: ['ts'] } })], step(), history())?.ruleId).toBe('rule-one')
    const gitOnly = rule({ on: { heads: ['git'] }, condition: { kind: 'needs', before: { tools: ['Read'] }, sameFile: false, since: 'session' } })
    expect(decide([gitOnly], step({ tool: 'Bash', head: 'gitx' }), history())).toBeNull()
    expect(decide([gitOnly], step({ tool: 'Bash', head: 'git' }), history())?.ruleId).toBe('rule-one')
  })
})

describe('repeat', () => {
  test('fires when the last calls are the same failing step', () => {
    const h = history(call({ tool: 'Bash', head: 'bun', sub: 'test', ok: false }), call({ tool: 'Bash', head: 'bun', sub: 'test', ok: false }))
    expect(decide([repeatBash()], step({ tool: 'Bash', head: 'bun', sub: 'test', files: [] }), h)?.ruleId).toBe('stop-repeat')
  })

  test('does not fire with fewer failed calls than times', () => {
    const h = history(call({ tool: 'Bash', head: 'bun', sub: 'test', ok: false }))
    expect(decide([repeatBash()], step({ tool: 'Bash', head: 'bun', sub: 'test', files: [] }), h)).toBeNull()
  })

  test('is broken by an ok edit between the failures', () => {
    const h = history(
      call({ tool: 'Bash', head: 'bun', sub: 'test', ok: false }),
      call({ tool: 'Edit', files: ['src/a.ts'], ok: true }),
      call({ tool: 'Bash', head: 'bun', sub: 'test', ok: false }),
    )
    expect(decide([repeatBash()], step({ tool: 'Bash', head: 'bun', sub: 'test', files: [] }), h)).toBeNull()
  })

  test('is broken by a different file', () => {
    const h = history(
      call({ tool: 'Edit', files: ['src/a.ts'], ok: false }),
      call({ tool: 'Edit', files: ['src/b.ts'], ok: false }),
    )
    const editRepeat = rule({ id: 'stop-repeat', on: { tools: ['Edit'] }, condition: { kind: 'repeat', times: 2 }, action: 'deny' })
    expect(decide([editRepeat], step({ files: ['src/b.ts'] }), h)).toBeNull()
    expect(decide([editRepeat], step({ files: ['src/a.ts'] }), h)).toBeNull()
  })

  test('is broken by a success and by an unknown outcome', () => {
    const ok = history(call({ tool: 'Bash', head: 'bun', sub: 'test', ok: false }), call({ tool: 'Bash', head: 'bun', sub: 'test', ok: true }))
    const unknown = history(call({ tool: 'Bash', head: 'bun', sub: 'test', ok: false }), call({ tool: 'Bash', head: 'bun', sub: 'test', ok: null }))
    expect(decide([repeatBash()], step({ tool: 'Bash', head: 'bun', sub: 'test', files: [] }), ok)).toBeNull()
    expect(decide([repeatBash()], step({ tool: 'Bash', head: 'bun', sub: 'test', files: [] }), unknown)).toBeNull()
  })

  test('times 3 needs three failures', () => {
    const h = history(call({ tool: 'Bash', head: 'bun', sub: 'test', ok: false }), call({ tool: 'Bash', head: 'bun', sub: 'test', ok: false }))
    expect(decide([repeatBash(3)], step({ tool: 'Bash', head: 'bun', sub: 'test', files: [] }), h)).toBeNull()
  })
})

describe('engine choice', () => {
  test('empty rules give null', () => {
    expect(decide([], step(), history())).toBeNull()
  })

  test('the strongest action wins: deny beats ask beats hint', () => {
    const hint = rule({ id: 'a-hint', action: 'hint' })
    const ask = rule({ id: 'b-ask', action: 'ask' })
    const deny = rule({ id: 'c-deny', action: 'deny' })
    expect(decide([hint, ask, deny], step(), history())?.ruleId).toBe('c-deny')
    expect(decide([hint, ask], step(), history())?.action).toBe('ask')
  })

  test('a tie goes to the smaller rule id', () => {
    const b = rule({ id: 'bbb-rule' })
    const a = rule({ id: 'aaa-rule' })
    expect(decide([b, a], step(), history())?.ruleId).toBe('aaa-rule')
    expect(decide([a, b], step(), history())?.ruleId).toBe('aaa-rule')
  })

  test('a rule whose condition holds does not fire', () => {
    expect(decide([readBeforeEdit()], step(), history(call({ files: ['src/a.ts'] })))).toBeNull()
  })
})

describe('GuardHistory', () => {
  test('keeps at most 500 calls, the newest ones', () => {
    const h = new GuardHistory()
    for (let i = 0; i < 520; i++) h.add(call({ files: [`f${i}.ts`] }))
    expect(h.calls().length).toBe(500)
    expect(h.calls()[0].files).toEqual(['f20.ts'])
  })
})
