import { describe, expect, test } from 'bun:test'

import { GuardProposer } from '../../../cli/guards/guard-proposer'
import type { MistakePattern } from '../../../cli/mining/mistake-miner'
import { call, trace } from '../../../cli/mining/mining-test-data'
import { GuardRuleReader } from './guard-rule-reader'
import type { GuardRule } from './guard-rule'

const valid = (): Record<string, unknown> => ({
  v: 1,
  id: 'read-first',
  title: 'Read a file before editing it',
  on: { tools: ['Edit'] },
  condition: { kind: 'needs', before: { tools: ['Read'] }, sameFile: true, since: 'session' },
  action: 'deny',
  message: 'Read this file first.',
  fromMistakes: ['failed|Edit|||ts'],
})

const editMistake: MistakePattern = {
  signature: 'failed|Edit|||ts',
  kind: 'failed',
  label: 'Edit on .ts files failed',
  occurrences: 3, tasksHit: 2, sessionsHit: 1, firstSeen: 0, lastSeen: 1, tokensSpent: 10,
  evidence: [], tasks: [],
}

function withKey(key: string, value: unknown): Record<string, unknown> {
  return { ...valid(), [key]: value }
}

describe('GuardRuleReader', () => {
  test('a valid rule is read back as the same rule', () => {
    expect(GuardRuleReader.parse(valid())).toEqual(valid() as unknown as GuardRule)
  })

  test('unknown keys give null', () => {
    expect(GuardRuleReader.parse({ ...valid(), path: '/x' })).toBeNull()
    expect(GuardRuleReader.parse({ ...valid(), on: { tools: ['Edit'], paths: ['a'] } })).toBeNull()
    expect(GuardRuleReader.parse({ ...valid(), condition: { kind: 'repeat', times: 2, extra: 1 } })).toBeNull()
  })

  test('every other bad shape gives null', () => {
    const bad: unknown[] = [
      null,
      'rule',
      [],
      { ...valid(), v: 2 },
      withKey('id', 'Bad_ID'),
      withKey('id', 'ab'),
      withKey('id', 'a'.repeat(61)),
      withKey('id', 42),
      withKey('title', ''),
      withKey('title', '   '),
      withKey('title', 'x'.repeat(301)),
      withKey('message', ''),
      withKey('message', 'x'.repeat(301)),
      withKey('action', 'run'),
      withKey('action', 'allow'),
      withKey('on', {}),
      withKey('on', { tools: 'Edit' }),
      withKey('on', { tools: [1] }),
      withKey('on', null),
      withKey('condition', { kind: 'run', before: { tools: ['Read'] } }),
      withKey('condition', { kind: 'needs', before: { tools: ['Read'] }, sameFile: 'yes', since: 'session' }),
      withKey('condition', { kind: 'needs', before: { tools: ['Read'] }, sameFile: true, since: 'today' }),
      withKey('condition', { kind: 'needs', before: {}, sameFile: true, since: 'session' }),
      withKey('condition', { kind: 'repeat', times: 1 }),
      withKey('condition', { kind: 'repeat', times: 11 }),
      withKey('condition', { kind: 'repeat', times: 2.5 }),
      withKey('condition', { kind: 'repeat', times: '2' }),
      withKey('fromMistakes', 'failed'),
      withKey('fromMistakes', [1]),
    ]
    for (const value of bad) expect(GuardRuleReader.parse(value)).toBeNull()
  })

  test('a missing field gives null', () => {
    for (const key of ['v', 'id', 'title', 'on', 'condition', 'action', 'message', 'fromMistakes']) {
      const value = valid()
      delete value[key]
      expect(GuardRuleReader.parse(value)).toBeNull()
    }
  })

  test('the templates round-trip through the reader', () => {
    const mistakes = [editMistake]
    const repeated = [call({ tool: 'Bash', head: 'npm', sub: 'run', status: 'fail' }), call({ tool: 'Bash', head: 'npm', sub: 'run', status: 'fail' }), call({ tool: 'Bash', head: 'npm', sub: 'run', status: 'fail' })]
    const commits = Array.from({ length: 5 }, () => call({ tool: 'Bash', head: 'git', sub: 'commit' }))
    const tests = call({ tool: 'Bash', head: 'bun', sub: 'test' })
    const rules = GuardProposer.propose(mistakes, [trace('t', repeated), trace('u', [...commits, tests])])
    expect(rules.map((r) => r.id)).toEqual(['read-before-edit', 'stop-repeating', 'test-before-commit'])
    for (const rule of rules) expect(GuardRuleReader.parse(JSON.parse(JSON.stringify(rule)))).toEqual(rule)
  })
})
