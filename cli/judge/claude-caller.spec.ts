import { expect, test } from 'bun:test'
import { tmpdir } from 'node:os'

import { ClaudeCaller, type SpawnFn } from './claude-caller'
import { JudgeRubric } from './judge-rubric'
import { JudgeUnavailable } from './judge-unavailable'

interface Seen { argv: string[]; opts: Record<string, unknown> }

function fakeSpawn(reply: { out?: string; err?: string; code?: number; hang?: boolean; throws?: Error }, seen: Seen[] = []): SpawnFn {
  return ((argv: string[], opts: Record<string, unknown>) => {
    seen.push({ argv, opts })
    if (reply.throws) throw reply.throws
    let killed = false
    return {
      stdout: new Response(reply.out ?? '').body,
      stderr: new Response(reply.err ?? '').body,
      exited: reply.hang ? new Promise<number>(() => {}) : Promise.resolve(reply.code ?? 0),
      kill: () => { killed = true; void killed },
    }
  }) as unknown as SpawnFn
}
const enoent = Object.assign(new Error('spawn claude ENOENT'), { code: 'ENOENT' })
const OK = JSON.stringify({ result: 'yes', is_error: false, usage: { input_tokens: 2, cache_creation_input_tokens: 646, cache_read_input_tokens: 0, output_tokens: 4 } })

test('10: fixed argv, prompt on stdin only, cwd in temp, no shell', async () => {
  const seen: Seen[] = []
  await new ClaudeCaller({ spawn: fakeSpawn({ out: OK }, seen) }).complete('SECRET-PROMPT-TEXT', { model: 'haiku', maxTokens: 100 })
  expect(seen[0].argv).toEqual([
    'claude', '-p', '--model', 'haiku', '--output-format', 'json', '--no-session-persistence', '--tools', '',
    '--disable-slash-commands', '--strict-mcp-config', '--setting-sources', '', '--system-prompt', JudgeRubric.SYSTEM,
  ])
  expect(seen[0].argv.join(' ')).not.toContain('SECRET-PROMPT-TEXT')
  expect(await (seen[0].opts.stdin as Blob).text()).toBe('SECRET-PROMPT-TEXT')
  expect(String(seen[0].opts.cwd).startsWith(tmpdir())).toBe(true)
  expect(seen[0].opts.shell).toBeUndefined()
  expect(seen[0].opts.stdout).toBe('pipe')
})
test('11: json reply gives text and summed tokens; is_error; plain text', async () => {
  const r = await new ClaudeCaller({ spawn: fakeSpawn({ out: OK }) }).complete('p', { model: 'haiku', maxTokens: 20 })
  expect(r).toEqual({ text: 'yes', tokens: 652 })
  const bad = JSON.stringify({ result: 'Credit balance is too low', is_error: true })
  await expect(new ClaudeCaller({ spawn: fakeSpawn({ out: bad }) }).complete('p', { model: 'haiku', maxTokens: 20 })).rejects.toBeInstanceOf(JudgeUnavailable)
  const plain = await new ClaudeCaller({ spawn: fakeSpawn({ out: 'yes' }) }).complete('abcd', { model: 'haiku', maxTokens: 20 })
  expect(plain.text).toBe('yes')
  expect(plain.tokens).toBe(Math.ceil((4 + 3) / 4))
  await expect(new ClaudeCaller({ spawn: fakeSpawn({ out: JSON.stringify({ result: 5 }) }) }).complete('p', { model: 'haiku', maxTokens: 20 })).rejects.toThrow('unexpected reply from claude')
  await expect(new ClaudeCaller({ spawn: fakeSpawn({ out: 'x'.repeat(1_000_001) }) }).complete('p', { model: 'haiku', maxTokens: 20 })).rejects.toThrow('too large')
})
test('12: ENOENT, not signed in, other failure, timeout', async () => {
  const go = (reply: Parameters<typeof fakeSpawn>[0], timeoutMs?: number) =>
    new ClaudeCaller({ spawn: fakeSpawn(reply), timeoutMs }).complete('p', { model: 'haiku', maxTokens: 20 })
  await expect(go({ throws: enoent })).rejects.toThrow('not found')
  await expect(go({ throws: enoent })).rejects.toBeInstanceOf(JudgeUnavailable)
  await expect(go({ code: 1, err: 'Not logged in' })).rejects.toThrow('signed in')
  await expect(go({ code: 1, err: 'boom <b>' })).rejects.toThrow('claude failed: boom b')
  await expect(go({ hang: true }, 50)).rejects.toBeInstanceOf(JudgeUnavailable)
  await expect(go({ hang: true }, 50)).rejects.toThrow('did not answer')
})
test('13: available', async () => {
  expect(await ClaudeCaller.available(fakeSpawn({ code: 0 }))).toBe(true)
  expect(await ClaudeCaller.available(fakeSpawn({ throws: enoent }))).toBe(false)
  expect(await ClaudeCaller.available(fakeSpawn({ code: 1 }))).toBe(false)
})
