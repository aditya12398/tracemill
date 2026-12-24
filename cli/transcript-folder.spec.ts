import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'

import { TranscriptFolder } from './transcript-folder'

let root = ''
let projects = ''

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'transcript-folder-'))
  projects = join(root, 'projects')
  const app = join(projects, '-work-app')
  const other = join(projects, '-work-other')
  mkdirSync(app, { recursive: true })
  mkdirSync(other, { recursive: true })
  writeFileSync(join(app, 'in.jsonl'), line({ cwd: '/work/app/src', timestamp: 'x' }) + line({ type: 'user' }))
  writeFileSync(join(app, 'exact.jsonl'), line({ cwd: '/work/app' }))
  writeFileSync(join(other, 'other.jsonl'), line({ cwd: '/work/other' }))
  writeFileSync(join(other, 'sibling.jsonl'), line({ cwd: '/work/application' }))
  writeFileSync(join(other, 'late.jsonl'), Array.from({ length: 200 }, () => line({ type: 'user' })).join('') + line({ cwd: '/work/app' }))
  mkdirSync(join(app, 'in', 'subagents'), { recursive: true })
  writeFileSync(join(app, 'in', 'subagents', 'agent-a1.jsonl'), line({ type: 'assistant' }))
  writeFileSync(join(app, 'in', 'subagents', 'agent-a1.meta.json'), '{"agentType":"Explore"}')
  writeFileSync(join(app, 'in', 'subagents', 'agent-a2.meta.json'), '{"agentType":"Plan"}')
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

test('transcript folder: sessions with any line whose cwd is under the project (a project often starts in a parent folder)', async () => {
  const sessions = await new TranscriptFolder(projects).sessionsFor('/work/app')
  expect(sessions.map((s) => s.sessionId).sort()).toEqual(['exact', 'in', 'late'])
})

test('transcript folder: agents with a file, a meta only, and a gap', async () => {
  const sessions = await new TranscriptFolder(projects).sessionsFor('/work/app')
  const session = sessions.find((s) => s.sessionId === 'in')!
  expect(session.file).toBe(join(projects, '-work-app', 'in.jsonl'))
  expect(session.agents.map((a) => a.id).sort()).toEqual(['a1', 'a2'])
  const a1 = session.agents.find((a) => a.id === 'a1')!
  expect(a1.file).toBe(join(projects, '-work-app', 'in', 'subagents', 'agent-a1.jsonl'))
  expect(a1.meta).toBe('{"agentType":"Explore"}')
  const a2 = session.agents.find((a) => a.id === 'a2')!
  expect(a2.file).toBeNull()
  expect(a2.meta).toBe('{"agentType":"Plan"}')
})

test('transcript folder: no projects folder gives no sessions', async () => {
  expect(await new TranscriptFolder(join(root, 'missing')).sessionsFor('/work/app')).toEqual([])
})

test('transcript folder: resolves relative project folders', async () => {
  const appDir = join(root, 'rel-app')
  const relProjects = join(root, 'rel-projects')
  const slug = join(relProjects, '-rel-app')
  mkdirSync(appDir, { recursive: true })
  mkdirSync(slug, { recursive: true })
  writeFileSync(join(slug, 'rel.jsonl'), line({ cwd: appDir }))
  const rel = `./${relative(process.cwd(), appDir)}`
  const sessions = await new TranscriptFolder(relProjects).sessionsFor(rel)
  expect(sessions.map((s) => s.sessionId)).toEqual(['rel'])
})

function line(o: object): string {
  return JSON.stringify(o) + '\n'
}
