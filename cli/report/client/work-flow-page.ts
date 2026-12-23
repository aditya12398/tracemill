import { OVERVIEW_V1_WORDS } from './words/overview-v1-words'
import type { Fact, FactId } from '../facts/fact'
import { FactText } from './fact-text'
import { FactsView } from './facts-view'
import { FactWords } from './words/fact-words'
import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { GraphView, type ViewerData } from '../../viewer/client/graph-view'
import { ViewState, type Detail, type Layout } from '../../viewer/client/state'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { StepDetailDrawer } from './step-detail-drawer'
import { FLOW_MODE_LABELS, FLOW_WORDS, FlowText } from './words/flow-words'
import { WorkFlowModel, type FlowMode, type WorkFlowData } from './work-flow-model'

const BOX_X = 240
const BOX_W = 280
const BOX_H = 44
const BOX_GAP = 18
const PITCH = BOX_H + BOX_GAP
const START_Y = 16
const START_H = 26
const FIRST_BOX_Y = START_Y + START_H + 18
const SVG_W = 840
const MAX_FULL_STATES = 60
const MAX_FULL_TRANSITIONS = 60

interface FlowUiState {
  mode: FlowMode
  graphState: ViewState
}

/** Work → Flow page matching Penpot boards 07, 12, and 28. */
export class WorkFlowPage {
  private static readonly uiStates = new WeakMap<object, FlowUiState>()

  static render(host: HTMLElement, ctx: PageContext): void {
    let ui = WorkFlowPage.uiStates.get(ctx.state)
    if (!ui) {
      const graphState = new ViewState()
      graphState.layout = 'folded'
      graphState.detail = 'expanded'
      graphState.minEdgeShare = 0.05
      ui = { mode: 'loops', graphState }
      WorkFlowPage.uiStates.set(ctx.state, ui)
    }

    const data = WorkFlowModel.build(ctx.events, ctx.data.config)
    const requestedStepId = ctx.route.section === 'step' ? ctx.route.id : undefined
    const selectedStep = requestedStepId
      ? data.steps.find((s) => s.id === requestedStepId || s.label === requestedStepId) ?? null
      : null
    const stepNotFound = Boolean(requestedStepId && !selectedStep)

    const setMode = (mode: FlowMode): void => {
      ui.mode = mode
      ctx.rerender()
    }

    const page = Dom.el('section', {
      class: 'tm-flow-page',
      'data-evidence-meaning': 'work-flow-page',
      style: 'display: flex; flex-direction: column; gap: 16px;',
    })

    // Header row: takeaway + 3-way mode switch
    const headerLeft = Dom.el('div', {
      'data-evidence-meaning': 'flow-takeaway',
      style: 'min-width: 0; flex: 1 1 auto;',
    },
    Dom.el('h2', {
      class: 'tm-page-h',
      style: 'margin: 0 0 4px; font-size: 18px; font-weight: 700; color: var(--ink);',
    }, data.headline),
    Dom.el('p', {
      class: 'tm-page-sub',
      style: 'margin: 0; font-size: 13px; color: var(--muted);',
    }, ...FactText.nodes(data.subtitle, FactsView.of(ctx))))

    const modeSwitch = Dom.el('div', {
      class: 'tm-flow-modes',
      role: 'tablist',
      'aria-label': 'Flow view mode',
      'data-evidence-meaning': 'flow-mode-switch',
      style: 'display: flex; align-items: center; gap: 18px; flex: 0 0 auto;',
    })
    for (const mode of ['main', 'loops', 'full'] as const) {
      const active = ui.mode === mode
      const btn = Dom.el('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': String(active),
        'data-flow-mode': mode,
        style: active
          ? 'appearance: none; background: transparent; border: 0; border-bottom: 2px solid var(--accent); padding: 6px 2px; font-size: 13px; font-weight: 700; color: var(--accent); cursor: pointer; white-space: nowrap;'
          : 'appearance: none; background: transparent; border: 0; border-bottom: 2px solid transparent; padding: 6px 2px; font-size: 13px; font-weight: 400; color: var(--muted); cursor: pointer; white-space: nowrap;',
      }, FLOW_MODE_LABELS[mode])
      btn.addEventListener('click', () => setMode(mode))
      modeSwitch.appendChild(btn)
    }

    const headerRow = Dom.el('div', {
      style: 'display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 16px;',
    }, headerLeft, modeSwitch)
    page.appendChild(headerRow)

    if (ui.mode === 'full') {
      const { element, draw } = WorkFlowPage.renderFullGraph(data, ui.graphState, ctx, () => setMode('loops'))
      page.appendChild(element)
      host.appendChild(page)
      draw()
      return
    }

    const bodyGrid = Dom.el('div', {
      class: 'tm-grid-2',
      style: 'display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(300px, 1fr); gap: 24px; align-items: start;',
    })

    // Left column: top-to-bottom SVG diagram + legend
    const leftCol = Dom.el('div', {
      style: 'display: flex; flex-direction: column; gap: 12px; min-width: 0;',
    })
    leftCol.appendChild(Dom.el('p', {
      style: 'margin: 0; font-size: 12px; color: var(--muted);',
    }, FLOW_WORDS.directionHint))

    leftCol.appendChild(WorkFlowPage.renderDiagram(data, ui.mode, selectedStep?.id ?? null, ctx))
    leftCol.appendChild(WorkFlowPage.renderLegend(data.other ?? 0, data.otherFailed ?? 0, data.calls ?? null, data))
    bodyGrid.appendChild(leftCol)

    // Right column: sticky StepDetailDrawer OR What this diagram says
    const rightCol = Dom.el('div', { class: 'tm-sticky-panel', style: 'min-width: 0;' })
    if (selectedStep) {
      StepDetailDrawer.render(rightCol, selectedStep, () => {
        ctx.navigate(ReportRouter.link('work', 'flow'))
      })
    } else {
      rightCol.appendChild(WorkFlowPage.renderSummaryPanel(data, stepNotFound, () => setMode('full'), FactsView.of(ctx)))
    }
    bodyGrid.appendChild(rightCol)

    page.appendChild(bodyGrid)
    host.appendChild(page)
  }

  static renderDiagram(
    data: WorkFlowData,
    mode: 'main' | 'loops',
    selectedId: string | null,
    ctx: PageContext,
    /** the loop's share in words, when the events drawn are not the report's own and its facts do not describe them */
    loopShare?: string,
  ): HTMLElement {
    const wrap = Dom.el('div', {
      'data-evidence-meaning': 'flow-diagram',
      style: 'overflow-x: auto; background: var(--page);',
    })

    const count = data.steps.length
    const endY = FIRST_BOX_Y + count * PITCH + 6
    const svgH = Math.max(200, endY + START_H + 24)
    const svg = Dom.svg('svg', {
      viewBox: `0 0 ${SVG_W} ${svgH}`,
      width: String(SVG_W),
      height: String(svgH),
      role: 'img',
      'aria-label': 'Work flow diagram from top to bottom',
      style: 'display: block; max-width: 100%; height: auto;',
    })

    // Background click closes step detail
    const bg = Dom.svg('rect', {
      x: '0',
      y: '0',
      width: String(SVG_W),
      height: String(svgH),
      fill: 'var(--page)',
      'data-role': 'flow-bg',
      style: 'cursor: default;',
    })
    bg.addEventListener('click', () => {
      if (selectedId !== null) ctx.navigate(ReportRouter.link('work', 'flow'))
    })
    svg.appendChild(bg)

    if (count === 0) {
      const empty = Dom.svg('text', {
        x: String(SVG_W / 2),
        y: String(svgH / 2),
        'text-anchor': 'middle',
        fill: 'var(--muted)',
        'font-size': '13',
      })
      empty.appendChild(document.createTextNode(FLOW_WORDS.emptySubtitle))
      svg.appendChild(empty)
      wrap.appendChild(svg)
      return wrap
    }

    const pos = new Map<string, number>()
    data.steps.forEach((step, idx) => {
      pos.set(step.id, FIRST_BOX_Y + idx * PITCH)
    })

    // Loop band (only in With loops mode)
    if (mode === 'loops' && data.loopBand) {
      const fromY = pos.get(data.loopBand.from)
      const toY = pos.get(data.loopBand.to)
      if (fromY !== undefined && toY !== undefined) {
        const bandTop = Math.min(fromY, toY) - 10
        const bandBottom = Math.max(fromY, toY) + BOX_H + 10
        const bandH = bandBottom - bandTop
        svg.appendChild(Dom.svg('rect', {
          x: String(BOX_X - 18),
          y: String(bandTop),
          width: String(BOX_W + 36),
          height: String(bandH),
          rx: '8',
          fill: 'var(--loop-band)',
          'data-role': 'loop-band',
        }))
        const bandMidY = bandTop + bandH / 2
        const label = Dom.svg('text', {
          x: '12',
          y: String(bandMidY - 4),
          fill: 'var(--bad)',
          'font-size': '13',
          'font-weight': '700',
        })
        label.appendChild(document.createTextNode(data.loopBand.label))
        svg.appendChild(label)

        const pctText = Dom.svg('text', {
          x: '12',
          y: String(bandMidY + 14),
          fill: 'var(--bad)',
          'font-size': '12',
        })
        if (loopShare !== undefined) pctText.appendChild(document.createTextNode(loopShare))
        else for (const n of FactText.svgNodes(FactWords.loopBandShare(), FactsView.of(ctx))) pctText.appendChild(n)
        svg.appendChild(pctText)
      }
    }

    // Forward vertical spine edges
    const maxEdgeCount = Math.max(1, ...data.edges.filter((e) => !e.back).map((e) => e.count))
    const usuallyAfter = WorkFlowModel.usuallyAfter(data)
    const cx = BOX_X + BOX_W / 2
    WorkFlowPage.drawDownArrow(svg, cx, START_Y + START_H, FIRST_BOX_Y, 2)
    for (let i = 0; i < count - 1; i++) {
      const a = data.steps[i]
      const b = data.steps[i + 1]
      const e = data.edges.find((edge) => edge.from === a.id && edge.to === b.id && !edge.back)
      const weight = e ? Math.min(6, Math.max(2, Math.round((e.count / maxEdgeCount) * 6))) : 2
      const y1 = FIRST_BOX_Y + i * PITCH + BOX_H
      const y2 = FIRST_BOX_Y + (i + 1) * PITCH
      // no step ever went straight from a to b: a faint dashed spine, and what b usually follows (the same words as Overview)
      WorkFlowPage.drawDownArrow(svg, cx, y1, y2, weight, e === undefined)
      const from = usuallyAfter.get(b.id)
      if (e === undefined && from !== undefined) {
        const note = Dom.svg('text', { x: String(cx + 10), y: String((y1 + y2) / 2 + 4), class: 'tm-flow-after', fill: 'var(--muted)', 'font-size': '12' })
        note.appendChild(document.createTextNode(OVERVIEW_V1_WORDS.follows(from)))
        svg.appendChild(note)
      }
    }
    WorkFlowPage.drawDownArrow(svg, cx, FIRST_BOX_Y + (count - 1) * PITCH + BOX_H, endY, 2)

    // Start pill
    svg.appendChild(WorkFlowPage.pill(cx - 60, START_Y, 120, START_H, FLOW_WORDS.start, 'var(--good)'))

    // Step boxes
    for (const step of data.steps) {
      const y = pos.get(step.id)!
      const isSelected = step.id === selectedId
      // red means failed or looped, as the legend says
      const isProblem = WorkFlowModel.isProblem(step)
      const g = Dom.svg('g', {
        class: isSelected ? 'tm-flow-node selected' : 'tm-flow-node',
        'data-step-id': step.id,
        role: 'button',
        tabindex: '0',
        'aria-label': `${step.label}: ${FlowText.stepMeta(step.count, step.avgMs)}`,
        style: 'cursor: pointer;',
      })
      g.addEventListener('click', (ev) => {
        ev.stopPropagation()
        ctx.navigate(ReportRouter.link('work', 'step', step.id))
      })

      g.appendChild(Dom.svg('rect', {
        x: String(BOX_X),
        y: String(y),
        width: String(BOX_W),
        height: String(BOX_H),
        rx: '6',
        fill: isSelected ? 'var(--accent)' : isProblem ? 'var(--bad-fill)' : 'var(--node-fill)',
        stroke: isSelected ? 'var(--accent)' : isProblem ? 'var(--bad)' : 'var(--node-stroke)',
        'stroke-width': isSelected ? '2' : '1',
      }))

      const title = Dom.svg('text', {
        x: String(BOX_X + 16),
        y: String(y + 18),
        fill: isSelected ? 'var(--page)' : 'var(--ink)',
        'font-size': '14',
        'font-weight': '700',
      })
      title.appendChild(document.createTextNode(step.label))
      g.appendChild(title)

      const meta = Dom.svg('text', {
        x: String(BOX_X + 16),
        y: String(y + 35),
        fill: isSelected ? 'var(--page)' : 'var(--muted)',
        'font-size': '11',
      })
      meta.appendChild(document.createTextNode(FlowText.stepMeta(step.count, step.avgMs)))
      g.appendChild(meta)

      const failLine = FlowText.stepFailures(step.failed, step.loops)
      if (failLine) {
        const failText = Dom.svg('text', {
          x: String(BOX_X + BOX_W - 10),
          y: String(y + 18),
          'text-anchor': 'end',
          fill: isSelected ? 'var(--page)' : 'var(--bad)',
          'font-size': '11',
          'font-weight': '600',
        })
        failText.appendChild(document.createTextNode(failLine))
        g.appendChild(failText)
      }

      svg.appendChild(g)
    }

    // End pill
    svg.appendChild(WorkFlowPage.pill(cx - 60, endY, 120, START_H, FLOW_WORDS.end, 'var(--end-pill)'))

    // Dashed red back-arrows (ONLY in With loops mode)
    if (mode === 'loops') {
      const backs = data.edges.filter(WorkFlowModel.wentBack).slice(0, 6)
      const labels: Array<{ text: string; x: number; w: number; y: number; lo: number; hi: number }> = []
      // each line gets its own height on every box it touches, so two lines never share a segment or an arrowhead
      const touches = new Map<string, number>()
      for (const e of backs) for (const box of [e.from, e.to]) touches.set(box, (touches.get(box) ?? 0) + 1)
      const used = new Map<string, number>()
      const slot = (box: string, centre: number): number => {
        const n = touches.get(box) ?? 1
        const k = used.get(box) ?? 0
        used.set(box, k + 1)
        const step = Math.min(10, (BOX_H - 16) / Math.max(1, n - 1))
        return n === 1 ? centre : centre - (step * (n - 1)) / 2 + step * k
      }
      backs.forEach((edge, idx) => {
        const yFrom = pos.get(edge.from)
        const yTo = pos.get(edge.to)
        if (yFrom === undefined || yTo === undefined) return
        const laneX = BOX_X + BOX_W + 34 + idx * 42
        const sy = slot(edge.from, yFrom + BOX_H / 2)
        const ey = slot(edge.to, yTo + BOX_H / 2)
        const d = `M ${BOX_X + BOX_W} ${sy} L ${laneX} ${sy} L ${laneX} ${ey} L ${BOX_X + BOX_W + 6} ${ey}`

        svg.appendChild(Dom.svg('path', {
          d,
          fill: 'none',
          stroke: 'var(--bad)',
          'stroke-width': '1.5',
          'stroke-dasharray': '5 4',
          'data-edge-kind': 'back',
          'data-from': edge.from,
          'data-to': edge.to,
        }))

        // Arrow head pointing left into the target box
        svg.appendChild(Dom.svg('polygon', {
          points: `${BOX_X + BOX_W},${ey} ${BOX_X + BOX_W + 8},${ey - 4} ${BOX_X + BOX_W + 8},${ey + 4}`,
          fill: 'var(--bad)',
          'data-edge-kind': 'back-head',
        }))

        const text = FlowText.backArrow(edge.count)
        labels.push({ text, x: laneX + 5, w: text.length * 6.2 + 8, y: (sy + ey) / 2, lo: ey + 8, hi: sy - 8 })
      })

      // labels last, on a page-coloured backing, so no dashed line runs through one; each is nudged
      // down (within its own lane's span) until it clears every label already placed
      const placed: Array<{ x: number; w: number; y: number }> = []
      const hits = (l: { x: number; w: number }, y: number): boolean =>
        placed.some((q) => l.x < q.x + q.w + 4 && q.x < l.x + l.w + 4 && Math.abs(q.y - y) < 17)
      for (const l of labels) {
        let y = Math.max(l.lo, Math.min(l.hi, l.y))
        for (let step = 0; step < 40 && hits(l, y); step++) {
          const down = l.y + (step + 1) * 9
          const up = l.y - (step + 1) * 9
          if (down <= l.hi && !hits(l, down)) { y = down; break }
          if (up >= l.lo && !hits(l, up)) { y = up; break }
        }
        placed.push({ x: l.x, w: l.w, y })
        svg.appendChild(Dom.svg('rect', {
          x: String(l.x - 3),
          y: String(y - 10),
          width: String(l.w),
          height: '14',
          rx: '2',
          fill: 'var(--page)',
          'data-role': 'back-label-bg',
        }))
        const lbl = Dom.svg('text', {
          x: String(l.x),
          y: String(y + 1),
          fill: 'var(--bad)',
          'font-size': '11',
          'data-role': 'back-label',
        })
        lbl.appendChild(document.createTextNode(l.text))
        svg.appendChild(lbl)
      }

      // Numbered callout markers matching sidebar callouts when summary panel is shown
      if (selectedId === null) {
        WorkFlowPage.drawMarkers(svg, data, pos)
      }
    }

    wrap.appendChild(svg)
    return wrap
  }

  private static drawMarkers(svg: SVGElement, data: WorkFlowData, pos: Map<string, number>): void {
    const markerAt = (x: number, y: number, num: number): void => {
      svg.appendChild(Dom.svg('circle', {
        cx: String(x),
        cy: String(y),
        r: '9',
        fill: 'var(--accent)',
      }))
      const t = Dom.svg('text', {
        x: String(x),
        y: String(y + 4),
        'text-anchor': 'middle',
        fill: 'var(--page)',
        'font-size': '11',
        'font-weight': '700',
      })
      t.appendChild(document.createTextNode(String(num)))
      svg.appendChild(t)
    }

    const editY = pos.get('Edits code') ?? pos.get('Runs tests')
    const testY = pos.get('Runs tests')
    const commitY = pos.get('Commits')
    for (const c of data.callouts) {
      if (c.href.includes('filter=loop') && editY !== undefined) markerAt(BOX_X - 28, editY + 8, c.num)
      else if (c.href.includes('filter=failed') && testY !== undefined) markerAt(BOX_X + BOX_W + 22, testY + 8, c.num)
      else if (c.href.includes('filter=after-commit') && commitY !== undefined) markerAt(BOX_X + BOX_W + 58, commitY + 8, c.num)
    }
  }

  /** faint: no step went straight this way, so the line is dashed and grey and only keeps the order readable */
  private static drawDownArrow(svg: SVGElement, cx: number, y1: number, y2: number, width: number, faint = false): void {
    const lineEnd = Math.max(y1, y2 - 6)
    const colour = faint ? 'var(--muted)' : 'var(--asagi)'
    svg.appendChild(Dom.svg('line', {
      x1: String(cx),
      y1: String(y1),
      x2: String(cx),
      y2: String(lineEnd),
      stroke: colour,
      'stroke-width': String(faint ? 1.5 : width),
      ...(faint ? { 'stroke-dasharray': '4 4', 'data-faint': 'true' } : {}),
    }))
    svg.appendChild(Dom.svg('polygon', {
      points: `${cx - 5},${lineEnd} ${cx + 5},${lineEnd} ${cx},${y2}`,
      fill: colour,
    }))
  }

  private static pill(x: number, y: number, w: number, h: number, label: string, fill: string): SVGElement {
    const g = Dom.svg('g', {})
    g.appendChild(Dom.svg('rect', {
      x: String(x),
      y: String(y),
      width: String(w),
      height: String(h),
      rx: '13',
      fill,
    }))
    const t = Dom.svg('text', {
      x: String(x + w / 2),
      y: String(y + h / 2 + 4),
      'text-anchor': 'middle',
      fill: 'var(--page)',
      'font-size': '12',
      'font-weight': '700',
    })
    t.appendChild(document.createTextNode(label))
    g.appendChild(t)
    return g
  }

  private static renderLegend(other: number, otherFailed = 0, calls: number | null = null, data?: WorkFlowData): HTMLElement {
    const dot = (color: string, label: string): HTMLElement =>
      Dom.el('span', { style: 'display: inline-flex; align-items: center; gap: 5px; margin-left: 10px;' },
        Dom.el('span', {
          style: `display: inline-block; width: 8px; height: 8px; border-radius: 999px; background: ${color};`,
        }),
        label)

    return Dom.el('div', {
      'data-evidence-meaning': 'flow-legend',
      style: 'display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--muted); padding-top: 8px;',
    },
    Dom.el('div', {}, FLOW_WORDS.legendEdges),
    Dom.el('div', {}, FlowText.legendSteps(other, otherFailed, calls)),
    ...(data && data.agentMs > 0 ? [Dom.el('div', {}, `${FlowText.shareBase(data.agentMs)} ${FlowText.shareRest(data.agentMs, data.restMs)}`)] : []),
    Dom.el('div', { style: 'display: flex; flex-wrap: wrap; align-items: center;' },
      FLOW_WORDS.legendBar,
      dot('var(--node-stroke)', FLOW_WORDS.levels.low),
      dot('var(--bad)', FLOW_WORDS.levels.high)))
  }

  private static renderSummaryPanel(data: WorkFlowData, stepNotFound: boolean, onOpenFull: () => void, facts: ReadonlyMap<FactId, Fact>): HTMLElement {
    const panel = Dom.el('aside', {
      'data-evidence-meaning': 'flow-summary-panel',
      style: 'background: transparent; border-left: 1px solid var(--hairline); padding: 4px 0 4px 24px; display: flex; flex-direction: column; gap: 14px;',
    })

    if (stepNotFound) {
      panel.appendChild(Dom.el('div', {
        class: 'tm-banner',
        role: 'status',
        'data-evidence-meaning': 'step-not-found-notice',
      }, FLOW_WORDS.stepNotFound))
    }

    panel.appendChild(Dom.el('h3', {
      style: 'margin: 0; font-size: 15px; font-weight: 700; color: var(--ink);',
    }, FLOW_WORDS.panelTitle))

    for (const c of data.callouts) {
      const badge = Dom.el('span', {
        style: 'display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 999px; background: var(--accent); color: var(--page); font-size: 11px; font-weight: 700; flex: 0 0 auto; margin-top: 2px;',
      }, String(c.num))

      const body = Dom.el('div', { style: 'display: flex; flex-direction: column; gap: 4px; min-width: 0;' },
        FactText.el('strong', { style: 'font-size: 14px; font-weight: 600; color: var(--ink);' }, c.title, facts),
        FactText.el('span', { style: 'font-size: 12px; color: var(--muted);' }, c.detail, facts),
        Dom.el('a', {
          href: c.href,
          style: 'font-size: 13px; font-weight: 600; color: var(--accent); text-decoration: none; margin-top: 2px;',
        }, c.linkLabel))

      panel.appendChild(Dom.el('div', {
        'data-evidence-meaning': 'flow-callout',
        style: 'display: flex; gap: 10px; padding-bottom: 12px; border-bottom: 1px solid var(--hairline);',
      }, badge, body))
    }

    panel.appendChild(Dom.el('p', {
      style: 'margin: 0; font-size: 12px; color: var(--muted);',
    }, FLOW_WORDS.pickBoxHint))

    const openBtn = Dom.el('button', {
      type: 'button',
      'data-control': 'open-full-state-graph',
      style: 'appearance: none; background: transparent; border: 0; padding: 0; text-align: left; color: var(--accent); font-size: 13px; font-weight: 600; cursor: pointer;',
    }, FLOW_WORDS.openFullLink)
    openBtn.addEventListener('click', onOpenFull)

    panel.appendChild(Dom.el('div', {
      'data-evidence-meaning': 'full-state-graph-info',
      style: 'padding-top: 12px; border-top: 1px solid var(--hairline); display: flex; flex-direction: column; gap: 6px;',
    },
    Dom.el('strong', { style: 'font-size: 13px; font-weight: 700; color: var(--ink);' }, FLOW_WORDS.aboutFullTitle),
    Dom.el('p', { style: 'margin: 0; font-size: 12px; color: var(--muted);' }, FLOW_WORDS.aboutFullBody),
    openBtn))

    return panel
  }

  private static renderFullGraph(
    data: WorkFlowData,
    graphState: ViewState,
    ctx: PageContext,
    onBack: () => void,
  ): { element: HTMLElement; draw: () => void } {
    const wrap = Dom.el('section', {
      class: 'tm-full-graph',
      'data-evidence-meaning': 'full-state-graph',
    })

    const backBtn = Dom.el('button', {
      type: 'button',
      class: 'tm-btn-subtle',
      'data-flow-mode': 'loops',
    }, FLOW_WORDS.backToLoops)
    backBtn.addEventListener('click', onBack)

    wrap.appendChild(Dom.el('div', {
      style: 'display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;',
    },
    Dom.el('h3', { style: 'margin: 0; font-size: 16px; font-weight: 700; color: var(--ink);' }, FLOW_WORDS.fullGraphHeading),
    backBtn))

    wrap.appendChild(Dom.el('p', {
      style: 'margin: 0; font-size: 13px; color: var(--muted);',
    }, FLOW_WORDS.fullGraphIntro))

    const canvas = Dom.el('div', { class: 'tm-full-graph-canvas' })
    const side = Dom.el('aside', { class: 'tm-full-graph-node-panel tm-sticky-panel' })
    const controls = Dom.el('div', { class: 'tm-full-graph-controls' })
    let sideTab: 'inspector' | 'summary' = 'inspector'

    const viewerData: ViewerData = {
      events: ctx.events,
      log: ctx.data.events,
      config: ctx.data.config,
      dismissed: ctx.data.dismissed,
      applied: ctx.data.applied,
      sessionNames: ctx.data.sessionNames,
      sessionBranches: ctx.data.sessionBranches,
      caseName: ctx.data.caseName,
    }

    const { states, transitions, prunedCount, minEdgeShare } = data.stateSummary

    const renderSide = (model: ReturnType<GraphView['render']>): void => {
      Dom.clear(side)
      const tabBar = Dom.el('div', { class: 'tm-full-graph-side-tabs', role: 'tablist' })
      const inspBtn = Dom.el('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': String(sideTab === 'inspector'),
        class: sideTab === 'inspector' ? 'tm-pop-tab active' : 'tm-pop-tab',
      }, 'Node detail')
      inspBtn.addEventListener('click', () => {
        sideTab = 'inspector'
        renderSide(model)
      })
      const sumBtn = Dom.el('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': String(sideTab === 'summary'),
        class: sideTab === 'summary' ? 'tm-pop-tab active' : 'tm-pop-tab',
      }, `States (${states.length})`)
      sumBtn.addEventListener('click', () => {
        sideTab = 'summary'
        renderSide(model)
      })
      tabBar.appendChild(inspBtn)
      tabBar.appendChild(sumBtn)
      side.appendChild(tabBar)

      if (sideTab === 'summary') {
        const scrollBox = Dom.el('div', { class: 'tm-full-graph-scroll-box' })
        scrollBox.appendChild(Dom.el('p', { class: 'tm-score-note', style: 'margin: 0 0 8px;' },
          `${states.length} states, ${transitions.length} shown, ${prunedCount} pruned <${Math.round(minEdgeShare * 100)}%.`))
        scrollBox.appendChild(Dom.el('h4', { class: 'tm-side-subhead' }, FLOW_WORDS.statesHeading))
        for (const s of states.slice(0, MAX_FULL_STATES)) {
          scrollBox.appendChild(Dom.el('div', { class: 'tm-side-list-row' },
            Dom.el('span', { style: 'color: var(--ink);' }, s.helper ? `${s.label} (${FLOW_WORDS.helperBadge})` : s.label),
            Dom.el('span', { class: 'tm-mono tm-muted' }, String(s.count))))
        }
        scrollBox.appendChild(Dom.el('h4', { class: 'tm-side-subhead', style: 'margin-top: 12px;' }, FLOW_WORDS.transitionsHeading))
        for (const t of transitions.slice(0, MAX_FULL_TRANSITIONS)) {
          scrollBox.appendChild(Dom.el('div', { class: 'tm-side-list-row' },
            Dom.el('span', { style: 'color: var(--ink);' }, `${t.from} → ${t.to}`),
            Dom.el('span', { class: 'tm-mono tm-muted', style: 'white-space: nowrap;' }, `${t.count} (${Math.round(t.share * 100)}%)`)))
        }
        side.appendChild(scrollBox)
        return
      }

      const picked = graphState.selected ? model.graph.nodes.find((n) => n.id === graphState.selected) : null
      if (!picked) {
        side.appendChild(Dom.el('strong', { style: 'font-size: 14px; color: var(--ink);' }, 'Pick a state'))
        side.appendChild(Dom.el('p', { style: 'margin: 0; font-size: 12px; color: var(--muted);' },
          'Select any node in the graph to inspect its event count, duration, failures, and loops.'))
        side.appendChild(Dom.el('div', { class: 'tm-event-kv' },
          Dom.el('span', { class: 'tm-event-k' }, 'States'),
          Dom.el('span', { class: 'tm-event-v tm-mono' }, Format.count(states.length)),
          Dom.el('span', { class: 'tm-event-k' }, 'Transitions'),
          Dom.el('span', { class: 'tm-event-v tm-mono' }, Format.count(transitions.length)),
          Dom.el('span', { class: 'tm-event-k' }, 'Pruned'),
          Dom.el('span', { class: 'tm-event-v tm-mono' }, Format.count(prunedCount))))
        return
      }
      const label = GraphView.name(picked.label)
      side.appendChild(Dom.el('strong', { style: 'font-size: 15px; color: var(--ink);' }, label))
      side.appendChild(Dom.el('div', { class: 'tm-event-kv' },
        Dom.el('span', { class: 'tm-event-k' }, 'Events'),
        Dom.el('span', { class: 'tm-event-v tm-mono' }, Format.count(picked.count)),
        Dom.el('span', { class: 'tm-event-k' }, 'Mean step time'),
        Dom.el('span', { class: 'tm-event-v tm-mono' }, Format.duration(picked.meanMs)),
        Dom.el('span', { class: 'tm-event-k' }, 'Failed'),
        Dom.el('span', { class: picked.failed > 0 ? 'tm-event-v tm-mono tm-bad' : 'tm-event-v tm-mono' }, String(picked.failed)),
        Dom.el('span', { class: 'tm-event-k' }, 'Went back'),
        Dom.el('span', { class: picked.loops > 0 ? 'tm-event-v tm-mono tm-bad' : 'tm-event-v tm-mono' }, String(picked.loops))))
      const members = model.members.get(picked.id) ?? []
      if (members.length > 0) {
        side.appendChild(Dom.el('div', { style: 'font-size: 12px; color: var(--muted);' },
          `Steps: ${members.join(', ')}`))
      }
      side.appendChild(Dom.el('a', {
        class: 'tm-btn-link',
        href: ReportRouter.link('work', 'tasks', undefined, { step: label }),
      }, 'Open matching tasks ›'))
    }

    let zoom = 1
    const zoomLabel = Dom.el('span', { class: 'tm-zoom-label tm-mono' }, '100%')
    const applyZoom = (): void => {
      zoomLabel.textContent = `${Math.round(zoom * 100)}%`
      const svg = canvas.querySelector?.('.graph-svg') as SVGElement | null
      if (!svg) return
      if (Math.abs(zoom - 1) < 0.01) {
        canvas.removeAttribute('data-zoomed')
        svg.removeAttribute('style')
        return
      }
      const vb = svg.getAttribute('viewBox') ?? ''
      const parts = vb.trim().split(/\s+/).map(Number)
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        canvas.setAttribute('data-zoomed', 'true')
        const w = Math.round(parts[2] * zoom)
        const h = Math.round(parts[3] * zoom)
        svg.setAttribute('style', `width:${w}px;height:${h}px;max-width:none;max-height:none;`)
      }
    }

    const redraw = (): void => {
      canvas.setAttribute('data-graph-layout', graphState.layout)
      const model = new GraphView(graphState, viewerData).render(canvas)
      applyZoom()
      if (graphState.selected) sideTab = 'inspector'
      renderSide(model)
    }

    graphState.clearListeners()
    graphState.on(redraw)

    const makeGroup = <T extends string | number>(
      groupLabel: string,
      options: Array<[T, string]>,
      current: () => T,
      apply: (val: T) => void,
    ): HTMLElement => {
      const wrapGroup = Dom.el('div', { class: 'tm-full-graph-group' }, Dom.el('span', {}, groupLabel))
      const btns = options.map(([val, label]) => {
        const btn = Dom.el('button', {
          type: 'button',
          class: current() === val ? 'tm-btn-subtle active' : 'tm-btn-subtle',
        }, label)
        btn.addEventListener('click', () => {
          apply(val)
          for (const [b, v] of btns) b.setAttribute('class', current() === v ? 'tm-btn-subtle active' : 'tm-btn-subtle')
        })
        wrapGroup.appendChild(btn)
        return [btn, val] as const
      })
      return wrapGroup
    }

    controls.appendChild(makeGroup<Layout>('Layout', [['folded', 'Folded'], ['flat', 'Flat'], ['flow', 'Classic flow']], () => graphState.layout, (v) => graphState.set({ layout: v })))
    controls.appendChild(makeGroup<Detail>('Detail', [['simple', 'Simple'], ['expanded', 'All groups'], ['all', 'Every step']], () => graphState.detail, (v) => graphState.set({ detail: v })))
    controls.appendChild(makeGroup<number>('Edges', [[0.05, 'Main paths'], [0, 'All edges']], () => graphState.minEdgeShare, (v) => graphState.set({ minEdgeShare: v })))

    const zoomOutBtn = Dom.el('button', { type: 'button', class: 'tm-btn-subtle', 'data-control': 'zoom-out', 'aria-label': 'Zoom out' }, '−')
    zoomOutBtn.addEventListener('click', () => {
      zoom = Math.max(0.5, Math.round((zoom - 0.25) * 100) / 100)
      applyZoom()
    })
    const zoomResetBtn = Dom.el('button', { type: 'button', class: 'tm-btn-subtle', 'data-control': 'zoom-reset', 'aria-label': 'Reset zoom' }, zoomLabel)
    zoomResetBtn.addEventListener('click', () => {
      zoom = 1
      applyZoom()
    })
    const zoomInBtn = Dom.el('button', { type: 'button', class: 'tm-btn-subtle', 'data-control': 'zoom-in', 'aria-label': 'Zoom in' }, '+')
    zoomInBtn.addEventListener('click', () => {
      zoom = Math.min(3, Math.round((zoom + 0.25) * 100) / 100)
      applyZoom()
    })
    const zoomGroup = Dom.el('div', { class: 'tm-full-graph-group tm-zoom-group', role: 'group', 'aria-label': 'Graph zoom' },
      Dom.el('span', { 'aria-hidden': 'true' }, 'Zoom'),
      zoomOutBtn, zoomResetBtn, zoomInBtn)

    wrap.appendChild(Dom.el('div', { class: 'tm-full-graph-bar' }, controls, zoomGroup))
    wrap.appendChild(Dom.el('div', { class: 'tm-full-graph-layout' }, canvas, side))

    wrap.appendChild(Dom.el('p', {
      style: 'margin: 0; font-size: 12px; color: var(--muted);',
    }, FLOW_WORDS.fullGraphLimitation))

    return { element: wrap, draw: redraw }
  }
}
