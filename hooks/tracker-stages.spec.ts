import { describe, expect, test } from 'bun:test'

import { HookRecorder, type RecorderHost } from './process-recorder'
import { TrackerFile } from './process/stages/tracker-file'

const HOME = '/home/u'
const PLAN = '/work/app/PLAN.md'
const TRANSCRIPT = '/t/s1.jsonl'
const config = JSON.stringify({ stages: { detect: 'done', tracker: { file: 'PLAN.md', prefix: 'Phase:', names: ['Design', 'Code'] } } })

function world(files: Record<string, string>, links: Record<string, string> = {}) {
  let now = 1000
  const host: RecorderHost = {
    now: async () => now++,
    home: async () => HOME,
    transcriptPath: async () => TRANSCRIPT,
    fs: {
      read: async (path, options?: { offset?: number }) => {
        if (!(path in files)) throw new Error('missing')
        return files[path]!.slice(options?.offset ?? 0)
      },
      write: async (path, data) => { files[path] = data },
      // as the engine does, `realPath` says where a path lands
      stat: async (path) => ({ size: files[path]?.length ?? 0, realPath: links[path] ?? path }),
      list: async () => [],
    },
    every: () => {},
    toast: () => {},
  }
  const logged = () =>
    Object.entries(files).filter(([p]) => p.includes('/events/')).flatMap(([, text]) => text.trim().split('\n').map((l) => JSON.parse(l)))
  return { host, files, logged }
}

describe('tracker file', () => {
  test('the last line starting with the prefix is the stage', () => {
    expect(TrackerFile.stageIn('# plan\nPhase: Design\nx\n  Phase:  Code \nnot Phase: No\n', 'Phase:')).toBe('Code')
    expect(TrackerFile.stageIn('nothing here', 'Phase:')).toBe('')
  })

  test('its stages are recorded from the first read, and a manifest move is ignored', async () => {
    const w = world({ [`${HOME}/.claude/pipeline/process-config.json`]: config, [PLAN]: 'Phase: Design\n' })
    const recorder = new HookRecorder()
    await recorder.start(w.host, () => '/work/app')
    recorder.onStage('Requirements', 1001, false)
    recorder.onStage('Backend', 1002, true)
    await recorder.sync()
    w.files[PLAN] = 'Phase: Code\n'
    await recorder.sync()
    const moves = w.logged().filter((e) => e.event_type === 'stage_move')
    expect(moves.map((e) => e.stage)).toEqual(['Design', 'Code'])
  })

  test('a link that leads out of the project is not read', async () => {
    const w = world({ [`${HOME}/.claude/pipeline/process-config.json`]: config, [PLAN]: 'Phase: hunter2\n' }, { [PLAN]: `${HOME}/notes.txt` })
    const recorder = new HookRecorder()
    await recorder.start(w.host, () => '/work/app')
    await recorder.sync()
    expect(w.logged().filter((e) => e.event_type === 'stage_move')).toEqual([])
  })

  test('a project reached through a link still works', async () => {
    const w = world({ [`${HOME}/.claude/pipeline/process-config.json`]: config, [PLAN]: 'Phase: Design\n' }, { '/work/app': '/srv/app', [PLAN]: '/srv/app/PLAN.md' })
    const recorder = new HookRecorder()
    await recorder.start(w.host, () => '/work/app')
    await recorder.sync()
    expect(w.logged().filter((e) => e.event_type === 'stage_move').map((e) => e.stage)).toEqual(['Design'])
  })

  test('a project without the file keeps following the manifest', async () => {
    const w = world({ [`${HOME}/.claude/pipeline/process-config.json`]: config })
    const recorder = new HookRecorder()
    await recorder.start(w.host, () => '/work/app')
    recorder.onStage('Requirements', 1001, false)
    recorder.onStage('Backend', 1002, true)
    await recorder.sync()
    expect(w.logged().map((e) => e.stage)).toEqual(['Backend'])
  })
})
