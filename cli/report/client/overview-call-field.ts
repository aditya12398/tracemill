import type { ProcessEvent } from '../../../hooks/process/event'
import { Dom } from '../../viewer/client/dom'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { HintTip } from './ui/hint-tip'
import { Motion } from './ui/motion'
import { ToolCalls } from '../facts/tool-calls'
import { OVERVIEW_V1_WORDS as V1 } from './words/overview-v1-words'

export type CallResult = 'ok' | 'fail' | 'none'

export interface FieldCall {
  id: string
  ts: number
  result: CallResult
  tool: string
  target: string
  testsPassed: number | null
  testsFailed: number | null
}

export interface CallFieldModel {
  /** the calls drawn, oldest first (the latest MAX when there are more) */
  calls: FieldCall[]
  total: number
  passed: number
  failed: number
  none: number
}

const FILL_MS = 1400

/** One dot per tool call, in the order they ran: green passed, red failed, tan no result. */
export class OverviewCallField {
  /** 14 rows of 45: what the column holds; a longer log shows its newest calls and says so */
  static readonly MAX = 630

  static model(events: ProcessEvent[]): CallFieldModel {
    const all = events
      .filter(ToolCalls.is)
      .sort((a, b) => a.ts - b.ts)
      .map((e): FieldCall => ({
        id: e.id,
        ts: e.ts,
        result: e.outcome.status === 'ok' ? 'ok' : e.outcome.status === 'fail' ? 'fail' : 'none',
        tool: e.raw_tool || 'Tool',
        target: e.command_head || (e.file_paths[0] ?? '').split('/').pop() || '',
        testsPassed: e.outcome.tests_passed ?? null,
        testsFailed: e.outcome.tests_failed ?? null,
      }))
    const calls = all.slice(-OverviewCallField.MAX)
    const count = (r: CallResult): number => all.filter((c) => c.result === r).length
    return {
      calls,
      total: all.length,
      passed: count('ok'),
      failed: count('fail'),
      none: count('none'),
    }
  }

  static render(ctx: PageContext): HTMLElement {
    const m = OverviewCallField.model(ctx.events)
    const root = Dom.el('section', { class: 'tm-ocf', 'data-block-id': 'overview.calls', 'data-evidence-meaning': V1.calls.meaning })
    if (m.total === 0) return root
    root.appendChild(Dom.el('div', { class: 'tm-ocf-head' },
      HintTip.attach(Dom.el('h3', { class: 'tm-ocf-title tm-h2 tm-hinted' }, V1.calls.title), V1.calls.hint),
      HintTip.attach(Dom.el('p', { class: 'tm-ocf-sub tm-hinted' }, V1.calls.sub(m.calls.length, m.total, m.failed, m.none)), V1.calls.hint)))

    const grid = Dom.el('div', { class: 'tm-ocf-grid', role: 'img', 'aria-label': V1.calls.aria(m.passed, m.failed, m.none) })
    const animate = !Motion.reduced()
    const classOf = (c: FieldCall): string => `tm-ocf-dot ${c.result}`
    const dots = m.calls.map((c) => {
      const title = `${V1.calls.line(OverviewCallField.clock(c.ts), c.tool, c.target)}: ${V1.calls.result(c.result, c.testsPassed, c.testsFailed)}`
      const dot = Dom.el('span', { class: `${classOf(c)}${animate ? ' pending' : ''}`, 'data-call': c.id, title })
      dot.addEventListener('click', () => ctx.navigate(ReportRouter.link('work', 'event', c.id)))
      grid.appendChild(dot)
      return dot
    })
    root.appendChild(grid)

    if (animate) {
      // the field fills in the order the calls ran
      Motion.onVisible(grid, () => {
        Motion.run(dots.length, FILL_MS, (i) => dots[i].setAttribute('class', classOf(m.calls[i])))
      })
    }
    return root
  }

  /** "09:28", in UTC like every time in the report */
  static clock(ts: number): string {
    const d = new Date(ts)
    return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
  }
}
