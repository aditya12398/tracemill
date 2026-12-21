import { describe, expect, test } from 'bun:test'

import { JudgeSettingsReader } from '../../hooks/process/settings/judge-settings'
import { AgyCaller } from './agy-caller'
import { AgyJudge } from './agy-judge'
import type { SpawnFn } from './claude-caller'
import { JudgeChooser } from './judge-chooser'

const step = { id: 's1', stage: 'Build', tool: 'Bash', cmd_head: 'bun', cmd_sub: 'test', outcome: 'ok' as const, files: [] }

describe('AgyCaller & AgyJudge', () => {
  test('defaults to gemini-4-hydrogen-low, passes prompt on stdin, and parses JSON result', async () => {
    let seenArgv: string[] = []
    let seenStdin = ''
    const spawn = ((argv: string[], opts: { stdin: Blob }) => {
      seenArgv = argv
      opts.stdin.text().then((t) => { seenStdin = t })
      return {
        stdout: new Response(JSON.stringify({ response: 'yes\nserves the goal', usage: { input_tokens: 40, output_tokens: 10 } })).body,
        stderr: new Response('').body,
        exited: Promise.resolve(0),
        kill() {},
      }
    }) as unknown as SpawnFn

    const judge = new AgyJudge({ spawn })
    expect([judge.id, judge.kind, judge.name, judge.runsWhere]).toEqual([
      'agy:gemini-4-hydrogen-low',
      'agy',
      'Gemini Hydrogen (your agy)',
      'your agy',
    ])
    const res = await judge.judge(step, 'fix login test')
    expect(res.verdict).toBe('yes')
    expect(res.tokens).toBe(50)
    expect(seenArgv).toContain('-p')
    expect(seenArgv).toContain('gemini-4-hydrogen-low')
    expect(seenArgv).toContain('--disable-slash-commands')
    expect(seenArgv).toContain('--no-server')
    expect(seenArgv.join(' ')).not.toContain('fix login test')
    await Promise.resolve()
    expect(seenStdin).toContain('fix login test')
  })

  test('falls back to raw text output when reply is not JSON', async () => {
    const spawn = (() => ({
      stdout: new Response('no\noff track').body,
      stderr: new Response('').body,
      exited: Promise.resolve(0),
      kill() {},
    })) as unknown as SpawnFn
    const res = await new AgyCaller({ spawn }).complete('test prompt', { model: 'haiku', maxTokens: 100 })
    expect(res.text).toBe('no\noff track')
    expect(res.tokens).toBeGreaterThan(0)
  })

  test('reports clear sign-in error on auth failure', async () => {
    const spawn = (() => ({
      stdout: new Response('').body,
      stderr: new Response('not logged in').body,
      exited: Promise.resolve(1),
      kill() {},
    })) as unknown as SpawnFn
    await expect(new AgyCaller({ spawn }).complete('hi', { model: 'haiku', maxTokens: 100 })).rejects.toThrow('agy login')
  })

  test('JudgeChooser picks AgyJudge only when kind is agy', async () => {
    const picked = await new JudgeChooser({ agyAvailable: async () => true }).choose(JudgeSettingsReader.from({ kind: 'agy', sendConsent: 'agy', model: 'gemini-hydrogen-medium' }))
    expect(picked.judge).toBeInstanceOf(AgyJudge)
    expect(picked.judge?.id).toBe('agy:gemini-hydrogen-medium')

    const missing = await new JudgeChooser({ agyAvailable: async () => false }).choose(JudgeSettingsReader.from({ kind: 'agy', sendConsent: 'agy' }))
    expect(missing.judge).toBeNull()
    expect(missing.reason).toContain('agy command')
  })
})
