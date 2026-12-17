import type { ProcessEvent } from '../event'
import type { Flag } from './flags'
import { TaskTags } from './task-tags'

/** A guardrail the user applied, and when. */
export interface AppliedRule { id: string; text: string; target: string; kinds: Flag['kind'][]; ts: number }

export interface Side { findings: number; tasks: number }
export interface Effect { rule: AppliedRule; before: Side; after: Side; verdict: 'fewer' | 'more' | 'same' | 'few' | 'unmeasured' }

/** fewer tasks than this on one side and a rate would say more than the numbers can */
export const ENOUGH_TASKS = 10

/** How often the finding a rule is meant to stop turned up, before the rule and after it. */
export class RuleEffect {
  static of(rule: AppliedRule, flags: Flag[], events: ProcessEvent[]): Effect {
    const started = new Map<string, number>()
    const when = new Map<string, number>()
    for (const e of events) {
      when.set(e.id, e.ts)
      const key = TaskTags.key(e)
      started.set(key, Math.min(started.get(key) ?? Infinity, e.ts))
    }
    const before: Side = { findings: 0, tasks: 0 }
    const after: Side = { findings: 0, tasks: 0 }
    const side = (ts: number): Side => (ts < rule.ts ? before : after)
    for (const ts of started.values()) side(ts).tasks += 1
    for (const f of flags) {
      const ts = when.get(f.evidence[0])
      if (ts !== undefined && rule.kinds.includes(f.kind)) side(ts).findings += 1
    }
    // advice read straight from the events has no finding to count afterwards
    return { rule, before, after, verdict: rule.kinds.length === 0 ? 'unmeasured' : RuleEffect.verdict(before, after) }
  }

  /** findings per 100 tasks */
  static rate(s: Side): number {
    return s.tasks === 0 ? 0 : Math.round((100 * s.findings) / s.tasks)
  }

  /** the saved list; null when the file is there but is not JSON, so that it is not written over */
  static parse(text: string | null): AppliedRule[] | null {
    if (text === null) return []
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      return null
    }
    return Array.isArray(raw) ? raw.filter(RuleEffect.valid) : []
  }

  private static valid(r: unknown): r is AppliedRule {
    const o = r as Partial<AppliedRule> | null
    return typeof o === 'object' && o !== null && typeof o.id === 'string' && typeof o.text === 'string' && typeof o.target === 'string'
      && typeof o.ts === 'number' && Array.isArray(o.kinds) && o.kinds.every((k) => typeof k === 'string')
  }

  private static verdict(before: Side, after: Side): Effect['verdict'] {
    if (before.tasks < ENOUGH_TASKS || after.tasks < ENOUGH_TASKS) return 'few'
    const a = before.findings / before.tasks
    const b = after.findings / after.tasks
    return b < a ? 'fewer' : b > a ? 'more' : 'same'
  }
}
