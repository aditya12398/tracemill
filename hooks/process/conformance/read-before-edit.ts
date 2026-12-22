import type { ProcessEvent } from '../event'
import type { Rule } from './rule'

const SEES = new Set(['Read', 'Write'])
const CHANGES = new Set(['Edit', 'NotebookEdit'])

export class ReadBeforeEdit implements Rule {
  readonly id = 'read-before-edit'
  readonly name = 'Read a file before editing it'
  readonly builtIn = true

  check(task: ProcessEvent[], session: ProcessEvent[]): string | null {
    const seen = new Set(session.filter((e) => SEES.has(e.raw_tool)).flatMap((e) => e.file_paths))
    let applies = false
    const unseen: string[] = []
    for (const e of task) {
      if (CHANGES.has(e.raw_tool)) {
        applies = true
        // the tool itself said so, whatever the log shows
        unseen.push(...e.file_paths.filter((p) => !seen.has(p) || e.error_kind === 'file_not_read'))
      }
      if (SEES.has(e.raw_tool) || CHANGES.has(e.raw_tool)) for (const p of e.file_paths) seen.add(p)
    }
    if (!applies) return null
    return unseen.length === 0 ? '' : `changed ${unseen[0].split('/').pop()} without reading it${unseen.length > 1 ? `, and ${unseen.length - 1} more` : ''}`
  }
}
