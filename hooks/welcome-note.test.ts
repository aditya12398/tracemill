import { expect, mock, test } from 'claude-code/testing'

function world(on: any, files: Map<string, string>, toasts: string[]) {
  mock.clock(on)
  on('env.get', () => ({ value: '/home/u' }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'x' } }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('fs.read', (_: unknown, e: { path: string }) => {
    const text = files.get(e.path)
    if (text === undefined) throw new Error('missing')
    return { value: text }
  })
  on('fs.write', (_: unknown, e: { path: string; text: string }) => { files.set(e.path, e.text); return { value: undefined } })
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }))
  on('ui.toast', (_: unknown, e: { text: string }) => { toasts.push(e.text); return { value: undefined } })
}

const start = { cwd: '/work/app', surface: 'terminal', isInteractive: true } as const
const welcomes = (toasts: string[]) => toasts.filter((t) => t.includes('/process-view'))

test('the first session says what is recorded and how to open it, once', async ($, on) => {
  const toasts: string[] = []
  world(on, new Map(), toasts)
  await $.session.start(start)
  await $.session.start(start)
  expect(welcomes(toasts).length).toBe(1)
  expect(welcomes(toasts)[0]).toContain('200 characters')
})

test('a session with no screen leaves the message for one that has', async ($, on) => {
  const toasts: string[] = []
  world(on, new Map(), toasts)
  await $.session.start({ ...start, isInteractive: false })
  expect(welcomes(toasts).length).toBe(0)
  await $.session.start(start)
  expect(welcomes(toasts).length).toBe(1)
})
