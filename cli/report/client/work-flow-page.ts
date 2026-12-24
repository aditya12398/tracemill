import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { GraphView, type ViewerData } from '../../viewer/client/graph-view'
import { ViewState, type Detail, type Layout } from '../../viewer/client/state'
import { FactText } from './fact-text'
import { FactsView } from './facts-view'
import { FlowDiagram } from './flow-diagram'
import { FlowFindings } from './flow-findings'
import { FlowHowPanel } from './flow-how-panel'
import { FlowLook } from './flow-look'
import { FlowPickedStep } from './flow-picked-step'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { AnswerHeader } from './ui/answer-header'
import { SidePanel } from './ui/side-panel'
import { FLOW_MODE_LABELS, FLOW_PAGE_WORDS as W, FLOW_WORDS } from './words/flow-words'
import { WorkFlowModel, type FlowMode, type WorkFlowData } from './work-flow-model'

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
    })

    // Header row: question, answer and the 3-way mode switch
    const modeSwitch = Dom.el('div', {
      class: 'tm-flow-modes',
      role: 'tablist',
      'aria-label': 'Flow view mode',
      'data-evidence-meaning': 'flow-mode-switch',
    })
    for (const mode of ['main', 'loops', 'full'] as const) {
      const btn = Dom.el('button', {
        type: 'button',
        role: 'tab',
        class: ui.mode === mode ? 'tm-flow-mode active' : 'tm-flow-mode',
        'aria-selected': String(ui.mode === mode),
        'data-flow-mode': mode,
      }, FLOW_MODE_LABELS[mode])
      btn.addEventListener('click', () => setMode(mode))
      modeSwitch.appendChild(btn)
    }
    page.appendChild(Dom.el('div', { class: 'tm-page-top', 'data-evidence-meaning': 'flow-takeaway' },
      AnswerHeader.render({ question: W.question, headline: data.headline }),
      modeSwitch))

    if (ui.mode === 'full') {
      const { element, draw } = WorkFlowPage.renderFullGraph(data, ui.graphState, ctx, () => setMode('loops'))
      page.appendChild(element)
      host.appendChild(page)
      draw()
      return
    }

    page.setAttribute('class', 'tm-flow-page tm-locked')
    const facts = FactsView.of(ctx)
    const how = SidePanel.trigger('how', W.howLink, () => ({
      title: W.howTitle,
      body: FlowHowPanel.body(data, facts, () => {
        SidePanel.close()
        setMode('full')
      }),
    }))
    const left = Dom.el('div', { class: 'tm-flow-left' },
      FlowDiagram.render(FlowLook.PAGE, data, ui.mode, selectedStep?.id ?? null, ctx),
      Dom.el('div', { class: 'tm-flow-legend', 'data-evidence-meaning': 'flow-legend' },
        Dom.el('span', { class: 'tm-flow-key next' }, W.legendNext),
        Dom.el('span', { class: 'tm-flow-key back' }, W.legendBack),
        how))

    const right = Dom.el('div', { class: 'tm-flow-side tm-scroll-own', 'data-evidence-meaning': 'flow-summary-panel' })
    if (stepNotFound) {
      right.appendChild(Dom.el('div', {
        class: 'tm-banner',
        role: 'status',
        'data-evidence-meaning': 'step-not-found-notice',
      }, FLOW_WORDS.stepNotFound))
    }
    // the first finding says what the line under the headline says; where it cannot, the line stays
    if (!data.callouts[0]?.finding?.also) right.appendChild(FactText.el('p', { class: 'tm-flow-sub' }, data.subtitle, facts))
    for (const finding of FlowFindings.render(data.callouts, facts)) right.appendChild(finding)
    if (selectedStep) {
      right.appendChild(FlowPickedStep.render(data, selectedStep, () => {
        ctx.navigate(ReportRouter.link('work', 'flow'))
      }))
    }

    page.appendChild(Dom.el('div', { class: 'tm-flow-cols' }, left, right))
    host.appendChild(page)
  }

  /** the diagram as two harness columns show it side by side */
  static renderDiagram(
    data: WorkFlowData,
    mode: 'main' | 'loops',
    selectedId: string | null,
    ctx: PageContext,
    /** the loop's share in words, when the events drawn are not the report's own and its facts do not describe them */
    loopShare?: string,
  ): HTMLElement {
    return FlowDiagram.render(FlowLook.COMPARE, data, mode, selectedId, ctx, loopShare)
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
