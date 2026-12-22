import { expect, test } from 'bun:test'

import type { MistakePattern } from './mistake-miner'
import { GapAdvice } from './gap-advice'

function mistake(signature: string): MistakePattern {
  return { signature, kind: 'failed', label: 'a mistake', occurrences: 3, tasksHit: 3, sessionsHit: 1, firstSeen: 1, lastSeen: 2, tokensSpent: 40, evidence: [], tasks: [] }
}

test('advice: a known error kind names the specific gap', () => {
  expect(GapAdvice.for(mistake('failed|Read|||ts|file_not_read'), 'tool')).toBe('a guard that reads the file before an edit')
  expect(GapAdvice.for(mistake('failed|Edit|||ts|text_not_found'), 'tool')).toBe('a guard that reads the file again before an edit')
  expect(GapAdvice.for(mistake('failed|Edit|||ts|file_changed'), 'tool')).toBe('a guard that reads the file again before an edit')
  expect(GapAdvice.for(mistake('failed|Edit|||ts|text_not_unique'), 'tool')).toBe('an edit tool that asks for more surrounding text')
  expect(GapAdvice.for(mistake('failed|Bash|ls|||not_found'), 'context')).toBe("a map of the project's files, given at the start")
  expect(GapAdvice.for(mistake('failed|Bash|foo|||command_not_found'), 'context')).toBe('the list of installed commands, given at the start')
  expect(GapAdvice.for(mistake('failed|Read|||ts|too_large'), 'tool')).toBe('a read tool that pages large files by itself')
  expect(GapAdvice.for(mistake('failed|Bash|ls|||timeout'), 'tool')).toBe('a time limit and a background run for slow commands')
  expect(GapAdvice.for(mistake('failed|Bash|bun|test||tests_failed'), 'check')).toBe('a check that runs right after each edit')
  expect(GapAdvice.for(mistake('failed|Bash|tsc|||type_error'), 'check')).toBe('a check that runs right after each edit')
  expect(GapAdvice.for(mistake('failed|Bash|node|||syntax'), 'check')).toBe('a check that runs right after each edit')
  expect(GapAdvice.for(mistake('failed|Bash|x|||bad_input'), 'tool')).toBe('a script with the right options built in')
})

test('advice: no kind, or a kind with no specific line, keeps the old phrase for the part', () => {
  expect(GapAdvice.for(mistake('failed|Edit|||ts'), 'tool')).toBe('a safer tool for this step')
  expect(GapAdvice.for(mistake('failed|Bash|git|push||permission'), 'context')).toBe('the right command or permission, known in advance')
  expect(GapAdvice.for(mistake('failed|Read|||ts|other'), 'unknown')).toBe('not clear from the logs')
})
