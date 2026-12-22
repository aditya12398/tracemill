import { createHash } from 'node:crypto'

import type { GapPart, HarnessGap } from '../harness/harness-data'
import type { MistakePattern } from './mistake-miner'

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit'])
const CHECK_HEADS = new Set(['pytest', 'vitest', 'jest', 'bun', 'npm', 'npx', 'pnpm', 'yarn', 'tsc', 'mocha', 'make', 'cargo', 'go', 'gradle', 'mvn'])

/** One gap per mistake, in the same order as the mistakes. */
export class GapFinder {
  static find(mistakes: MistakePattern[]): HarnessGap[] {
    return mistakes.map((m): HarnessGap => ({
      id: `gap-${createHash('sha1').update(m.signature).digest('hex').slice(0, 10)}`,
      failure: m.label,
      part: GapFinder.part(m),
      basis: 'observed',
      occurrences: m.occurrences,
      tasksHit: m.tasksHit,
      tasksLost: null,
      tokensSpent: m.tokensSpent,
      runs: m.tasks,
    }))
  }

  private static part(m: MistakePattern): GapPart {
    const [, tool = '', head = ''] = m.signature.split('|')
    if (m.kind === 'blocked') return 'guard'
    if (m.kind === 'denied') return 'context'
    if (EDIT_TOOLS.has(tool)) return 'tool'
    if (m.kind === 'tool_error') return 'unknown'
    if (tool !== 'Bash') return 'unknown'
    return CHECK_HEADS.has(head) ? 'check' : 'context'
  }
}
