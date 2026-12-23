import type { ProcessEvent } from '../../../hooks/process/event'
import { Dom } from '../../viewer/client/dom'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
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
  /** the call the callout opens on: the first failure with test counts, else the first failure */
  pick: FieldCall | null
}

const FILL_MS = 1400

/** One dot per tool call, in the order they ran: green passed, red failed, tan no result. */
export class OverviewCallField {
  static readonly MAX = 312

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
    const fails = calls.filter((c) => c.result === 'fail')
    return {
      calls,
      total: all.length,
      passed: count('ok'),
      failed: count('fail'),
      none: count('none'),
      pick: fails.find((c) => c.testsFailed !== null) ?? fails[0] ?? null,
    }
  }

  static render(ctx: PageContext): HTMLElement {
    const m = OverviewCallField.model(ctx.events)
    const root = Dom.el('section', { class: 'tm-ocf', 'data-block-id': 'overview.calls', 'data-evidence-meaning': V1.calls.meaning })
    if (m.total === 0) return root
    const shown = m.calls.length < m.total ? V1.calls.latest(m.calls.length, m.total) : V1.calls.sub
    root.appendChild(Dom.el('div', { class: 'tm-ocf-head' },
      Dom.el('h3', { class: 'tm-ocf-title' }, V1.calls.title),
      Dom.el('p', { class: 'tm-ocf-sub' }, shown)))

    const callout = Dom.el('div', { class: 'tm-ocf-callout', 'aria-live': 'polite' })
    const fails = m.calls.filter((c) => c.result === 'fail')
    const show = (c: FieldCall | null): void => {
      Dom.clear(callout)
      if (!c) {
        callout.appendChild(Dom.el('p', { class: 'tm-ocf-what' }, V1.calls.noFails))
        return
      }
      callout.setAttribute('class', `tm-ocf-callout ${c.result}`)
      callout.appendChild(Dom.el('p', { class: 'tm-ocf-line' }, V1.calls.line(OverviewCallField.clock(c.ts), c.tool, c.target)))
      callout.appendChild(Dom.el('p', { class: 'tm-ocf-what' }, V1.calls.result(c.result, c.testsPassed, c.testsFailed)))
      const n = fails.indexOf(c)
      callout.appendChild(Dom.el('p', { class: 'tm-ocf-note' }, n >= 0 ? V1.calls.whichFail(n + 1, m.failed) : V1.calls.hoverHint))
    }

    const grid = Dom.el('div', { class: 'tm-ocf-grid', role: 'img', 'aria-label': V1.calls.aria(m.passed, m.failed, m.none) })
    const animate = !Motion.reduced()
    const classOf = (c: FieldCall): string => `tm-ocf-dot ${c.result}${c === m.pick ? ' picked' : ''}`
    const dots = m.calls.map((c) => {
      const dot = Dom.el('span', { class: `${classOf(c)}${animate ? ' pending' : ''}`, 'data-call': c.id })
      dot.addEventListener('mouseenter', () => show(c))
      dot.addEventListener('mouseleave', () => show(m.pick))
      dot.addEventListener('click', () => ctx.navigate(ReportRouter.link('work', 'event', c.id)))
      grid.appendChild(dot)
      return dot
    })
    root.appendChild(grid)

    const legend = Dom.el('p', { class: 'tm-ocf-legend' },
      // passed and failed always show; "no result" only when some call has none
      ...(['ok', 'fail', 'none'] as const).filter((r) => r !== 'none' || m.none > 0).map((r) => Dom.el('span', { class: 'tm-ocf-key' },
        Dom.el('span', { class: `tm-ocf-swatch ${r}`, 'aria-hidden': 'true' }),
        V1.calls.key(r, r === 'ok' ? m.passed : r === 'fail' ? m.failed : m.none))))
    root.appendChild(legend)
    show(m.pick)
    root.appendChild(callout)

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
