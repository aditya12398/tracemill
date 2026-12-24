import { ENOUGH_TASKS, RuleEffect } from '../../../../hooks/process/analysis/rule-effect'
import { TaskTags } from '../../../../hooks/process/analysis/task-tags'
import type { ProcessEvent } from '../../../../hooks/process/event'
import { FailureEcho } from '../../../../hooks/process/failure-echo'
import { Format } from '../../../viewer/client/format'
import type { FixOption } from '../../../fixes/fix-option'
import type { FailureModeSummary, ReportData } from '../../report-data'
import { CliCommand } from '../cli-command'
import type { HarnessData, HarnessFix, HarnessGap } from '../harness/harness-data'
import { RuleSteps } from '../rule-steps'
import { HARNESS_FIXES_WORDS } from '../words/harness-fixes-words'
import { MISTAKE_WORDS as W } from '../words/mistake-words'
import { CauseGapJoin, type Entry } from './cause-gap-join'
import { PrimaryFix } from './primary-fix'

export type StageName = 'seen' | 'why' | 'fix' | 'tested' | 'kept'
export interface Stage { name: StageName; state: 'done' | 'not-yet' | 'not-measured'; when?: string; note: string }
export interface Mistake {
  id: string
  title: string
  /** null: not measured */
  lostMs: number | null
  /** a gap's: tokens spent until it worked again. null for a cause: tokens are logged per reply, so what its steps lost is not measured */
  tokens: number | null
  /** null: not measured */
  tasksHit: number | null
  /** null: a gap alone does not record its sessions */
  sessions: number | null
  stages: Stage[]
  fixCommand: string | null
  /** 'command' makes a real change; 'record' only saves the choice */
  fixKind: 'command' | 'record' | null
  source: 'recorded' | 'sample'
  /** harness gaps that are part of this mistake, to be named with it */
  gaps?: HarnessGap[]
  /** the harness fix this story's tested and kept stages come from, where there is one */
  harnessFix?: HarnessFix
}

/** One story per repeated mistake, from seen to kept, told only from what the report holds. */
export class MistakeStory {
  /** most lost time first, then most tasks hit; a sample harness tells sample mistakes only, never mixed with real ones */
  static build(data: ReportData, harness: HarnessData | null): Mistake[] {
    if (harness?.source === 'sample') return CauseGapJoin.of([], harness.gaps, []).map((e) => MistakeStory.sample(e.gap!, harness))
    const byId = new Map(data.events.map((e) => [e.id, e]))
    return CauseGapJoin.of(data.failureModes, harness?.gaps ?? [], data.events)
      .map((entry) => MistakeStory.recorded(entry, data, harness, byId))
  }

  private static recorded({ cause, gap, covered }: Entry, data: ReportData, harness: HarnessData | null, byId: Map<string, ProcessEvent>): Mistake {
    const steps = (cause?.stepIds ?? []).map(FailureEcho.callId)
    const found = [...new Set(steps)].map((id) => byId.get(id))
    const events = found.filter((e) => e !== undefined)
    // the report may keep only the newest part of a long log: a count from it is whole only when every step is there
    const complete = found.length > 0 && events.length === found.length
    const tasksHit = cause === null
      ? gap!.tasksHit
      : cause.tasksHit ?? (complete ? Math.max(new Set(events.map(TaskTags.key)).size, gap?.tasksHit ?? 0) : null)
    // a recorded fix is this mistake's only when it was built from these steps: the harness part alone is too broad a match
    const fix = MistakeStory.best((harness?.fixes ?? []).filter((f) => f.evidence.some((id) => steps.includes(FailureEcho.callId(id)))))
    const option = PrimaryFix.of(cause?.fixOptions ?? [])
    return {
      id: cause?.id ?? gap!.id,
      title: cause?.name ?? gap!.failure,
      lostMs: cause?.lostMs || null,
      tokens: cause === null ? gap!.tokensSpent || null : null,
      tasksHit,
      sessions: cause?.sessions ?? null,
      stages: [
        cause === null ? MistakeStory.seenGap(gap!) : MistakeStory.seenCause(cause, events, tasksHit, complete),
        MistakeStory.why(cause?.why.join(' ') || gap?.advice),
        MistakeStory.offer(cause === null, option, gap?.advice),
        MistakeStory.tested(cause, data),
        MistakeStory.kept(fix, harness),
      ],
      ...(option === undefined ? { fixCommand: null, fixKind: null } : MistakeStory.command(option)),
      source: 'recorded',
      ...(cause === null ? {} : { gaps: [...(gap === null ? [] : [gap]), ...covered] }),
      ...(fix === undefined ? {} : { harnessFix: fix }),
    }
  }

  private static sample(gap: HarnessGap, harness: HarnessData): Mistake {
    // sample fixes name the harness part they fill, not a gap
    const fix = MistakeStory.best(harness.fixes.filter((f) => f.gap === gap.part))
    const understood = fix?.story.find((s) => s.stage === 'understood')?.note
    return {
      id: gap.id,
      title: gap.failure,
      lostMs: null,
      tokens: gap.tokensSpent || null,
      tasksHit: gap.tasksHit,
      sessions: null,
      stages: [
        MistakeStory.seenGap(gap),
        MistakeStory.why(understood ?? gap.advice),
        fix === undefined
          ? MistakeStory.offer(true, undefined, gap.advice)
          : MistakeStory.stage('fix', 'done', W.built(fix.title), MistakeStory.round(fix, harness)),
        MistakeStory.unseen(fix, harness),
        MistakeStory.kept(fix, harness),
      ],
      fixCommand: null,
      fixKind: null,
      source: 'sample',
      ...(fix === undefined ? {} : { harnessFix: fix }),
    }
  }

  private static stage(name: StageName, state: Stage['state'], note: string, when?: string): Stage {
    return { name, state, note, ...(when === undefined ? {} : { when }) }
  }

  private static seenCause(cause: FailureModeSummary, events: ProcessEvent[], tasksHit: number | null, complete: boolean): Stage {
    if (events.length === 0) {
      return MistakeStory.stage('seen', 'done', tasksHit === null ? W.flaggedUndated(cause.count) : W.flaggedTasks(tasksHit))
    }
    const times = events.map((e) => e.ts).sort((a, b) => a - b)
    const first = Format.dayTime(times[0]!)
    const last = Format.dayTime(times.at(-1)!)
    // no `when` on a partial window: it would read as the first occurrence
    if (!complete || tasksHit === null) return MistakeStory.stage('seen', 'done', W.flaggedShown(tasksHit, first, last))
    return MistakeStory.stage('seen', 'done', W.flagged(tasksHit, first, last), first)
  }

  private static seenGap(gap: HarnessGap): Stage {
    return MistakeStory.stage('seen', 'done', W.seenTimes(gap.occurrences, gap.tasksHit))
  }

  private static why(text: string | undefined): Stage {
    return text ? MistakeStory.stage('why', 'done', text) : MistakeStory.stage('why', 'not-yet', W.whyUnknown)
  }

  /** `alone`: a gap with no cause, whose advice is then the only fix there is */
  private static offer(alone: boolean, option: FixOption | undefined, advice: string | undefined): Stage {
    if (option !== undefined) {
      return option.planned
        ? MistakeStory.stage('fix', 'not-yet', W.planned(option.title))
        : MistakeStory.stage('fix', 'done', W.offered(option.title))
    }
    return alone && advice ? MistakeStory.stage('fix', 'done', W.couldHelp(advice)) : MistakeStory.stage('fix', 'not-yet', W.noFix)
  }

  /** a hook comes with its install command; for the rest the command records the choice */
  private static command(option: FixOption): Pick<Mistake, 'fixCommand' | 'fixKind'> {
    if (option.planned) return { fixCommand: null, fixKind: null }
    return option.kind === 'hook' && option.copy_text
      ? { fixCommand: CliCommand.inText(option.copy_text), fixKind: 'command' }
      : { fixCommand: CliCommand.of(`fix accept ${option.id}`), fixKind: 'record' }
  }

  /** the newest applied rule aimed at this mistake that can be judged; else the newest one aimed at it */
  private static tested(cause: FailureModeSummary | null, data: ReportData): Stage {
    const rules = cause === null ? [] : (data.applied ?? [])
      .filter((r) => (r.kinds as string[]).includes(cause.id))
      .sort((a, b) => b.ts - a.ts)
    if (cause === null || rules.length === 0) return MistakeStory.stage('tested', 'not-yet', W.notTested)
    const effects = rules.map((r) => RuleSteps.of(r, cause, data.events))
    const { rule, before, after, verdict } = effects.find((e) => e.verdict !== 'few') ?? effects[0]!
    const when = Format.dayTime(rule.ts)
    if (verdict === 'few') return MistakeStory.stage('tested', 'not-measured', W.ofRule(rule.text, W.fewTasks(before.tasks, after.tasks, ENOUGH_TASKS)), when)
    if (verdict === 'unmeasured') return MistakeStory.stage('tested', 'not-measured', W.ofRule(rule.text, W.uncountable), when)
    const note = W.ofRule(rule.text, W.rates(W.verdict[verdict], RuleEffect.rate(before), before.tasks, RuleEffect.rate(after), after.tasks), W.notCause)
    return MistakeStory.stage('tested', 'done', note, when)
  }

  private static unseen(fix: HarnessFix | undefined, harness: HarnessData): Stage {
    if (fix === undefined) return MistakeStory.stage('tested', 'not-yet', W.notTested)
    const range = fix.observed.unseen
    const when = MistakeStory.round(fix, harness)
    if (range === null) return MistakeStory.stage('tested', 'not-measured', W.unseenMissing, when)
    const pct = (share: number): number => Math.round(share * 100)
    return MistakeStory.stage('tested', 'done', W.unseen(pct(range.mean), pct(range.lo), pct(range.hi), range.tasks, range.runs), when)
  }

  private static isKept(fix: HarnessFix): boolean {
    return fix.status === 'proven' || fix.status === 'enforced'
  }

  /** a kept fix speaks for the mistake before one that was dropped */
  private static best(fixes: HarnessFix[]): HarnessFix | undefined {
    return fixes.find(MistakeStory.isKept) ?? fixes[0]
  }

  private static kept(fix: HarnessFix | undefined, harness: HarnessData | null): Stage {
    if (fix === undefined) return MistakeStory.stage('kept', 'not-yet', W.notKept)
    if (MistakeStory.isKept(fix)) return MistakeStory.stage('kept', 'done', W.kept(fix.title), MistakeStory.round(fix, harness))
    // the reason is the note of the round that took it out
    if (fix.status === 'removed') return MistakeStory.stage('kept', 'not-yet', HARNESS_FIXES_WORDS.removed(fix.title, fix.removedRound, fix.story.find((s) => s.stage === 'removed')?.note ?? ''))
    const say = fix.status === 'rejected' ? W.rejected : W.onTrial
    return MistakeStory.stage('kept', 'not-yet', say(fix.title))
  }

  /** the date of the round that added the fix; undefined when not recorded */
  private static round(fix: HarnessFix, harness: HarnessData | null): string | undefined {
    const round = harness?.rounds.find((r) => r.round === fix.addedRound)
    return round === undefined ? undefined : Format.dayTime(round.at)
  }
}
