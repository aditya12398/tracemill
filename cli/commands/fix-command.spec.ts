import { describe, expect, test } from 'bun:test'

import { MemoryFileStore } from '../../hooks/process/fixtures/memory-file-store'
import { JsonlProposalOutcomeStore } from '../fixes/jsonl-proposal-outcome-store'
import type { CliEnv } from './cli-env'
import { FixCommand } from './fix-command'

const PIPE = '/pipe'
const PATH = '/pipe/proposal-outcomes.jsonl'
const USAGE = 'usage: fix <option-id> accept|edit|reject [--text "<text>"] [--note "<text>"] | fix outcomes'

function harness(files: MemoryFileStore): { env: CliEnv; out: string[]; err: string[] } {
  const out: string[] = []
  const err: string[] = []
  const env: CliEnv = {
    pipelineDir: PIPE,
    eventsRoot: '/pipe/events',
    out: (s) => out.push(s),
    err: (s) => err.push(s),
    files,
    now: () => 5000,
  }
  return { env, out, err }
}

describe('FixCommand', () => {
  test('records a reject and an edit with text, and lists them', async () => {
    const files = new MemoryFileStore()
    const { env, out } = harness(files)
    expect(await FixCommand.run(['loop:guard:1', 'reject'], env)).toBe(0)
    expect(out.at(-1)).toBe('recorded reject for loop:guard:1')
    expect(await FixCommand.run(['syntax_edit:hook:1', 'edit', '--text', 'run tsc'], env)).toBe(0)
    expect(out.at(-1)).toBe('recorded edit for syntax_edit:hook:1')
    const stored = await new JsonlProposalOutcomeStore(files, PATH, () => 5000).list()
    expect(stored[1].edited_text).toBe('run tsc')

    out.length = 0
    expect(await FixCommand.run(['outcomes'], env)).toBe(0)
    expect(out).toEqual([
      '1970-01-01T00:00:05.000Z | loop:guard:1 | reject | -',
      '1970-01-01T00:00:05.000Z | syntax_edit:hook:1 | edit | run tsc',
    ])
  })

  test('an edit to blank text prints the edited-to-empty reject line', async () => {
    const { env, out } = harness(new MemoryFileStore())
    expect(await FixCommand.run(['loop:claude_md:1', 'edit', '--text', '  '], env)).toBe(0)
    expect(out).toEqual(['recorded reject for loop:claude_md:1 (edited to empty)'])
  })

  test('fix outcomes with nothing recorded says so', async () => {
    const { env, out } = harness(new MemoryFileStore())
    expect(await FixCommand.run(['outcomes'], env)).toBe(0)
    expect(out).toEqual(['no outcomes recorded'])
  })

  test('usage and store errors print the message and return 2', async () => {
    const files = new MemoryFileStore()
    const { env, err } = harness(files)
    expect(await FixCommand.run([], env)).toBe(2)
    expect(await FixCommand.run(['loop:guard:1', 'edit'], env)).toBe(2)
    expect(await FixCommand.run(['loop:guard:1', 'maybe'], env)).toBe(2)
    expect(await FixCommand.run(['loop:claude_md', 'reject'], env)).toBe(2)
    expect(await FixCommand.run(['nomode:hook:1', 'accept'], env)).toBe(2)
    expect(err).toEqual([
      USAGE,
      USAGE,
      'decision must be accept, edit or reject',
      'bad option id',
      'unknown mode in option id',
    ])
    expect(await files.read(PATH)).toBeNull()
  })

  test('takes the choice first too, as the report prints it', async () => {
    const { env, out } = harness(new MemoryFileStore())
    expect(await FixCommand.run(['accept', 'loop:claude_md:1'], env)).toBe(0)
    expect(out).toEqual(['recorded accept for loop:claude_md:1'])
  })

  test('recordCommand is the copyable command; a hostile text survives the shell unchanged', async () => {
    expect(FixCommand.recordCommand('loop:guard:1', 'reject')).toBe('tracemill fix loop:guard:1 reject')
    const text = `it's "x"; rm -rf ~ \n$(echo no)`
    const command = FixCommand.recordCommand('loop:claude_md:1', 'edit', text)
    expect(command.startsWith('tracemill fix loop:claude_md:1 edit --text ')).toBe(true)
    const quoted = command.slice('tracemill fix loop:claude_md:1 edit --text '.length)
    const proc = Bun.spawn(['bash', '-c', `printf %s ${quoted}`], { stdout: 'pipe', stderr: 'pipe' })
    const printed = await new Response(proc.stdout).text()
    expect(await proc.exited).toBe(0)
    expect(printed).toBe(text)
  })
})
