import { afterAll, beforeAll, expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { GitLog } from './git-log'

let root = ''
let repo = ''

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'git-log-'))
  repo = join(root, 'repo')
  execFileSync('git', ['init', '-q', repo])
  writeFileSync(join(repo, 'a.txt'), 'a')
  git(['add', '-A'])
  git(['commit', '-q', '-m', 'first commit'])
  writeFileSync(join(repo, 'b.txt'), 'b')
  git(['add', '-A'])
  git(['commit', '-q', '-m', 'second commit'])
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

test('git log: commits newest first with full sha, ms timestamp and subject', () => {
  const commits = GitLog.commits(repo)
  expect(commits.map((c) => c.subject)).toEqual(['second commit', 'first commit'])
  expect(commits[0].sha).toMatch(/^[0-9a-f]{40}$/)
  expect(commits[0].ts).toBeGreaterThan(Date.parse('2020-01-01T00:00:00Z'))
  expect(commits[0].ts % 1000).toBe(0)
})

test('git log: a folder without git gives no commits', () => {
  expect(GitLog.commits(join(root, 'no-such-folder'))).toEqual([])
  expect(GitLog.commits(root)).toEqual([])
})

function git(args: string[]): void {
  execFileSync('git', ['-C', repo, '-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args])
}
