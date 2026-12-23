import { TaskTags } from '../../../../hooks/process/analysis/task-tags'
import type { ProcessEvent } from '../../../../hooks/process/event'
import { FailureEcho } from '../../../../hooks/process/failure-echo'
import { RepeatedSteps } from '../../../score/repeated-steps'
import type { AxisId } from '../../../score/axis-id'
import type { AxisScore } from '../../../score/score-result'
import type { FailureModeSummary, ReportData } from '../../report-data'
import { SCORE_PAGE_WORDS as W } from '../words/score-words'

export interface BehindPiece {
  text: string
  hint?: string
}

export interface Behind {
  title: string
  detail: BehindPiece[]
  /** how much of it is in a mistake that repeats */
  repeat?: { n: number; of: number; unit: 'steps' | 'tasks' }
}

/** What the logs hold behind one part's drop, for the events of the scope on screen. */
export class ScoreBehind {
  private static readonly FOCUS_MODES = ['loop', 'rework']
  /** kinds named one by one before the rest are summed */
  private static readonly NAMED = 2

  private readonly modeOfStep = new Map<string, FailureModeSummary>()
  private readonly calls: ProcessEvent[]

  constructor(private readonly data: ReportData, private readonly events: ProcessEvent[]) {
    for (const mode of data.failureModes) {
      for (const id of mode.stepIds ?? []) this.modeOfStep.set(FailureEcho.callId(id), mode)
    }
    this.calls = events.filter((e) => e.event_type === 'tool_call').sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1))
  }

  /** seen in 3 or more sessions, with a fix you can try now */
  static repeats(mode: FailureModeSummary): boolean {
    return mode.sessions >= 3 && mode.fixOptions.some((f) => !f.planned)
  }

  of(axis: AxisId, source: AxisScore): Behind | null {
    if (axis === 'focus') return this.focus()
    if (axis === 'reliability') return this.reliability()
    if (axis === 'success') return this.success(source)
    if (axis === 'autonomy') return this.autonomy()
    if (axis === 'quality') return this.quality()
    return null
  }

  private focus(): Behind | null {
    const flagged = this.events.filter((e) => ScoreBehind.FOCUS_MODES.includes(this.modeOfStep.get(e.id)?.id ?? ''))
    if (flagged.length === 0) return null
    const modes = ScoreBehind.group(flagged, (e) => this.modeOfStep.get(e.id)!.id)
    return {
      title: W.focusTitle(flagged.length, ScoreBehind.sessions(flagged), ScoreBehind.sessions(this.events)),
      detail: modes.map(([, list]) => ({ text: W.modeCount(this.modeOfStep.get(list[0]!.id)!, list.length) })),
      repeat: { n: flagged.filter((e) => ScoreBehind.repeats(this.modeOfStep.get(e.id)!)).length, of: flagged.length, unit: 'steps' },
    }
  }

  private reliability(): Behind | null {
    const tracker = new RepeatedSteps()
    const byTask = ScoreBehind.group(this.calls, TaskTags.key)
    const bad: Array<{ event: ProcessEvent; failed: boolean }> = []
    for (const [task, list] of byTask) {
      for (const e of [...list].sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1))) {
        const failed = e.outcome.status === 'fail'
        const signature = RepeatedSteps.signature(e.raw_tool, e.command_head, e.command_sub, [...new Set(e.file_paths)].sort().join('\u001f'))
        const repeated = tracker.next(task, signature, failed)
        if (failed || repeated) bad.push({ event: e, failed })
      }
    }
    if (bad.length === 0) return null
    const kind = (b: { event: ProcessEvent; failed: boolean }): string =>
      this.modeOfStep.get(b.event.id)?.id ?? `${b.failed ? 'failed' : 'repeated'} ${b.event.command_head || b.event.raw_tool}`
    const groups = ScoreBehind.group(bad, kind)
    const detail: BehindPiece[] = groups.slice(0, ScoreBehind.NAMED).map(([, list]) => {
      const first = list[0]!
      const mode = this.modeOfStep.get(first.event.id)
      if (mode) return { text: W.modeCount(mode, list.length) }
      return { text: W.unflagged(first.event.command_head || first.event.raw_tool, first.failed, list.length), hint: W.unflaggedHint }
    })
    const rest = groups.slice(ScoreBehind.NAMED).reduce((n, [, list]) => n + list.length, 0)
    if (rest > 0) detail.push({ text: W.other(rest) })
    const repeating = bad.filter((b) => {
      const mode = this.modeOfStep.get(b.event.id)
      return mode !== undefined && ScoreBehind.repeats(mode)
    }).length
    return {
      title: W.reliabilityTitle(bad.length, ScoreBehind.sessions(bad.map((b) => b.event))),
      detail,
      repeat: { n: repeating, of: bad.length, unit: 'steps' },
    }
  }

  private success(source: AxisScore): Behind | null {
    const unsuccessful = this.data.scoreExtras?.unsuccessful
    if (unsuccessful === undefined) {
      // an older report file: the scorer's own share still says how many
      const n = source.raw === null ? 0 : Math.round((1 - source.raw) * source.n)
      return n > 0 ? { title: W.successCountOnly(n, source.n), detail: [] } : null
    }
    const byTask = ScoreBehind.group(this.events, TaskTags.key)
    const tasks = new Map(byTask)
    const failed = unsuccessful.flatMap((key) => {
      const list = tasks.get(key)
      return list ? [list] : []
    })
    if (failed.length === 0) return null
    const modes = failed.map((list) => list.flatMap((e) => this.modeOfStep.get(e.id) ?? []))
    const repeating = modes.filter((m) => m.some(ScoreBehind.repeats)).length
    const unflagged = modes.filter((m) => m.length === 0).length
    const other = failed.length - repeating - unflagged
    return {
      title: W.successTitle(failed.length, ScoreBehind.sessions(failed.map((list) => list[0]!))),
      detail: [
        ...(repeating > 0 ? [{ text: W.hadRepeating(repeating) }] : []),
        ...(other > 0 ? [{ text: W.hadOther(other) }] : []),
        ...(unflagged > 0 ? [{ text: W.hadNone(unflagged), hint: W.unflaggedHint }] : []),
      ],
      repeat: { n: repeating, of: failed.length, unit: 'tasks' },
    }
  }

  private autonomy(): Behind | null {
    const corrections = this.events.filter((e) => e.event_type === 'user_prompt' && e.prompt_tag === 'correction')
    const permissions = this.events.filter((e) => (e.permission?.answer ?? '') !== '')
    const questions = this.events.filter((e) => e.event_type === 'decision')
    const stepIns = [...corrections, ...permissions, ...questions]
    if (stepIns.length === 0) return null
    return {
      title: W.autonomyTitle(stepIns.length, ScoreBehind.sessions(stepIns)),
      detail: [{ text: W.stepIns(corrections.length, permissions.length, questions.length) }],
    }
  }

  private quality(): Behind | null {
    const corrected = this.events.filter((e) => e.event_type === 'user_prompt' && e.prompt_tag === 'correction')
    const reverts = this.calls.filter((e) => e.raw_tool === 'Bash' && e.command_head === 'git' && (e.command_sub === 'revert' || e.command_sub === 'restore'))
    if (corrected.length + reverts.length === 0) return null
    return {
      title: W.qualityTitle(new Set(corrected.map(TaskTags.key)).size, new Set(reverts.map(TaskTags.key)).size),
      detail: [],
    }
  }

  private static sessions(events: ProcessEvent[]): number {
    return new Set(events.map((e) => e.session_id)).size
  }

  /** by key, the biggest group first */
  private static group<T>(items: T[], key: (item: T) => string): Array<[string, T[]]> {
    const out = new Map<string, T[]>()
    for (const item of items) {
      const k = key(item)
      const list = out.get(k)
      if (list) list.push(item)
      else out.set(k, [item])
    }
    return [...out].sort((a, b) => b[1].length - a[1].length)
  }
}
