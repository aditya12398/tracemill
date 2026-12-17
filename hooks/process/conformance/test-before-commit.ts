import type { ActivityMapper } from '../activity-map'
import type { ProcessEvent } from '../event'
import type { Rule } from './rule'

const EDITS = new Set(['Edit code', 'Edit test'])
const PROSE = /\.(md|mdx|txt|rst)$/i

export class TestBeforeCommit implements Rule {
  readonly id = 'test-before-commit'
  readonly name = 'Test before commit'
  readonly builtIn = true

  check(task: ProcessEvent[], _session: ProcessEvent[], mapper: ActivityMapper): string | null {
    let edited = false
    let tested = false
    let untested = false
    let everTested = false
    let applies = false
    for (const e of task) {
      const { group } = mapper.map(e)
      if (EDITS.has(group) && e.file_paths.some((p) => !PROSE.test(p))) {
        edited = true
        tested = false
      } else if (group === 'Run tests') {
        tested = true
        everTested = true
      } else if (group === 'Commit' && edited) {
        applies = true
        if (!tested) untested = true
      }
    }
    if (!applies) return null
    if (!untested) return ''
    return everTested ? 'committed without a test run after the last edit' : 'committed with no test run'
  }
}
