import type { BigNumber } from '../ui/templates/template-types'
import { COST_WORDS as W } from '../words/cost-words'
import { CostFormat as F } from './cost-format'
import type { FlowTask } from './cost-flows'
import type { CostPick } from './cost-pick'

export interface CostSummaryText {
  question: string
  answer: string
  numbers: BigNumber[]
  /** the line under the chart; `named` when it names one task */
  note: { text: string; named: boolean }
}

/** The question, answer, four numbers and note for a pick. All of them follow the pick; shares are then of the picked total. */
export class CostSummary {
  /** a third or more of all output tokens: the "used by k tasks" line */
  private static readonly TOP_SHARE = 1 / 3
  /** one task over this share of not finished gets named in the note */
  private static readonly NAMED = 0.5

  static of(pick: CostPick): CostSummaryText {
    const { set } = pick
    const activity = pick.picks[0] === null ? null : set.columns[0].find((n) => n.id === pick.picks[0])?.label ?? null
    const question = W.question(set.view, pick.picks, activity)
    const scope = W.scope(pick.picks, activity)
    const { answer, numbers } = set.view === 'tokens'
      ? (pick.any ? CostSummary.tokensPicked(pick, scope, activity) : CostSummary.tokensAll(pick))
      : (pick.any ? CostSummary.timePicked(pick, scope, activity) : CostSummary.timeAll(pick))
    return { question, answer, numbers, note: CostSummary.note(pick) }
  }

  private static tokensAll(pick: CostPick): Pick<CostSummaryText, 'answer' | 'numbers'> {
    const { set } = pick
    const total = set.total
    const notShare = total > 0 ? set.records.filter((r) => r.path[2] === 'not').reduce((a, r) => a + r.v, 0) / total : 0
    const sorted = set.tasks.map((t) => t.total).sort((a, b) => b - a)
    let k = 0
    let used = 0
    while (k < sorted.length && used < total * CostSummary.TOP_SHARE) used += sorted[k++]!
    const finished = set.tasks.filter((t) => t.finished).length
    return {
      answer: W.tokensHeadline(notShare, F.pct(notShare, 1)),
      numbers: [
        { value: F.tokens(total), label: W.numbers.tokensAll, hint: W.numbers.tokensAllHint },
        { value: F.pct(used, total), label: W.numbers.usedBy(k, set.tasks.length), hint: W.numbers.usedByHint },
        finished > 0
          ? { value: F.tokens(total / finished), label: W.numbers.perFinished, hint: W.numbers.perFinishedHint }
          : { value: '', missing: true, label: W.numbers.perFinishedNone, hint: W.numbers.perFinishedHint },
        CostSummary.median(CostSummary.typical(set.tasks), F.tokens, W.numbers.median, W.numbers.medianHint),
      ],
    }
  }

  private static tokensPicked(pick: CostPick, scope: string, activity: string | null): Pick<CostSummaryText, 'answer' | 'numbers'> {
    const { set } = pick
    const tasks = pick.tasks()
    const top = tasks[0]
    const answer = pick.total <= 0 || !top
      ? W.pickedNothing('tokens')
      : top.value / pick.total > CostSummary.NAMED
        ? W.oneTaskUsed(F.pct(top.value, pick.total), scope)
        : W.largestOf(F.pct(top.value, pick.total), tasks.length)
    return {
      answer,
      numbers: [
        { value: F.tokens(pick.total), label: W.numbers.pickedTokens(scope), hint: W.numbers.pickedTokensHint },
        { value: F.pct(pick.total, set.total), label: W.numbers.ofAllTokens, hint: W.numbers.ofAllTokensHint },
        { value: W.numbers.countOf(tasks.length, set.tasks.length), label: W.tasksLabel('tokens', pick.picks, activity), hint: W.numbers.countHint },
        CostSummary.median(CostSummary.typical(tasks.map((t) => t.task)), F.tokens, W.numbers.pickedMedian, W.numbers.pickedMedianHint),
      ],
    }
  }

  private static timeAll(pick: CostPick): Pick<CostSummaryText, 'answer' | 'numbers'> {
    const { set } = pick
    const total = set.total
    const extras = set.time ?? { youMs: 0, activeDays: 0, pausesN: 0, pausesMs: 0, idleMs: 600_000 }
    const idleMin = Math.round(extras.idleMs / 60_000)
    const failing = set.records.filter((r) => r.path[1] === 'loop').reduce((a, r) => a + r.v, 0)
    const agent = total - extras.youMs
    return {
      answer: W.timeHeadline(total > 0 ? failing / total : 0, F.pct(failing, total)),
      numbers: [
        { value: F.duration(total), label: W.numbers.activeAll(extras.activeDays), hint: W.numbers.activeAllHint(idleMin) },
        { value: F.duration(agent), label: W.numbers.agent(F.pct(agent, total)), hint: W.numbers.agentHint },
        { value: F.duration(extras.youMs), label: W.numbers.you(F.pct(extras.youMs, total)), hint: W.numbers.youHint },
        extras.pausesN > 0
          ? { value: F.duration(extras.pausesMs), label: W.numbers.pauses(extras.pausesN, idleMin), hint: W.numbers.pausesHint(idleMin) }
          : { value: W.none, label: W.numbers.noPauses(idleMin), hint: W.numbers.pausesHint(idleMin) },
      ],
    }
  }

  private static timePicked(pick: CostPick, scope: string, activity: string | null): Pick<CostSummaryText, 'answer' | 'numbers'> {
    const { set } = pick
    const tasks = pick.tasks()
    const picked = new Set(tasks.map((t) => t.task.key))
    const others = set.tasks.filter((t) => !picked.has(t.key))
    const mine = CostSummary.typical(tasks.map((t) => t.task))
    const theirs = CostSummary.typical(others)
    const answer = pick.total <= 0
      ? W.pickedNothing('time')
      : theirs !== null && mine !== null
        ? W.typicalRatio(mine / theirs, (s) => F.pct(s, 1))
        : W.shareOfActive(F.pct(pick.total, set.total), scope)
    return {
      answer,
      numbers: [
        { value: F.duration(pick.total), label: W.numbers.pickedTime(scope), hint: W.numbers.pickedTimeHint },
        { value: F.pct(pick.total, set.total), label: W.numbers.ofAllActive, hint: W.numbers.ofAllActiveHint },
        { value: W.numbers.countOf(tasks.length, set.tasks.length), label: W.tasksLabel('time', pick.picks, activity), hint: W.numbers.countHint },
        CostSummary.median(mine, F.duration, W.numbers.typical(theirs === null ? null : F.duration(theirs)), W.numbers.typicalHint),
      ],
    }
  }

  /** the median over the tasks that logged anything; a task with nothing logged is not a 0 */
  private static typical(tasks: FlowTask[]): number | null {
    const logged = tasks.map((t) => t.total).filter((v) => v > 0)
    return logged.length ? F.median(logged) : null
  }

  private static median(value: number | null, format: (v: number) => string, label: string, hint: string): BigNumber {
    return value === null ? { value: '', missing: true, label, hint } : { value: format(value), label, hint }
  }

  private static note(pick: CostPick): { text: string; named: boolean } {
    const unfinished = pick.tasks(2, 'not')
    const sum = unfinished.reduce((a, t) => a + t.value, 0)
    const top = unfinished[0]
    if (top && sum > 0 && top.value / sum > CostSummary.NAMED) {
      return { text: W.oneTaskNote(top.task.name, F.pct(top.value, sum), pick.set.view) + W.notWasted, named: true }
    }
    return { text: W.notWasted, named: false }
  }
}
