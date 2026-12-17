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
  mock.clock(on)
  on('env.get', () => ({ value: '/home/u' }))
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
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', (_: unknown, e: { answer: string }) => ({ text: e.answer }))
  on('ui.render', { component: 'StatusLine' }, ($: any, e: any) => $.ui.resolve(e).Text({ children: e.props.text }))
  const moves = () =>
    Object.entries(files)
      .filter(([path]) => path.includes('/events/'))
      .flatMap(([, text]) => text.trim().split('\n').map((line) => JSON.parse(line)))
      .filter((event) => event.event_type === 'stage_move')
      .map((event) => event.stage)
  return { files, commands, moves }
}

test('only /process-view is registered', async ($, on) => {
  const w = world(on, 'Stage: Requirements')
  await $.session.start(start)
  expect(w.commands).toEqual(['process-view'])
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
