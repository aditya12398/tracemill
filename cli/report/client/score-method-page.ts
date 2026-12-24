import { COMPARE_WORDS } from './words/compare-words'
import { ModeMapper } from '../../trajectory/mode-mapper'
import type { ProblemClass } from '../../../hooks/process/analysis/problem-classifier'
import { Dom } from '../../viewer/client/dom'
import { FactWords } from './words/fact-words'
import { AXIS_IDS, AXIS_LABELS } from '../../score/axis-id'
import { ModeWeightTable } from '../../score/mode-weight-table'
import { MODE_LABELS, TASK_MODES } from '../../score/task-mode'
import { CopyCommandBox } from './copy-command-box'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { ScoreMethodText } from './score-method-text'
import { METHOD_IDEAS, METHOD_STEPS, SCORE_PAGE_WORDS, SCORE_WORDS } from './words/score-words'

/** Method explanation page matching Penpot board 06 (`#score/method`). */
export class ScoreMethodPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    host.appendChild(Dom.el('p', {},
      Dom.el('a', { href: ReportRouter.link('score'), class: 'tm-btn-link' }, '‹ Score')))
    host.appendChild(Dom.el('h2', { class: 'tm-page-h' }, 'How the score is worked out'))
    host.appendChild(Dom.el('p', { class: 'tm-page-sub' },
      'The same way Google Lighthouse scores a web page: measure, compare, weight, add up.'))

    const layout = Dom.el('div', { class: 'tm-grid-2' })
    layout.appendChild(ScoreMethodPage.buildMainColumn(ctx))
    layout.appendChild(ScoreMethodPage.buildSideRail(ctx))
    host.appendChild(layout)
  }

  /** the method as one column, for Score's side panel */
  static body(ctx: PageContext): HTMLElement {
    return Dom.el('div', { class: 'tm-score-method' }, Dom.el('p', {}, SCORE_PAGE_WORDS.noGradeHere), ScoreMethodPage.buildMainColumn(ctx), ScoreMethodPage.buildSideRail(ctx))
  }

  private static buildMainColumn(ctx: PageContext): HTMLElement {
    const col = Dom.el('section')

    // 4 numbered steps
    const stepsRow = Dom.el('div', { class: 'tm-grid-2' })
    for (const step of METHOD_STEPS) {
      stepsRow.appendChild(Dom.el('div', {},
        Dom.el('strong', {}, `${step.num} ${step.title}`),
        Dom.el('p', { class: 'tm-muted' }, step.body)))
    }
    col.appendChild(stepsRow)

    col.appendChild(Dom.el('hr', { class: 'tm-divider' }))

    // Weights table built directly from ModeWeightTable
    col.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, 'What counts most depends on the kind of work'))
    col.appendChild(Dom.el('p', { class: 'tm-muted' },
      'A test of code means little for research, so each kind of work has its own weights. Each task type, named as in the setups comparison on Compare, uses one column of the table:'))
    col.appendChild(Dom.el('p', { class: 'tm-muted', 'data-type-columns': '' }, ScoreMethodPage.typeColumns()))
    col.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, SCORE_WORDS.measuredFromTitle))
    col.appendChild(Dom.el('p', { class: 'tm-muted' }, `Each area averages the scored tasks. ${FactWords.SCORED_RULE}`))
    for (const axis of AXIS_IDS) col.appendChild(Dom.el('p', { class: 'tm-muted', 'data-measured-from': axis }, SCORE_WORDS.measuredFrom[axis]))
    col.appendChild(ScoreMethodPage.buildWeightsTable())
    col.appendChild(Dom.el('p', { class: 'tm-muted' }, SCORE_WORDS.weightsCaption))

    col.appendChild(Dom.el('hr', { class: 'tm-divider' }))

    // Trust levels
    col.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, 'How much to trust each part'))
    col.appendChild(Dom.el('p', {},
      Dom.el('span', { class: 'tm-dot good' }),
      Dom.el('strong', { class: 'tm-good' }, 'Counted: '),
      'Straight from your recorded steps. Nothing is guessed.'))
    col.appendChild(Dom.el('p', {},
      Dom.el('span', { class: 'tm-dot good' }),
      Dom.el('strong', { class: 'tm-good' }, 'Checked: '),
      'A rule tested by hand on 30 cases. It counts as checked when 29 or more are right.'))
    col.appendChild(Dom.el('p', {},
      Dom.el('span', { class: 'tm-dot warn' }),
      Dom.el('strong', { class: 'tm-warn' }, 'AI-judged: '),
      `An AI reads the step and answers. ${SCORE_WORDS.judgeTestLine(ctx.data.judge, ctx.data.score?.axes.filter((a) => a.judgeId).map((a) => a.axis) ?? [])}.`))

    col.appendChild(Dom.el('hr', { class: 'tm-divider' }))

    // Self-preference note (J-09)
    col.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, SCORE_WORDS.selfPreferenceTitle))
    col.appendChild(Dom.el('p', { class: 'tm-muted' }, SCORE_WORDS.selfPreferenceBody))

    col.appendChild(Dom.el('hr', { class: 'tm-divider' }))

    // Grades derived with FixedGradeRule
    col.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, 'Grades'))
    col.appendChild(Dom.el('p', { class: 'tm-muted' },
      'A grade needs a good number and no weak spot. It is set by fixed rules, not by how others score.'))
    for (const row of SCORE_WORDS.gradeRows()) {
      col.appendChild(Dom.el('p', {},
        Dom.el('strong', {}, `${row.grade}  `),
        Dom.el('span', {}, row.label)))
    }
    col.appendChild(Dom.el('p', { class: 'tm-muted' }, SCORE_WORDS.gradesDraftNote))

    return col
  }

  /** one source: ModeMapper decides the column, Compare setups' type names label it */
  private static typeColumns(): string {
    const types = COMPARE_WORDS.setups.types
    const parts = Object.keys(types).map((t) => {
      const withEdits = ModeMapper.of(t as ProblemClass, 1)
      const without = ModeMapper.of(t as ProblemClass, 0)
      return withEdits === without ? `${types[t]}: ${withEdits}.` : `${types[t]}: ${withEdits} when it changed code, otherwise ${without}.`
    })
    return parts.join(' ')
  }

  private static buildWeightsTable(): HTMLElement {
    const weights = new ModeWeightTable()
    const headRow = Dom.el('tr', {}, Dom.el('th', {}, 'Area'))
    for (const mode of TASK_MODES) headRow.appendChild(Dom.el('th', {}, MODE_LABELS[mode]))

    const tbody = Dom.el('tbody')
    for (const axis of AXIS_IDS) {
      const tr = Dom.el('tr', { 'data-axis-row': axis }, Dom.el('th', {}, AXIS_LABELS[axis]))
      for (const mode of TASK_MODES) {
        const w = weights.weights(mode)[axis]
        tr.appendChild(Dom.el('td', {}, w === 0 ? 'not used' : `${w}%`))
      }
      tbody.appendChild(tr)
    }

    return Dom.el('table', { class: 'tm-table' }, Dom.el('thead', {}, headRow), tbody)
  }

  private static buildSideRail(ctx: PageContext): HTMLElement {
    const rail = Dom.el('aside')
    rail.appendChild(Dom.el('h3', { class: 'tm-pop-title' }, 'Built on ideas you may know'))
    rail.appendChild(Dom.el('p', { class: 'tm-muted' }, 'Inspired by these. It is not an official score from any of them.'))
    for (const idea of METHOD_IDEAS) {
      rail.appendChild(Dom.el('p', {},
        Dom.el('strong', {}, idea.title),
        Dom.el('span', { class: 'tm-muted' }, ` — ${idea.body}`)))
    }

    rail.appendChild(Dom.el('hr', { class: 'tm-divider' }))

    const llmText = ScoreMethodText.forLlm(ctx.data)
    const curveVersion = ctx.data.score?.curveVersion ?? 'default-v1'
    const judgeLabel = ctx.data.judge.active ? ctx.data.judge.activeLabel : 'off'

    // the formula for anyone who wants it, closed so it does not crowd the plain steps
    const details = Dom.el('details', { class: 'tm-details' },
      Dom.el('summary', {}, 'The exact formula'),
      Dom.el('p', { class: 'tm-mono' }, SCORE_WORDS.nerdFormulaAxis),
      Dom.el('p', { class: 'tm-mono' }, SCORE_WORDS.nerdFormulaScore),
      Dom.el('p', {}, SCORE_WORDS.nerdFormulaKey),
      Dom.el('p', { class: 'tm-mono' }, SCORE_WORDS.nerdCheckedRule),
      Dom.el('p', { class: 'tm-mono' }, `curve version: ${curveVersion}`),
      Dom.el('p', { class: 'tm-muted' }, `Judge in use: ${judgeLabel}`),
      Dom.el('p', { class: 'tm-muted' }, SCORE_WORDS.nerdDraftNote),
      CopyCommandBox.render(llmText, 'Copy the method for an LLM'))

    rail.appendChild(details)
    rail.appendChild(Dom.el('p', {},
      Dom.el('a', { href: ReportRouter.link('problems', 'evidence', undefined, { tag: 'rules' }), class: 'tm-btn-link' }, 'Open the rule list ›')))

    return rail
  }
}
