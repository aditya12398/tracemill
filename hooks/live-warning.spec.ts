import { describe, expect, test } from 'bun:test'

import { HookRecorder, type RecorderHost } from './process-recorder'
import { DEFAULT_CONFIG } from './process/config'
import type { ProcessEvent } from './process/event'
import { TranscriptFixture } from './process/fixtures/transcript-fixture'
import { LiveWarning } from './process/live-warning'

let n = 0
const run = (status: 'ok' | 'fail', over: Partial<ProcessEvent> = {}): ProcessEvent => {
  n += 1
  return { id: `e${n}`, ts: n, session_id: 's', task_id: 'T1', event_type: 'tool_call', raw_tool: 'Bash', command_head: 'bun', command_sub: 'test', file_paths: [], outcome: { status }, ...over } as ProcessEvent
}
const warner = (since = 0) => new LiveWarning(DEFAULT_CONFIG, since)

describe('a warning while the work goes on', () => {
  test('comes when a step fails twice running, once for the task', () => {
    const w = warner()
    expect(w.feed([run('fail')])).toEqual([])
    expect(w.feed([run('fail')])).toEqual(['Process: bun test has failed twice in this task.'])
    expect(w.feed([run('fail'), run('fail')])).toEqual([])
  })

  test('comes again in a new task', () => {
    const w = warner()
    w.feed([run('fail'), run('fail')])
    expect(w.feed([run('fail', { task_id: 'T2' }), run('fail', { task_id: 'T2' })]).length).toBe(1)
  })

  test('comes for a step going round with failures between successes', () => {
    expect(warner().feed([run('fail'), run('ok'), run('fail')])).toEqual(['Process: bun test ran 3 times in this task and failed 2.'])
  })

  test('says nothing about what happened before this run of the recorder began', () => {
    expect(warner(1_000_000).feed([run('fail'), run('fail')])).toEqual([])
  })
})

describe('in the recorder', () => {
  const world = (config: object) => {
    const at = (s: number) => new Date(Date.UTC(2026, 11, 15, 10, 0, s)).toISOString()
    const transcript = new TranscriptFixture().prompt(at(0), 'run the tests')
    for (const i of [1, 2]) transcript.assistant({ msgId: `m${i}`, ts: at(i), tools: [{ id: `t${i}`, name: 'Bash', input: { command: 'bun test' } }] }).toolResult({ id: `t${i}`, ts: at(i), content: 'boom', isError: true })
    const files: Record<string, string> = { '/t/s1.jsonl': `${transcript}`, '/home/u/.claude/pipeline/process-config.json': JSON.stringify(config) }
    const toasts: string[] = []
    const host: RecorderHost = {
      now: async () => 1000,
      home: async () => '/home/u',
      transcriptPath: async () => '/t/s1.jsonl',
      fs: {
        read: async (path, options?: { offset?: number }) => {
          if (!(path in files)) throw new Error('missing')
          return files[path]!.slice(options?.offset ?? 0)
        },
        write: async (path, data) => { files[path] = data },
        stat: async (path) => ({ size: files[path]?.length ?? 0 }),
        list: async () => [],
      },
      every: () => {},
      toast: (text) => toasts.push(text),
    }
    return { host, toasts }
  }
  const sync = async (config: object) => {
    const w = world(config)
    const recorder = new HookRecorder()
    await recorder.start(w.host, () => '/work/app')
    await recorder.sync()
    return w.toasts
  }

  test('is shown to the user as a notice', async () => {
    expect(await sync({})).toEqual(['Process: bun test has failed twice in this task.'])
  })

  test('can be turned off in the config', async () => {
    expect(await sync({ warnings: false })).toEqual([])
  })
})
