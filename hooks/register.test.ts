import { expect, mock, test } from 'claude-code/testing'

import { TranscriptFixture } from './process/fixtures/transcript-fixture'

const MANIFEST = '/work/app/PROJECT_MANIFEST.md'
const TRANSCRIPT = '/home/u/.claude/projects/p/sess1.jsonl'
const start = { cwd: '/work/app', surface: 'terminal', isInteractive: true } as const

// the engine beneath the mod: a few files in memory
function world(on: any, manifest: string) {
  const files: Record<string, string> = {
    [TRANSCRIPT]: new TranscriptFixture().prompt(new Date(Date.UTC(2026, 11, 15)).toISOString(), 'hello').toString(),
    [MANIFEST]: manifest,
  }
  const commands: string[] = []
  const reached = { count: 0, homeFails: false, homeReads: 0, fileReads: 0, paths: [] as string[] }
  mock.clock(on)
  on('env.get', () => {
    reached.homeReads++
    if (reached.homeFails) throw new Error('boom')
    return { value: '/home/u' }
  })
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('command.register', (_: unknown, e: { name: string }) => {
    commands.push(e.name)
    return { value: { command: e.name } }
  })
  on('ui.toast', () => ({ value: undefined }))
  on('session.info', () => ({ value: { transcriptPath: TRANSCRIPT } }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('fs.read', (_: unknown, e: { path: string; offset?: number }) => {
    reached.fileReads++
    reached.paths.push(e.path)
    const text = files[e.path]
    if (text === undefined) throw new Error('missing')
    return { value: e.offset ? text.slice(e.offset) : text }
  })
  on('fs.write', (_: unknown, e: { path: string; text: string }) => {
    files[e.path] = e.text
    return { value: undefined }
  })
  on('fs.stat', (_: unknown, e: { path: string }) => {
    if (files[e.path] === undefined) throw new Error('missing')
    return { value: { kind: 'file', size: files[e.path]!.length, mtimeMs: 0 } }
  })
  on('fs.list', () => ({ value: [] }))
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }))
  on('tool.call', (_: unknown, e: { tool: string }) => {
    // the stage question also passes here: count only the edits under test
    if (e.tool === 'Edit') reached.count++
    return { result: {} }
  })
  on('turn.complete', (_: unknown, e: { answer: string }) => ({ text: e.answer }))
  on('ui.render', { component: 'StatusLine' }, ($: any, e: any) => $.ui.resolve(e).Text({ children: e.props.text }))
  const moves = () =>
    Object.entries(files)
      .filter(([path]) => path.includes('/events/'))
      .flatMap(([, text]) => text.trim().split('\n').map((line) => JSON.parse(line)))
      .filter((event) => event.event_type === 'stage_move')
      .map((event) => event.stage)
  const frictions = () =>
    Object.entries(files)
      .filter(([path]) => path.includes('/events/'))
      .flatMap(([, text]) => text.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)))
      .filter((event) => event.event_type === 'friction')
  return { files, commands, moves, reached, frictions }
}

test('only /process-view and /tracemill are registered', async ($, on) => {
  const w = world(on, 'Stage: Requirements')
  await $.session.start(start)
  expect(w.commands).toEqual(['process-view', 'tracemill'])
})

test('writing the manifest records the stage move', async ($, on) => {
  const w = world(on, 'Stage: Requirements')
  await $.session.start(start)
  w.files[MANIFEST] = 'Stage: Proof list'
  await $.tool.call({ tool: 'Edit', file_path: MANIFEST, old_string: 'a', new_string: 'b' })
  await $.turn.complete({ reason: 'answer', answer: 'ok', turnId: '1' })
  expect(w.moves()).toEqual(['Proof list'])
  expect(w.files['/home/u/.claude/pipeline/app.json']).toBeUndefined()
})

test('the status row is left as it was', async ($, on) => {
  world(on, 'Stage: Requirements\nNext step: say go')
  await $.session.start(start)
  const ui = await $.ui.mount({
    plugin: 'pipeline', component: 'StatusLine', surface: 'terminal',
    props: { text: '[M] | ctx 1%', isManaged: false, isWorking: false, maxRows: 3, columns: 120 },
  } as any)
  expect(await ui.find({ type: 'Text', text: /Requirements/ })).toBeUndefined()
  await ui.unmount()
})

const LOG = '/home/u/.claude/pipeline/events/app/sess1.jsonl'

test('P-08: an agent edit of the event log is refused, not run, and logged once', async ($, on) => {
  const w = world(on, 'Stage: Requirements')
  await $.session.start(start)
  const before = w.reached.count
  const out = await $.tool.call({ tool: 'Edit', file_path: LOG, old_string: 'a', new_string: 'b' })
  expect(out).toMatchObject({ deny: expect.stringContaining('append-only') })
  expect(w.reached.count).toBe(before)
  await $.turn.complete({ reason: 'answer', answer: 'ok', turnId: '1' })
  const got = w.frictions().filter((f) => f.friction_kind === 'hook_block')
  expect(got.length).toBe(1)
  expect(got[0]).toMatchObject({ raw_tool: 'Edit' })
})

test('P-08: a normal call goes through and records no refusal', async ($, on) => {
  const w = world(on, 'Stage: Requirements')
  await $.session.start(start)
  const before = w.reached.count
  const out = await $.tool.call({ tool: 'Edit', file_path: '/work/app/x.ts', old_string: 'a', new_string: 'b' })
  expect(out).toEqual({ result: {} })
  expect(w.reached.count).toBe(before + 1)
  await $.turn.complete({ reason: 'answer', answer: 'ok', turnId: '1' })
  expect(w.frictions().length).toBe(0)
})

test('P-08: a guard that fails lets the call through', async ($, on) => {
  const w = world(on, 'Stage: Requirements')
  await $.session.start(start)
  const before = w.reached.count
  // the guard cannot learn the home folder: it must not block the call
  w.reached.homeFails = true
  const out = await $.tool.call({ tool: 'Edit', file_path: LOG, old_string: 'a', new_string: 'b' })
  expect(out).toEqual({ result: {} })
  expect(w.reached.count).toBe(before + 1)
})

test('P-08 cost: a call that does not name the log reads neither HOME nor any file', async ($, on) => {
  const w = world(on, 'Stage: Requirements')
  await $.session.start(start)
  const home = w.reached.homeReads
  const files = w.reached.paths.length
  for (let i = 0; i < 20; i++) await $.tool.call({ tool: 'Read', file_path: '/x' } as any)
  await $.tool.call({ tool: 'Bash', command: 'ls' } as any)
  expect(w.reached.homeReads).toBe(home)
  // start-up work still finishing in the background reads these; a tool call reads nothing else
  expect(w.reached.paths.slice(files).filter((p) => !p.endsWith('/process-config.json') && !p.endsWith('/PROJECT_MANIFEST.md'))).toEqual([])
})
