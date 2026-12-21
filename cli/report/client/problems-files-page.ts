import {
  MIN_SESSIONS,
  MIN_TOUCHES,
  type FileHotspot,
  type HotspotReport,
  type HotspotWindow,
} from '../../hotspots/hotspot-types'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { PROBLEMS_WORDS } from './words/problems-words'

const W = PROBLEMS_WORDS.files

export class ProblemsFilesPage {
  static render(host: HTMLElement, ctx: PageContext, filePath?: string): void {
    Dom.clear(host)

    let activeWindow: HotspotWindow = 'all'
    let selectedPath: string | null = filePath ?? ctx.route.id ?? null

    const body = Dom.el('div', { class: 'tm-files-body' })

    const draw = (): void => {
      Dom.clear(body)
      const report = activeWindow === 'all' ? ctx.data.hotspots.all : ctx.data.hotspots.d30
      const files = ProblemsFilesPage.normalizeFiles(report)
      const reliable = files.filter((f) => !f.lowConfidence)
      const top = reliable[0] ?? files[0] ?? null

      const headline = reliable.length > 0
        ? `Most trouble per touch came from ${reliable.length} ${reliable.length === 1 ? 'file' : 'files'}, led by ${reliable[0].path}.`
        : W.emptyRanked

      const allBtn = Dom.el('button', {
        type: 'button',
        class: activeWindow === 'all' ? 'tm-btn-subtle active' : 'tm-btn-subtle',
        'aria-pressed': String(activeWindow === 'all'),
      }, W.allHistory)
      allBtn.addEventListener('click', () => {
        activeWindow = 'all'
        draw()
      })
      const d30Btn = Dom.el('button', {
        type: 'button',
        class: activeWindow === '30d' ? 'tm-btn-subtle active' : 'tm-btn-subtle',
        'aria-pressed': String(activeWindow === '30d'),
      }, W.last30Days)
      d30Btn.addEventListener('click', () => {
        activeWindow = '30d'
        draw()
      })

      const headerBlock = Dom.el('div', { class: 'tm-files-header' },
        Dom.el('div', {},
          Dom.el('h2', { class: 'tm-page-h' }, headline),
          Dom.el('p', { class: 'tm-page-sub' }, `${W.sub} Repo ${ctx.data.caseName}.`)),
        Dom.el('div', { class: 'tm-pill-row', role: 'group', 'aria-label': 'Time window' }, allBtn, d30Btn))

      const bannerNode = report.signalsMissing.length > 0
        ? Dom.el('div', { class: 'tm-banner', role: 'status' },
          `Not enough signal data for: ${report.signalsMissing.join(', ')}.`)
        : null

      const kpiStrip = Dom.el('div', { class: 'tm-kpi-row tm-files-kpis' },
        Dom.el('div', { class: 'tm-kpi' },
          Dom.el('span', { class: 'tm-kpi-val' }, top ? String(top.troubleEvents) : '0'),
          Dom.el('span', { class: 'tm-kpi-lbl' }, 'trouble events, top file')),
        Dom.el('div', { class: 'tm-kpi' },
          Dom.el('span', { class: 'tm-kpi-val' }, top ? String(top.touches) : '0'),
          Dom.el('span', { class: 'tm-kpi-lbl' }, 'touches of the top file')),
        Dom.el('div', { class: 'tm-kpi' },
          Dom.el('span', { class: 'tm-kpi-val' }, top ? top.perTouch.toFixed(2) : '0.00'),
          Dom.el('span', { class: 'tm-kpi-lbl' }, 'trouble per touch, top file')),
        Dom.el('div', { class: 'tm-kpi' },
          Dom.el('span', { class: 'tm-kpi-val' }, `${reliable.length} of ${files.length}`),
          Dom.el('span', { class: 'tm-kpi-lbl' }, 'files rated reliable')))

      if (files.length === 0) {
        body.appendChild(headerBlock)
        if (bannerNode) body.appendChild(bannerNode)
        body.appendChild(kpiStrip)
        body.appendChild(Dom.el('p', { class: 'tm-pop-note' }, W.clickHint))
        body.appendChild(Dom.el('p', { class: 'tm-empty-note' }, W.emptyRanked))
        return
      }

      const activeFile = files.find((f) => f.path === selectedPath) ?? files[0]
      selectedPath = activeFile.path
      const maxPerTouch = Math.max(...files.map((f) => f.perTouch), 0.01)

      const tbody = Dom.el('tbody', {})
      for (const file of files) {
        const dotCls = file.lowConfidence
          ? ''
          : file.perTouch >= 0.4 ? 'tm-dot bad' : file.perTouch >= 0.2 ? 'tm-dot warn' : ''
        const sharePct = Math.min(100, Math.round((file.perTouch / maxPerTouch) * 100))
        const row = Dom.el('tr', {
          class: file.path === activeFile.path ? 'tm-file-row selected' : 'tm-file-row',
          'data-rank': file.rank === null ? '' : String(file.rank),
        },
          Dom.el('td', { class: file.lowConfidence ? 'tm-mono tm-muted' : 'tm-mono' },
            ...(dotCls ? [Dom.el('span', { class: dotCls })] : []),
            file.path),
          Dom.el('td', { class: 'tm-mono' }, file.perTouch.toFixed(2)),
          Dom.el('td', { class: 'tm-mono' }, String(file.troubleEvents)),
          Dom.el('td', { class: 'tm-mono' }, String(file.touches)),
          Dom.el('td', { class: 'tm-mono' }, String(file.sessions)),
          Dom.el('td', {}, Dom.el('div', { class: 'tm-bar-track' },
            Dom.el('div', { class: 'tm-bar-fill', style: `width:${sharePct}%` }))),
          Dom.el('td', { class: file.lowConfidence ? 'tm-warn' : 'tm-good' },
            file.lowConfidence ? W.lowConfLabel : W.reliableLabel))
        row.addEventListener('click', () => {
          selectedPath = file.path
          draw()
        })
        tbody.appendChild(row)
      }

      const tableWrap = Dom.el('div', { class: 'tm-files-table-wrap' },
        headerBlock,
        ...(bannerNode ? [bannerNode] : []),
        kpiStrip,
        Dom.el('p', { class: 'tm-pop-note', style: 'margin: 0 0 10px;' }, W.clickHint),
        Dom.el('h3', { class: 'tm-pop-title' }, 'Files, most trouble per touch first'),
        Dom.el('table', { class: 'tm-table' },
          Dom.el('thead', {}, Dom.el('tr', {},
            Dom.el('th', {}, 'File'),
            Dom.el('th', {}, 'Per touch'),
            Dom.el('th', {}, 'Raw events'),
            Dom.el('th', {}, 'Touches'),
            Dom.el('th', {}, 'Sessions'),
            Dom.el('th', {}, 'Share'),
            Dom.el('th', {}, 'Reliability'))),
          tbody),
        Dom.el('p', { class: 'tm-pop-note' }, W.lowConfLegend),
        Dom.el('div', { class: 'tm-pill-row' },
          Dom.el('span', { class: 'tm-muted' }, Dom.el('span', { class: 'tm-dot bad' }), W.highLegend),
          Dom.el('span', { class: 'tm-muted' }, Dom.el('span', { class: 'tm-dot warn' }), W.midLegend)))

      const side = ProblemsFilesPage.renderBreakdown(activeFile)
      body.appendChild(Dom.el('div', { class: 'tm-files-layout' }, tableWrap, side))
    }

    draw()
    host.appendChild(body)
  }

  /** Always enforces MIN_SESSIONS = 3 and MIN_TOUCHES = 5, regardless of incoming flags. */
  private static normalizeFiles(report: HotspotReport): FileHotspot[] {
    const normalized = report.files.map((f): FileHotspot => {
      const lowConfidence = f.lowConfidence || f.sessions < MIN_SESSIONS || f.touches < MIN_TOUCHES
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

  private static renderBreakdown(file: FileHotspot): HTMLElement {
    const b = file.breakdown
    const maxCount = Math.max(
      b.loops.count,
      b.rework.count,
      b.failedTests.count,
      b.toolErrors.count,
      b.corrections.count,
      b.reverts.count,
      1,
    )

    const rows = Dom.el('div', { class: 'tm-file-signals' })
    for (const sig of W.signals) {
      const entry = b[sig.key]
      rows.appendChild(ProblemsFilesPage.signalRow(sig.label, String(entry.count), entry.count, maxCount, entry.evidence))
    }
    rows.appendChild(ProblemsFilesPage.signalRow('Test outcome', `last: ${b.testOutcome.last}`, 0, maxCount, b.testOutcome.evidence))
    rows.appendChild(ProblemsFilesPage.signalRow('Edit churn', `${b.edits.churn} beyond first`, b.edits.churn, maxCount, b.edits.evidence))

    return Dom.el('aside', { class: 'tm-file-breakdown tm-sticky-panel' },
      Dom.el('h3', { class: 'tm-page-h tm-mono' }, file.path),
      Dom.el('p', { class: 'tm-page-sub' },
        `${file.troubleEvents} trouble events in ${file.touches} touches, across ${file.sessions} ${file.sessions === 1 ? 'session' : 'sessions'}.`),
      Dom.el('h4', { class: 'tm-pop-title' }, W.scoreTitle),
      rows,
      Dom.el('p', { class: 'tm-pop-note' }, W.equalNote),
      Dom.el('p', {}, `On this file: ${Format.duration(file.agentTimeMs)} of agent time, ${Format.count(file.tokens)} tokens.`),
      Dom.el('p', { class: 'tm-pill-row' },
        Dom.el('a', {
          class: 'tm-btn-primary',
          href: ReportRouter.link('work', 'tasks', undefined, { file: file.path }),
        }, W.openInTasks)),
      Dom.el('p', { class: 'tm-pop-note' }, W.footnote))
  }

  private static signalRow(
    label: string,
    valueText: string,
    barVal: number,
    maxVal: number,
    evidence: string[],
  ): HTMLElement {
    const evHost = Dom.el('div', { class: 'tm-signal-evidence', hidden: '' })
    const btn = Dom.el('button', { type: 'button', class: 'tm-btn-link', 'aria-expanded': 'false' }, 'Why?')
    btn.addEventListener('click', () => {
      const open = evHost.attributes.hidden === undefined
      if (open) {
        evHost.setAttribute('hidden', '')
        btn.setAttribute('aria-expanded', 'false')
        return
      }
      Dom.clear(evHost)
      if (evidence.length === 0) {
        evHost.appendChild(Dom.el('span', { class: 'tm-muted' }, 'No step references recorded for this signal.'))
      } else {
        for (const ref of evidence) {
          const stepId = ref.replace(/^step:/, '')
          evHost.appendChild(Dom.el('a', {
            class: 'tm-btn-link tm-mono',
            href: ReportRouter.link('work', 'event', stepId),
          }, stepId))
        }
      }
      evHost.removeAttribute('hidden')
      btn.setAttribute('aria-expanded', 'true')
    })

    const pct = barVal > 0 ? Math.min(100, Math.round((barVal / maxVal) * 100)) : 0
    return Dom.el('div', { class: 'tm-signal-row' },
      Dom.el('div', { class: 'tm-pop-row' },
        Dom.el('span', {}, label),
        Dom.el('div', { class: 'tm-bar-track tm-signal-track' },
          Dom.el('div', { class: 'tm-bar-fill', style: `width:${pct}%` })),
        Dom.el('strong', { class: 'tm-mono' }, valueText),
        btn),
      evHost)
  }
}
