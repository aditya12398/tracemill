import { Conformance, type RuleResult } from '../../../hooks/process/conformance/conformance'
import type { ProcessEvent } from '../../../hooks/process/event'
import { FailureEcho } from '../../../hooks/process/failure-echo'
import { Format } from '../../viewer/client/format'
import type { FailureModeSummary, ReportData } from '../report-data'
import { CliCommand } from './cli-command'
import { FactsView } from './facts-view'
import { ReportRouter } from './report-router'
import { OVERVIEW_V1_WORDS as V1 } from './words/overview-v1-words'
import { OverviewWords } from './words/overview-words'

export interface MustFixRow {
  id: string
  title: string
  /** the rule it breaks, in words: for the text taken away */
  detail: string
  meta: string
  href: string
  /** the text to paste; null when there is no fix to install today */
  copy: string | null
}

export interface LostTime {
  /** null: not measured */
  ms: number | null
  /** the report kept only the newest steps and some flagged ones are not among them */
  partial: boolean
}

const RULE_ROW_MIN = 3
/** the rule row's place: after the two costliest patterns, so it is among the three shown */
const RULE_ROW_AT = 2
const MUST_FIX = 3
/** spending a lot is not a repeated mistake: Troubleshoot lists it on its own too */
const SPEND_ID = 'cost'

/** What a mistake pattern cost among the steps the page holds. */
interface Shown {
  mode: FailureModeSummary
  ms: number
  steps: number
  /** some of its flagged steps are not among them */
  partial: boolean
}

/** The figures and rows the Overview page shows. Pure computation, no DOM or network access. */
export class OverviewModel {
  private static readonly broken = new WeakMap<ProcessEvent[], RuleResult | null>()

  /** tasks you asked for, how many finished, and the built-in rule broken most */
  static drift(data: ReportData, events: ProcessEvent[] = data.events): { asked: number; finished: number; brokenRule: { name: string; times: number } | null } {
    const facts = FactsView.of({ data, events })
    const top = OverviewModel.brokenRule(events, data)
    return { asked: facts.get('tasks.all')!.value ?? 0, finished: facts.get('tasks.finished')!.value ?? 0, brokenRule: top === null ? null : { name: top.name, times: top.broken.length } }
  }

  /** the time of every step a mistake pattern flagged, each step once */
  static lostToMistakes(data: ReportData, events: ProcessEvent[] = data.events): LostTime {
    const modes = data.failureModes.filter((m) => m.id !== SPEND_ID)
    const flagged = new Set(modes.flatMap((m) => (m.stepIds ?? []).map(FailureEcho.callId)))
    const timed = events.some((e) => (e.duration_ms ?? 0) > 0)
    // no database read, no timed step, or patterns that do not say which steps: nothing to add up
    if (!timed || data.health?.dbUnreadable || (modes.length > 0 && flagged.size === 0)) return { ms: null, partial: false }
    const found = events.filter((e) => flagged.has(e.id))
    const ms = found.reduce((sum, e) => sum + (e.duration_ms ?? 0), 0)
    const partial = data.truncated !== null && found.length < flagged.size
    // flagged steps and no time for any of them among those kept: not measured, never 0. None in the picked view of a whole log: a true 0
    const none = found.length === 0 && data.truncated === null
    return { ms: ms === 0 && flagged.size > 0 && !none ? null : ms, partial }
  }

  /** the three things to fix first: the costliest patterns and the most broken rule */
  static mustFix(data: ReportData, events: ProcessEvent[] = data.events): MustFixRow[] {
    return OverviewModel.mistakes(data, events, MUST_FIX)
  }

  /** every mistake worth naming, the costliest first, up to `limit` */
  static mistakes(data: ReportData, events: ProcessEvent[], limit: number): MustFixRow[] {
    const byId = new Map(events.map((e) => [e.id, e]))
    const shown = data.failureModes.filter((m) => m.id !== SPEND_ID)
      .map((m) => OverviewModel.shown(m, byId, data.truncated !== null))
      .filter((s) => s !== null)
      .sort((a, b) => b.ms - a.ms || b.steps - a.steps)
    const newest = data.truncated === null ? null : data.truncated.shown
    const rows: MustFixRow[] = shown.slice(0, limit).map(({ mode, ms, steps, partial }) => ({
      id: mode.id,
      title: OverviewWords.modeName(mode.id, mode.name),
      detail: mode.summary,
      meta: `${V1.mustFix.lost(ms > 0 ? Format.duration(ms) : null, partial ? newest : null)} · ${V1.mustFix.steps(steps)}`,
      href: ReportRouter.link('problems', 'mistakes', mode.id),
      copy: OverviewModel.fixText(mode),
    }))
    const rule = OverviewModel.brokenRule(events, data)
    if (rule !== null) {
      // the line to paste, without the words that say where to paste it
      const line = OverviewWords.RULE_FIX[rule.id]!.replace(/^add to CLAUDE\.md: /, '')
      rows.splice(RULE_ROW_AT, 0, {
        id: `rule:${rule.id}`,
        title: V1.mustFix.rule(rule.name),
        detail: rule.broken[0]!.why,
        meta: V1.mustFix.ruleTasks(rule.broken.length, rule.applies),
        href: ReportRouter.link('problems', 'evidence', rule.id, { tag: 'rules' }),
        copy: `${line.charAt(0).toUpperCase()}${line.slice(1)}.`,
      })
    }
    return rows.slice(0, limit)
  }

  /**
   * The whole project's figures when every flagged step is here; else the same kept steps the headline adds up.
   * null: none of its steps is in the picked view. Only a cut log can hold a mistake whose steps are not here.
   */
  private static shown(mode: FailureModeSummary, byId: ReadonlyMap<string, ProcessEvent>, cut: boolean): Shown | null {
    const flagged = [...new Set((mode.stepIds ?? []).map(FailureEcho.callId))]
    const found = flagged.map((id) => byId.get(id)).filter((e) => e !== undefined)
    if (found.length === flagged.length) return { mode, ms: mode.lostMs, steps: mode.count, partial: false }
    if (found.length === 0 && !cut) return null
    return { mode, ms: found.reduce((sum, e) => sum + (e.duration_ms ?? 0), 0), steps: found.length || mode.count, partial: true }
  }

  /** the first installable fix that has something to paste: a hook's command, else the line or command */
  static fixText(mode: FailureModeSummary): string | null {
    const option = (mode.fixOptions ?? []).filter((f) => !f.planned && (f.copy_text || f.config_text))
      .sort((a, b) => OverviewModel.kindOrder(a.kind) - OverviewModel.kindOrder(b.kind) || a.rank - b.rank)[0]
    if (option === undefined) return null
    return option.kind === 'claude_md' ? option.copy_text : CliCommand.inText(option.copy_text || option.config_text)
  }

  /** Causes' order: a hook or tool, then a CLAUDE.md line, then a guard (a guard that ships only warns, so it is never offered first) */
  private static kindOrder(kind: string): number {
    return kind === 'hook' || kind === 'tool' ? 0 : kind === 'claude_md' ? 1 : 2
  }

  /** the built-in rule broken in the most tasks, when that is RULE_ROW_MIN or more */
  private static brokenRule(events: ProcessEvent[], data: ReportData): RuleResult | null {
    if (events.length === 0) return null
    // the page asks more than once, and checking every task is the costly part
    const known = OverviewModel.broken.get(events)
    if (known !== undefined) return known
    const top = Conformance.of(events, data.config)
      .filter((r) => r.builtIn && r.broken.length >= RULE_ROW_MIN && OverviewWords.RULE_FIX[r.id] !== undefined)
      .sort((a, b) => b.broken.length - a.broken.length)[0] ?? null
    OverviewModel.broken.set(events, top)
    return top
  }
}
