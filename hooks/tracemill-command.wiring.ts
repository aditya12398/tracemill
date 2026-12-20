// Wiring test for /tracemill. Passes only after hooks/register.tsx is wired (task 17, "Wiring").
// Not run until the orchestrator renames it to tracemill-command.test.ts.
import { expect, mock, test } from 'claude-code/testing'

function world(on: any, runs: string[][]) {
  mock.clock(on)
  on('env.get', () => ({ value: '/home/u' }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'x' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.blit', () => ({ value: {} }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('fs.read', () => { throw new Error('missing') })
  on('fs.write', () => ({ value: undefined }))
  on('session.cwd', () => ({ value: '/work/app' }))
  on('session.machine', () => ({ value: { system: 'Linux', kernel: '', hardware: '', tools: [] } }))
  on('process.run', (_: unknown, e: { argv: string[] }) => {
    runs.push(e.argv)
    return { value: { exitCode: 0, stdout: e.argv[0] === 'bun' ? 'Set judge = claude.\n' : '', stderr: '' } }
  })
}

const start = { cwd: '/work/app', surface: 'terminal', isInteractive: true } as const

test('/tracemill registers and runs the terminal program, display only', async ($, on) => {
  const runs: string[][] = []
  const registered: string[] = []
  world(on, runs)
  on('command.register', (_: unknown, e: { name: string }) => (registered.push(e.name), { value: { command: e.name } }))
  await $.session.start(start)
  expect(registered).toContain('tracemill')
  const out = await $.command.run({ command: 'tracemill', args: 'judge claude', origin: { kind: 'user' } } as any)
  const cfg = runs.find((a) => a[0] === 'bun' && a[2] === 'config')!
  expect(cfg.slice(2)).toEqual(['config', 'judge', 'claude'])
  expect(cfg[1]).toMatch(/cli\/main\.ts$/)
  expect((out as any).isTextDisplayOnly).toBe(true)
})

test('/tracemill answers an off-machine setting with the terminal command', async ($, on) => {
  const runs: string[][] = []
  world(on, runs)
  await $.session.start(start)
  const out = await $.command.run({ command: 'tracemill', args: 'judge hosted https://x.example/v1 --key-env K', origin: { kind: 'user' } } as any)
  expect(runs.some((a) => a[0] === 'bun' && a[2] === 'config')).toBe(false)
  expect(out.text).toContain('--confirm-send-data')
})
