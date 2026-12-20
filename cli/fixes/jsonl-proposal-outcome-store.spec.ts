import { describe, expect, test } from 'bun:test'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { JsonlProposalOutcomeStore } from './jsonl-proposal-outcome-store'

const DIR = '/pipe'
const PATH = '/pipe/proposal-outcomes.jsonl'
const KEY = 'sk-abcdef1234567890XYZ'

function setup(now = 5000): { files: MemoryFileStore; store: JsonlProposalOutcomeStore } {
  const files = new MemoryFileStore()
  return { files, store: new JsonlProposalOutcomeStore(files, PATH, () => now) }
}

async function lines(files: MemoryFileStore): Promise<string[]> {
  return ((await files.read(PATH)) ?? '').split('\n').filter((l) => l.trim() !== '')
}

describe('JsonlProposalOutcomeStore', () => {
  test('D-05: accept, edit with text and reject are recorded and listed in order with their fields', async () => {
    const { files, store } = setup()
    await store.record({ option_id: 'syntax_edit:hook:1', decision: 'accept' })
    await store.record({ option_id: 'loop:claude_md:1', decision: 'edit', edited_text: 'run tsc first' })
    await store.record({ option_id: 'loop:guard:1', decision: 'reject', note: 'not now' })

    const all = await store.list()
    expect(all.map((o) => [o.option_id, o.decision, o.mode_id, o.edited_text])).toEqual([
      ['syntax_edit:hook:1', 'accept', 'syntax_edit', ''],
      ['loop:claude_md:1', 'edit', 'loop', 'run tsc first'],
      ['loop:guard:1', 'reject', 'loop', ''],
    ])
    expect(all[2].note).toBe('not now')
    expect(await lines(files)).toHaveLength(3)
  })

  test('D-05: an edit to blank text is stored as a reject with the note edited to empty, and kept', async () => {
    const { files, store } = setup()
    const saved = await store.record({ option_id: 'loop:claude_md:1', decision: 'edit', edited_text: '  ' })
    expect(saved.decision).toBe('reject')
    expect(saved.note).toBe('edited to empty')
    expect(saved.edited_text).toBe('')
    expect(await lines(files)).toHaveLength(1)
    const again = await store.record({ option_id: 'loop:claude_md:1', decision: 'edit', edited_text: '', note: 'blank' })
    expect(again.note).toBe('edited to empty; blank')
  })

  test('bad option ids and a bad decision are refused with the exact errors and nothing is written', async () => {
    const { files, store } = setup()
    for (const id of ['../x', 'loop:claude_md', 'nomode:hook:1']) {
      const expected = id === 'nomode:hook:1' ? 'unknown mode in option id' : 'bad option id'
      await expect(store.record({ option_id: id, decision: 'accept' })).rejects.toThrow(expected)
    }
    await expect(store.record({ option_id: 'loop:guard:1', decision: 'maybe' as 'accept' })).rejects.toThrow(
      'decision must be accept, edit or reject',
    )
    expect(await files.read(PATH)).toBeNull()
  })

  test('latestFor returns the last outcome for an option, null for an unknown one; blank and malformed lines are skipped', async () => {
    const { files, store } = setup()
    await files.write(PATH, '{"id":"bad"\n\n')
    await store.record({ option_id: 'loop:guard:1', decision: 'accept' })
    await store.record({ option_id: 'loop:guard:1', decision: 'reject' })
    expect((await store.latestFor('loop:guard:1'))?.decision).toBe('reject')
    expect(await store.latestFor('loop:guard:9')).toBeNull()
    expect(await store.list()).toHaveLength(2)
  })

  test('a seeded secret in edited_text is redacted; 100 KB of text is cut to 500 code points', async () => {
    const { store } = setup()
    const secret = await store.record({ option_id: 'loop:claude_md:1', decision: 'edit', edited_text: `key ${KEY} here` })
    expect(secret.edited_text.includes(KEY)).toBe(false)
    expect(secret.edited_text).toContain('[redacted]')
    const long = await store.record({ option_id: 'loop:claude_md:1', decision: 'edit', edited_text: 'x'.repeat(100000) })
    expect(Array.from(long.edited_text).length).toBe(500)
  })

  test('a missing file lists as empty', async () => {
    const { store } = setup()
    expect(await store.list()).toEqual([])
    expect(await store.latestFor('loop:guard:1')).toBeNull()
  })

  test('the store applies nothing: the only file written is the outcomes file', async () => {
    const { files, store } = setup()
    await store.record({ option_id: 'syntax_edit:hook:1', decision: 'accept' })
    expect(await files.list(DIR)).toEqual(['proposal-outcomes.jsonl'])
    expect(await files.read('/pipe/.claude/settings.json')).toBeNull()
    expect(await files.read('/home/ytann/.claude/CLAUDE.md')).toBeNull()
  })
})
