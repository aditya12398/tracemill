import { FactText } from './fact-text'
import { FactsView } from './facts-view'
import { FactWords } from './words/fact-words'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import { ENDINGS, TaskEndings, type Ending } from '../../../hooks/process/analysis/task-endings'
import { TaskRounds } from '../../../hooks/process/analysis/task-rounds'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import { TraceBuilder, type Trace } from '../../../hooks/process/analysis/trace-builder'
import { Variants, type Variant } from '../../../hooks/process/analysis/variants'
import type { ProcessEvent } from '../../../hooks/process/event'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { WORK_WORDS } from './words/work-words'

const EXAMPLE_LIMIT = 10
const TITLE_MAX = 60

const ENDING_DOT: Record<Ending, string> = {
  corrected: 'tm-dot bad',
  failing: 'tm-dot warn',
  committed: 'tm-dot good',
  passed: 'tm-dot good',
  none: 'tm-dot',
}

/** Work > Paths page (board 09). */
export class WorkPathsPage {
  static render(host: HTMLElement, ctx: PageContext): void {
    const mapper = ActivityMapper.shared(ctx.data.config.mapping)
    const tasks = TraceBuilder.build(ctx.events, 'task')
    if (tasks.length === 0) {
      host.appendChild(Dom.el('p', { class: 'tm-empty-note' }, WORK_WORDS.paths.empty))
      return
    }

    const tooFew = ctx.data.config.thresholds.tooFew ?? 5
    const endings = TaskEndings.of(ctx.data.events, mapper)
    const summary = TaskEndings.count(endings, tasks.map((t) => t.id))
    const byId = new Map(tasks.map((t) => [t.id, t]))
    const prompts = WorkPathsPage.collectPrompts(ctx.data.events)

    let mode: 'key' | 'detailed' = 'key'

    // the committed and total counts are report facts, the same on every page
    const facts = FactsView.of(ctx)
    // one short headline; the groups and the finished rule sit under it
    const headline = FactText.el('h2', { class: 'tm-page-h' }, FactWords.pathsHeadline(facts), facts)
    const groups = FactText.el('p', { class: 'tm-page-sub' }, FactWords.pathsGroups(summary.passed, summary.corrected, summary.failing, summary.none, facts.get('tasks.finished')?.value === (facts.get('tasks.committed')?.value ?? -1) + summary.passed, facts), facts)
    const subtitle = Dom.el('div', {}, groups, Dom.el('p', { class: 'tm-page-sub' }, WORK_WORDS.paths.subtitle))

    const keyBtn = Dom.el('button', {
      type: 'button',
      class: 'tm-btn-subtle active',
      'data-control': 'paths:key',
      'aria-pressed': 'true',
    }, WORK_WORDS.paths.keySteps)
    const detailedBtn = Dom.el('button', {
      type: 'button',
      class: 'tm-btn-subtle',
      'data-control': 'paths:detailed',
      'aria-pressed': 'false',
    }, WORK_WORDS.paths.detailed)
    const modeCaption = Dom.el('span', { class: 'tm-muted tm-paths-caption' }, WORK_WORDS.paths.keyCaption)

    const dotSummary = Dom.el('div', { class: 'tm-paths-summary' },
      ...ENDINGS.map(([id, label]) =>
        Dom.el('span', { class: 'tm-paths-legend-item' },
          Dom.el('span', { class: ENDING_DOT[id] }),
          `${label} ${summary[id]}`)))

    const controlsRow = Dom.el('div', { class: 'tm-paths-controls' },
      Dom.el('div', { class: 'tm-paths-toggle' }, keyBtn, detailedBtn, modeCaption),
      dotSummary)

    const thead = Dom.el('thead', {},
      Dom.el('tr', {}, ...WORK_WORDS.paths.columns.map((c) => Dom.el('th', {}, c))))
    const tbody = Dom.el('tbody', {})
    const table = Dom.el('table', { class: 'tm-table tm-paths-table' }, thead, tbody)
    const oneOffContainer = Dom.el('div', { class: 'tm-paths-oneoff' })
    const footer = Dom.el('p', { class: 'tm-paths-footer tm-muted' }, WORK_WORDS.paths.footerHint)

    const draw = (): void => {
      const isKey = mode === 'key'
      keyBtn.setAttribute('class', isKey ? 'tm-btn-subtle active' : 'tm-btn-subtle')
      keyBtn.setAttribute('aria-pressed', String(isKey))
      detailedBtn.setAttribute('class', !isKey ? 'tm-btn-subtle active' : 'tm-btn-subtle')
      detailedBtn.setAttribute('aria-pressed', String(!isKey))
      modeCaption.textContent = isKey ? WORK_WORDS.paths.keyCaption : WORK_WORDS.paths.detailedCaption

      const variants = isKey ? Variants.key(tasks, mapper) : Variants.of(tasks, mapper, 'group', true)
      const repeated = variants.filter((v) => v.count > 1)
      const once = variants.filter((v) => v.count === 1)
      const shownMain = repeated.length > 0 ? repeated : variants
      const foldOnce = repeated.length > 0 && once.length > 0

      Dom.clear(tbody)
      for (const v of shownMain) {
        tbody.appendChild(WorkPathsPage.renderRow(v, endings, byId, prompts, mapper, tooFew, ctx.data.scoresByScope.path))
      }

      Dom.clear(oneOffContainer)
      if (foldOnce) {
        const innerRows = once.map((v) => WorkPathsPage.renderRow(v, endings, byId, prompts, mapper, tooFew, ctx.data.scoresByScope.path))
        const subTable = Dom.el('table', { class: 'tm-table tm-paths-table' }, Dom.el('tbody', {}, ...innerRows))
        oneOffContainer.appendChild(Dom.el('details', { class: 'tm-details' },
          Dom.el('summary', {}, WORK_WORDS.paths.oneOff(once.length)),
          subTable))
      }
    }

    keyBtn.addEventListener('click', () => {
      mode = 'key'
      draw()
    })
    detailedBtn.addEventListener('click', () => {
      mode = 'detailed'
      draw()
    })

    draw()
    host.appendChild(Dom.el('section', { class: 'tm-work-paths' }, headline, subtitle, controlsRow, table, oneOffContainer, footer))
  }

  private static renderRow(
    v: Variant,
    endings: Map<string, Ending>,
    byId: Map<string, Trace>,
    prompts: Map<string, string>,
    mapper: ActivityMapper,
    tooFew: number,
    pathScores?: Record<string, import('../../score/score-result').ScoreResult | null>,
  ): HTMLElement {
    const label = v.path.length > 0
      ? v.path.map((s) => Format.step(s)).join(' → ')
      : WORK_WORDS.paths.emptyPath
    const traces = v.traceIds.flatMap((id) => byId.get(id) ?? [])
    const wentRound = TaskRounds.say(traces, mapper)
    const sc = pathScores?.[label]
    const scVal = sc && sc.composite !== null ? Math.round(sc.composite) : null
    const scCls = scVal === null ? 'tm-muted' : scVal >= 70 ? 'tm-good' : scVal >= 55 ? 'tm-warn' : 'tm-bad'
    const scoreCell = scVal !== null
      ? Dom.el('a', {
          class: `tm-btn-link tm-mono ${scCls}`,
          style: 'font-weight: 700;',
          href: ReportRouter.link('score', 'score', undefined, { scope: 'path', path: label }),
        }, `${scVal}`)
      : Dom.el('span', { class: 'tm-muted tm-mono' }, '—')
    return Dom.el('tr', { class: 'tm-path-row' },
      Dom.el('td', { class: 'tm-path-cell' },
        Dom.el('div', { class: 'tm-path-label' }, label),
        WorkPathsPage.renderExamples(v, prompts)),
      Dom.el('td', { class: 'tm-mono' }, String(v.count)),
      Dom.el('td', {}, scoreCell),
      Dom.el('td', { class: 'tm-mono' }, Format.duration(v.meanMs)),
      Dom.el('td', { class: wentRound === 'none' ? 'tm-muted' : 'tm-bad' }, wentRound),
      Dom.el('td', {}, WorkPathsPage.renderHowEnded(v, endings, tooFew)))
  }

  /** the row's first EXAMPLE_LIMIT tasks by prompt; past that, an "and N more" line opens all of the row's tasks */
  static renderExamples(v: Variant, prompts: Map<string, string>): HTMLElement {
    const firstText = v.traceIds.map((id) => prompts.get(id)).find((t) => t !== undefined)
    const summaryText = firstText
      ? `e.g. “${WorkPathsPage.shorten(firstText)}”  ▸`
      : WORK_WORDS.paths.noPrompt
    const links = v.traceIds.slice(0, EXAMPLE_LIMIT).map((id) => {
      const text = prompts.get(id) ?? WORK_WORDS.paths.noPrompt
      return Dom.el('li', {},
        Dom.el('a', {
          class: 'tm-btn-link',
          href: ReportRouter.link('work', 'tasks', undefined, { task: id }),
        }, text))
    })
    const rest = v.traceIds.length - links.length
    if (rest > 0) {
      const label = v.path.length > 0 ? v.path.map((s) => Format.step(s)).join(' → ') : WORK_WORDS.paths.emptyPath
      links.push(Dom.el('li', {},
        Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('work', 'tasks', undefined, { path: label }) }, WORK_WORDS.paths.moreTasks(rest))))
    }
    return Dom.el('details', { class: 'tm-path-examples' },
      Dom.el('summary', { class: 'tm-muted' }, summaryText),
      Dom.el('ul', { class: 'tm-path-task-list' }, ...links))
  }

  private static renderHowEnded(v: Variant, endings: Map<string, Ending>, tooFew: number): HTMLElement {
    if (v.path.length === 0) return Dom.el('span', { class: 'tm-muted' }, WORK_WORDS.paths.noOutcome)
    if (v.count < tooFew) return Dom.el('span', { class: 'tm-muted' }, WORK_WORDS.paths.tooFew(v.count))
    const n = TaskEndings.count(endings, v.traceIds)
    const segments = ENDINGS
      .filter(([id]) => n[id] > 0)
      .map(([id]) => Dom.el('span', {
        class: `tm-ending-part ${id}`,
        style: `flex-grow: ${n[id]}`,
      }))
    // the same five groups as the headline, so the parts add up to the row's task count
    const textParts = [`${n.committed} committed`, `${n.corrected} corrected`]
    if (n.passed > 0) textParts.push(`${n.passed} tests passed, no commit`)
    if (n.failing > 0) textParts.push(`${n.failing} failing`)
    if (n.none > 0) textParts.push(`${n.none} no commit or test`)
    return Dom.el('div', { class: 'tm-ending-wrap' },
      Dom.el('span', { class: 'tm-ending-bar' }, ...segments),
      Dom.el('span', { class: 'tm-muted' }, textParts.join(' · ')))
  }

  private static collectPrompts(events: ProcessEvent[]): Map<string, string> {
    const out = new Map<string, string>()
    for (const e of [...events].sort((a, b) => a.ts - b.ts)) {
      const key = TaskTags.key(e)
      if (e.event_type === 'user_prompt' && e.intent !== '' && !out.has(key)) out.set(key, e.intent)
    }
    return out
  }

  private static shorten(text: string): string {
    return text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX - 1)}…` : text
  }
}
