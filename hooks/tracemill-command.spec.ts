import { expect, test } from 'bun:test'

import { TracemillCommand, type TracemillRunner } from './tracemill-command'

const CLI = '/p/cli/main.ts'
function make(result = { exitCode: 0, stdout: 'Set judge = claude.\n', stderr: '' }) {
  const calls: string[][] = []
  const runner: TracemillRunner = { run: async (argv) => (calls.push(argv), result) }
  return { calls, cmd: new TracemillCommand(runner, CLI) }
}

test('empty args: help, runner untouched', async () => {
  const { cmd, calls } = make()
  const text = await cmd.handle('  ')
  expect(text).toContain('judge')
  expect(text).toContain('thresholds.loopCount')
  expect(text).toContain('/tracemill judge claude')
  expect(text).toContain('Settings that send data off this machine (judge jev, judge hosted, judge endpoint, a non-local judge.url) are terminal-only.')
  expect(calls).toEqual([])
})

test('safe setting runs the terminal program once', async () => {
  const { cmd, calls } = make()
  expect(await cmd.handle('judge claude')).toBe('Set judge = claude.')
  expect(calls).toEqual([['bun', CLI, 'config', 'judge', 'claude']])
})

test('off-machine settings return the terminal command and run nothing', async () => {
  const { cmd, calls } = make()
  const r = await cmd.handle('judge hosted https://x.example/v1 --key-env K')
  expect(r).toContain('This setting sends data off this machine.')
  expect(r).toContain(`Run it in a terminal instead: bun ${CLI} config judge hosted https://x.example/v1 --key-env K --confirm-send-data`)
  const r2 = await cmd.handle('judge endpoint https://x.example --confirm-send-data')
  expect(r2).toBe('The slash command never sends data off this machine. Run it in a terminal with --confirm-send-data.')
  expect((await cmd.handle('judge.url https://x.example')).toLowerCase()).toContain('terminal')
  expect(calls).toEqual([])
})

test('unsafe tokens never appear in command text; errors come back as text', async () => {
  const { cmd, calls } = make({ exitCode: 127, stdout: '', stderr: 'bun: not found' })
  const unsafe = await cmd.handle('judge endpoint https://x.example/~u')
  expect(unsafe).toContain('Not applied: the setting holds characters a terminal command cannot show safely.')
  expect(unsafe).not.toContain('Run it in a terminal instead')
  for (const bad of ['judge hosted https://x.example --key-env K;', 'judge hosted https://x.example --key-env K|sh', 'judge hosted https://x.example --key-env $(id)', 'judge hosted https://x.example --key-env `id`', 'judge hosted https://x.example\n--key-env K;curl']) {
    const r = await cmd.handle(bad)
    expect(r).not.toContain('Run it in a terminal instead: bun /p/cli/main.ts config judge hosted https://x.example --key-env K;')
    expect(r).not.toContain('$(id)')
    expect(r).not.toContain('`id`')
  }
  expect(await cmd.handle('nope 1')).toContain('unknown setting nope')
  expect(await cmd.handle('judge claude --wat')).toBe('Unknown option --wat.')
  expect(calls).toEqual([])
  expect(await cmd.handle('judge claude')).toBe("Tracemill's settings need bun. Install it from https://bun.sh, then run the command again.")
  expect(await make({ exitCode: 2, stdout: '', stderr: 'bad value\n' }).cmd.handle('judge claude')).toBe('bad value')
  expect(await make({ exitCode: 1, stdout: '', stderr: '' }).cmd.handle('judge claude')).toBe('The setting was not changed.')
})
