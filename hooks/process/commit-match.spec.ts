import { expect, test } from 'bun:test'

import { CommitMatch } from './commit-match'

test('the latest call without a sha that started before the commit is its call', () => {
  const events = [{ ts: 1000, commit_sha: '' }, { ts: 5000, commit_sha: '' }, { ts: 6000, commit_sha: 'abc1234' }, { ts: 9000, commit_sha: '' }]
  expect(CommitMatch.find(6000, events)).toBe(1)
  expect(CommitMatch.find(8000, events)).toBe(3) // git cuts to whole seconds, so a commit can look a little earlier than its call
  expect(CommitMatch.find(500_000, [{ ts: 1000, commit_sha: '' }])).toBe(0)
  expect(CommitMatch.find(700_000, [{ ts: 1000, commit_sha: '' }])).toBe(-1)
  expect(CommitMatch.find(6000, [])).toBe(-1)
})
