import { ActivityMapper } from '../activity-map'
import type { ProcessConfig } from '../config'
import type { ProcessEvent } from '../event'
import { TaskTags } from '../analysis/task-tags'
import { CustomRule } from './custom-rule'
import { ReadBeforeEdit } from './read-before-edit'
import type { Rule } from './rule'
import { StopAfterTwoFailures } from './stop-after-two-failures'
import { TestBeforeCommit } from './test-before-commit'

export interface Breach { key: string; ts: number; prompt: string; why: string }
export interface RuleResult { id: string; name: string; builtIn: boolean; held: number; applies: number; broken: Breach[] }

export class Conformance {
  static rules(config: ProcessConfig): Rule[] {
    const all: Rule[] = [new TestBeforeCommit(), new ReadBeforeEdit(), new StopAfterTwoFailures(), ...(config.rules?.custom ?? []).map((r) => new CustomRule(r))]
    return all.filter((r) => !config.rules?.off.includes(r.id))
  }

  /** every rule, checked against every task */
  static of(events: ProcessEvent[], config: ProcessConfig): RuleResult[] {
    const mapper = ActivityMapper.shared(config.mapping)
    const results = Conformance.rules(config).map((rule) => ({ rule, result: { id: rule.id, name: rule.name, builtIn: rule.builtIn, held: 0, applies: 0, broken: [] as Breach[] } }))
    const tasks = new Map<string, { events: ProcessEvent[]; before: ProcessEvent[] }>()
    const sessions = new Map<string, ProcessEvent[]>()
    for (const e of [...events].sort((a, b) => a.ts - b.ts)) {
      const session = sessions.get(e.session_id) ?? []
      sessions.set(e.session_id, session)
      const key = TaskTags.key(e)
      const task = tasks.get(key) ?? { events: [], before: [...session] }
      tasks.set(key, task)
      task.events.push(e)
      session.push(e)
    }
    for (const [key, task] of tasks) {
      for (const { rule, result } of results) {
        const why = rule.check(task.events, task.before, mapper)
        if (why === null) continue
        result.applies += 1
        if (why === '') result.held += 1
        else result.broken.push({ key, ts: task.events[0].ts, prompt: task.events.find((e) => e.event_type === 'user_prompt')?.intent ?? '', why })
      }
    }
    return results.map((r) => r.result)
  }
}
