import type { ProcessEvent } from '../../hooks/process/event'

const TOOLS = ['Read', 'Edit', 'Write', 'Bash', 'Grep', 'Glob', 'Agent', 'WebSearch']
const HEADS = ['pytest', 'git', 'ls', 'npm', 'cat', 'sed']
const STAGES = ['Specs', 'Plan+build', 'Test loop']
const FILE_TOOLS = new Set(['Edit', 'Write', 'Read'])
const HOT_COUNT = 20
const BASE_FAIL_RATE = 0.05
const HOT_FAIL_RATE = 0.15

export interface SyntheticOptions {
  /** LCG seed (default 7) */
  seed?: number
  /** Events per session (default 20000) */
  sessionSize?: number
  /** Events per task (default 40) */
  taskSize?: number
  /** Distinct file paths touched by Edit/Write/Read; default 1 ('/a/b.ts' only, as today) */
  files?: number
  /** Case folder name (default 'c') */
  caseName?: string
  /** Starting epoch timestamp in ms (default 1_700_000_000_000) */
  startTs?: number
}

/** Deterministic synthetic ProcessEvent generator for scale testing. */
export class SyntheticEvents {
  static make(n: number, options: SyntheticOptions = {}): ProcessEvent[] {
    const out: ProcessEvent[] = new Array(n)
    let i = 0
    for (const event of SyntheticEvents.stream(n, options)) {
      out[i++] = event
    }
    return out
  }

  static *stream(n: number, options: SyntheticOptions = {}): Generator<ProcessEvent> {
    let seed = options.seed ?? 7
    const sessionSize = options.sessionSize ?? 20_000
    const taskSize = options.taskSize ?? 40
    const files = options.files ?? 1
    const caseName = options.caseName ?? 'c'
    const startTs = options.startTs ?? 1_700_000_000_000
    const skewed = files > 1
    const hotShare = skewed ? (3 / TOOLS.length) * Math.cbrt(Math.min(HOT_COUNT, files) / files) : 0
    const nonHotFailRate = skewed
      ? hotShare >= 1
        ? HOT_FAIL_RATE
        : Math.max(0, (BASE_FAIL_RATE - HOT_FAIL_RATE * hotShare) / (1 - hotShare))
      : BASE_FAIL_RATE

    const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296)

    for (let i = 0; i < n; i++) {
      const tool = TOOLS[Math.floor(rnd() * TOOLS.length)]!
      const commandHead = tool === 'Bash' ? HEADS[Math.floor(rnd() * HEADS.length)]! : ''
      let filePaths: string[]
      let hot = false
      if (!skewed) {
        filePaths = tool === 'Edit' ? ['/a/b.ts'] : []
      } else if (FILE_TOOLS.has(tool)) {
        const u = rnd()
        const k = Math.floor(files * u * u * u)
        filePaths = [`/p/f${k}.ts`]
        hot = k < HOT_COUNT
      } else {
        filePaths = []
      }
      const failRate = hot ? HOT_FAIL_RATE : nonHotFailRate
      yield {
        v: 1,
        id: `s:${i}`,
        ts: startTs + i * 1500,
        run_id: 'r',
        session_id: `s${Math.floor(i / sessionSize)}`,
        task_id: `T-${Math.floor(i / taskSize)}`,
        case: caseName,
        stage: STAGES[Math.floor(i / 5000) % STAGES.length]!,
        event_type: 'tool_call',
        raw_tool: tool,
        command_head: commandHead,
        command_sub: '',
        file_paths: filePaths,
        actor: { kind: 'main' },
        intent: '',
        outcome: { status: rnd() < failRate ? 'fail' : 'ok' },
        tokens: { input: 10, output: 20, cache_read: 0, cache_write: 0 },
        duration_ms: 1000,
        commit_sha: '',
        source: 'live',
        approximate: false,
      } as ProcessEvent
    }
  }
}
