import type { ProcessEvent } from '../../../../hooks/process/event'

/** one made-up task for the Cost specs: output tokens per stage, and how it went */
export interface CostTaskSpec {
  id: string
  name: string
  stages: Record<string, number>
  finished: boolean
  failing: boolean
}

const STEP_MS = 10_000
const DAY0 = Date.UTC(2026, 11, 1, 9)

/** Sample events for the Cost specs. Each task is its own session, ten seconds between steps. */
export class CostFixture {
  static events(tasks: CostTaskSpec[]): ProcessEvent[] {
    const out: ProcessEvent[] = []
    tasks.forEach((t, i) => {
      let ts = DAY0 + i * 3_600_000
      const next = (over: Partial<ProcessEvent>): void => {
        out.push(CostFixture.ev({ id: `${t.id}-${out.length}`, session_id: `s-${t.id}`, task_id: t.id, ts, ...over }))
        ts += STEP_MS
      }
      next({ event_type: 'user_prompt', raw_tool: '', prompt_tag: 'new_request', intent: t.name, stage: Object.keys(t.stages)[0] ?? 'Build' })
      for (const [stage, output] of Object.entries(t.stages)) {
        next({ event_type: 'model_turn', raw_tool: '', stage, tokens: { input: 0, output, cache_read: 0, cache_write: 0 } })
      }
      if (t.failing) {
        next({ stage: 'Test', raw_tool: 'Bash', command_head: 'pytest', outcome: { status: 'fail' } })
        next({ stage: 'Test', raw_tool: 'Bash', command_head: 'pytest', outcome: { status: 'fail' } })
        next({ stage: 'Test', raw_tool: 'Bash', command_head: 'pytest', outcome: t.finished ? { status: 'ok' } : { status: 'fail' } })
      } else if (!t.finished) {
        next({ stage: 'Build', raw_tool: 'Bash', command_head: 'npm', outcome: { status: 'fail' } })
      }
      if (t.finished) {
        next({ stage: 'Build', raw_tool: 'Edit', outcome: { status: 'ok' } })
        next({ stage: 'Ship', event_type: 'commit', raw_tool: '', commit_sha: `c${i}` })
      }
    })
    return out
  }

  static ev(over: Partial<ProcessEvent> & { id: string; ts: number }): ProcessEvent {
    return {
      v: 1,
      run_id: 'r1',
      session_id: 's1',
      task_id: 't1',
      case: 'demo-shop',
      stage: 'Build',
      event_type: 'tool_call',
      raw_tool: 'Edit',
      command_head: '',
      command_sub: '',
      file_paths: [],
      actor: { kind: 'main', model: 'claude-sonnet-5-5', agent_type: 'main' },
      intent: '',
      outcome: { status: 'ok' },
      tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
      duration_ms: 1000,
      commit_sha: '',
      source: 'live',
      approximate: false,
      ...over,
    }
  }
}
