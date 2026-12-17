import { ActivityMapper } from '../activity-map'
import type { ProcessConfig } from '../config'
import type { ProcessEvent } from '../event'
import { Harness } from '../harness'
import { TaskEndings } from './task-endings'
import { TaskProfiler } from './task-profiler'
import { TaskTags } from './task-tags'

interface Row { case: string; activity: string; timestamp: string; actor: string; stage: string; outcome: string; task_ending: string; harness: string; model: string; problem_class: string; finished: string; text: string }

const COLUMNS: (keyof Row)[] = ['case', 'activity', 'timestamp', 'actor', 'stage', 'outcome', 'task_ending', 'harness', 'model', 'problem_class', 'finished']
/** the XES name of each column that is an attribute of an event */
const XES_KEYS: [keyof Row, string][] = [['activity', 'concept:name'], ['actor', 'org:resource'], ['stage', 'stage'], ['outcome', 'outcome'], ['harness', 'harness'], ['model', 'model'], ['text', 'text']]

/** The log as process-mining tools read it. A case is a task; what was typed and run is left out unless asked for. */
export class EventExport {
  static csv(events: ProcessEvent[], config: ProcessConfig, withText = false): string {
    const columns = withText ? [...COLUMNS, 'text' as const] : COLUMNS
    const rows = EventExport.rows(events, config, withText).map((r) => columns.map((c) => EventExport.cell(r[c])).join(','))
    return `${[columns.join(','), ...rows].join('\n')}\n`
  }

  /** `declarations` are the lines that name the standard XES extensions; the page leaves them out, as it holds no web address */
  static xes(events: ProcessEvent[], config: ProcessConfig, withText = false, declarations: string[] = []): string {
    const traces = new Map<string, Row[]>()
    for (const r of EventExport.rows(events, config, withText)) {
      const have = traces.get(r.case)
      if (have) have.push(r)
      else traces.set(r.case, [r])
    }
    const attribute = (kind: 'string' | 'date', key: string, value: string): string => `<${kind} key="${key}" value="${EventExport.xml(value)}"/>`
    const body = [...traces].map(([name, rows]) => [
      '<trace>',
      attribute('string', 'concept:name', name),
      attribute('string', 'task_ending', rows[0].task_ending),
      ...(['harness', 'problem_class', 'finished'] as const).filter((k) => rows[0][k] !== '').map((k) => attribute('string', k, rows[0][k])),
      ...rows.map((r) => [
        '<event>',
        attribute('date', 'time:timestamp', r.timestamp),
        ...XES_KEYS.filter(([column]) => r[column] !== '').map(([column, key]) => attribute('string', key, r[column])),
        '</event>',
      ].join('')),
      '</trace>',
    ].join('\n'))
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<log xes.version="1.0">',
      ...declarations,
      ...body,
      '</log>',
      '',
    ].join('\n')
  }

  private static rows(events: ProcessEvent[], config: ProcessConfig, withText: boolean): Row[] {
    const mapper = ActivityMapper.shared(config.mapping)
    const endings = TaskEndings.of(events, mapper)
    const profiles = new Map(TaskProfiler.of(events, config).map((p) => [p.key, p]))
    return [...events].sort((a, b) => a.ts - b.ts).map((e) => {
      const { group, step } = mapper.map(e)
      const key = TaskTags.key(e)
      const task = profiles.get(key)
      return {
        case: key,
        activity: `${group}/${step}`,
        timestamp: new Date(e.ts).toISOString(),
        actor: e.actor.agent_type ?? e.actor.kind,
        stage: e.stage,
        outcome: e.outcome.status,
        task_ending: endings.get(key) ?? 'none',
        harness: Harness.of(e),
        model: e.actor.model === '<synthetic>' ? '' : e.actor.model ?? '',
        problem_class: task?.problem_class ?? '',
        finished: task ? String(task.finished) : '',
        text: withText ? e.intent : '',
      }
    })
  }

  /** a leading =, +, - or @ makes a spreadsheet treat the cell as a formula */
  static cell(value: string): string {
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
  }

  private static xml(value: string): string {
    // eslint-disable-next-line no-control-regex
    return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\n\r\t]/g, ' ')
  }
}
