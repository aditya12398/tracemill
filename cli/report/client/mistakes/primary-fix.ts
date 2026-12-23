import type { FixOption } from '../../../fixes/fix-option'

/** the order the Causes page used: a tool or hook acts on its own, a CLAUDE.md line asks, a guard comes last */
const ORDER: Record<FixOption['kind'], number> = { tool: 0, hook: 0, claude_md: 1, guard: 2 }

/** Which of a mistake's fix options leads: one that works today before a planned one, then by kind, then by the catalogue's rank. */
export class PrimaryFix {
  static of(options: readonly FixOption[]): FixOption | undefined {
    return PrimaryFix.ranked(options)[0]
  }

  /** every option, the leading one first */
  static ranked(options: readonly FixOption[]): FixOption[] {
    return [...options].sort((a, b) => Number(a.planned) - Number(b.planned) || ORDER[a.kind] - ORDER[b.kind] || a.rank - b.rank)
  }
}
