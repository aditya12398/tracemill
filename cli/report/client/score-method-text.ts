import { AXIS_IDS, AXIS_LABELS } from '../../score/axis-id'
import { ModeWeightTable } from '../../score/mode-weight-table'
import { MODE_LABELS, TASK_MODES } from '../../score/task-mode'
import type { ReportData } from '../report-data'
import { METHOD_STEPS, SCORE_WORDS } from './words/score-words'

/** Single source of truth for the Method page nerd layer and the "Copy the method for an LLM" payload (S-12). */
export class ScoreMethodText {
  static forLlm(data: ReportData): string {
    const table = new ModeWeightTable()
    const curveVersion = data.score?.curveVersion ?? 'default-v1'
    const judgeLabel = data.judge.active ? data.judge.activeLabel : 'off'
    const judgeTest = SCORE_WORDS.judgeTestLine(data.judge, data.score?.axes.filter((a) => a.judgeId).map((a) => a.axis) ?? [])
    const activeJudgeRow = data.judge.rows.find((r) => r.id === data.judge.active)
    const goalCheckLine = activeJudgeRow && activeJudgeRow.testedRight !== null && activeJudgeRow.testedOf !== null
      ? `Judge tested: ${activeJudgeRow.testedRight} of ${activeJudgeRow.testedOf} right on your marked steps${activeJudgeRow.testedRight < 29 ? ', under the bar of 29, so treat it as rough' : ''}`
      : 'Judge tested: not yet tested against your marked steps'

    const weightLines = AXIS_IDS.map((axis) => {
      const cols = TASK_MODES.map((mode) => {
        const w = table.weights(mode)[axis]
        return `${MODE_LABELS[mode]}: ${w === 0 ? 'not used' : `${w}%`}`
      })
      return `- ${AXIS_LABELS[axis]}: ${cols.join(' | ')}`
    })

    const gradeLines = SCORE_WORDS.gradeRows().map((row) => `- ${row.grade}: ${row.label}`)

    return [
      'Tracemill Harness Score Method',
      'The same way Google Lighthouse scores a web page: measure, compare, weight, add up.',
      '',
      'Steps:',
      ...METHOD_STEPS.map((s) => `${s.num}. ${s.title}: ${s.body}`),
      '',
      'Formulas:',
      SCORE_WORDS.nerdFormulaAxis,
      SCORE_WORDS.nerdFormulaScore,
      SCORE_WORDS.nerdFormulaKey,
      SCORE_WORDS.nerdCheckedRule,
      goalCheckLine,
      `curve version: ${curveVersion}`,
      SCORE_WORDS.nerdDraftNote,
      '',
      'Weights by kind of task:',
      ...weightLines,
      '',
      'Trust levels:',
      '- Counted: Straight from your recorded steps. Nothing is guessed.',
      '- Checked: A rule tested by hand on 30 cases. It counts as checked when 29 or more are right.',
      `- AI-judged: An AI reads up to 8 recent steps of each task and answers. Judge in use: ${judgeLabel}. ${judgeTest}.`,
      '',
      'Grades:',
      ...gradeLines,
      SCORE_WORDS.gradesDraftNote,
      '',
      `${SCORE_WORDS.selfPreferenceTitle}: ${SCORE_WORDS.selfPreferenceBody}`,
    ].join('\n')
  }
}
