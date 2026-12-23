import {
  MIN_TASKS,
  MIN_TOUCHES,
  type FileHotspot,
  type HotspotReport,
  type HotspotWindow,
} from '../../hotspots/hotspot-types'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { AnswerHeader } from './ui/answer-header'
import { EmptyState } from './ui/empty-state'
import { NextLink } from './ui/next-link'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { FILES_V093_WORDS as W } from './words/files-v093-words'

const BARCODE_MAX = 80
const AVG_LINE_MIN_FILES = 10
const LOW_SHOWN = 5
const SIGNAL_KEYS = ['loops', 'rework', 'failedTests', 'toolErrors', 'corrections', 'reverts'] as const

type SignalKey = (typeof SIGNAL_KEYS)[number]

export class ProblemsFilesPage {
  static render(host: HTMLElement, ctx: PageContext, filePath?: string): void {
    Dom.clear(host)

    let activeWindow: HotspotWindow = 'all'
    let selectedPath: string | null = filePath ?? ctx.route.id ?? null
    let showAllLow = false

    const body = Dom.el('div', { class: 'tm-files-body' })

    const draw = (): void => {
      Dom.clear(body)
      const report = activeWindow === 'all' ? ctx.data.hotspots.all : ctx.data.hotspots.d30
      const files = ProblemsFilesPage.normalizeFiles(report)
      const ranked = files.filter((f) => !f.lowConfidence)
      const low = files.filter((f) => f.lowConfidence)
      const avg = ProblemsFilesPage.average(ranked)
      const top = ranked[0] ?? null

      const tied = top ? ranked.filter((f) => f.perTouch.toFixed(2) === top.perTouch.toFixed(2)) : []
      const headline = top && tied.length > 1
        ? W.tieHeadline(tied.map((f) => ({ path: f.path, trouble: f.troubleEvents, touches: f.touches })), top.perTouch.toFixed(2), ProblemsFilesPage.ratioWord(ProblemsFilesPage.ratio(top, avg)), avg.toFixed(2))
        : top
        ? W.headline(top.path, top.troubleEvents, top.touches, top.perTouch.toFixed(2), ProblemsFilesPage.ratioWord(ProblemsFilesPage.ratio(top, avg)), avg.toFixed(2))
        : W.emptyHeadline(report.totalFiles)

      body.appendChild(AnswerHeader.render({ question: W.question, headline, sub: W.sub(!report.signalsMissing.includes('corrections')) }))
      body.appendChild(ProblemsFilesPage.windowRow(activeWindow, (w) => {
        activeWindow = w
        showAllLow = false
        draw()
      }))

      if (ranked.length === 0) {
        body.appendChild(EmptyState.render({
          title: W.emptyTitle,
          body: W.emptyBody(report.totalFiles),
        }))
      } else {
        const activeFile = ranked.find((f) => f.path === selectedPath) ?? ranked[0]!
        selectedPath = activeFile.path
        body.appendChild(ProblemsFilesPage.rankedList(ranked, activeFile.path, avg, (path) => {
          selectedPath = path
          draw()
        }))
        if (ranked.length < AVG_LINE_MIN_FILES) {
          body.appendChild(Dom.el('p', { class: 'tm-files-avg-text' }, W.averageText(avg.toFixed(2))))
        }
        body.appendChild(ProblemsFilesPage.renderDetail(activeFile))
      }

      if (low.length > 0) body.appendChild(ProblemsFilesPage.lowSection(low, showAllLow, () => {
        showAllLow = true
        draw()
      }))

      body.appendChild(Dom.el('p', { class: 'tm-files-foot' }, W.footnote))
      for (const key of report.signalsMissing) body.appendChild(Dom.el('p', { class: 'tm-files-foot' }, W.missing(key)))
      body.appendChild(NextLink.row(NextLink.render(W.nextQuestion, W.nextLabel, ReportRouter.link('problems', 'evidence'))))
    }

    draw()
    host.appendChild(body)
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

  private static rankedList(
    ranked: FileHotspot[],
    selected: string,
    avg: number,
    onSelect: (path: string) => void,
  ): HTMLElement {
    const maxPerTouch = Math.max(...ranked.map((f) => f.perTouch), 0.01)
    const maxK = Math.max(1, ...ranked.map((f) => ProblemsFilesPage.touchesPerTick(f.touches)))
    const showLine = ranked.length >= AVG_LINE_MIN_FILES

    const list = Dom.el('div', { class: 'tm-files-list' },
      Dom.el('div', { class: 'tm-files-head' },
        Dom.el('span', {}, W.colFile),
        Dom.el('span', {}, maxK > 1 ? W.colTouchesK(maxK) : W.colTouches),
        Dom.el('span', {}, W.colPerTouch),
        Dom.el('span', {}, '')))

    for (const file of ranked) {
      const cells: HTMLElement[] = [
        Dom.el('div', { class: 'tm-files-path' }, file.path),
        ProblemsFilesPage.barcode(file),
      ]
      const ptChildren: HTMLElement[] = [Dom.el('span', { class: 'tm-files-pt-num' }, file.perTouch.toFixed(2))]
      if (showLine) {
        const pct = Math.min(100, (avg / maxPerTouch) * 100)
        ptChildren.push(Dom.el('div', { class: 'tm-files-track' },
          Dom.el('div', { class: 'tm-files-avg-line', style: `left:${pct}%` })))
      }
      cells.push(Dom.el('div', { class: 'tm-files-pt' }, ...ptChildren))
      cells.push(Dom.el('div', { class: 'tm-muted tm-mono' }, `${file.troubleEvents} of ${file.touches}`))

      const row = Dom.el('div', {
        class: file.path === selected ? 'tm-file-row selected' : 'tm-file-row',
        'data-rank': String(file.rank),
      }, ...cells)
      row.addEventListener('click', () => onSelect(file.path))
      list.appendChild(row)
    }
    return list
  }

  /** one 3px tick per touch: trouble touches first, tall and --bad; then clean touches, short */
  private static barcode(file: FileHotspot): HTMLElement {
    const k = ProblemsFilesPage.touchesPerTick(file.touches)
    const ticks = Math.ceil(file.touches / k)
    const bad = Math.min(ticks, Math.round(file.troubleEvents / k))
    const nodes: HTMLElement[] = []
    for (let i = 0; i < ticks; i++) {
      nodes.push(Dom.el('span', { class: i < bad ? 'tm-files-tick bad' : 'tm-files-tick clean', 'aria-hidden': 'true' }))
    }
    return Dom.el('div', { class: 'tm-files-barcode' }, ...nodes)
  }

  private static touchesPerTick(touches: number): number {
    return touches > BARCODE_MAX ? Math.ceil(touches / BARCODE_MAX) : 1
  }

  private static renderDetail(file: FileHotspot): HTMLElement {
    const b = file.breakdown
    const tags: HTMLElement[] = []
    // each pattern opens the steps it was counted from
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

    return Dom.el('section', { class: 'tm-files-detail' },
      Dom.el('h3', { class: 'tm-files-detail-h' }, file.path),
      Dom.el('h4', { class: 'tm-pop-title' }, W.patternsTitle),
      tags.length > 0
        ? Dom.el('div', { class: 'tm-files-tags' }, ...tags)
        : Dom.el('p', { class: 'tm-muted' }, W.noPatterns),
      evidence,
      // tokens sit on model turns, not on tool calls, so a file with 0 has them not counted, not none spent
      Dom.el('p', {}, W.onThisFile(Format.duration(file.agentTimeMs), file.tokens > 0 ? Format.count(file.tokens) : null)),
      Dom.el('p', { class: 'tm-files-links' },
        Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('problems', 'causes') }, W.openCauses),
        Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('work', 'tasks', undefined, { file: file.path }) }, W.seeTasks)))
  }

  private static tag(label: string, count: number, dot: 'bad' | 'warn'): HTMLElement {
    return Dom.el('button', { type: 'button', class: 'tm-files-tag', 'aria-expanded': 'false' },
      Dom.el('span', { class: `tm-files-dot ${dot}`, 'aria-hidden': 'true' }),
      `${label} ${count}`)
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
