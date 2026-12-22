import { ActivityMapper } from '../../../hooks/process/activity-map'
import { CostReport } from '../../../hooks/process/analysis/cost'
import type { ProcessEvent } from '../../../hooks/process/event'
import { AXIS_LABELS } from '../../score/axis-id'
import { Dom } from '../../viewer/client/dom'
import type { FailureModeSummary, JudgeStatusSnapshot, ReportData } from '../report-data'
import type { HarnessData } from './harness/harness-data'
import { ReportRouter } from './report-router'
import type { PageContext } from './page-registry'
import { COMPARE_WORDS } from './words/compare-words'
import { OverviewWords } from './words/overview-words'
import { OVERVIEW_ANSWERS_WORDS as W } from './words/overview-answers-words'

export interface AnswerLine {
  question: string
  /** null = not enough data */
  answer: string | null
  /** shown when answer is null */
  missing: string
  label: string
  href: string
  /** small ranked bars beside the answer: the leader is red, the rest tan; share is of the leader */
  bars?: Array<{ name: string; share: number; lead: boolean }>
}

const MS_PER_MINUTE = 60_000
const COVER_SHARE = 0.8
const COVER_MAX = 3
const THINK_KEY = 'Think/think'

/** One line per question under the Overview hero. Each line is computed on its own and is null when its inputs are absent. */
export class OverviewAnswers {
  static lines(ctx: PageContext): AnswerLine[] {
    const data = ctx.data
    return [
      OverviewAnswers.scoreLine(data),
      OverviewAnswers.causesLine(data),
      OverviewAnswers.filesLine(data),
      OverviewAnswers.beforeAfterLine(),
      OverviewAnswers.costLine(ctx.events, data),
      OverviewAnswers.judgeLine(data),
      OverviewAnswers.harnessLine(data),
    ]
  }

  static render(ctx: PageContext): HTMLElement {
    const rows = OverviewAnswers.lines(ctx).map((line, idx) => {
      const row = OverviewAnswers.row(line, idx === 0)
      // rows ease in one after another (CSS; off under reduced motion)
      row.setAttribute('style', `--i: ${idx}`)
      return row
    })
    return Dom.el('section', { class: 'tm-answers' },
      Dom.el('h3', { class: 'tm-answers-title' }, W.title),
      Dom.el('p', { class: 'tm-answers-sub' }, W.sub),
      ...rows)
  }

  private static row(line: AnswerLine, first: boolean): HTMLElement {
    const answer = line.answer === null
      ? Dom.el('span', { class: 'tm-answers-missing' }, line.missing)
      : Dom.el('span', { class: first ? 'tm-answers-a first' : 'tm-answers-a' }, line.answer)
    if (line.answer !== null && line.bars && line.bars.length > 0) {
      answer.appendChild(Dom.el('span', { class: 'tm-answers-bars', role: 'img', 'aria-label': line.bars.map((b) => b.name).join(', ') },
        ...line.bars.map((b) => Dom.el('span', {
          class: b.lead ? 'tm-answers-bar lead' : 'tm-answers-bar',
          style: `width: ${Math.max(6, Math.round(b.share * 100))}%`,
          title: b.name,
        }))))
    }
    return Dom.el('div', { class: 'tm-answers-row' },
      Dom.el('span', { class: 'tm-answers-q' }, line.question),
      answer,
      Dom.el('a', { class: 'tm-answers-link', href: line.href }, `${line.label} ›`))
  }

  private static scoreLine(data: ReportData): AnswerLine {
    const { question, label } = W.lines.score
    const href = ReportRouter.link('score')
    const score = data.score
    if (!score || score.composite === null || score.grade === null) {
      const missing = score
        ? W.scoreMissing(score.counts.neededTotal, score.counts.finishedTotal)
        : W.scoreMissingGeneric
      return { question, answer: null, missing, label, href }
    }
    const composite = Math.round(score.composite)
    const usual = data.usualScore
    let delta = ''
    if (usual !== null) {
      const diff = composite - Math.round(usual)
      if (diff > 0) delta = W.scoreAbove(diff, Math.round(usual))
      else if (diff < 0) delta = W.scoreBelow(diff, Math.round(usual))
    }
    let answer = `${composite}, a ${score.grade}${delta}.`
    const weakest = score.weakest ? score.axes.find((a) => a.axis === score.weakest) : undefined
    if (score.weakest && weakest && weakest.score !== null) {
      answer += ` ${AXIS_LABELS[score.weakest]} is the weakest area at ${Math.round(weakest.score)}.`
    }
    return { question, answer, missing: W.scoreMissing(score.counts.neededTotal, score.counts.finishedTotal), label, href }
  }

  private static causesLine(data: ReportData): AnswerLine {
    const { question, label } = W.lines.causes
    const href = ReportRouter.link('problems', 'causes')
    const modes = data.failureModes.filter((m) => m.id !== 'cost')
    const total = modes.reduce((sum, m) => sum + Math.max(0, m.lostMs), 0)
    if (modes.length === 0 || total <= 0) return { question, answer: null, missing: W.patternsMissing, label, href }

    const ranked = [...modes].sort((a, b) => b.lostMs - a.lostMs)
    let covered = 0
    let count = 0
    for (const mode of ranked.slice(0, COVER_MAX)) {
      covered += Math.max(0, mode.lostMs)
      count += 1
      if (covered >= COVER_SHARE * total) break
    }
    const top: FailureModeSummary = ranked[0]
    const leader = OverviewWords.modeName(top.id, top.name).toLowerCase()
    const answer = W.patternsAnswer(count, Math.round(covered / MS_PER_MINUTE), Math.round(total / MS_PER_MINUTE), leader)
    const most = Math.max(1, top.lostMs)
    const bars = ranked.slice(0, COVER_MAX).map((m, i) => ({
      name: OverviewWords.modeName(m.id, m.name), share: Math.max(0, m.lostMs) / most, lead: i === 0,
    }))
    return { question, answer, missing: W.patternsMissing, label, href, bars }
  }

  private static filesLine(data: ReportData): AnswerLine {
    const { question, label } = W.lines.files
    const href = ReportRouter.link('problems', 'files')
    const ranked = data.hotspots.d30.files
      .filter((f) => !f.lowConfidence && f.rank !== null)
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
    const top = ranked[0]
    const touches = ranked.reduce((sum, f) => sum + f.touches, 0)
    const trouble = ranked.reduce((sum, f) => sum + f.troubleEvents, 0)
    if (!top || touches === 0 || trouble === 0) return { question, answer: null, missing: W.filesMissing, label, href }

    const average = trouble / touches
    const ratio = top.perTouch / average
    const ratioText = ratio >= 2 ? W.filesTwice : `${ratio.toFixed(1)}×`
    return { question, answer: W.filesAnswer(top.path, ratioText), missing: W.filesMissing, label, href }
  }

  private static beforeAfterLine(): AnswerLine {
    const { question, label } = W.lines.beforeAfter
    return { question, answer: null, missing: W.beforeAfterMissing, label, href: ReportRouter.link('compare', 'runs') }
  }

  private static costLine(events: ProcessEvent[], data: ReportData): AnswerLine {
    const { question, label } = W.lines.cost
    const href = ReportRouter.link('compare', 'cost')
    if (events.length === 0) return { question, answer: null, missing: W.costMissing, label, href }

    const rows = CostReport.by(events, 'activity', ActivityMapper.shared(data.config.mapping))
    const total = rows.reduce((sum, r) => sum + r.ms, 0)
    if (total <= 0) return { question, answer: null, missing: W.costMissing, label, href }

    const waitingKeys = new Set(Object.keys(COMPARE_WORDS.cost.waitingLabels))
    const thinkMs = rows.filter((r) => r.key === THINK_KEY).reduce((sum, r) => sum + r.ms, 0)
    const waitMs = rows.filter((r) => waitingKeys.has(r.key)).reduce((sum, r) => sum + r.ms, 0)
    const answer = W.costAnswer(Math.round((thinkMs / total) * 100), Math.round((waitMs / total) * 100))
    return { question, answer, missing: W.costMissing, label, href }
  }

  private static judgeLine(data: ReportData): AnswerLine {
    const { question, label } = W.lines.judge
    const href = ReportRouter.link('settings', 'judge')
    const judge = data.judge
    if (judge.activeLabel === 'Off') return { question, answer: W.judgeOff, missing: W.judgeMissing, label, href }
    if (!judge.answers) return { question, answer: null, missing: W.judgeMissing, label, href }

    let answer = W.judgeAnswer(judge.answers.yes, judge.answers.no, judge.answers.unsure)
    const agreement = OverviewAnswers.judgeAgreement(judge)
    if (agreement) answer += agreement
    return { question, answer, missing: W.judgeMissing, label, href }
  }

  /** `harness` is optional (it lands with 1.0); absent, or fewer than 3 measured rounds, means not measured. Sample data never shows here. */
  private static harnessLine(data: ReportData): AnswerLine {
    const { question, label } = W.lines.harness
    const href = '#harness/growth'
    const harness = (data as ReportData & { harness?: HarnessData | null }).harness
    const measured = harness?.rounds.filter((r) => r.finished !== null) ?? []
    if (!harness || harness.source === 'sample' || measured.length < 3) return { question, answer: null, missing: W.harnessMissing, label, href }
    const last = measured[measured.length - 1]
    const pct = (v: number): number => Math.round(v * 100)
    const answer = harness.baseline
      ? W.harnessAnswer(last.round, pct(last.finished!.mean), pct(harness.baseline.finished.mean))
      : W.harnessAnswerNoBase(last.round, pct(last.finished!.mean))
    return { question, answer, missing: W.harnessMissing, label, href }
  }

  private static judgeAgreement(judge: JudgeStatusSnapshot): string | null {
    const row = judge.rows.find((r) => r.id === judge.active)
    if (!row || row.testedRight === null || row.testedOf === null) return null
    return W.judgeAgreement(row.testedRight, row.testedOf)
  }
}
