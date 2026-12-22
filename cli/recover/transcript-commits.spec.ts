import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { TranscriptCommits } from './transcript-commits'
import { ConfigLoader } from '../../hooks/process/config'
import { TranscriptFixture } from '../../hooks/process/fixtures/transcript-fixture'

const SHA_MAIN = '1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const SHA_AGENT = '2222222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
const at = (hms: string): string => `2026-12-15T${hms}Z`

let root = ''
let projects = ''
let project = ''

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'recover-tc-'))
  project = join(root, 'work', 'app')
  projects = join(root, 'projects')
  const slug = join(projects, '-work-app')
  const agents = join(slug, 's1', 'subagents')
  mkdirSync(agents, { recursive: true })
  mkdirSync(project, { recursive: true })
  writeFileSync(join(slug, 's1.jsonl'), main(project))
  writeFileSync(join(agents, 'agent-a1.jsonl'), agent())
  writeFileSync(join(agents, 'agent-a1.meta.json'), JSON.stringify({ agentType: 'Explore', description: 'look', model: 'claude-x' }))
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

test('read returns the commit events of the main and agent transcripts only', async () => {
  const { events } = await new TranscriptCommits(projects, ConfigLoader.merge(null)).read(['s1'])
  expect(events.every((e) => e.event_type === 'commit')).toBe(true)
  expect(events.map((e) => e.commit_sha).sort()).toEqual([SHA_AGENT.slice(0, 7), SHA_MAIN.slice(0, 7)].sort())
  expect(events.every((e) => e.session_id === 's1')).toBe(true)
})

test('a session with no transcript left is reported as missing', async () => {
  const { events, missing } = await new TranscriptCommits(projects, ConfigLoader.merge(null)).read(['s1', 'gone'])
  expect(missing).toEqual(['gone'])
  expect(events.length).toBe(2)
})

test('a damaged transcript line is skipped and the rest is read', async () => {
  const damaged = join(root, 'damaged')
  const slug = join(damaged, '-work-app')
  mkdirSync(slug, { recursive: true })
  writeFileSync(join(slug, 's2.jsonl'), '{not json\n' + main(project).replace('s1', 's2'))
  const { events, missing } = await new TranscriptCommits(damaged, ConfigLoader.merge(null)).read(['s2'])
  expect(missing).toEqual([])
  expect(events.map((e) => e.commit_sha)).toContain(SHA_MAIN.slice(0, 7))
  rmSync(damaged, { recursive: true, force: true })
})

test('read with no session ids reads nothing', async () => {
  expect(await new TranscriptCommits(projects, ConfigLoader.merge(null)).read([])).toEqual({ events: [], missing: [] })
})

function main(cwd: string): string {
  return new TranscriptFixture()
    .raw({ type: 'user', uuid: 'p1', timestamp: at('10:00:00'), cwd, sessionId: 's1', message: { role: 'user', content: 'build it' } })
    .assistant({ msgId: 'm1', ts: at('10:00:10'), tools: [{ id: 'b1', name: 'Bash', input: { command: 'git commit -m one' } }] })
    .toolResult({ id: 'b1', ts: at('10:00:20'), content: `[main ${SHA_MAIN.slice(0, 7)}] one\n 1 file changed` })
    .assistant({ msgId: 'm2', ts: at('10:00:30'), tools: [{ id: 'spawn', name: 'Agent', input: { subagent_type: 'Explore', description: 'look' } }] })
    .toolResult({ id: 'spawn', ts: at('10:00:40'), content: 'done\nagentId: a1' })
    .toString()
}

function agent(): string {
  return new TranscriptFixture()
    .assistant({ msgId: 'a1', ts: at('10:00:35'), tools: [{ id: 'ab1', name: 'Bash', input: { command: 'git commit -m two' } }] })
    .toolResult({ id: 'ab1', ts: at('10:00:36'), content: `[main ${SHA_AGENT.slice(0, 7)}] two\n 1 file changed` })
    .toString()
}
