import { Dom } from '../../viewer/client/dom'
import { FactText } from './fact-text'
import { FactsView } from './facts-view'
import type { FlowLook } from './flow-look'
import type { PageContext } from './page-registry'
import { ReportRouter } from './report-router'
import { WorkFlowModel, type WorkFlowData } from './work-flow-model'
import { FactWords } from './words/fact-words'
import { FLOW_WORDS, FlowText } from './words/flow-words'
import { OVERVIEW_V1_WORDS } from './words/overview-v1-words'

interface BackLine {
  edge: WorkFlowData['edges'][number]
  sy: number
  ey: number
  laneX: number
}

/** The top-to-bottom picture of the work, drawn in the look its page asks for. */
export class FlowDiagram {
  static render(
    look: FlowLook,
    data: WorkFlowData,
    mode: 'main' | 'loops',
    selectedId: string | null,
    ctx: PageContext,
    /** the loop's share in words, when the events drawn are not the report's own and its facts do not describe them */
    loopShare?: string,
  ): HTMLElement {
    const wrap = Dom.el('div', {
      'data-evidence-meaning': 'flow-diagram',
      ...(look.className ? { class: look.className } : {}),
      style: 'overflow-x: auto; background: var(--page);',
    })

    const { boxX, boxW, boxH, pitch, startY, startH, firstBoxY } = look
    const count = data.steps.length
    const endY = firstBoxY + count * pitch + look.endGap
    const svgH = Math.max(200, endY + startH + look.bottom)
    const pos = new Map<string, number>()
    data.steps.forEach((step, idx) => {
      pos.set(step.id, firstBoxY + idx * pitch)
    })
    const backs = mode === 'loops' ? FlowDiagram.backLines(data, look, pos) : []
    const svgW = Math.max(look.width, ...backs.map((b) => b.laneX + 90))
    const svg = Dom.svg('svg', {
      viewBox: `0 0 ${svgW} ${svgH}`,
      width: String(svgW),
      height: String(svgH),
      role: 'img',
      'aria-label': 'Work flow diagram from top to bottom',
      style: look.svgStyle(svgH),
      ...look.svgAttrs,
    })

    // Background click closes step detail
    const bg = Dom.svg('rect', {
      x: '0',
      y: '0',
      width: String(svgW),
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
        x: String(svgW / 2),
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

    // Loop band (only in With loops mode)
    if (mode === 'loops' && data.loopBand) {
      const fromY = pos.get(data.loopBand.from)
      const toY = pos.get(data.loopBand.to)
      if (fromY !== undefined && toY !== undefined) {
        const bandTop = Math.min(fromY, toY) - 10
        const bandBottom = Math.max(fromY, toY) + boxH + 10
        const bandH = bandBottom - bandTop
        svg.appendChild(Dom.svg('rect', {
          x: String(boxX - 18),
          y: String(bandTop),
          width: String(boxW + 36),
          height: String(bandH),
          rx: '8',
          fill: 'var(--loop-band)',
          'data-role': 'loop-band',
        }))
        const bandMidY = bandTop + bandH / 2
        const label = Dom.svg('text', {
          x: String(look.bandLabelX),
          y: String(bandMidY + (look.shareUnderBand ? -4 : 5)),
          fill: 'var(--bad)',
          'font-size': String(look.bandSize),
          'font-weight': '700',
        })
        label.appendChild(document.createTextNode(data.loopBand.label))
        svg.appendChild(label)

        if (look.shareUnderBand) {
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
    }

    // Forward vertical spine edges
    const maxEdgeCount = Math.max(1, ...data.edges.filter((e) => !e.back).map((e) => e.count))
    const usuallyAfter = WorkFlowModel.usuallyAfter(data)
    const cx = boxX + boxW / 2
    FlowDiagram.drawDownArrow(svg, cx, startY + startH, firstBoxY, 2)
    for (let i = 0; i < count - 1; i++) {
      const a = data.steps[i]
      const b = data.steps[i + 1]
      const e = data.edges.find((edge) => edge.from === a.id && edge.to === b.id && !edge.back)
      const weight = e ? Math.min(6, Math.max(2, Math.round((e.count / maxEdgeCount) * 6))) : 2
      const y1 = firstBoxY + i * pitch + boxH
      const y2 = firstBoxY + (i + 1) * pitch
      // no step ever went straight from a to b: a faint dashed spine, and what b usually follows (the same words as Overview)
      FlowDiagram.drawDownArrow(svg, cx, y1, y2, weight, e === undefined)
      const from = usuallyAfter.get(b.id)
      if (e === undefined && from !== undefined) {
        const note = Dom.svg('text', { x: String(cx + 10), y: String((y1 + y2) / 2 + 4), class: 'tm-flow-after', fill: 'var(--muted)', 'font-size': String(look.noteSize) })
        note.appendChild(document.createTextNode(OVERVIEW_V1_WORDS.follows(from)))
        svg.appendChild(note)
      }
    }
    FlowDiagram.drawDownArrow(svg, cx, firstBoxY + (count - 1) * pitch + boxH, endY, 2)

    // Start pill
    svg.appendChild(FlowDiagram.pill(look, cx - 60, startY, FLOW_WORDS.start, 'var(--good)'))

    // Step boxes
    for (const step of data.steps) {
      const y = pos.get(step.id)!
      const isSelected = step.id === selectedId
      const filled = isSelected && !look.barWhenSelected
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
        x: String(boxX),
        y: String(y),
        width: String(boxW),
        height: String(boxH),
        rx: '6',
        fill: filled ? 'var(--accent)' : isProblem ? 'var(--bad-fill)' : 'var(--node-fill)',
        stroke: filled ? 'var(--accent)' : isProblem ? 'var(--bad)' : 'var(--node-stroke)',
        'stroke-width': filled ? '2' : '1',
      }))
      if (isSelected && look.barWhenSelected) {
        g.appendChild(Dom.svg('rect', { x: String(boxX), y: String(y + 1), width: '4', height: String(boxH - 2), fill: 'var(--accent)', 'data-role': 'picked-bar' }))
      }

      const title = Dom.svg('text', {
        x: String(boxX + 16),
        y: String(y + look.titleY),
        fill: filled ? 'var(--page)' : isSelected ? 'var(--accent)' : 'var(--ink)',
        'font-size': String(look.titleSize),
        'font-weight': '700',
      })
      title.appendChild(document.createTextNode(step.label))
      g.appendChild(title)

      const meta = Dom.svg('text', {
        x: String(boxX + 16),
        y: String(y + look.metaY),
        fill: filled ? 'var(--page)' : 'var(--muted)',
        'font-size': String(look.metaSize),
      })
      meta.appendChild(document.createTextNode(FlowText.stepMeta(step.count, step.avgMs)))
      g.appendChild(meta)

      const failLine = FlowText.stepFailures(step.failed, step.loops)
      if (failLine) {
        const failText = Dom.svg('text', {
          x: String(boxX + boxW - 10),
          y: String(y + look.titleY),
          'text-anchor': 'end',
          fill: filled ? 'var(--page)' : 'var(--bad)',
          'font-size': String(look.metaSize),
          'font-weight': '600',
        })
        failText.appendChild(document.createTextNode(failLine))
        g.appendChild(failText)
      }

      svg.appendChild(g)
    }

    // End pill
    svg.appendChild(FlowDiagram.pill(look, cx - 60, endY, FLOW_WORDS.end, 'var(--end-pill)'))

    // Dashed red back-arrows (ONLY in With loops mode)
    if (mode === 'loops') {
      const labels: Array<{ text: string; x: number; w: number; y: number; lo: number; hi: number; bold: boolean }> = []
      const busiest = Math.max(0, ...backs.map((b) => b.edge.count))
      backs.forEach(({ edge, sy, ey, laneX }) => {
        const d = `M ${boxX + boxW} ${sy} L ${laneX} ${sy} L ${laneX} ${ey} L ${boxX + boxW + 6} ${ey}`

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
          points: `${boxX + boxW},${ey} ${boxX + boxW + 8},${ey - 4} ${boxX + boxW + 8},${ey + 4}`,
          fill: 'var(--bad)',
          'data-edge-kind': 'back-head',
        }))

        const text = look.backLabel(edge.count)
        labels.push({ text, x: laneX + look.labelGap, w: text.length * look.charWidth + 8, y: (sy + ey) / 2, lo: ey + 8, hi: sy - 8, bold: look.boldBusiest && edge.count === busiest })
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
          y: String(y - look.metaSize + 1),
          width: String(l.w),
          height: String(look.metaSize + 3),
          rx: '2',
          fill: 'var(--page)',
          'data-role': 'back-label-bg',
        }))
        const lbl = Dom.svg('text', {
          x: String(l.x),
          y: String(y + 1),
          fill: 'var(--bad)',
          'font-size': String(look.metaSize),
          ...(l.bold ? { 'font-weight': '700' } : {}),
          'data-role': 'back-label',
        })
        lbl.appendChild(document.createTextNode(l.text))
        svg.appendChild(lbl)
      }

      // Numbered callout markers matching sidebar callouts when summary panel is shown
      if (look.markers && selectedId === null) {
        FlowDiagram.drawMarkers(svg, data, pos, look)
      }
    }

    wrap.appendChild(svg)
    return wrap
  }

  private static drawMarkers(svg: SVGElement, data: WorkFlowData, pos: Map<string, number>, { boxX, boxW }: FlowLook): void {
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
      if (c.href.includes('filter=loop') && editY !== undefined) markerAt(boxX - 28, editY + 8, c.num)
      else if (c.href.includes('filter=failed') && testY !== undefined) markerAt(boxX + boxW + 22, testY + 8, c.num)
      else if (c.href.includes('filter=after-commit') && commitY !== undefined) markerAt(boxX + boxW + 58, commitY + 8, c.num)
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

  private static pill(look: FlowLook, x: number, y: number, label: string, fill: string): SVGElement {
    const g = Dom.svg('g', {})
    g.appendChild(Dom.svg('rect', {
      x: String(x),
      y: String(y),
      width: '120',
      height: String(look.startH),
      rx: '13',
      fill,
    }))
    const t = Dom.svg('text', {
      x: String(x + 60),
      y: String(y + look.startH / 2 + 4),
      'text-anchor': 'middle',
      fill: 'var(--page)',
      'font-size': String(look.pillSize),
      'font-weight': '700',
    })
    t.appendChild(document.createTextNode(label))
    g.appendChild(t)
    return g
  }

  /**
   * Each go-back line with its own height on every box it touches, so two lines never share a segment or an arrowhead.
   * With packed lanes, lines whose heights do not overlap share one lane, the shortest first.
   */
  private static backLines(data: WorkFlowData, look: FlowLook, pos: Map<string, number>): BackLine[] {
    const edges = data.edges.filter(WorkFlowModel.wentBack).slice(0, 6)
    const touches = new Map<string, number>()
    for (const e of edges) for (const box of [e.from, e.to]) touches.set(box, (touches.get(box) ?? 0) + 1)
    const used = new Map<string, number>()
    const slot = (box: string, centre: number): number => {
      const n = touches.get(box) ?? 1
      const k = used.get(box) ?? 0
      used.set(box, k + 1)
      const step = Math.min(10, (look.boxH - 16) / Math.max(1, n - 1))
      return n === 1 ? centre : centre - (step * (n - 1)) / 2 + step * k
    }
    const lines: BackLine[] = []
    edges.forEach((edge, idx) => {
      const yFrom = pos.get(edge.from)
      const yTo = pos.get(edge.to)
      if (yFrom === undefined || yTo === undefined) return
      const laneX = look.boxX + look.boxW + look.laneStart + idx * look.laneStep
      lines.push({ edge, sy: slot(edge.from, yFrom + look.boxH / 2), ey: slot(edge.to, yTo + look.boxH / 2), laneX })
    })
    if (!look.packLanes) return lines
    const lanes: BackLine[][] = []
    const low = (l: BackLine): number => Math.min(l.sy, l.ey)
    const high = (l: BackLine): number => Math.max(l.sy, l.ey)
    for (const line of [...lines].sort((a, b) => high(a) - low(a) - (high(b) - low(b)))) {
      let k = lanes.findIndex((lane) => lane.every((o) => high(o) < low(line) || high(line) < low(o)))
      if (k < 0) k = lanes.push([]) - 1
      lanes[k]!.push(line)
      line.laneX = look.boxX + look.boxW + look.laneStart + k * look.laneStep
    }
    return lines
  }
}
