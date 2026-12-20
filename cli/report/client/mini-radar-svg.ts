import { Dom } from '../../viewer/client/dom'
import type { AxisId } from '../../score/axis-id'

export interface RadarPoint {
  axis: AxisId
  label: string
  value: number | null
  usual: number | null
}

/** Pure SVG 6-axis radar chart (reused by Overview mini radar and Score full radar). */
export class MiniRadarSvg {
  static render(axes: RadarPoint[], size = 240, onSelect?: (axis: AxisId) => void): SVGElement {
    const cx = size / 2
    const cy = size / 2
    const r = size * 0.34
    const count = Math.max(axes.length, 3)
    const angle = (i: number): number => (-Math.PI / 2) + (i * 2 * Math.PI) / count
    const pt = (i: number, pct: number): [number, number] => [
      cx + Math.cos(angle(i)) * r * (Math.max(0, Math.min(100, pct)) / 100),
      cy + Math.sin(angle(i)) * r * (Math.max(0, Math.min(100, pct)) / 100),
    ]
    const polyPoints = (vals: (number | null)[]): string =>
      vals.map((v, i) => pt(i, v ?? 0).map((n) => n.toFixed(1)).join(',')).join(' ')

    const svg = Dom.svg('svg', {
      viewBox: `0 0 ${size} ${size}`,
      width: String(size),
      height: String(size),
      role: 'img',
      'aria-label': `Score radar: ${axes.map((a) => `${a.label} ${a.value === null ? 'not enough data yet' : Math.round(a.value)}`).join(', ')}`,
      class: 'tm-radar-svg',
    })
    const title = Dom.svg('title', {})
    title.appendChild(document.createTextNode('Score by area radar chart'))
    svg.appendChild(title)

    for (const ring of [25, 50, 75, 100]) {
      const pts = axes.map((_, i) => pt(i, ring).map((n) => n.toFixed(1)).join(',')).join(' ')
      svg.appendChild(Dom.svg('polygon', { points: pts, fill: 'none', stroke: 'var(--hairline)', 'stroke-width': '1' }))
    }
    axes.forEach((_, i) => {
      const [x2, y2] = pt(i, 100)
      svg.appendChild(Dom.svg('line', { x1: cx.toFixed(1), y1: cy.toFixed(1), x2: x2.toFixed(1), y2: y2.toFixed(1), stroke: 'var(--hairline)', 'stroke-width': '1' }))
    })

    if (axes.some((a) => a.usual !== null)) {
      svg.appendChild(Dom.svg('polygon', {
        points: polyPoints(axes.map((a) => a.usual)),
        fill: 'none',
        stroke: 'var(--muted)',
        'stroke-width': '1.5',
        'stroke-dasharray': '4 3',
      }))
    }
    if (axes.some((a) => a.value !== null)) {
      svg.appendChild(Dom.svg('polygon', {
        points: polyPoints(axes.map((a) => a.value)),
        fill: 'var(--accent)',
        'fill-opacity': '0.16',
        stroke: 'var(--accent)',
        'stroke-width': '2',
      }))
    }

    axes.forEach((a, i) => {
      const [dx, dy] = pt(i, a.value ?? 0)
      const dot = Dom.svg('circle', {
        cx: dx.toFixed(1),
        cy: dy.toFixed(1),
        r: a.value === null ? '3.5' : '4',
        fill: a.value === null ? 'var(--page)' : 'var(--accent)',
        stroke: a.value === null ? 'var(--muted)' : 'var(--accent)',
        'stroke-width': '1.5',
      })
      svg.appendChild(dot)

      const [lx, ly] = pt(i, 124)
      const text = Dom.svg('text', {
        x: lx.toFixed(1),
        y: ly.toFixed(1),
        'text-anchor': 'middle',
        'dominant-baseline': 'middle',
        fill: a.value === null ? 'var(--muted)' : 'var(--ink)',
        'font-size': size >= 280 ? '12' : '11',
        class: onSelect ? 'tm-radar-label clickable' : 'tm-radar-label',
      })
      text.appendChild(document.createTextNode(a.label))
      if (onSelect) {
        text.setAttribute('tabindex', '0')
        text.setAttribute('role', 'button')
        text.addEventListener('click', () => onSelect(a.axis))
      }
      svg.appendChild(text)
    })

    return svg
  }
}
