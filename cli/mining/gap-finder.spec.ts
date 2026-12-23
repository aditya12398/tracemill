import { expect, test } from 'bun:test'

import type { MistakePattern } from './mistake-miner'
import { GapFinder } from './gap-finder'

function mistake(kind: MistakePattern['kind'], signature: string, label = 'a mistake'): MistakePattern {
  return { signature, kind, label, occurrences: 3, tasksHit: 3, sessionsHit: 1, firstSeen: 1, lastSeen: 2, tokensSpent: 40, evidence: [], tasks: [] }
}

function partOf(kind: MistakePattern['kind'], signature: string): string {
  return GapFinder.find([mistake(kind, signature)])[0].part
}

test('gap: a denied call is context, a blocked call is a guard', () => {
  expect(partOf('denied', 'denied|Bash|git|push|')).toBe('context')
  expect(partOf('blocked', 'blocked|Bash|rm||')).toBe('guard')
})

test('gap: a tool error on an edit tool is a tool gap', () => {
  expect(partOf('tool_error', 'tool_error|Edit|||ts')).toBe('tool')
  expect(partOf('tool_error', 'tool_error|Write|||md')).toBe('tool')
  expect(partOf('failed', 'failed|Edit|||ts')).toBe('tool')
  expect(partOf('tool_error', 'tool_error|MultiEdit|||ts')).toBe('tool')
})

test('gap: a failed test or build command is a check gap, other failed commands are context', () => {
  expect(partOf('failed', 'failed|Bash|pytest||')).toBe('check')
  expect(partOf('failed', 'failed|Bash|bun|test|')).toBe('check')
  expect(partOf('failed', 'failed|Bash|git|push|')).toBe('context')
})

test('gap: anything else is unknown', () => {
  expect(partOf('tool_error', 'tool_error|Bash|ls||')).toBe('unknown')
  expect(partOf('failed', 'failed|Read|||ts')).toBe('unknown')
})

test('gap: observed basis, no tasks lost, a stable id, and the label as the failure', () => {
  const [gap] = GapFinder.find([mistake('failed', 'failed|Read|||ts', 'Read on .ts files failed')])
  expect(gap.basis).toBe('observed')
  expect(gap.tasksLost).toBeNull()
  expect(gap.failure).toBe('Read on .ts files failed')
  expect(gap.occurrences).toBe(3)
  expect(gap.tasksHit).toBe(3)
  expect(gap.tokensSpent).toBe(40)
  expect(gap.id).toMatch(/^gap-[0-9a-f]{10}$/)
})

test('gap: runs are the tasks the mistake was seen in', () => {
  const pattern = { ...mistake('failed', 'failed|Read|||ts'), tasks: ['task-a', 'task-b'] }
  expect(GapFinder.find([pattern])[0].runs).toEqual(['task-a', 'task-b'])
})

test('gap: a known error kind sets the part before the old rules', () => {
  expect(partOf('failed', 'failed|Read|||ts|file_not_read')).toBe('tool')
  expect(partOf('tool_error', 'tool_error|Edit|||ts|text_not_unique')).toBe('tool')
  expect(partOf('failed', 'failed|Bash|ls|||not_found')).toBe('context')
  expect(partOf('failed', 'failed|Bash|ls|||blocked')).toBe('guard')
  expect(partOf('failed', 'failed|Bash|ls|||timeout')).toBe('tool')
  expect(partOf('failed', 'failed|Bash|git|push||conflict')).toBe('context')
  expect(partOf('failed', 'failed|Bash|bun|test||tests_failed')).toBe('check')
  expect(partOf('failed', 'failed|Bash|tsc|||type_error')).toBe('check')
  expect(partOf('denied', 'denied|Bash|git|push||permission')).toBe('context')
})

test('gap: an other error kind keeps the old rules', () => {
  expect(partOf('failed', 'failed|Read|||ts|other')).toBe('unknown')
  expect(partOf('tool_error', 'tool_error|Edit|||ts|other')).toBe('tool')
})

test('gap: carries what could help, in the same words as the gaps command', () => {
  const [gap] = GapFinder.find([mistake('failed', 'failed|Bash|pytest||', 'pytest failed')])
  expect(gap.advice).toBe('a quicker check right after each edit: the one failing pytest test alone, before the full run')
})

test('gap-finder puts the signature on each gap', () => {
  const [gap] = GapFinder.find([mistake('failed', 'failed|Bash|bun|test||tests_failed')])
  expect(gap.signature).toBe('failed|Bash|bun|test||tests_failed')
})
