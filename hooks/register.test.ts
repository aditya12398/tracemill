import { expect, mock, test } from 'claude-code/testing'

const MANIFEST = '/work/app/PROJECT_MANIFEST.md'
const SAVED = '/home/u/.claude/pipeline/app.json'

// the engine beneath the mod: a few files in memory
function world(on: any, files: Record<string, string>, stored?: string, opened: object = { isPlaced: true }) {
  mock.clock(on)
  on('env.get', () => ({ value: '/home/u' }))
  on('store.get', () => ({ value: stored }))
  on('store.set', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'pipeline' } }))
  on('ui.open', () => ({ value: opened }))
  on('ui.blit', () => ({ value: {} }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('fs.read', (_: unknown, e: { path: string }) => {
    const text = files[e.path]
    if (text === undefined) throw new Error('missing')
    return { value: text }
  })
  on('fs.write', (_: unknown, e: { path: string; text: string }) => {
    files[e.path] = e.text
    return { value: undefined }
  })
  on('tool.call', () => ({ result: {} }))
  on('ui.render', { component: 'StatusLine' }, ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return Text({ children: e.props.text })
  })
  on('agent.spawn', () => ({ model: 'm', agentId: 'a1' }))
  on('turn.start', (_: unknown, e: { turnId: string }) => ({ turnId: e.turnId }))
  on('turn.complete', (_: unknown, e: { answer: string }) => ({ text: e.answer }))
}

const start = { cwd: '/work/app', surface: 'terminal', isInteractive: true } as const

test('a project is picked up and its flow saved as agents run', async ($, on) => {
  const files: Record<string, string> = { [MANIFEST]: 'Stage: Plan and build' }
  world(on, files)
  await $.session.start(start)
  expect(JSON.parse(files[SAVED]!).stage).toBe(5)

  await $.agent.spawn({
    tool_use_id: 't', prompt: 'p', description: 'task 1', subagentType: 'implementer', background: false, fork: false,
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'm',
  })
  expect(JSON.parse(files[SAVED]!).agents[0]).toEqual(
    expect.objectContaining({ id: 'a1', type: 'implementer', status: 'running' }),
  )

  await $.turn.complete({ reason: 'answer', answer: 'done', agentId: 'a1', turnId: '1' })
  expect(JSON.parse(files[SAVED]!).agents[0].status).toBe('completed')
})

test('writing the manifest moves the stage', async ($, on) => {
  const files: Record<string, string> = { [MANIFEST]: 'Stage: Requirements' }
  world(on, files)
  await $.session.start(start)
  files[MANIFEST] = 'Stage: Proof list'
  await $.tool.call({ tool: 'Edit', file_path: MANIFEST, old_string: 'a', new_string: 'b' })
  expect(JSON.parse(files[SAVED]!).stage).toBe(4)
})

test('the pane draws the chart, and says so when there is no project', async ($, on) => {
  world(on, {})
  await $.session.start(start)
  const pane = {
    plugin: 'pipeline', component: 'Pane', requestId: 'pipeline', surface: 'terminal',
    props: {
      title: 'Pipeline', isFocused: false, bodyColumns: 80, placement: 'dock',
      scroll: { offset: 0, bodyRows: 40 }, view: {},
    },
  } as const
  const ui = await $.ui.mount(pane)
  expect((await ui.find({ type: 'Text', text: /No project/ }))?.text).toContain('/pipeline')
  await ui.unmount()
})

test('a narrow pane gets a chart of its own width', async ($, on) => {
  world(on, { [MANIFEST]: 'Stage: Test loop' })
  await $.session.start(start)
  const ui = await $.ui.mount({
    plugin: 'pipeline', component: 'Pane', requestId: 'pipeline', surface: 'terminal',
    props: {
      title: 'Pipeline', isFocused: false, bodyColumns: 44, placement: 'dock',
      scroll: { offset: 0, bodyRows: 40 }, view: {},
    },
  } as const)
  expect((await ui.find({ type: 'Raster' }))?.props.columns).toBe(44)
  await ui.unmount()
})

const footer = {
  plugin: 'pipeline', component: 'StatusLine', surface: 'terminal',
  props: { text: '[M] | ctx 1%', isManaged: false, isWorking: false, maxRows: 3, columns: 120 },
} as any

test('the status row shows the pipeline on the right, with the next step while waiting', async ($, on) => {
  world(on, { [MANIFEST]: 'Stage: Requirements\nNext step: type /model opus, then say go' })
  await $.session.start(start)
  const ui = await $.ui.mount(footer)
  expect((await ui.find({ type: 'Text', text: /app/ }))?.text).toContain('1/11 Requirements')
  expect((await ui.find({ type: 'Text', text: /→/ }))?.text).toBe('→ type /model opus, then say go')
  await ui.unmount()
})

test('the status row names the wave and sub-stage', async ($, on) => {
  world(on, { [MANIFEST]: 'Stage: Plan and build: Platform\nWave: 0' })
  await $.session.start(start)
  const ui = await $.ui.mount(footer)
  expect((await ui.find({ type: 'Text', text: /app/ }))?.text).toContain('6/11 Plan+build · wave 0 · Platform')
  await ui.unmount()
})

test('a terminal outside any project does not show another terminal\'s project', async ($, on) => {
  const files: Record<string, string> = { [MANIFEST]: 'Stage: Plan and build' }
  world(on, files, '/work/app')
  await $.session.start({ ...start, cwd: '/work/other' })
  await $.turn.start({ turnId: '1' } as any)
  expect(files[SAVED]).toBeUndefined()
})

test('the command says why when no surface can draw the pane', async ($, on) => {
  const files: Record<string, string> = { [MANIFEST]: 'Stage: Record: finished\nNext step: none.' }
  world(on, files, undefined, { isPlaced: false, reason: 'the terminal is 80 columns wide; a pane needs 110' })
  await $.session.start(start)

  const out = await $.command.run({ command: 'pipeline', args: '/work/app', origin: { kind: 'user' } } as any)

  expect(out.text).toContain('the terminal is 80 columns wide; a pane needs 110')
  expect(out.text).toContain('finished')
})
