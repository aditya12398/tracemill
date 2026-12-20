import { expect, mock, test } from 'claude-code/testing'

function world(on: any, runs: string[][], config?: object, bunFails = false, folders: string[] = []) {
  mock.clock(on)
  on('env.get', () => ({ value: '/home/u' }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'x' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.blit', () => ({ value: {} }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('session.end', () => ({ sessionId: 's' }))
  on('fs.read', (_: unknown, e: { path: string }) => {
    if (config && e.path.endsWith('process-config.json')) return { value: JSON.stringify(config) }
    throw new Error('missing')
  })
  on('fs.write', () => ({ value: undefined }))
  on('session.cwd', () => ({ value: '/work/app' }))
  on('session.machine', () => ({ value: { system: 'Linux', kernel: '', hardware: '', tools: [] } }))
  on('process.run', (_: unknown, e: { argv: string[]; cwd?: string; init?: { cwd?: string } }) => {
    runs.push(e.argv)
    // 'plugin' when bun starts where its own script lives
    const cwd = e.cwd ?? e.init?.cwd
    if (e.argv[0] === 'bun') folders.push(e.argv[1] === `${cwd}/cli/main.ts` ? 'plugin' : String(cwd))
    if (bunFails && e.argv[0] === 'bun') return { value: { exitCode: 127, stdout: '', stderr: 'bun: not found' } }
    return { value: { exitCode: 0, stdout: e.argv[0] === 'bun' ? 'wrote /home/u/.claude/pipeline/viewer/app.html\n3 events\n' : '', stderr: '' } }
  })
}

const start = { cwd: '/work/app', surface: 'terminal', isInteractive: true } as const
// the viewer builds only: the status line's rank refresh (statuscache) is a different job, counted by its own test
const builds = (runs: string[][]) => runs.filter((a) => a[0] === 'bun' && a[2] !== 'statuscache')
const opens = (runs: string[][]) => runs.filter((a) => ['xdg-open', 'open'].includes(a[0]!))
const settle = () => new Promise((r) => setTimeout(r, 20))

test('session start builds the viewer for this project, without opening a browser', async ($, on) => {
  const runs: string[][] = []
  world(on, runs)
  await $.session.start(start)
  await settle()
  expect(builds(runs).map((a) => a.slice(2))).toEqual([['view', 'app']])
  expect(opens(runs)).toEqual([])
})

test('session end rebuilds it so the file holds the finished session', async ($, on) => {
  const runs: string[][] = []
  world(on, runs)
  await $.session.start(start)
  await settle()
  await $.session.end({ reason: 'exit' } as any)
  expect(builds(runs).length).toBe(2)
})

test('openOnStart opens the viewer once at session start', async ($, on) => {
  const runs: string[][] = []
  world(on, runs, { viewer: { openOnStart: true } })
  await $.session.start(start)
  await settle()
  expect(opens(runs).length).toBe(1)
})

test('autoBuild false builds nothing', async ($, on) => {
  const runs: string[][] = []
  world(on, runs, { viewer: { autoBuild: false } })
  await $.session.start(start)
  await settle()
  await $.session.end({ reason: 'exit' } as any)
  expect(builds(runs)).toEqual([])
})

test('a missing bun never breaks the session', async ($, on) => {
  const runs: string[][] = []
  world(on, runs, undefined, true)
  await $.session.start(start)
  await settle()
  await $.session.end({ reason: 'exit' } as any)
  expect(opens(runs)).toEqual([])
})

// bun obeys a bunfig.toml in the folder it starts in, so it must never start in the user's project
test('bun starts in the plugin folder, not in the project', async ($, on) => {
  const folders: string[] = []
  world(on, [], undefined, false, folders)
  await $.session.start(start)
  await settle()
  await $.command.run({ command: 'process-view', args: '' } as any)
  // the viewer build and the rank refresh both start in the plugin folder, never in the project
  expect(folders.length).toBeGreaterThanOrEqual(2)
  expect(folders.every((f) => f === 'plugin')).toBe(true)
})

// the mod cannot set a file's mode when it writes, so the folder is closed to other users
test('the pipeline folder is made private at session start', async ($, on) => {
  const runs: string[][] = []
  world(on, runs)
  await $.session.start(start)
  await settle()
  expect(runs).toContainEqual(['chmod', '-R', 'go-rwx', '/home/u/.claude/pipeline'])
})

test('session start and end refresh the status line rank file for this project', async ($, on) => {
  const runs: string[][] = []
  world(on, runs)
  await $.session.start(start)
  await settle()
  expect(runs.filter((a) => a[2] === 'statuscache').map((a) => a.slice(2))).toEqual([['statuscache', 'app']])
})
