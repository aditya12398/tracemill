import { afterEach, beforeEach, expect, test } from 'bun:test'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
const HEAD = '## Process tracking guardrails'

/** a store whose writes to one file can be made to fail */
class LockableStore extends MemoryFileStore {
  locked = ''
  override async append(path: string, text: string): Promise<void> {
    if (path === this.locked) throw new Error('EACCES')
    return super.append(path, text)
  }
  override async write(path: string, text: string): Promise<void> {
    if (path === this.locked) throw new Error('EACCES')
    return super.write(path, text)
  }
}

let files: LockableStore
let out: string[]
let err: string[]
let clock = 0
let base = ''
beforeEach(() => {
  files = new LockableStore()
  out = []
  err = []
  clock = 1_700_100_000_000
  base = mkdtempSync(join(tmpdir(), 'undo-safe-'))
})
afterEach(() => rmSync(base, { recursive: true, force: true }))

const env = (): CliEnv => ({ pipelineDir: '/pipeline', eventsRoot: '/events', out: (s) => out.push(s), err: (s) => err.push(s), files, now: () => clock++ })
const undo = (...args: string[]): Promise<number> => UndoCommand.run(args, env())
const proposal = (id: string): Proposal => ({ id, finding: 'f', evidence: [], target: '~/.claude/CLAUDE.md', text: 't', saving: { ms: 0, tokens: 0, basis: '' }, status: 'open' })
const apply = async (id: string, text: string): Promise<void> => {
  await new ProposalWriter(files, new InstallLog(files, '/pipeline', () => clock++)).apply(proposal(id), text, `APPLY ${id}`)
  await AppliedFile.record(env(), { id, text, target: '~/.claude/CLAUDE.md', kinds: [], ts: 1 } as any)
}
const guards = (...a: string[]): Promise<number> => GuardsCommand.run(['demo', ...a, 'read-before-edit'], env())
async function seedGuards(): Promise<void> {
  for (let i = 0; i < 12; i++) {
    const e = { ...call({ tool: 'Edit', path: 'src/a.ts', status: 'fail', friction: 'tool_error' }), id: `s${i}:0`, session_id: `s${i}`, task_id: 'task', case: 'demo', ts: 1000 + i }
    await files.write(`/events/demo/s${i}.jsonl`, `${EventLine.serialize(e)}\n`)
  }
}
/** the undo refuses and the file is as it was */
async function refuses(path: string, id: string, why: string): Promise<void> {
  const before = await files.read(path)
  expect(await undo(id)).toBe(1)
  expect(err.at(-1)).toContain(why)
  expect(await files.read(path)).toBe(before)
}

test('a file that is not UTF-8 is left alone', async () => {
  await files.write(CLAUDE, 'caf\uFFFD rules\n')
  await apply('a', 'X.')
  await refuses(CLAUDE, 'a', 'UTF-8')
})

test("the person's own line with the same words is never taken", async () => {
  await files.write(CLAUDE, '# R\n- Run tests.\n')
  await apply('a', 'Run tests.')
  await files.write(CLAUDE, '# R\n- Run tests.\nmore\n')
  await refuses(CLAUDE, 'a', 'before')
})

test('an install whose write failed: a line added by hand later is not taken', async () => {
  await files.write(CLAUDE, '# R\n')
  files.locked = CLAUDE
  await expect(apply('a', 'Run tests.')).rejects.toThrow()
  files.locked = ''
  await files.write(CLAUDE, '# R\n- Run tests.\n')
  await refuses(CLAUDE, 'a', 'not known')
})

test('an undo cut off after its change does not take a line written later', async () => {
  await files.write(CLAUDE, '# R\n')
  await apply('a', 'Run tests.')
  expect(await undo('a')).toBe(0)
  const log = (await files.read(LOG))!.trimEnd().split('\n')
  await files.write(LOG, `${log.slice(0, -1).join('\n')}\n`)
  await files.write(CLAUDE, '# R\n- Run tests.\n')
  await refuses(CLAUDE, 'a', 'not known')
})

test('a failed install does not stand in the way of the one before it', async () => {
  await files.write(CLAUDE, '# R\n')
  await apply('a', 'First.')
  files.locked = CLAUDE
  await expect(apply('a', 'Second.')).rejects.toThrow()
  files.locked = ''
  expect(await undo('a')).toBe(0)
  expect(await files.read(CLAUDE)).toBe('# R\n')
  await seedGuards()
  await guards('--watch')
  files.locked = GUARDS
  await expect(guards('--on')).rejects.toThrow()
  files.locked = ''
  expect(await undo('read-before-edit')).toBe(0)
  expect(await files.read(GUARDS)).toBeNull()
})

test('an undo that could not write can be tried again', async () => {
  await files.write(CLAUDE, '# R\n')
  await apply('a', 'First.')
  await files.append(CLAUDE, 'mine\n')
  files.locked = CLAUDE
  expect(await undo('a')).toBe(1)
  expect(err.at(-1)).toContain('EACCES')
  files.locked = ''
  expect(await undo('a')).toBe(0)
  expect(await files.read(CLAUDE)).toContain('mine\n')
})

test('three installs undone in any order give the first file back, with or without a last newline', async () => {
  for (const start of ['top', 'top\n']) for (const order of ['213', '231', '132', '123', '312', '321']) {
    await files.write(CLAUDE, start)
    for (const id of '123') await apply(id, `Rule ${id}.`)
    for (const id of order) expect(await undo(id)).toBe(0)
    expect(await files.read(CLAUDE)).toBe(start)
  }
})

test("the person's paragraphs do not run together, and a heading they wrote stays", async () => {
  await files.write(CLAUDE, '# R\n')
  await apply('a', 'X.')
  await files.write(CLAUDE, `# R\n\n${HEAD}\n\nIntro:\n\n- X.\nMy next paragraph.\n`)
  expect(await undo('a')).toBe(0)
  expect(await files.read(CLAUDE)).toBe(`# R\n\n${HEAD}\n\nIntro:\n\nMy next paragraph.\n`)
  await files.write(CLAUDE, `# R\n\n${HEAD}\n`)
  await apply('b', 'Y.')
  await files.write(CLAUDE, `# Mine\n\n${HEAD}\n\n- Y.\n`)
  expect(await undo('b')).toBe(0)
  expect(await files.read(CLAUDE)).toContain(HEAD)
})

test('guard files edited by hand are left alone; a deleted one gives a reason', async () => {
  await seedGuards()
  await guards('--on')
  const on = JSON.parse((await files.read(GUARDS))!)
  await files.write(GUARDS, JSON.stringify({ ...on, note: 'my note' }))
  await refuses(GUARDS, 'read-before-edit', 'by hand')
  await files.write(GUARDS, JSON.stringify(on))
  await guards('--off')
  await files.write(GUARDS, '{ my own words')
  await refuses(GUARDS, 'read-before-edit', 'by hand')
  await files.remove(GUARDS)
  await refuses(GUARDS, 'read-before-edit', 'not there')
})

test('a damaged record stops every undo and names the line', async () => {
  await files.write(CLAUDE, '# R\n')
  await apply('a', 'First.')
  await files.append(LOG, '{"v":1,"op":"inst')
  await refuses(CLAUDE, 'a', 'line 3')
  expect(await undo()).toBe(0)
  expect(err.at(-1)).toContain('line 3')
})

test('the applied list follows what still stands', async () => {
  await files.write(CLAUDE, '# R\n')
  await apply('a', 'First.')
  await apply('a', 'Second.')
  expect(await undo('a', '--case', 'demo')).toBe(0)
  expect((await AppliedFile.read(env())).map((r) => r.text)).toEqual(['First.'])
  expect(await undo('a')).toBe(0)
  expect(await AppliedFile.read(env())).toEqual([])
})

test('on disk: a read-only file is not rewritten', async () => {
  const path = join(base, 'CLAUDE.md')
  writeFileSync(path, 'mine')
  chmodSync(path, 0o444)
  await expect(new NodeFileStore().replace(path, 'x')).rejects.toThrow()
  expect(readFileSync(path, 'utf8')).toBe('mine')
})

test('an indented block, and a heading, that the person wrote stay as they are', async () => {
  await files.write(CLAUDE, 'r\n')
  await apply('a', 'X.')
  await files.append(CLAUDE, '\n    # install first\n    make\n')
  expect(await undo('a')).toBe(0)
  expect(await files.read(CLAUDE)).toBe(`r\n\n${HEAD}\n\n    # install first\n    make\n`)

  await files.write(CLAUDE, 'r\n')
  files.locked = CLAUDE
  await expect(apply('b', 'Old.')).rejects.toThrow()
  files.locked = ''
  await files.write(CLAUDE, `r\n\n${HEAD}\n`)
  await apply('c', 'New.')
  await files.write(CLAUDE, `top\n${await files.read(CLAUDE)}`)
  expect(await undo('c')).toBe(0)
  expect(await files.read(CLAUDE)).toBe(`top\nr\n\n${HEAD}\n`)
})

test('a line moved under another heading is the person\'s now', async () => {
  await files.write(CLAUDE, '# R\n')
  await apply('a', 'Run tests.')
  await files.write(CLAUDE, '# R\n\n## Mine\n- Run tests.\n- other\n')
  await refuses(CLAUDE, 'a', 'heading')
})

test('an empty file comes back empty whatever the order', async () => {
  await files.write(CLAUDE, '')
  for (const step of '+A -A +B -B +C +D +E +F -D -F -C -E'.split(' ')) {
    if (step[0] === '+') await apply(step[1]!, `Rule ${step[1]}.`)
    else expect(await undo(step[1]!)).toBe(0)
  }
  expect(await files.read(CLAUDE)).toBe('')
})

test('an undo cut off after its change is finished by the next one, which takes back nothing more', async () => {
  await files.write(CLAUDE, '# R\n')
  await apply('a', 'First.')
  await apply('a', 'Second.')
  const applied = (await files.read('/pipeline/proposals-applied.json'))!
  expect(await undo('a')).toBe(0)
  const left = await files.read(CLAUDE)
  await files.write(LOG, `${(await files.read(LOG))!.trimEnd().split('\n').slice(0, -1).join('\n')}\n`)
  await files.write('/pipeline/proposals-applied.json', applied)
  expect(await undo('a')).toBe(0)
  expect(await files.read(CLAUDE)).toBe(left)
  expect(left).toContain('First.')
  expect((await AppliedFile.read(env())).map((r) => r.text)).toEqual(['First.'])
})

/** drops the last line of the record, as a crash would */
const cutLast = async (n = 1): Promise<void> => files.write(LOG, `${(await files.read(LOG))!.trimEnd().split('\n').slice(0, -n).join('\n')}\n`)

test('a second heading with our words, written by the person, stays', async () => {
  await files.write(CLAUDE, 'a\n\n')
  await apply('x', 'X.')
  await apply('y', 'Y.')
  await files.append(CLAUDE, `\n${HEAD}\n`)
  expect(await undo('y')).toBe(0)
  expect(await undo('x')).toBe(0)
  expect(await files.read(CLAUDE)).toBe(`a\n\n\n${HEAD}\n\n${HEAD}\n`)
})

test('a guard undo cut off after its change is finished by the next one', async () => {
  await seedGuards()
  await guards('--on')
  const [g] = GuardFile.parse(await files.read(GUARDS))
  const other = { mode: 'watch' as const, rule: { ...g!.rule, id: 'other' } }
  await files.write(GUARDS, GuardFile.text([g!, other]))
  expect(await undo('read-before-edit')).toBe(0)
  await cutLast()
  expect(await undo('read-before-edit')).toBe(0)
  expect(out.at(-1)).toContain('Already undone')
  expect(GuardFile.parse(await files.read(GUARDS))).toEqual([other])
})

test('an undo or install that was cut off is not called gone while its words are in the file', async () => {
  await files.write(CLAUDE, '# R\n')
  await apply('a', 'Run tests.')
  await undo('a')
  await cutLast()
  await files.write(CLAUDE, `# R\r\n\r\n${HEAD}\r\n\r\n- Run tests.\r\n`)
  await refuses(CLAUDE, 'a', 'not known')
  await cutLast(2)
  await refuses(CLAUDE, 'a', 'not known')
})

test('a line under an underlined or HTML heading of the person is theirs', async () => {
  for (const title of ['My section\n----------', '<h2>Mine</h2>']) {
    await files.write(CLAUDE, '# R\n')
    await apply('a', 'Run tests.')
    await files.write(CLAUDE, `# R\n\n${HEAD}\n\n${title}\n- Run tests.\n`)
    await refuses(CLAUDE, 'a', 'heading')
  }
})

