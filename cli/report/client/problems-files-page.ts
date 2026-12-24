import {
  MIN_TASKS,
  MIN_TOUCHES,
  type FileHotspot,
  type HotspotReport,
  type HotspotWindow,
} from '../../hotspots/hotspot-types'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { EmptyState } from './ui/empty-state'
import { AnswerHead } from './ui/templates/answer-head'
import { BrowsePage } from './ui/templates/browse-page'
import { ListMemory } from './ui/templates/list-memory'
import { NumberRow } from './ui/templates/number-row'
import type { AnswerSpec, StoryItem } from './ui/templates/template-types'
import { TouchesStrip } from './ui/touches-strip'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { WholeProject } from './whole-project'
import { FILES_V093_WORDS as W } from './words/files-v093-words'

const LOW_SHOWN = 5
/** the strip width assumed where the page cannot measure one */
const STRIP_WIDTH = 1000
const RESIZE_WAIT_MS = 150
const UNRANKED = 'unranked'
const SIGNAL_KEYS = ['loops', 'rework', 'failedTests', 'toolErrors', 'corrections', 'reverts'] as const

type SignalKey = (typeof SIGNAL_KEYS)[number]

export class ProblemsFilesPage {
  private static hints = 0
  private static onResize: (() => void) | null = null

  static render(host: HTMLElement, ctx: PageContext, filePath?: string): void {
    Dom.clear(host)

    const activeWindow: HotspotWindow = ctx.route.query?.window === '30d' ? '30d' : 'all'
    // kept with the list's other "show more" choices, so picking a file does not fold it again
    const limits = ListMemory.of(ListMemory.key()).limits
    const selectedPath = filePath ?? ctx.route.id ?? null

    const body = Dom.el('div', { class: 'tm-files-body tm-files-table' })
    host.appendChild(body)

    const draw = (): void => {
      Dom.clear(body)
      const report = activeWindow === 'all' ? ctx.data.hotspots.all : ctx.data.hotspots.d30
      const files = ProblemsFilesPage.normalizeFiles(report)
      const ranked = files.filter((f) => !f.lowConfidence)
      const low = files.filter((f) => f.lowConfidence)
      const avg = ProblemsFilesPage.average(ranked)
      const answer = { ...ProblemsFilesPage.answer(report, ranked, avg), note: WholeProject.note(ctx) }
      const tools = ProblemsFilesPage.windowRow(activeWindow, (w) => {
        limits.delete(UNRANKED)
        ctx.navigate(ProblemsFilesPage.link(selectedPath ?? undefined, w))
      })
      const lowList = low.length > 0
        ? ProblemsFilesPage.lowSection(low, limits.has(UNRANKED), () => {
          limits.set(UNRANKED, low.length)
          draw()
        })
        : null

      if (ranked.length === 0) {
        const head = AnswerHead.render(answer)
        head[0]!.appendChild(tools)
        const plain = Dom.el('div', { class: 'tm-files-plain' }, ...head,
          EmptyState.render({ title: W.emptyTitle, body: W.emptyBody(report.totalFiles) }))
        if (lowList) plain.appendChild(lowList)
        body.appendChild(plain)
        return
      }

      const picked = ranked.find((f) => f.path === selectedPath) ?? ranked[0]!
      const byPath = new Map(ranked.map((f) => [f.path, f]))
      const strip = new TouchesStrip(ranked, ProblemsFilesPage.touchesPerTick)
      const legendBad = Dom.el('span', { class: 'tm-files-legend' })
      const legendGood = Dom.el('span', { class: 'tm-files-legend' })
      const head = Dom.el('div', { class: 'tm-files-head' },
        Dom.el('span', {}, W.colFile),
        Dom.el('span', { class: 'tm-files-strip' },
          ProblemsFilesPage.legend('bad', legendBad, W.problemsHint(ProblemsFilesPage.counted(report))),
          ProblemsFilesPage.legend('good', legendGood, W.touchHint)),
        ProblemsFilesPage.hinted(Dom.el('span', {}, W.colPerTouch), W.perTouchHint))

      const items: StoryItem[] = ranked.map((f) => ({ id: f.path, title: f.path, meta: '', tone: 'muted' }))
      BrowsePage.render(body, {
        answer,
        tools,
        groups: [{ tag: W.colFile, tone: 'muted', items }],
        selectedId: picked.path,
        renderDetail: (path) => ProblemsFilesPage.renderDetail(byPath.get(path)!, avg, ProblemsFilesPage.counted(report)),
        linkFor: (path) => ProblemsFilesPage.link(path, activeWindow),
        table: {
          head,
          foot: lowList ?? undefined,
          row: (item, selected, href) => ProblemsFilesPage.row(byPath.get(item.id)!, selected, href, strip),
        },
      })

      let painted = 0
      const paint = (): void => {
        const width = strip.width() || (painted ? 0 : STRIP_WIDTH)
        // a page that has left the screen has no width to measure
        if (!width) return
        painted = width
        const each = strip.paint(body, width)
        legendBad.textContent = W.legendBad(each)
        legendGood.textContent = W.legendTouches(each)
      }
      paint()
      ProblemsFilesPage.followResize(paint)
    }

    draw()
  }

  private static link(path: string | undefined, window: HotspotWindow): string {
    return ReportRouter.link('problems', 'files', path, window === 'all' ? undefined : { window })
  }

  /** Gives `target` a one-line note on hover, keyboard focus and tap. */
  private static hinted(target: HTMLElement, hint: string, base = ''): HTMLElement {
    const id = `tm-files-hint-${++ProblemsFilesPage.hints}`
    const tip = Dom.el('span', { id, class: 'tm-hint', role: 'tooltip', hidden: '' }, hint)
    const show = (): void => { tip.removeAttribute('hidden') }
    const hide = (): void => { tip.setAttribute('hidden', '') }
    for (const type of ['mouseenter', 'focus', 'click']) target.addEventListener(type, show)
    for (const type of ['mouseleave', 'blur']) target.addEventListener(type, hide)
    target.addEventListener('keydown', (e: Event) => {
      if ((e as KeyboardEvent | undefined)?.key === 'Escape') hide()
    })
    target.setAttribute('class', `${base} tm-files-hinted`.trim())
    target.setAttribute('tabindex', '0')
    target.setAttribute('aria-describedby', id)
    target.appendChild(tip)
    return target
  }

  /** How many touches one tick stands for, so that `touches` ticks fit in `slots`. */
  static touchesPerTick(touches: number, slots: number): number {
    return Math.max(1, Math.ceil(touches / slots))
  }

  private static answer(report: HotspotReport, ranked: FileHotspot[], avg: number): AnswerSpec {
    const top = ranked[0]
    const tied = top ? ranked.filter((f) => f.perTouch.toFixed(2) === top.perTouch.toFixed(2)) : []
    const ratio = top ? ProblemsFilesPage.ratioWord(ProblemsFilesPage.ratio(top, avg)) : ''
    const headline = !top
      ? W.emptyHeadline(report.totalFiles)
      : tied.length > 1
      ? W.tieHeadline(tied.map((f) => ({ path: f.path, problems: f.troubleEvents, touches: f.touches })), top.perTouch.toFixed(2), ratio, avg.toFixed(2))
      : W.headline(top.path, top.troubleEvents, top.touches, top.perTouch.toFixed(2), ratio, avg.toFixed(2))
    return {
      question: W.question,
      answer: headline,
      numbers: [],
      more: { id: 'problem', title: W.panelTitle, body: () => ProblemsFilesPage.method(report, ranked.length > 0 ? avg : null) },
    }
  }

  /** what counts, how files are ranked and what is left out: the side panel */
  private static method(report: HotspotReport, avg: number | null): HTMLElement {
    const lines = [
      W.sub(ProblemsFilesPage.counted(report)),
      W.notAKind,
      ...(avg === null ? [] : [W.averageText(avg.toFixed(2))]),
      W.footnote,
      ...report.signalsMissing.map((key) => W.missing(key)),
    ]
    return Dom.el('div', {}, ...lines.map((line) => Dom.el('p', {}, line)))
  }

  private static counted(report: HotspotReport): boolean {
    return !report.signalsMissing.includes('corrections')
  }

  private static legend(dot: 'bad' | 'good', text: HTMLElement, hint: string): HTMLElement {
    return ProblemsFilesPage.hinted(Dom.el('span', {},
      Dom.el('span', { class: `tm-files-dot ${dot}`, 'aria-hidden': 'true' }), text), hint)
  }

  private static row(file: FileHotspot, selected: boolean, href: string, strip: TouchesStrip): HTMLElement {
    return Dom.el('a', {
      class: selected ? 'tm-file-row selected' : 'tm-file-row',
      href,
      'aria-current': String(selected),
      'data-rank': String(file.rank),
    },
    Dom.el('span', { class: 'tm-files-path' }, file.path),
    strip.cell(file),
    // the row is a link, so its number has a plain hover; picking the row shows it large with the full note
    Dom.el('span', { class: 'tm-files-pt-num', title: W.perTouchHint }, file.perTouch.toFixed(2)))
  }

  private static followResize(paint: () => void): void {
    if (typeof window === 'undefined' || !window.addEventListener) return
    if (ProblemsFilesPage.onResize) window.removeEventListener('resize', ProblemsFilesPage.onResize)
    let timer: ReturnType<typeof setTimeout> | undefined
    ProblemsFilesPage.onResize = () => {
      clearTimeout(timer)
      timer = setTimeout(paint, RESIZE_WAIT_MS)
    }
    window.addEventListener('resize', ProblemsFilesPage.onResize)
  }

  /** Always enforces MIN_TASKS = 3 and MIN_TOUCHES = 5, regardless of incoming flags. */
  private static normalizeFiles(report: HotspotReport): FileHotspot[] {
    const normalized = report.files.map((f): FileHotspot => {
      const lowConfidence = f.lowConfidence || f.tasks < MIN_TASKS || f.touches < MIN_TOUCHES
      return { ...f, lowConfidence, rank: lowConfidence ? null : f.rank }
    })
    const reliable = normalized
      .filter((f) => !f.lowConfidence)
      .sort((a, b) => b.perTouch - a.perTouch || b.troubleEvents - a.troubleEvents)
      .map((f, idx): FileHotspot => ({ ...f, rank: idx + 1 }))
    const low = normalized
      .filter((f) => f.lowConfidence)
      .sort((a, b) => b.troubleEvents - a.troubleEvents)
      .map((f): FileHotspot => ({ ...f, rank: null, lowConfidence: true }))
    return [...reliable, ...low]
  }

  /** project average: sum of trouble events over sum of touches across ranked files */
  private static average(ranked: FileHotspot[]): number {
    const touches = ranked.reduce((n, f) => n + f.touches, 0)
    const trouble = ranked.reduce((n, f) => n + f.troubleEvents, 0)
    return touches === 0 ? 0 : trouble / touches
  }

  private static ratio(file: FileHotspot, avg: number): number {
    if (avg > 0) return file.perTouch / avg
    return file.perTouch > 0 ? Infinity : 1
  }

  private static ratioWord(ratio: number): string {
    if (ratio >= 2) return W.moreThanTwice
    if (ratio > 1.2) return `${ratio.toFixed(1)}×`
    return W.close
  }

  private static windowRow(active: HotspotWindow, onPick: (w: HotspotWindow) => void): HTMLElement {
    const btn = (w: HotspotWindow, label: string): HTMLElement => {
      const b = Dom.el('button', {
        type: 'button',
        class: active === w ? 'tm-btn-subtle active' : 'tm-btn-subtle',
        'aria-pressed': String(active === w),
      }, label)
      b.addEventListener('click', () => onPick(w))
      return b
    }
    return Dom.el('div', { class: 'tm-pill-row tm-files-window', role: 'group', 'aria-label': 'Time window' },
      btn('all', W.allHistory), btn('30d', W.last30Days))
  }

  private static renderDetail(file: FileHotspot, avg: number, correctionsCounted: boolean): HTMLElement {
    const b = file.breakdown
    const tags: HTMLElement[] = []
    // each kind opens the steps it was counted from
    const evidence = Dom.el('div', { class: 'tm-files-evidence', hidden: '' })
    let openKey: SignalKey | null = null
    for (const key of SIGNAL_KEYS) {
      const count = b[key].count
      if (count === 0) continue
      const refs = (b[key] as { evidence?: string[] }).evidence ?? []
      const tag = ProblemsFilesPage.tag(W.signals[key], count, key === 'corrections' || key === 'reverts' ? 'warn' : 'bad')
      tag.addEventListener('click', () => {
        const closing = openKey === key
        for (const t of tags) t.setAttribute('aria-expanded', 'false')
        Dom.clear(evidence)
        if (closing) {
          openKey = null
          evidence.setAttribute('hidden', '')
          return
        }
        openKey = key
        if (refs.length === 0) evidence.appendChild(Dom.el('span', { class: 'tm-muted' }, W.noSteps))
        for (const ref of refs.slice(0, 12)) {
          const id = ref.replace(/^step:/, '')
          evidence.appendChild(Dom.el('a', { class: 'tm-btn-link tm-mono', href: ReportRouter.link('work', 'event', id) }, id))
        }
        tag.setAttribute('aria-expanded', 'true')
        evidence.removeAttribute('hidden')
      })
      tags.push(tag)
    }

    // tokens sit on model turns, not on tool calls, so a file with 0 has them not measured, not none spent
    const noTokens = file.tokens <= 0
    return Dom.el('section', { class: 'tm-files-detail' },
      Dom.el('h3', { class: 'tm-files-detail-h' }, file.path),
      NumberRow.render([{ value: file.perTouch.toFixed(2), label: W.perTouchLabel(avg.toFixed(2)), hint: W.problemsHint(correctionsCounted), tone: 'bad' }]),
      ProblemsFilesPage.meter(file.perTouch, avg),
      NumberRow.render([
        { value: Format.duration(file.agentTimeMs), label: W.timeLabel, hint: W.timeHint },
        { value: Format.count(file.tokens), label: W.tokensLabel, hint: noTokens ? W.tokensMissingHint : W.tokensHint, missing: noTokens },
      ]),
      Dom.el('div', { class: 'tm-files-wrong' },
        Dom.el('h4', { class: 'tm-pop-title' }, W.patternsTitle),
        tags.length > 0
          ? Dom.el('div', { class: 'tm-files-tags' }, ...tags)
          : Dom.el('p', { class: 'tm-muted' }, W.noPatterns),
        evidence),
      Dom.el('p', { class: 'tm-files-links' },
        Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('problems', 'mistakes') }, W.openCauses),
        Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('work', 'tasks', undefined, { file: file.path }) }, W.seeTasks)))
  }

  /** problems per touch against the project average, on a scale of one problem per touch or more */
  private static meter(perTouch: number, avg: number): HTMLElement {
    const max = Math.max(1, perTouch, avg)
    const at = (n: number): string => `${Math.round((n / max) * 1000) / 10}%`
    return ProblemsFilesPage.hinted(Dom.el('div', { class: 'tm-files-meter', role: 'img', 'aria-label': W.averageText(avg.toFixed(2)) },
      Dom.el('span', { class: 'tm-files-meter-fill', style: `width:${at(perTouch)}` }),
      Dom.el('span', { class: 'tm-files-meter-avg', style: `left:${at(avg)}` })), W.averageHint, 'tm-files-meter')
  }

  private static tag(label: string, count: number, dot: 'bad' | 'warn'): HTMLElement {
    return Dom.el('button', { type: 'button', class: 'tm-files-tag', 'aria-expanded': 'false' },
      Dom.el('span', { class: `tm-files-dot ${dot}`, 'aria-hidden': 'true' }),
      Dom.el('span', { class: 'tm-files-tag-name' }, label),
      Dom.el('span', {}, String(count)))
  }

  private static lowSection(low: FileHotspot[], showAll: boolean, onMore: () => void): HTMLElement {
    const shown = showAll ? low : low.slice(0, LOW_SHOWN)
    const section = Dom.el('section', { class: 'tm-files-low' },
      Dom.el('h3', { class: 'tm-files-low-title' }, W.shownTitle))
    for (const file of shown) {
      section.appendChild(Dom.el('div', { class: 'tm-files-low-row' },
        Dom.el('span', { class: 'tm-files-path' }, file.path),
        Dom.el('span', { class: 'tm-muted tm-mono' }, W.lowCounts(file.touches, file.tasks))))
    }
    if (!showAll && low.length > LOW_SHOWN) {
      const more = Dom.el('button', { type: 'button', class: 'tm-btn-link' }, W.moreFiles(low.length - LOW_SHOWN))
      more.addEventListener('click', onMore)
      section.appendChild(more)
    }
    return section
  }
}
