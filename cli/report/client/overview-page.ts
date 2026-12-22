import { EventExport } from '../../../hooks/process/analysis/event-export'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { HeaderMenus } from './header-menus'
import { MiniRadarSvg } from './mini-radar-svg'
import { JudgeTrust } from './judge-trust'
import { OverviewAnswers } from './overview-answers'
import { OverviewCallField } from './overview-call-field'
import { OverviewFlowStrip } from './overview-flow-strip'
import { OverviewModel, type OverviewViewData } from './overview-model'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { DotField } from './ui/dot-field'
import { Motion } from './ui/motion'
import { OVERVIEW_V1_WORDS as V1 } from './words/overview-v1-words'
import { WorkFlowModel, type WorkFlowData } from './work-flow-model'
import { OverviewWords, type OverviewSubTab } from './words/overview-words'

const WARN_MODES = new Set(['cost', 'wrong_file'])

/** Overview landing page matching Penpot boards 03 (light) and 27 (dark). */
export class OverviewPage {
  private static readonly activeTabs = new WeakMap<object, OverviewSubTab>()

  static render(host: HTMLElement, ctx: PageContext): void {
    const view = OverviewModel.build(ctx.data, ctx.events)
    const active: OverviewSubTab = OverviewPage.activeTabs.get(ctx.state) ?? 'attention'

    Dom.clear(host)

    const flow = WorkFlowModel.build(ctx.events, ctx.data.config)

    host.appendChild(OverviewPage.renderHeadline(view, ctx, flow))
    if (flow.steps.length >= 2) {
      host.appendChild(Dom.el('hr', { class: 'tm-divider' }))
      host.appendChild(Dom.el('section', { 'data-block-id': 'overview.flow', 'data-evidence-meaning': V1.meaning.flow },
        Dom.el('h3', { class: 'tm-ofs-title' }, V1.stripTitle),
        Dom.el('p', { class: 'tm-ofs-sub' }, V1.stripSub),
        OverviewFlowStrip.render(flow, ctx)))
    }

    host.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    host.appendChild(Dom.el('div', { class: 'tm-ov-cols' },
      OverviewAnswers.render(ctx),
      OverviewPage.renderLive(ctx, view)))

    host.appendChild(OverviewPage.renderKpis(view))
    host.appendChild(Dom.el('p', { class: 'tm-page-sub', style: 'margin: 0 0 18px;' }, OverviewWords.KPI_HINT))

    const leftCol = Dom.el('div', { style: 'min-width: 0;' })
    OverviewPage.renderLeftColumn(leftCol, view, active, ctx)
    host.appendChild(Dom.el('div', { style: 'margin-top: 4px;' }, leftCol))

    host.appendChild(Dom.el('hr', { class: 'tm-divider' }))
    host.appendChild(OverviewPage.renderGoDeeper())
  }

  /** the loop named in the headline; null when the flow has no loop band */
  private static loopPhrase(flow: WorkFlowData): string | null {
    const band = flow.loopBand
    if (band === null) return null
    const ids = flow.steps.map((s) => s.id)
    const lo = Math.min(ids.indexOf(band.from), ids.indexOf(band.to))
    const hi = Math.max(ids.indexOf(band.from), ids.indexOf(band.to))
    const inBand = new Set(lo >= 0 ? ids.slice(lo, hi + 1) : [])
    const classic = ['Edits code', 'Runs tests', 'Fixes'].every((id) => inBand.has(id))
    return classic ? V1.testLoop : band.label.toLowerCase()
  }

  /** with a big score beside it, the headline is the loop sentence; otherwise the old full headline */
  private static headlineText(view: OverviewViewData, ctx: PageContext, flow: WorkFlowData): string {
    const phrase = OverviewPage.loopPhrase(flow)
    const composite = ctx.data.score?.composite
    if (phrase === null || composite === null || composite === undefined) return view.headline
    return V1.loopSentence(phrase)
  }

  /** big plain score, its grade, and its anchor (out of 100, against your usual); null when not scored */
  private static renderScore(ctx: PageContext, flow: WorkFlowData): HTMLElement | null {
    const score = ctx.data.score
    if (!score || score.composite === null || OverviewPage.loopPhrase(flow) === null) return null
    const value = Math.round(score.composite)
    const big = Dom.el('span', { class: 'tm-ov-big' }, String(value))
    const row = Dom.el('div', { class: 'tm-ov-score' }, big)
    if (score.grade !== null) row.appendChild(Dom.el('span', { class: 'tm-ov-grade' }, score.grade))
    const usual = ctx.data.usualScore
    const diff = usual === null ? 0 : value - Math.round(usual)
    const vs = usual === null ? '' : diff === 0 ? ` · level with your usual ${Math.round(usual)}`
      : ` · ${Math.abs(diff)} ${Math.abs(diff) === 1 ? 'point' : 'points'} ${diff > 0 ? 'above' : 'below'} your usual ${Math.round(usual)}`
    if (!Motion.reduced()) {
      // counts up once, the first time it is seen; the final number is in the DOM from the start
      Motion.onVisible(big, () => Motion.run(value + 1, 900, (i) => { big.textContent = String(i) }))
    }
    return Dom.el('div', {}, row, Dom.el('p', { class: 'tm-ov-anchor' }, `${V1.bigOutOf}${vs}`))
  }

  private static renderHeadline(view: OverviewViewData, ctx: PageContext, flow: WorkFlowData): HTMLElement {
    const scoreBlock = OverviewPage.renderScore(ctx, flow)
    const textWrap = Dom.el('div', { class: 'tm-ov-hero-text' },
      Dom.el('p', { class: 'tm-ofs-question' }, V1.question),
      ...(scoreBlock ? [scoreBlock] : []),
      Dom.el('h2', { class: scoreBlock ? 'tm-page-h tm-ov-h' : 'tm-page-h tm-ov-h plain' }, OverviewPage.headlineText(view, ctx, flow)),
      Dom.el('p', { class: 'tm-page-sub', style: 'margin: 0;' }, view.meta))

    const copyBtn = Dom.el('button', { type: 'button', class: 'tm-btn-primary' }, OverviewWords.COPY_LLM)
    copyBtn.addEventListener('click', () => {
      OverviewPage.copyWithFallback(OverviewPage.buildMarkdown(view, ctx))
      copyBtn.textContent = OverviewWords.COPIED
      const timer = setTimeout(() => { copyBtn.textContent = OverviewWords.COPY_LLM }, 2000)
      if (typeof timer === 'object' && timer !== null && 'unref' in timer && typeof timer.unref === 'function') {
        timer.unref()
      }
    })

    const baseName = ctx.data.caseName || 'tracemill'
    const dlMd = Dom.el('button', { type: 'button', class: 'tm-btn-link', style: 'font-size: 12px;' }, OverviewWords.DOWNLOAD_MD)
    dlMd.addEventListener('click', () => {
      HeaderMenus.download(`${baseName}.md`, 'text/markdown', OverviewPage.buildMarkdown(view, ctx))
    })
    const dlCsv = Dom.el('button', { type: 'button', class: 'tm-btn-link', style: 'font-size: 12px;' }, OverviewWords.DOWNLOAD_CSV)
    dlCsv.addEventListener('click', () => {
      HeaderMenus.download(`${baseName}.csv`, 'text/csv', EventExport.csv(ctx.events, ctx.data.config, false))
    })
    const dlXes = Dom.el('button', { type: 'button', class: 'tm-btn-link', style: 'font-size: 12px;' }, OverviewWords.DOWNLOAD_XES)
    dlXes.addEventListener('click', () => {
      HeaderMenus.download(`${baseName}.xes`, 'application/xml', EventExport.xes(ctx.events, ctx.data.config, false, []))
    })

    const dlRow = Dom.el('div', { style: 'display: flex; align-items: center; gap: 12px;' }, dlMd, dlCsv, dlXes)
    textWrap.appendChild(Dom.el('div', { class: 'tm-ov-actions' }, copyBtn, dlRow))

    return Dom.el('section', {
      class: 'tm-ov-hero',
      'data-block-id': 'overview.headline',
      'data-evidence-meaning': OverviewWords.BLOCK_MEANING['overview.headline'],
    }, textWrap, OverviewCallField.render(ctx))
  }

  private static renderKpis(view: OverviewViewData): HTMLElement {
    const row = Dom.el('section', {
      class: 'tm-kpi-row',
      'data-block-id': 'overview.kpis',
      'data-evidence-meaning': OverviewWords.BLOCK_MEANING['overview.kpis'],
    })
    for (const kpi of view.kpis) {
      const valCls = kpi.id === 'score' ? 'tm-kpi-val accent' : 'tm-kpi-val'
      const trendCls = kpi.tone === 'neutral' ? 'tm-kpi-trend' : `tm-kpi-trend ${kpi.tone}`
      row.appendChild(Dom.el('a', { class: 'tm-kpi', href: kpi.href, 'data-kpi': kpi.id },
        Dom.el('span', { class: valCls }, kpi.value),
        Dom.el('span', { class: 'tm-kpi-lbl' }, kpi.label),
        Dom.el('span', { class: trendCls }, kpi.trend),
        Dom.el('span', { class: 'tm-kpi-chev', 'aria-hidden': 'true' }, '›')))
    }
    return row
  }

  private static renderLeftColumn(host: HTMLElement, view: OverviewViewData, active: OverviewSubTab, ctx: PageContext): void {
    Dom.clear(host)

    const tabBar = Dom.el('div', {
      role: 'tablist',
      'aria-label': 'Overview details',
      style: 'display: flex; flex-wrap: wrap; gap: 22px; border-bottom: 1px solid var(--hairline); margin-bottom: 14px;',
    })
    for (const def of OverviewWords.SUB_TABS) {
      const isSelected = active === def.id
      const btn = Dom.el('button', {
        type: 'button',
        role: 'tab',
        'data-subtab': def.id,
        'aria-selected': String(isSelected),
        class: isSelected ? 'tm-pop-tab active' : 'tm-pop-tab',
      }, def.label)
      btn.addEventListener('click', () => {
        OverviewPage.activeTabs.set(ctx.state, def.id)
        OverviewPage.renderLeftColumn(host, view, def.id, ctx)
      })
      tabBar.appendChild(btn)
    }

    host.appendChild(tabBar)
    host.appendChild(OverviewPage.renderSubPanel(view, active))
  }

  private static renderSubPanel(view: OverviewViewData, active: OverviewSubTab): HTMLElement {
    switch (active) {
      case 'attention': return OverviewPage.renderAttentionPanel(view)
      case 'stages': return OverviewPage.renderStagesPanel(view)
      case 'next': return OverviewPage.renderNextPanel(view)
      case 'paths': return OverviewPage.renderPathsPanel(view)
    }
  }

  private static renderAttentionPanel(view: OverviewViewData): HTMLElement {
    const block = Dom.el('section', {
      role: 'tabpanel',
      'data-block-id': 'overview.attention',
      'data-evidence-meaning': OverviewWords.BLOCK_MEANING['overview.attention'],
    })
    if (view.needsAttention.length === 0) {
      block.appendChild(Dom.el('p', { class: 'tm-empty-note' }, OverviewWords.EMPTY_ATTENTION))
    } else {
      for (const item of view.needsAttention) {
        const isWarn = WARN_MODES.has(item.id)
        const dotCls = isWarn ? 'tm-dot warn' : 'tm-dot bad'
        const titleCls = isWarn ? 'tm-warn' : 'tm-bad'
        block.appendChild(Dom.el('div', { class: 'tm-attn-row' },
          Dom.el('span', { class: `${titleCls} tm-attn-tag` },
            Dom.el('span', { class: dotCls, 'aria-hidden': 'true' }),
            item.title),
          Dom.el('span', { class: 'tm-attn-detail' }, item.detail),
          Dom.el('span', { class: 'tm-muted tm-attn-stat' }, item.stat),
          Dom.el('a', { class: 'tm-btn-link tm-attn-action', href: item.href }, 'Fix it ›')))
      }
    }
    block.appendChild(Dom.el('div', { style: 'padding-top: 14px;' },
      Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('problems', 'findings') },
        OverviewWords.seeAllFindings(view.totalFindings))))
    return block
  }

  private static renderStagesPanel(view: OverviewViewData): HTMLElement {
    const block = Dom.el('section', {
      role: 'tabpanel',
      'data-block-id': 'overview.stages',
      'data-evidence-meaning': OverviewWords.BLOCK_MEANING['overview.stages'],
    })
    if (view.timeByStage.length === 0) {
      block.appendChild(Dom.el('p', { class: 'tm-empty-note' }, OverviewWords.EMPTY_STAGES))
    } else {
      for (const s of view.timeByStage) {
        const widthPct = Math.max(2, Math.min(100, Math.round(s.share)))
        block.appendChild(Dom.el('div', {
          style: 'display: grid; grid-template-columns: 110px minmax(0, 1fr) 80px; gap: 12px; align-items: center; padding: 10px 0; border-bottom: 1px solid var(--hairline); font-size: 13px;',
        },
        Dom.el('span', { style: 'font-weight: 600;' }, s.stage),
        Dom.el('div', { class: 'tm-bar-track' },
          Dom.el('div', { class: 'tm-bar-fill', style: `width: ${widthPct}%;` })),
        Dom.el('span', { class: 'tm-muted', style: 'text-align: right; font-size: 12px; white-space: nowrap;' }, Format.duration(s.ms))))
      }
    }
    block.appendChild(Dom.el('div', { style: 'padding-top: 14px;' },
      Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('work', 'flow') }, 'Open flow ›')))
    return block
  }

  private static renderNextPanel(view: OverviewViewData): HTMLElement {
    const block = Dom.el('section', {
      role: 'tabpanel',
      'data-block-id': 'overview.next',
      'data-evidence-meaning': OverviewWords.BLOCK_MEANING['overview.next'],
    })
    if (view.whatToDoNext.length === 0) {
      block.appendChild(Dom.el('p', { class: 'tm-empty-note' }, OverviewWords.EMPTY_NEXT))
    } else {
      for (const opt of view.whatToDoNext) {
        block.appendChild(Dom.el('div', {
          style: 'display: grid; grid-template-columns: minmax(140px, 1.2fr) minmax(0, 2fr) auto; gap: 12px; align-items: baseline; padding: 14px 0; border-bottom: 1px solid var(--hairline); font-size: 13px;',
        },
        Dom.el('span', { style: 'font-weight: 600;' }, opt.title),
        Dom.el('span', { class: 'tm-muted' }, opt.summary),
        Dom.el('a', { class: 'tm-btn-link', href: opt.href, style: 'font-weight: 600; white-space: nowrap;' }, 'View fix ›')))
      }
    }
    return block
  }

  private static renderPathsPanel(view: OverviewViewData): HTMLElement {
    const block = Dom.el('section', {
      role: 'tabpanel',
      'data-block-id': 'overview.paths',
      'data-evidence-meaning': OverviewWords.BLOCK_MEANING['overview.paths'],
    })
    if (view.taskPaths.length === 0) {
      block.appendChild(Dom.el('p', { class: 'tm-empty-note' }, OverviewWords.EMPTY_PATHS))
    } else {
      for (const row of view.taskPaths) {
        const countLabel = `${row.count} ${row.count === 1 ? 'task' : 'tasks'}`
        block.appendChild(Dom.el('div', {
          style: 'display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 14px 0; border-bottom: 1px solid var(--hairline); font-size: 13px;',
        },
        Dom.el('span', {}, row.path),
        Dom.el('span', { class: 'tm-muted', style: 'font-size: 12px; white-space: nowrap;' }, countLabel)))
      }
    }
    block.appendChild(Dom.el('div', { style: 'padding-top: 14px;' },
      Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('work', 'paths') }, 'Open paths ›')))
    return block
  }

  private static renderLive(ctx: PageContext, view: OverviewViewData): HTMLElement {
    const judge = ctx.data.judge
    const col = Dom.el('div', { class: 'tm-ov-live', 'data-block-id': 'overview.live', 'data-evidence-meaning': V1.meaning.live },
      Dom.el('h3', { class: 'tm-ov-live-title' }, V1.live.title),
      Dom.el('p', { class: 'tm-ov-live-sub' }, V1.live.sub))
    const a = judge.answers
    if (!a || a.yes + a.no + a.unsure === 0) {
      // nothing checked yet: the answer row "Can I trust the AI check?" says so; the column is the radar alone
      Dom.clear(col)
    } else {
      const field = DotField.render({ yes: a.yes, no: a.no, unsure: a.unsure, label: V1.live.aria(a.yes, a.no, a.unsure) })
      col.appendChild(field.el)
      Motion.onVisible(field.el, () => field.play())
      col.appendChild(Dom.el('p', { class: 'tm-ov-live-counts' }, V1.live.counts(a.yes, a.no, a.unsure)))
      const tested = JudgeTrust.of(judge).tested
      const tone = tested === 'untested' ? 'warn' : tested === 'passed' ? 'good' : tested === 'failed' ? 'bad' : 'unknown'
      col.appendChild(Dom.el('a', { class: `tm-ov-live-trust tm-btn-link ${tone}`, href: ReportRouter.link('settings', 'judge') }, V1.live[tested]))
    }
    col.appendChild(OverviewPage.renderRadar(view))
    return col
  }

  private static renderRadar(view: OverviewViewData): HTMLElement {
    const scored = view.radar.filter((a) => a.value !== null).length
    const total = view.radar.length
    const hoverNote = Dom.el('p', {
      class: 'tm-radar-hover-def',
      'aria-live': 'polite',
    }, 'Hover an area to see what it measures.')

    const block = Dom.el('aside', {
      'data-block-id': 'overview.radar',
      'data-evidence-meaning': OverviewWords.BLOCK_MEANING['overview.radar'],
      class: 'tm-overview-radar',
    },
    Dom.el('h3', { style: 'margin: 0; font-size: 14px; font-weight: 700;' }, OverviewWords.RADAR_HEADING),
    MiniRadarSvg.render(view.radar, 380, undefined, {
      onHover: (pt) => {
        if (!pt) {
          hoverNote.textContent = 'Hover an area to see what it measures.'
          return
        }
        const scorePart = pt.value === null ? 'not enough data yet' : `${Math.round(pt.value)}/100`
        hoverNote.textContent = `${pt.label} (${scorePart}): ${pt.definition ?? ''}`
      },
    }),
    hoverNote)

    const footerRow = Dom.el('div', { class: 'tm-overview-radar-foot' })
    if (scored < total) {
      footerRow.appendChild(Dom.el('p', { class: 'tm-muted', style: 'margin: 0; font-size: 12px;' },
        OverviewWords.axesScoredNote(scored, total)))
    }
    footerRow.appendChild(Dom.el('a', { class: 'tm-btn-link', href: ReportRouter.link('score') }, OverviewWords.RADAR_LINK))
    block.appendChild(footerRow)
    return block
  }

  private static renderGoDeeper(): HTMLElement {
    const grid = Dom.el('div', { class: 'tm-grid-5', style: 'margin-top: 12px;' })
    for (const item of OverviewWords.DEEPER_LINKS) {
      grid.appendChild(Dom.el('a', { href: item.href, style: 'text-decoration: none; color: inherit; display: flex; flex-direction: column; gap: 4px;' },
        Dom.el('span', { style: 'font-size: 14px; font-weight: 600; color: var(--accent);' }, item.title),
        Dom.el('span', { class: 'tm-muted', style: 'font-size: 12px;' }, item.subtitle)))
    }
    return Dom.el('section', {
      'data-block-id': 'overview.deeper',
      'data-evidence-meaning': OverviewWords.BLOCK_MEANING['overview.deeper'],
    },
    Dom.el('h3', { style: 'margin: 0; font-size: 13px; font-weight: 700;' }, OverviewWords.DEEPER_HEADING),
    grid)
  }

  private static buildMarkdown(view: OverviewViewData, ctx: PageContext): string {
    const lines = [
      `# ${ctx.data.caseName || 'Tracemill Report'}`,
      '',
      view.headline,
      view.meta,
      '',
      '## Key numbers',
      ...view.kpis.map((k) => `- ${k.label}: ${k.value} (${k.trend})`),
      '',
      '## Needs attention',
      ...(view.needsAttention.length
        ? view.needsAttention.map((m) => `- ${m.title}: ${m.detail} (${m.stat})`)
        : ['None.']),
    ]
    return `${lines.join('\n')}\n`
  }

  private static copyWithFallback(text: string): void {
    if (typeof navigator !== 'undefined' && navigator?.clipboard && typeof navigator.clipboard.writeText === 'function') {
      HeaderMenus.copy(text)
      return
    }
    if (typeof document === 'undefined' || !document.body || typeof document.execCommand !== 'function') return
    const ta = Dom.el('textarea', { readonly: '', style: 'position: fixed; left: -9999px;' }) as HTMLTextAreaElement
    ta.value = text
    document.body.appendChild(ta)
    ta.select?.()
    try {
      document.execCommand('copy')
    } catch {
      /* ignore unavailable copy command */
    }
    ta.remove()
  }
}
