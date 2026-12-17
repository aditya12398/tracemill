import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { Chart, HEIGHT } from './chart'
import { FlowLog, NAMES, type AgentStatus } from './flow'
import { HookRecorder, type RecorderHost } from './process-recorder'
import { ConfigLoader } from './process/config'
import { REPLY_SCHEMA, StageSetup } from './stage-setup'
import { WelcomeNote } from './welcome-note'

const PANE = 'pipeline'
const TICK_MS = 120
const view = atom({ plugin: 'pipeline', key: 'view' } as const, { line: '', ask: '', mood: '' }, { shape: 'view-2' })
// per session, so one terminal never picks up another's project
const chosen = atom({ plugin: 'pipeline', key: 'folder' } as const, '', { shape: 'folder-1' })

type Live = { log: FlowLog | null; folder: string; cwd: string; saved: string; tick: number; columns: number }

// this session's copy; the record that survives it is the JSON file
const live: Live = { log: null, folder: '', cwd: '', saved: '', tick: 0, columns: 62 }
const recorder = new HookRecorder()

function hostOf($: EngineInterface): RecorderHost {
  return {
    now: () => $.clock.now(),
    home: async () => (await $.env.get('HOME')) ?? '',
    transcriptPath: async () => (await $.session.info()).transcriptPath,
    fs: {
      read: (path, options) => $.fs.read(path, options),
      write: (path, data) => $.fs.write(path, data),
      stat: (path, options) => $.fs.stat(path, options),
      list: (path) => $.fs.list(path),
    },
    every: (ms, work) => {
      $.clock.every(ms, work)
    },
    toast: (text) => $.ui.toast(text),
  }
}

/** A command reply for the screen only; Claude never reads it, so it costs no tokens. */
function shown(text: string): { text: string; isTextDisplayOnly: true } {
  return { text, isTextDisplayOnly: true }
}

/** A recorder fault must never change what a hook answers. */
async function quietly(work: () => unknown): Promise<void> {
  try {
    await work()
  } catch {
    /* the recorder warns for itself */
  }
}

async function readText($: EngineInterface, path: string): Promise<string | null> {
  try {
    return String(await $.fs.read(path))
  } catch {
    return null
  }
}

async function recordPath($: EngineInterface, name: string): Promise<string> {
  return `${await $.env.get('HOME')}/.claude/pipeline/${name}.json`
}

async function save($: EngineInterface): Promise<void> {
  if (!live.log) return
  const text = JSON.stringify(live.log.data)
  if (text === live.saved) return
  live.saved = text
  await $.fs.write(await recordPath($, live.log.data.project), text)
}

async function show($: EngineInterface): Promise<void> {
  const log = live.log
  if (!log) return
  const mood = log.mood(await $.clock.now())
  const count = log.running().length
  const agents = count ? ` · ${count} agent${count > 1 ? 's' : ''}` : ''
  const { project, stage } = log.data
  const isYours = mood === 'waiting' || mood === 'asleep'
  const ask = isYours && log.data.next ? `→ ${log.data.next}` : ''
  const label = log.data.label ? ` · ${log.data.label}` : ''
  const line = `${project}  ${Chart.dots(stage)}  ${stage + 1}/11 ${NAMES[stage]}${label}${agents}`
  const current = await read($, view)
  if (current.line !== line || current.ask !== ask || current.mood !== mood) await update($, view, () => ({ line, ask, mood }))
}

/** Re-read the manifest, keep the record on disk, refresh the strip. */
async function refresh($: EngineInterface): Promise<void> {
  if (!live.log) return
  const text = await readText($, `${live.folder}/PROJECT_MANIFEST.md`)
  const stage = text === null ? null : FlowLog.stageOf(text)
  if (stage !== null) {
    const now = await $.clock.now()
    const moved = live.log.setStage(stage, now)
    recorder.onStage(NAMES[live.log.data.stage] ?? '', now, moved)
  }
  if (text !== null) {
    live.log.data.next = FlowLog.nextOf(text)
    live.log.data.label = FlowLog.labelOf(text)
  }
  await save($)
  await show($)
}

/** The folder this session's work is filed under: recording and both viewer builds must use the same one. */
const projectFolder = (): string => live.folder || live.cwd
const nameOf = (folder: string): string => folder.replace(/\/+$/, '').split('/').pop() ?? ''

async function open($: EngineInterface, path: string): Promise<boolean> {
  const folder = path.replace(/\/+$/, '')
  const text = await readText($, `${folder}/PROJECT_MANIFEST.md`)
  if (text === null) return false
  if (folder !== live.folder) {
    const name = folder.split('/').pop() ?? 'project'
    const record = await readText($, await recordPath($, name))
    live.folder = folder
    live.log = FlowLog.restore(record, name, await $.clock.now())
    live.saved = ''
    const stage = FlowLog.stageOf(text)
    // the first look at a project is not a move: no walk
    if (stage !== null && record === null) live.log.data.stage = live.log.data.from = stage
    await update($, chosen, () => folder)
  }
  await refresh($)
  return true
}

/** Builds the viewer file for a case. Returns its path, or '' when bun is missing or the build fails. Never throws. */
async function buildViewer($: EngineInterface, name: string): Promise<{ path: string; count: string; missing: boolean; error: string }> {
  // bun obeys a bunfig.toml where it starts, which can run any script: never start it in the project
  const built = await $.process.run(['bun', `${$.plugin.root}/cli/main.ts`, 'view', name], { cwd: $.plugin.root })
  if (built.exitCode !== 0) {
    const missing = built.exitCode === 127 || /not found|ENOENT/i.test(built.stderr)
    return { path: '', count: '0', missing, error: built.stderr.trim() || built.stdout.trim() }
  }
  return { path: /^wrote (.+)$/m.exec(built.stdout)?.[1] ?? '', count: /^(\d+) events$/m.exec(built.stdout)?.[1] ?? '0', missing: false, error: '' }
}

async function openFile($: EngineInterface, path: string): Promise<void> {
  const platform = (await $.session.machine()).system
  await quietly(() => $.process.run([platform === 'Darwin' ? 'open' : 'xdg-open', path]))
}

async function welcome($: EngineInterface): Promise<void> {
  const host = {
    read: (path: string) => $.fs.read(path),
    write: (path: string, data: string) => $.fs.write(path, data),
    toast: (text: string) => $.ui.toast(text),
  }
  await new WelcomeNote(host, await recordPath($, 'welcomed')).showOnce()
}

/** Asks once how to name the stages of the user's work (see StageSetup). Runs in the background: the question waits for them. */
async function setUpStages($: EngineInterface, cwd: string): Promise<void> {
  const host = {
    read: (path: string) => $.fs.read(path),
    write: (path: string, data: string) => $.fs.write(path, data),
    list: async (dir: string) => (await $.fs.list(dir)).map((e) => e.name),
    ask: (question: string, options: string[]) => $.ui.ask(question, { options, header: 'Stages' }),
    complete: async (prompt: string) => {
      const reply = await $.model.complete({ model: 'haiku', prompt, schema: REPLY_SCHEMA, maxTokens: 2000, timeoutMs: 60000 })
      if (!reply.isAnswered) throw new Error(reply.reason)
      return reply.text
    },
    toast: (text: string) => $.ui.toast(text),
  }
  await new StageSetup(host, (await $.env.get('HOME')) ?? '', cwd).run()
}

/** Keeps the viewer file current without being asked (viewer.autoBuild). The build runs in the background at session start. */
async function autoBuild($: EngineInterface, opening: boolean): Promise<void> {
  const home = (await $.env.get('HOME')) ?? ''
  let config = ConfigLoader.merge(null)
  try { config = ConfigLoader.merge(JSON.parse(String(await $.fs.read(`${home}/.claude/pipeline/process-config.json`)))) } catch { /* defaults */ }
  if (!config.viewer.autoBuild) return
  const name = nameOf(projectFolder())
  if (!name) return
  const built = await buildViewer($, name)
  if (built.path && opening && config.viewer.openOnStart) await openFile($, built.path)
}

export const register: Register = on => {
  Object.assign(live, { log: null, folder: '', cwd: '', saved: '', tick: 0, columns: 62 })

  on('session.start', async ($, e, next) => {
    live.cwd = e.cwd
    await quietly(() => recorder.start(hostOf($), projectFolder))
    // the mod cannot set a file's mode, so the logs and pages are closed to other users here
    void quietly(async () => $.process.run(['chmod', '-R', 'go-rwx', `${(await $.env.get('HOME')) ?? ''}/.claude/pipeline`], { cwd: $.plugin.root }))
    if (e.isInteractive) {
      await quietly(() => welcome($))
      void quietly(() => setUpStages($, e.cwd))
    }
    // this session's own choice (kept across reloads), else the folder it runs in
    const mine = await read($, chosen)
    if (!(mine && (await open($, mine))) && !(await open($, e.cwd))) await update($, view, () => ({ line: '', ask: '', mood: '' }))
    // after the project is chosen, so the build names the same folder as the log
    void quietly(() => autoBuild($, true))
    await $.command.register({ name: 'pipeline', description: 'Show the pipeline flowchart (optionally: a project folder)' })
    await $.command.register({ name: 'process-view', description: 'Build the process viewer for this project (or a given case) and open it' })
    $.clock.every(TICK_MS, async () => {
      if (!live.log) return
      live.tick++
      const canvas = new Chart(live.log).draw(await $.clock.now(), live.tick, live.columns)
      await $.ui.blit({ requestId: PANE, key: 'chart', cells: canvas.encode() })
      if (live.tick % 8 === 0) await refresh($)
    })
    return next(e)
  })

  on('command.run', { command: 'pipeline' }, async ($, e) => {
    const asked = (e.args ?? '').trim()
    const home = (await $.env.get('HOME')) ?? ''
    const path = asked.replace(/^~/, home)
    const full = !asked || path.startsWith('/') ? path : `${await $.session.cwd()}/${path}`
    if (asked && !(await open($, full))) return shown(`No PROJECT_MANIFEST.md in ${asked}.`)
    const opened = await $.ui.open({ id: PANE, title: 'Pipeline' })
    if (!live.log) return shown('Pipeline: no project yet. /pipeline <folder>')
    const mood = Chart.words(live.log.mood(await $.clock.now()))
    // A pane opened on a narrow terminal is not drawn; say so instead of showing nothing.
    const why = opened.isPlaced ? '' : ` (${mood}). The chart is not shown: ${opened.reason}`
    return shown(`Pipeline: ${live.log.data.project}${why}`)
  })

  on('command.run', { command: 'process-view' }, async ($, e) => {
    const asked = (e.args ?? '').trim()
    const name = asked || nameOf(projectFolder() || (await $.session.cwd()))
    const built = await buildViewer($, name)
    if (!built.path) return shown(built.missing ? 'The viewer needs bun. Install it from https://bun.sh, then run /process-view again.' : `Viewer failed: ${built.error}`)
    const path = built.path
    const count = built.count
    await openFile($, path)
    return shown(`Viewer for ${name}: ${path} (${count} events). Opened in your browser.`)
  })

  on('tool.check', async ($, e, next) => {
    const verdict = await next(e)
    await quietly(async () => recorder.onToolCheck(await $.clock.now(), e, verdict))
    return verdict
  })

  on('tool.call', async ($, e, next) => {
    const ran = await next(e)
    await quietly(async () => recorder.onToolCall(await $.clock.now(), e, ran))
    const path = 'file_path' in e && typeof e.file_path === 'string' ? e.file_path : ''
    if (path.endsWith('/PROJECT_MANIFEST.md')) {
      const dir = path.slice(0, -'/PROJECT_MANIFEST.md'.length)
      // the home folder is not a project
      if (dir !== (await $.env.get('HOME'))) await open($, dir)
    }
    if (live.log && (e.tool === 'Write') && /\/docs\/tickets\/[^/]+\.md$/.test(path) && path.startsWith(`${live.folder}/`)) {
      live.log.ticket(path, await $.clock.now())
      await save($)
    }
    return ran
  })

  on('agent.spawn', async ($, e, next) => {
    const started = await next(e)
    await quietly(async () => recorder.onSpawn(await $.clock.now(), e, started.agentId ?? ''))
    if (live.log && started.agentId) {
      live.log.spawn({ id: started.agentId, type: e.subagentType, description: e.description }, await $.clock.now())
      await save($)
      await show($)
    }
    return started
  })

  on('turn.start', async ($, e, next) => {
    if (live.log) {
      if (e.agentId) live.log.agentResume(e.agentId)
      else live.log.turnStart(await $.clock.now())
      await show($)
    }
    return next(e)
  })

  on('agent.report', async ($, e, next) => {
    const out = await next(e)
    await quietly(async () => recorder.onReport(await $.clock.now(), e))
    return out
  })

  on('session.end', async ($, e, next) => {
    const out = await next(e)
    await quietly(() => recorder.sync(true))
    await quietly(() => autoBuild($, false))
    return out
  })

  on('turn.complete', async ($, e, next) => {
    if (live.log) {
      const now = await $.clock.now()
      const status: AgentStatus = e.reason === 'answer' ? 'completed' : e.reason === 'aborted' ? 'stopped' : 'failed'
      if (e.agentId) live.log.agentEnd(e.agentId, status, now)
      else live.log.turnEnd(now)
      await refresh($)
    }
    const out = await next(e)
    if (!e.agentId) await quietly(() => recorder.sync())
    return out
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Raster } = $.ui.resolve(e) as any
    await read($, view) // redraw when the project or stage changes
    if (!live.log) return <Text dimColor>No project yet. Type /pipeline followed by the project folder.</Text>
    if (e.surface !== 'terminal') return <Text>{(await read($, view)).line}</Text>
    // a resize redraws the pane, and the timer then paints at the new width
    live.columns = e.props.bodyColumns
    const canvas = new Chart(live.log).draw(await $.clock.now(), live.tick, live.columns)
    return <Raster key="chart" columns={canvas.width} rows={HEIGHT} cells={canvas.encode()} />
  })

  // the right end of the model and ctx row under the prompt
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const { line, ask, mood } = await read($, view)
    if (!line) return next(e)
    const { Box, Text } = $.ui.resolve(e) as any
    const color = mood === 'stuck' ? 'error' : mood === 'waiting' ? 'warning' : mood === 'delegating' ? 'suggestion' : 'claude'
    return (
      <Box flexDirection="row" justifyContent="space-between" width={e.props.columns}>
        <Box flexShrink={1}>{await next(e)}</Box>
        <Box flexDirection="column" alignItems="flex-end" flexShrink={1} marginLeft={2}>
          <Text color={color} wrap="truncate">{line}</Text>
          {ask ? <Text color={color} wrap="truncate">{ask}</Text> : null}
        </Box>
      </Box>
    )
  })
}
