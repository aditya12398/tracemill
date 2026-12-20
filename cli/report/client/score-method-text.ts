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
    const judgeTest = SCORE_WORDS.judgeTestLine(data.judge)
    const activeJudgeRow = data.judge.rows.find((r) => r.id === data.judge.active)
    const goalCheckLine = activeJudgeRow && activeJudgeRow.testedRight !== null && activeJudgeRow.testedOf !== null
      ? `goal check: ${activeJudgeRow.testedRight}/${activeJudgeRow.testedOf} right on the sample set${activeJudgeRow.testedRight < 29 ? ', bar 29, so rough' : ''}`
      : 'goal check: Not tested yet'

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
      'loop rule: 29/30 right, Wilson 95% lower bound 83%',
      goalCheckLine,
      `curve version: ${curveVersion}`,
      SCORE_WORDS.nerdDraftNote,
      '',
      'Mode weights (from ModeWeightTable):',
      ...weightLines,
      '',
      'Trust levels:',
      '- Counted: Straight from your recorded steps. Nothing is guessed.',
      '- Checked: A rule we verified by hand on 30 cases. 29 were right.',
      `- AI-judged: An AI reads each step and answers. Active judge: ${judgeLabel}. ${judgeTest}.`,
      '',
      'Grades (from FixedGradeRule):',
      ...gradeLines,
      SCORE_WORDS.gradesDraftNote,
      '',
      `${SCORE_WORDS.selfPreferenceTitle}: ${SCORE_WORDS.selfPreferenceBody}`,
    ].join('\n')
  }
}
