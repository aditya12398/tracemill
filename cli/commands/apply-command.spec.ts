import { expect, test } from 'bun:test'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { DEFAULT_CONFIG } from '../../hooks/process/config'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { DemoData } from '../demo/demo-data'
import { ApplyCommand } from './apply-command'
import { CaseAnalysis } from './case-analysis'
import { CaseData } from './case-data'
import type { CliEnv } from './cli-env'
import { EventStore } from '../../hooks/process/event-store'

const CLAUDE = join(homedir(), '.claude', 'CLAUDE.md')

async function setup() {
  const files = new MemoryFileStore()
  const out: string[] = []
  const err: string[] = []
  let asked = 0
  const demo = DemoData.build()
  await new EventStore({ files, root: '/pipe/events', config: DEFAULT_CONFIG, warn: () => {} }).append('demo', 's1', demo.events.map((e) => ({ ...e, case: 'demo' })))
  const env: CliEnv = { pipelineDir: '/pipe', eventsRoot: '/pipe/events', files, out: (s) => out.push(s), err: (s) => err.push(s), now: () => 1, readLine: async () => { asked += 1; return `APPLY ${p.id}` } }
  const p = CaseAnalysis.proposals(await CaseData.events(env, 'demo', DEFAULT_CONFIG), DEFAULT_CONFIG, []).find((x) => x.target === '~/.claude/CLAUDE.md')!
  return { files, out, err, env, args: [p.id, '--case', 'demo', '--text', 'Read it first.'], asked: () => asked }
}

test('with no CLAUDE.md it says how to make one, before it asks for anything, and makes no file', async () => {
  const s = await setup()
  expect(await ApplyCommand.run(s.args, s.env)).toBe(1)
  expect(s.err.join('\n')).toContain('touch ~/.claude/CLAUDE.md')
  expect(s.asked()).toBe(0)
  expect(await s.files.read(CLAUDE)).toBeNull()
})

test('the same line is not written twice', async () => {
  const s = await setup()
  await s.files.write(CLAUDE, '# Mine\n')
  expect(await ApplyCommand.run(s.args, s.env)).toBe(0)
  const once = await s.files.read(CLAUDE)
  expect(await ApplyCommand.run(s.args, s.env)).toBe(1)
  expect(s.err.join('\n')).toContain('already in ~/.claude/CLAUDE.md')
  expect(await s.files.read(CLAUDE)).toBe(once)
})
