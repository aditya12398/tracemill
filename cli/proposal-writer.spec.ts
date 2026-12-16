import { expect, test } from 'bun:test'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { ProposalWriter } from './proposal-writer'
import type { Proposal } from '../hooks/process/analysis/proposals'
import { ProposalMaker } from '../hooks/process/analysis/proposals'
import type { FileStore } from '../hooks/process/file-store'
import { MemoryFileStore } from '../hooks/process/fixtures/memory-file-store'

const CLAUDE_PATH = join(homedir(), '.claude', 'CLAUDE.md')
const SOFTDEV_PATH = join(homedir(), '.claude', 'skills', 'softdev', 'SKILL.md')
const HEADING = '## Process tracking guardrails'

const proposal = (over: Partial<Proposal> = {}): Proposal => ({
  id: 'abc12345',
  finding: 'Run tests/pytest looped in 2 tasks.',
  evidence: ['T1:a'],
  target: '~/.claude/CLAUDE.md',
  text: 'After two failed runs of Run tests/pytest, stop and report the failure before a third attempt.',
  saving: { ms: 0, tokens: 0, basis: '2 loops of Run tests/pytest' },
  status: 'open',
  ...over,
})

class CountingStore extends MemoryFileStore {
  writes = 0

  override async append(path: string, text: string): Promise<void> {
    this.writes += 1
    return super.append(path, text)
  }

  override async write(path: string, text: string): Promise<void> {
    this.writes += 1
    return super.write(path, text)
  }
}

const seeded = async (text: string): Promise<CountingStore> => {
  const store = new CountingStore()
  await store.write(CLAUDE_PATH, text)
  return store
}

test('wrong confirm string refuses and leaves the file byte equal', async () => {
  const store = await seeded('# Rules\nold\n')
  const before = await store.read(CLAUDE_PATH)
  const result = await new ProposalWriter(store).apply(proposal(), 'do it', 'APPLY wrong')
  expect(result.ok).toBe(false)
  expect(await store.read(CLAUDE_PATH)).toBe(before as string)
  expect(store.writes).toBe(1)
})

test('right confirm appends one bullet under the heading, added once', async () => {
  const store = await seeded('# Rules\nold\n')
  const writer = new ProposalWriter(store)
  const first = await writer.apply(proposal(), 'After two failed runs of Run tests/pytest, stop.', 'APPLY abc12345')
  expect(first.ok).toBe(true)
  expect(await store.read(CLAUDE_PATH)).toBe(`# Rules\nold\n\n${HEADING}\n\n- After two failed runs of Run tests/pytest, stop.\n`)

  const second = await writer.apply(proposal({ id: 'def67890' }), 'When waiting on the user, say what is needed.', 'APPLY def67890')
  expect(second.ok).toBe(true)
  const text = (await store.read(CLAUDE_PATH)) as string
  expect(text.split(HEADING).length - 1).toBe(1)
  expect(text.endsWith('\n- When waiting on the user, say what is needed.\n')).toBe(true)
})

test('file without a trailing newline gets one before the heading and bullet', async () => {
  const store = await seeded('# Rules\nold')
  const result = await new ProposalWriter(store).apply(proposal(), 'Stop and report.', 'APPLY abc12345')
  expect(result.ok).toBe(true)
  expect(await store.read(CLAUDE_PATH)).toBe(`# Rules\nold\n\n${HEADING}\n\n- Stop and report.\n`)
})

test('an existing heading is not added again', async () => {
  const store = await seeded(`# Rules\n\n${HEADING}\n\n- Old one.\n`)
  const result = await new ProposalWriter(store).apply(proposal(), 'Stop and report.', 'APPLY abc12345')
  expect(result.ok).toBe(true)
  expect(await store.read(CLAUDE_PATH)).toBe(`# Rules\n\n${HEADING}\n\n- Old one.\n\n- Stop and report.\n`)
})

test('missing target refuses and creates no file', async () => {
  const store = new CountingStore()
  const result = await new ProposalWriter(store).apply(proposal(), 'Stop and report.', 'APPLY abc12345')
  expect(result).toEqual({ ok: false, message: 'target missing' })
  expect(await store.read(CLAUDE_PATH)).toBeNull()
  expect(store.writes).toBe(0)
})

test('approved text with a code fence, a heading line, empty or over 500 characters is refused', async () => {
  const store = await seeded('# Rules\nold\n')
  const writer = new ProposalWriter(store)
  const refused = ['```\nrm -rf\n```', 'Stop.\n# Heading', '   ', '', 'x'.repeat(501)]
  for (const text of refused) {
    const result = await writer.apply(proposal(), text, 'APPLY abc12345')
    expect(result.ok).toBe(false)
  }
  expect(await store.read(CLAUDE_PATH)).toBe('# Rules\nold\n')
  expect(store.writes).toBe(1)
})

test('approved text of exactly 500 characters is accepted', async () => {
  const store = await seeded('# Rules\nold\n')
  const result = await new ProposalWriter(store).apply(proposal(), 'x'.repeat(500), 'APPLY abc12345')
  expect(result.ok).toBe(true)
})

test('a proposal targeting a file other than the two allowed ones is refused', async () => {
  const store = await seeded('# Rules\nold\n')
  const bad = proposal({ target: '~/.claude/settings.json' })
  const result = await new ProposalWriter(store).apply(bad, 'Stop and report.', 'APPLY abc12345')
  expect(result.ok).toBe(false)
  expect(store.writes).toBe(1)
})

test('softdev skill target is written when it exists and never created', async () => {
  const store = new CountingStore()
  const missing = await new ProposalWriter(store).apply(proposal({ target: '~/.claude/skills/softdev/SKILL.md' }), 'Do not move.', 'APPLY abc12345')
  expect(missing).toEqual({ ok: false, message: 'target missing' })
  expect(await store.read(SOFTDEV_PATH)).toBeNull()

  await store.write(SOFTDEV_PATH, '# Softdev\n')
  const result = await new ProposalWriter(store).apply(proposal({ target: '~/.claude/skills/softdev/SKILL.md' }), 'Do not move.', 'APPLY abc12345')
  expect(result.ok).toBe(true)
  expect(await store.read(SOFTDEV_PATH)).toBe(`# Softdev\n\n${HEADING}\n\n- Do not move.\n`)
})

test('make alone never writes to the file store', async () => {
  const store = new CountingStore()
  ProposalMaker.make([], [], [])
  const files: FileStore = store
  expect(await files.list(join(homedir(), '.claude'))).toEqual([])
  expect(store.writes).toBe(0)
})

test('writer: a multi-line approved text is refused and nothing is written', async () => {
  const store = await seeded('# Notes\n')
  const p = proposal()
  const r = await new ProposalWriter(store).apply(p, 'one\n- two', `APPLY ${p.id}`)
  expect(r.ok).toBe(false)
  expect(store.writes).toBe(1)
  expect(await store.read(CLAUDE_PATH)).toBe('# Notes\n')
})
