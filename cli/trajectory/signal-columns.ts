import type { StepRow } from './step-row'
import type { StepSignals } from './step-signals'

/** the 14 signal columns of the step table and their default (empty) values */
export class SignalColumns {
  static readonly NAMES = [
    'perm_by', 'perm_answer', 'perm_delay_ms', 'hook_name', 'hook_decision', 'mcp_server', 'cache_hit',
    'response_delay_ms', 'interrupted', 'test_framework', 'tests_passed', 'tests_failed', 'tests_skipped', 'thinking_chars',
  ] as const

  static defaults(): StepSignals {
    return {
      perm_by: '', perm_answer: '', perm_delay_ms: 0, hook_name: '', hook_decision: '', mcp_server: '', cache_hit: 0,
      response_delay_ms: 0, interrupted: 0, test_framework: '', tests_passed: 0, tests_failed: 0, tests_skipped: 0,
      thinking_chars: 0, content: [],
    }
  }

  /** the column values of a row, defaults when it has no signals */
  static valuesOf(row: StepRow): Record<string, string | number> {
    const s = row.signals ?? SignalColumns.defaults()
    return Object.fromEntries(SignalColumns.NAMES.map((n) => [n, s[n]]))
  }

  /** moves the signal columns of a raw database row into `signals`, only when one is not its default */
  static attach(raw: Record<string, unknown>): Record<string, unknown> {
    const rest = { ...raw }
    const base = SignalColumns.defaults() as unknown as Record<string, unknown>
    const signals: Record<string, unknown> = { content: [] }
    let changed = false
    for (const name of SignalColumns.NAMES) {
      signals[name] = rest[name]
      if (rest[name] !== base[name]) changed = true
      delete rest[name]
    }
    return changed ? { ...rest, signals } : rest
  }
}
