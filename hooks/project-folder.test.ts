import { expect, mock, test } from 'claude-code/testing'

import { TranscriptFixture } from './process/fixtures/transcript-fixture'

// recording, /process-view and the automatic build must agree on the project's name
const TRANSCRIPT = '/home/u/.claude/projects/p/sess1.jsonl'

function world(on: any, cwd: string, manifests: string[]) {
  const files: Record<string, string> = {
    [TRANSCRIPT]: new TranscriptFixture().prompt(new Date(Date.UTC(2026, 11, 15)).toISOString(), 'hello').toString(),
  }
  for (const dir of manifests) files[`${dir}/PROJECT_MANIFEST.md`] = 'Stage: Specs'
  const runs: string[][] = []
  mock.clock(on)
  on('env.get', () => ({ value: '/home/u' }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'x' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.blit', () => ({ value: {} }))
  on('ui.toast', () => ({ value: undefined }))
  on('session.info', () => ({ value: { transcriptPath: TRANSCRIPT } }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('session.end', () => ({ sessionId: 'sess1' }))
  on('session.cwd', () => ({ value: cwd }))
  on('session.machine', () => ({ value: { system: 'Linux', kernel: '', hardware: '', tools: [] } }))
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
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', (_: unknown, e: { answer: string }) => ({ text: e.answer }))
  on('ui.render', { component: 'StatusLine' }, ($: any, e: any) => $.ui.resolve(e).Text({ children: e.props.text }))
  on('process.run', (_: unknown, e: { argv: string[] }) => {
    runs.push(e.argv)
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  const recorded = () => Object.keys(files).filter((p) => p.endsWith('/sess1.jsonl') && p.includes('/events/')).map((p) => p.split('/').at(-2))
  const built = () => runs.filter((a) => a[0] === 'bun').map((a) => a[3])
  return { files, recorded, built }
}

const settle = () => new Promise((r) => setTimeout(r, 20))
const done = { reason: 'answer', answer: 'ok', turnId: '1' } as const
const view = { command: 'process-view', args: '', origin: { kind: 'user' } } as any

async function run($: any, cwd: string) {
  await $.session.start({ cwd, surface: 'terminal', isInteractive: true })
  await settle()
  await $.turn.complete(done)
}

const edit = (file_path: string) => ({ tool: 'Edit', file_path, old_string: 'a', new_string: 'b' }) as any

async function check($: any, w: ReturnType<typeof world>, name: string) {
  await $.turn.complete(done)
  await $.command.run(view)
  await $.session.end({ reason: 'exit' } as any)
  expect(w.recorded()).toEqual([name])
  expect(w.built().slice(-2)).toEqual([name, name])
}

test('after the work moves to another project, the graph shown is the one being recorded', async ($, on) => {
  const w = world(on, '/work/app', ['/work/other'])
  await $.session.start({ cwd: '/work/app', surface: 'terminal', isInteractive: true })
  await settle()
  await $.tool.call(edit('/work/other/PROJECT_MANIFEST.md'))
  await check($, w, 'other')
})

test('writing a manifest in the home folder does not move the session there', async ($, on) => {
  const w = world(on, '/home/u/app', ['/home/u'])
  await $.session.start({ cwd: '/home/u/app', surface: 'terminal', isInteractive: true })
  await settle()
  await $.tool.call(edit('/home/u/PROJECT_MANIFEST.md'))
  await check($, w, 'app')
})
