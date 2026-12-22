import { expect, test } from 'bun:test'

import { MissingCommitFinder } from './missing-commit-finder'
import type { ProcessEvent, ReadEvent } from '../../hooks/process/event'

const CASE = 'app'
const FULL = '0123456789abcdef0123456789abcdef01234567'
const OTHER = 'fedcba9876543210fedcba9876543210fedcba98'

function commit(session: string, sha: string, ts = 1000, id = `${session}:commit-${sha}`): ReadEvent {
  return {
    id,
    ts,
    session_id: session,
    event_type: 'commit',
    raw_tool: 'Bash',
    command_head: 'git',
    command_sub: 'commit',
    file_paths: [],
    actor: { kind: 'main' },
    intent: 'msg',
    outcome: { status: 'ok' },
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
    duration_ms: 0,
    commit_sha: sha,
  }
}

function stored(e: ReadEvent): ProcessEvent {
  return { ...e, v: 1, run_id: 'r', task_id: 't', case: CASE, stage: '', source: 'live', approximate: false } as ProcessEvent
}

function prompt(session: string): ProcessEvent {
  return stored({ ...commit(session, '', 500, `${session}:p1`), event_type: 'user_prompt', commit_sha: '' })
}

test('a transcript commit in a logged session that the log lacks is missing', () => {
  const found = MissingCommitFinder.find([prompt('s1')], [commit('s1', FULL)], CASE)
  expect(found).toEqual([{ caseName: CASE, sessionId: 's1', event: commit('s1', FULL) }])
})

test('a commit already in the log for that session is not missing, whatever the sha length', () => {
  const log = [prompt('s1'), stored(commit('s1', FULL))]
  expect(MissingCommitFinder.find(log, [commit('s1', FULL.slice(0, 7))], CASE)).toEqual([])
  expect(MissingCommitFinder.find([prompt('s1'), stored(commit('s1', FULL.slice(0, 7)))], [commit('s1', FULL)], CASE)).toEqual([])
})

test('a sha shorter than 7 characters does not match', () => {
  const log = [prompt('s1'), stored(commit('s1', '0123'))]
  expect(MissingCommitFinder.find(log, [commit('s1', FULL)], CASE)).toHaveLength(1)
})

test('a transcript commit in a session that is not in the log is ignored', () => {
  expect(MissingCommitFinder.find([prompt('s1')], [commit('s9', FULL)], CASE)).toEqual([])
})

test('the same sha in another logged session is still missing in this one', () => {
  const log = [prompt('s1'), prompt('s2'), stored(commit('s1', FULL))]
  const found = MissingCommitFinder.find(log, [commit('s2', FULL)], CASE)
  expect(found.map((m) => m.sessionId)).toEqual(['s2'])
})

test('the same commit seen by the main and an agent transcript is found once', () => {
  const main = commit('s1', FULL, 1000, 's1:main-commit')
  const agent = commit('s1', FULL, 1000, 's1:agent-commit')
  expect(MissingCommitFinder.find([prompt('s1')], [main, agent], CASE)).toHaveLength(1)
})

test('two different commits in one session are both missing', () => {
  const found = MissingCommitFinder.find([prompt('s1')], [commit('s1', FULL), commit('s1', OTHER)], CASE)
  expect(found.map((m) => m.event.commit_sha)).toEqual([FULL, OTHER])
})

test('only commit events count', () => {
  const tool = { ...commit('s1', ''), event_type: 'tool_call' as const, commit_sha: '' }
  expect(MissingCommitFinder.find([prompt('s1')], [tool], CASE)).toEqual([])
})

test('quiet commits have no sha: each is its own commit, and the same event id is known', () => {
  const a = commit('s1', '', 1000, 's1:b1:commit')
  const b = commit('s1', '', 2000, 's1:b2:commit')
  expect(MissingCommitFinder.find([prompt('s1')], [a, b], CASE).map((m) => m.event.id)).toEqual([a.id, b.id])
  expect(MissingCommitFinder.find([prompt('s1'), stored(a)], [a, b], CASE).map((m) => m.event.id)).toEqual([b.id])
})

test('a quiet commit that the log already has from git history is not added twice', () => {
  const quiet = commit('s1', '', 10_000, 's1:b1:commit')
  const later = commit('s1', '', 50_000, 's1:b2:commit')
  const fromGit = stored(commit('s1', FULL, 12_000))
  expect(MissingCommitFinder.find([prompt('s1'), fromGit], [quiet, later], CASE).map((m) => m.event.id)).toEqual([later.id])
})
