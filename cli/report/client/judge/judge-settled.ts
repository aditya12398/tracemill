import { Dom } from '../../../viewer/client/dom'
import type { SettledBy, TaskSettling } from '../../task-settling'
import { ReportRouter } from '../report-router'
import { JUDGE_PAGE_WORDS } from '../words/judge-page-words'
import { PAGE_WORDS } from '../words/page-words'

const W = JUDGE_PAGE_WORDS.settled
const ROWS: SettledBy[] = ['mark', 'logs', 'judge', 'open']
/** the largest share first, as drawn */
const BAR: SettledBy[] = ['logs', 'mark', 'judge', 'open']

/** Who decided each task: one bar, and a row per source that opens those tasks. */
export class JudgeSettled {
  static render(tasks: TaskSettling | null): HTMLElement[] {
    return [
      ...(tasks && ROWS.some((by) => tasks.counts[by] > 0) ? [JudgeSettled.bar(tasks)] : []),
      Dom.el('div', { class: 'tm-judge-rows' }, ...ROWS.map((by) => JudgeSettled.row(by, tasks))),
    ]
  }

  /** null: not measured. With unreadable marks nobody knows how many tasks a mark settles */
  private static count(by: SettledBy, tasks: TaskSettling | null): number | null {
    return !tasks || (by === 'mark' && tasks.marksError !== undefined) ? null : tasks.counts[by]
  }

  private static bar(tasks: TaskSettling): HTMLElement {
    return Dom.el('div', { class: 'tm-judge-settled', role: 'img', 'aria-label': ROWS.map((by) => {
      const count = JudgeSettled.count(by, tasks)
      return count === null ? `${W.rows[by].bar} ${PAGE_WORDS.notMeasured}` : `${count} ${W.rows[by].bar}`
    }).join(', ') },
      ...BAR.filter((by) => tasks.counts[by] > 0).map((by) =>
        Dom.el('span', { class: `tm-judge-seg ${by}`, style: `flex-grow:${tasks.counts[by]}` })))
  }

  private static row(by: SettledBy, tasks: TaskSettling | null): HTMLElement {
    const count = JudgeSettled.count(by, tasks)
    const kids = [
      Dom.el('span', { class: `tm-judge-dot ${by}`, 'aria-hidden': 'true' }),
      Dom.el('span', { class: 'tm-judge-row-name' }, W.rows[by].name),
      Dom.el('span', { class: 'tm-judge-row-note' }, W.rows[by].note),
      Dom.el('span', { class: 'tm-judge-row-end' }, count === null ? PAGE_WORDS.notMeasured : `${W.tasks(count)}${count > 0 ? ' ›' : ''}`),
    ]
    return count
      ? Dom.el('a', { class: 'tm-judge-row', 'data-settled': by, href: ReportRouter.link('work', 'tasks', undefined, { settled: by }) }, ...kids)
      : Dom.el('div', { class: 'tm-judge-row', 'data-settled': by }, ...kids)
  }
}
