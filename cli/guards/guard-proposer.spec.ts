import { describe, expect, test } from 'bun:test'

import type { MistakePattern } from '../mining/mistake-miner'
import { call, trace } from '../mining/mining-test-data'
import { GuardProposer } from './guard-proposer'

function mistake(signature: string): MistakePattern {
  return {
    signature, kind: 'failed', label: 'x', occurrences: 2, tasksHit: 2, sessionsHit: 1, firstSeen: 0, lastSeen: 1, tokensSpent: 5, evidence: [], tasks: [],
  }
}

const read = (): ReturnType<typeof call> => call({ tool: 'Read', path: 'src/a.ts' })
const edit = (): ReturnType<typeof call> => call({ tool: 'Edit', path: 'src/a.ts' })
const commit = (): ReturnType<typeof call> => call({ tool: 'Bash', head: 'git', sub: 'commit' })
const testOk = (head = 'bun', sub = 'test'): ReturnType<typeof call> => call({ tool: 'Bash', head, sub })
const failing = (): ReturnType<typeof call> => call({ tool: 'Bash', head: 'npm', sub: 'run', status: 'fail' })

describe('GuardProposer', () => {
  test('clean logs propose nothing', () => {
    const traces = [trace('t1', [read(), edit(), testOk(), commit()]), trace('t2', [read(), edit(), commit()])]
    expect(GuardProposer.propose([], traces)).toEqual([])
  })

  test('read-before-edit appears only when a mistake is on Edit, Write or MultiEdit', () => {
    expect(GuardProposer.propose([mistake('failed|Bash|npm|run|')], []).map((r) => r.id)).toEqual([])
    const withEdit = GuardProposer.propose([mistake('failed|Edit|||ts')], [])
    expect(withEdit.map((r) => r.id)).toEqual(['read-before-edit'])
    expect(withEdit[0]).toEqual({
      v: 1,
      id: 'read-before-edit',
      title: 'Read a file before editing it',
      on: { tools: ['Edit', 'MultiEdit'] },
      condition: { kind: 'needs', before: { tools: ['Read', 'Write', 'Edit'] }, sameFile: true, since: 'session' },
      action: 'deny',
      message: 'Read this file first: an edit of a file that was not read usually fails.',
      fromMistakes: ['failed|Edit|||ts'],
    })
    expect(GuardProposer.propose([mistake('failed|Write|||md')], []).map((r) => r.id)).toEqual(['read-before-edit'])
    expect(GuardProposer.propose([mistake('failed|MultiEdit|||ts')], []).map((r) => r.id)).toEqual(['read-before-edit'])
  })

  test('read-before-edit is not proposed for an edit that failed for another known reason', () => {
    expect(GuardProposer.propose([mistake('failed|Edit|||ts|text_not_found')], [])).toEqual([])
    expect(GuardProposer.propose([mistake('failed|Edit|||ts|text_not_found'), mistake('failed|Edit|||ts|file_not_read')], [])[0].fromMistakes).toEqual(['failed|Edit|||ts|file_not_read'])
  })

  test('stop-repeating needs the same failing call three times in a row', () => {
    expect(GuardProposer.propose([], [trace('t', [failing(), failing()])])).toEqual([])
    const three = GuardProposer.propose([], [trace('t', [failing(), failing(), failing()])])
    expect(three.map((r) => r.id)).toEqual(['stop-repeating'])
    expect(three[0]).toMatchObject({
      on: { tools: ['Bash'] },
      condition: { kind: 'repeat', times: 2 },
      action: 'hint',
      message: 'This kind of step just failed twice in a row. Read the error and change something before you run it again.',
    })
    const broken = GuardProposer.propose([], [trace('t', [failing(), failing(), testOk(), failing()])])
    expect(broken).toEqual([])
  })

  test('test-before-commit needs five commits and an ok test command', () => {
    const commits = Array.from({ length: 5 }, () => commit())
    expect(GuardProposer.propose([], [trace('t', [...commits])])).toEqual([])
    expect(GuardProposer.propose([], [trace('t', [...commits.slice(0, 4), testOk()])])).toEqual([])
    const failedTest = call({ tool: 'Bash', head: 'bun', sub: 'test', status: 'fail' })
    expect(GuardProposer.propose([], [trace('t', [...commits, failedTest])])).toEqual([])
    const rules = GuardProposer.propose([], [trace('t', [...commits, testOk()])])
    expect(rules.map((r) => r.id)).toEqual(['test-before-commit'])
    expect(rules[0]).toMatchObject({
      on: { tools: ['Bash'], heads: ['git'], subs: ['commit'] },
      condition: { kind: 'needs', before: { commands: ['bun test'] }, sameFile: false, since: 'last-edit' },
      action: 'ask',
      message: 'No test is known to have passed since the last edit. A piped test run does not count: its result is hidden.',
    })
  })

  test('the seen test commands are the ones the rule lists', () => {
    const commits = Array.from({ length: 5 }, () => commit())
    const rules = GuardProposer.propose([], [trace('t', [...commits, call({ tool: 'Bash', head: 'pytest', sub: '' }), testOk('cargo', 'test')])])
    expect(rules[0]).toMatchObject({ condition: { before: { commands: ['cargo test', 'pytest'] } } })
  })
})
