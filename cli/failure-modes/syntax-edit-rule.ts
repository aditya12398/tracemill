import { basename } from 'node:path'

import { EventLine } from '../../hooks/process/event'
import type { StepRow } from '../trajectory/step-row'
import type { FailureMode } from './failure-mode'
import type { FailureModeContext } from './failure-mode-context'
import type { FailureModeRule } from './failure-mode-rule'
import type { ModeHit } from './mode-hit'

const EDITS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const CHECKS = new Set(['tsc', 'eslint', 'ruff', 'node', 'bun', 'bunx', 'npx', 'deno', 'python', 'python3', 'go', 'cargo', 'javac', 'gcc', 'g++', 'make'])
const TESTS = /test|jest|vitest/i
const WINDOW = 3

const order = (a: StepRow, b: StepRow): number => a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** an edit, then a failed check within 3 steps, then another edit of the same file within 3 steps: a slip the check caught late */
export class SyntaxEditRule implements FailureModeRule {
  constructor(readonly mode: FailureMode) {}

  find(rows: StepRow[], _ctx: FailureModeContext): ModeHit[] {
    const bySession = new Map<string, StepRow[]>()
    for (const r of [...rows].sort(order)) {
      const list = bySession.get(r.session_id)
      if (list) list.push(r)
      else bySession.set(r.session_id, [r])
    }
    return [...bySession.values()].flatMap((steps) => this.session(steps))
  }

  private session(steps: StepRow[]): ModeHit[] {
    const hits: ModeHit[] = []
    steps.forEach((edit, i) => {
      if (!SyntaxEditRule.isEdit(edit)) return
      for (let j = i + 1; j <= Math.min(i + WINDOW, steps.length - 1); j++) {
        const check = steps[j]
        if (!SyntaxEditRule.isCheck(check)) continue
        for (let k = j + 1; k <= Math.min(j + WINDOW, steps.length - 1); k++) {
          const again = steps[k]
          const shared = edit.files.find((f) => again.files.includes(f))
          if (!EDITS.has(again.tool) || shared === undefined) continue
          hits.push({
            step_id: edit.id,
            mode_id: this.mode.id,
            reason: EventLine.cut(`edit of ${basename(shared)} was followed by a failed ${check.cmd_head} and another edit of the same file`, 200),
            evidence_step_ids: [edit.id, check.id, again.id],
          })
          return
        }
      }
    })
    return hits
  }

  private static isEdit(r: StepRow): boolean {
    return EDITS.has(r.tool) && r.outcome !== 'fail' && r.files.length > 0
  }

  private static isCheck(r: StepRow): boolean {
    return r.tool === 'Bash' && r.outcome === 'fail' && CHECKS.has(r.cmd_head) && !TESTS.test(`${r.cmd_head} ${r.cmd_sub}`)
  }
}
