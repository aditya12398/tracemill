import { afterEach, beforeEach, expect, test } from 'bun:test'
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

import type { Proposal } from '../../hooks/process/analysis/proposals'
import { EventLine } from '../../hooks/process/event'
import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { GuardFile } from '../../hooks/process/guard/guard-file'
import { AppliedFile } from '../applied-file'
import { InstallLog } from '../installs/install-log'
import { call } from '../mining/mining-test-data'
import { NodeFileStore } from '../node-file-store'
import { ProposalWriter } from '../proposal-writer'
import type { CliEnv } from './cli-env'
import { GuardsCommand } from './guards-command'
import { UndoCommand } from './undo-command'

const CLAUDE = join(homedir(), '.claude', 'CLAUDE.md')
const GUARDS = GuardFile.path('/pipeline', 'demo')
const LOG = '/pipeline/installs.jsonl'
let files: MemoryFileStore
let out: string[]
let err: string[]
let clock = 0
let base = ''

beforeEach(() => {
  files = new MemoryFileStore()
  out = []
  err = []
  clock = 1_700_100_000_000
  base = mkdtempSync(join(tmpdir(), 'undo-'))
})
afterEach(() => rmSync(base, { recursive: true, force: true }))

const env = (): CliEnv => ({ pipelineDir: '/pipeline', eventsRoot: '/events', out: (s) => out.push(s), err: (s) => err.push(s), files, now: () => clock++ })
const undo = (...args: string[]): Promise<number> => UndoCommand.run(args, env())
const proposal = (id: string): Proposal => ({ id, finding: 'f', evidence: [], target: '~/.claude/CLAUDE.md', text: 't', saving: { ms: 0, tokens: 0, basis: '' }, status: 'open' })
async function apply(id: string, text: string): Promise<void> {
  expect((await new ProposalWriter(files, new InstallLog(files, '/pipeline', () => clock++)).apply(proposal(id), text, `APPLY ${id}`)).ok).toBe(true)
  await AppliedFile.record(env(), { id, text, target: '~/.claude/CLAUDE.md', kinds: [], ts: 1 } as any)
}
async function seedGuards(name = 'demo'): Promise<void> {
  for (let i = 0; i < 12; i++) {
    const e = { ...call({ tool: 'Edit', path: 'src/a.ts', status: 'fail', friction: 'tool_error' }), id: `s${i}:0`, session_id: `s${i}`, task_id: 'task', case: name, ts: 1000 + i }
    await files.write(`/events/${name}/s${i}.jsonl`, `${EventLine.serialize(e)}\n`)
  }
}

test('a rule line: one undo gives the file back byte for byte, whatever its ending, and it is no longer counted as applied', async () => {
  for (const before of ['# Rules\nold\n', '# Rules\nold', '', '# Rules\n\n## Process tracking guardrails\n\n- mine\n']) {
    await files.write(CLAUDE, before)
    await apply('aaa', 'Stop after two failures.')
    expect(await undo('aaa')).toBe(0)
    expect(await files.read(CLAUDE)).toBe(before)
    expect(out.at(-1)).toContain('exactly as it was')
    expect(await AppliedFile.read(env())).toEqual([])
  }
})

test('two lines undone in either order give the first file back', async () => {
  for (const order of [['aaa', 'bbb'], ['bbb', 'aaa']]) {
    await files.write(CLAUDE, '# Rules\nold\n')
    await apply('aaa', 'First.')
    await apply('bbb', 'Second.')
    expect(await undo(order[0]!)).toBe(0)
    expect(await files.read(CLAUDE)).toBe(`# Rules\nold\n\n## Process tracking guardrails\n\n- ${order[0] === 'aaa' ? 'Second.' : 'First.'}\n`)
    expect(await undo(order[1]!)).toBe(0)
    expect(await files.read(CLAUDE)).toBe('# Rules\nold\n')
  }
})

test('text the user wrote since is kept, also under the heading', async () => {
  await files.write(CLAUDE, '# Rules\n')
  await apply('aaa', 'First.')
  const now = (await files.read(CLAUDE))!
  await files.write(CLAUDE, `# My rules\n${now.slice(8)}\nMine, under it.\n\n## Next\nmore\n`)
  expect(await undo('aaa')).toBe(0)
  expect(await files.read(CLAUDE)).toBe('# My rules\n\n## Process tracking guardrails\n\nMine, under it.\n\n## Next\nmore\n')
  expect(out.at(-1)).toContain('the rest was kept')
})

test('a line that is gone, or there twice, changes nothing and says why', async () => {
  await files.write(CLAUDE, '# Rules\n')
  await apply('aaa', 'First.')
  await files.write(CLAUDE, '# Rules\n- First. And more.\n')
  expect(await undo('aaa')).toBe(1)
  expect(err.at(-1)).toContain('not in')
  await files.write(CLAUDE, '- First.\n- First.\n')
  expect(await undo('aaa')).toBe(1)
  expect(err.at(-1)).toContain('more than once')
  expect(await files.read(CLAUDE)).toBe('- First.\n- First.\n')
})

test('guards: each undo goes one step back, to no file at all', async () => {
  await seedGuards()
  const guards = (...a: string[]): Promise<number> => GuardsCommand.run(['demo', ...a], env())
  expect(await guards('--watch', 'read-before-edit')).toBe(0)
  const watched = await files.read(GUARDS)
  expect(await guards('--on', 'read-before-edit')).toBe(0)
  const on = await files.read(GUARDS)
  expect(await guards('--off', 'read-before-edit')).toBe(0)
  for (const state of [on, watched, null]) {
    expect(await undo('read-before-edit')).toBe(0)
    expect(await files.read(GUARDS)).toBe(state)
  }
  expect(await undo('read-before-edit')).toBe(1)
})

test('guards: another rule switched on since is kept; a rule changed by hand is left', async () => {
  await seedGuards()
  await GuardsCommand.run(['demo', '--on', 'read-before-edit'], env())
  const [g] = GuardFile.parse(await files.read(GUARDS))
  const other = { mode: 'watch' as const, rule: { ...g!.rule, id: 'other' } }
  await files.write(GUARDS, GuardFile.text([g!, other]))
  expect(await undo('read-before-edit')).toBe(0)
  expect(GuardFile.parse(await files.read(GUARDS))).toEqual([other])
  await GuardsCommand.run(['demo', '--on', 'read-before-edit'], env())
  await files.write(GUARDS, GuardFile.text([{ ...g!, mode: 'watch' }]))
  expect(await undo('read-before-edit')).toBe(1)
  expect(err.at(-1)).toContain('changed since')
})

test('the same guard in two projects needs --case; the list shows what stands; the log only grows', async () => {
  await seedGuards()
  await seedGuards('app')
  await GuardsCommand.run(['demo', '--on', 'read-before-edit'], env())
  await GuardsCommand.run(['app', '--on', 'read-before-edit'], env())
  expect(await undo('read-before-edit')).toBe(1)
  expect(err.at(-1)).toContain('--case')
  const before = (await files.read(LOG))!
  expect(await undo('read-before-edit', '--case', 'app')).toBe(0)
  expect((await files.read(LOG))!.startsWith(before)).toBe(true)
  expect(await undo()).toBe(0)
  expect(out.at(-1)).toContain('read-before-edit switched on in demo')
  expect(out.at(-1)).not.toContain('in app')
})

test('on disk: the file keeps its mode and stays the link it was', async () => {
  mkdirSync(join(base, 'real'))
  const real = join(base, 'real', 'CLAUDE.md')
  writeFileSync(real, 'after', { mode: 0o644 })
  symlinkSync(real, join(base, 'CLAUDE.md'))
  await new NodeFileStore().replace(join(base, 'CLAUDE.md'), 'before')
  expect(readFileSync(real, 'utf8')).toBe('before')
  expect(statSync(real).mode & 0o777).toBe(0o644)
  expect(lstatSync(join(base, 'CLAUDE.md')).isSymbolicLink()).toBe(true)
})

test('the list names each thing once, with how many older changes of it wait', async () => {
  await seedGuards()
  for (const how of ['--watch', '--on', '--off']) await GuardsCommand.run(['demo', how, 'read-before-edit'], env())
  expect(await undo()).toBe(0)
  const lines = out.at(-1)!.split('\n').filter((l) => l.includes('| read-before-edit |'))
  expect(lines).toHaveLength(1)
  expect(lines[0]).toContain('(2 older changes of it can be undone after this)')
  await undo('read-before-edit')
  await undo()
  expect(out.at(-1)).toContain('switched on in demo (1 older change of it')
})
