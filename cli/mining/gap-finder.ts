import { createHash } from 'node:crypto'

import { ErrorKinds, type ErrorKind } from '../../hooks/process/error-kind'
import type { GapPart, HarnessGap } from '../harness/harness-data'
import type { MistakePattern } from './mistake-miner'
import { GapAdvice } from './gap-advice'

const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit'])
const CHECK_HEADS = new Set(['pytest', 'vitest', 'jest', 'bun', 'npm', 'npx', 'pnpm', 'yarn', 'tsc', 'mocha', 'make', 'cargo', 'go', 'gradle', 'mvn'])
const KIND_PARTS: Partial<Record<ErrorKind, GapPart>> = {
  file_not_read: 'tool', text_not_found: 'tool', text_not_unique: 'tool', file_changed: 'tool', too_large: 'tool', bad_input: 'tool', timeout: 'tool',
  not_found: 'context', module_not_found: 'context', command_not_found: 'context', permission: 'context', network: 'context', conflict: 'context',
  tests_failed: 'check', type_error: 'check', syntax: 'check',
  blocked: 'guard',
}

/** One gap per mistake, in the same order as the mistakes. */
export class GapFinder {
  static find(mistakes: MistakePattern[]): HarnessGap[] {
    return mistakes.map((m): HarnessGap => {
      const part = GapFinder.part(m)
      return {
      id: `gap-${createHash('sha1').update(m.signature).digest('hex').slice(0, 10)}`,
      failure: m.label,
      part,
      advice: GapAdvice.for(m, part),
      basis: 'observed',
      occurrences: m.occurrences,
      tasksHit: m.tasksHit,
      tasksLost: null,
      // a step always costs tokens, so 0 means the log did not say
      tokensSpent: m.tokensSpent === 0 ? null : m.tokensSpent,
      runs: m.tasks,
      signature: m.signature,
      }
    })
  }

  private static part(m: MistakePattern): GapPart {
    const [, tool = '', head = '', , , errorKind = ''] = m.signature.split('|')
    const byKind = ErrorKinds.known(errorKind) ? KIND_PARTS[errorKind] : undefined
    if (byKind !== undefined) return byKind
    if (m.kind === 'blocked') return 'guard'
    if (m.kind === 'denied') return 'context'
    if (EDIT_TOOLS.has(tool)) return 'tool'
    if (m.kind === 'tool_error') return 'unknown'
    if (tool !== 'Bash') return 'unknown'
    return CHECK_HEADS.has(head) ? 'check' : 'context'
  }
}
