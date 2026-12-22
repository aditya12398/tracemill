import { Dom } from '../../viewer/client/dom'
import type { AxisId } from '../../score/axis-id'

export interface RadarPoint {
  axis: AxisId
  label: string
  value: number | null
  usual: number | null
  trust?: string
  selected?: boolean
  note?: string
  definition?: string
}

export interface RadarOptions {
  detailed?: boolean
  onHover?: (point: RadarPoint | null) => void
}

/** Pure SVG 6-axis radar chart (reused by Overview mini radar and Score full Penpot-matched radar). */
export class MiniRadarSvg {
  static render(axes: RadarPoint[], size = 240, onSelect?: (axis: AxisId) => void, options?: RadarOptions): SVGElement {
    const detailed = Boolean(options?.detailed)
    const padX = detailed ? 96 : 44
    const padY = detailed ? 48 : 0
    const vbW = size + padX * 2
    const vbH = size + padY * 2
    const cx = vbW / 2
    const cy = vbH / 2
    const r = detailed ? size * 0.36 : size * 0.34
    const count = Math.max(axes.length, 3)
    const angle = (i: number): number => (-Math.PI / 2) + (i * 2 * Math.PI) / count
    const pt = (i: number, pct: number): [number, number] => [
      cx + Math.cos(angle(i)) * r * (Math.max(0, Math.min(100, pct)) / 100),
      cy + Math.sin(angle(i)) * r * (Math.max(0, Math.min(100, pct)) / 100),
    ]
    const polyPoints = (vals: (number | null)[]): string =>
      vals.map((v, i) => pt(i, v ?? 0).map((n) => n.toFixed(1)).join(',')).join(' ')

    const svg = Dom.svg('svg', {
      viewBox: `0 0 ${vbW} ${vbH}`,
      width: String(vbW),
      height: String(vbH),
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

    const toneFor = (v: number | null): string => {
      if (v === null) return 'var(--muted)'
      if (v >= 70) return 'var(--good)'
      if (v >= 55) return 'var(--warn)'
      return 'var(--bad)'
    }

    axes.forEach((a, i) => {
      const [dx, dy] = pt(i, a.value ?? 0)
      const dotColor = detailed ? toneFor(a.value) : (a.value === null ? 'var(--muted)' : 'var(--accent)')
      const dot = Dom.svg('circle', {
        cx: dx.toFixed(1),
        cy: dy.toFixed(1),
        r: a.selected ? '6' : (a.value === null ? '3.5' : '4.5'),
        fill: a.value === null ? 'var(--page)' : dotColor,
        stroke: dotColor,
        'stroke-width': a.selected ? '2' : '1.5',
        class: onSelect ? 'tm-radar-dot clickable' : 'tm-radar-dot',
      })
      const dotTip = Dom.svg('title', {})
      const defSuffix = a.definition ? ` — ${a.definition}` : ''
      const tipText = a.value === null
        ? `${a.label}: ${a.note ?? 'not enough data yet'}${defSuffix}`
        : `${a.label}: ${Math.round(a.value)}/100${a.usual !== null ? ` (usual ${Math.round(a.usual)})` : ''}${a.trust ? ` · ${a.trust}` : ''}${defSuffix}`
      dotTip.appendChild(document.createTextNode(tipText))
      dot.appendChild(dotTip)
      if (options?.onHover) {
        dot.addEventListener('mouseenter', () => options.onHover?.(a))
        dot.addEventListener('mouseleave', () => options.onHover?.(null))
      }
      if (onSelect) {
        dot.addEventListener('click', () => onSelect(a.axis))
      }
      svg.appendChild(dot)

      // labels sit outside the outer ring, clear of a dot at 100 (pt() stops at the ring, so not through it)
      const cos = Math.cos(angle(i))
      const sin = Math.sin(angle(i))
      const gap = detailed ? r * 0.32 : 14
      const lx = cx + cos * (r + gap)
      const ly = cy + sin * (r + gap) + (detailed ? 0 : sin * 4)
      const anchor = Math.abs(cos) < 0.2 ? 'middle' : cos > 0 ? 'start' : 'end'

      if (!detailed) {
        const g = Dom.svg('g', {
          class: onSelect || options?.onHover ? 'tm-radar-label clickable' : 'tm-radar-label',
        })
        const labelTip = Dom.svg('title', {})
        labelTip.appendChild(document.createTextNode(tipText))
        g.appendChild(labelTip)
        const text = Dom.svg('text', {
          x: lx.toFixed(1),
          y: ly.toFixed(1),
          'text-anchor': anchor,
          'dominant-baseline': 'middle',
          fill: a.value === null ? 'var(--muted)' : 'var(--ink)',
          'font-size': size >= 280 ? '12.5' : '11',
        })
        text.appendChild(document.createTextNode(a.label))
        g.appendChild(text)
        if (options?.onHover) {
          g.addEventListener('mouseenter', () => options.onHover?.(a))
          g.addEventListener('mouseleave', () => options.onHover?.(null))
          g.setAttribute('tabindex', '0')
          g.addEventListener('focus', () => options.onHover?.(a))
          g.addEventListener('blur', () => options.onHover?.(null))
        }
        if (onSelect) {
          g.setAttribute('tabindex', '0')
          g.setAttribute('role', 'button')
          g.addEventListener('click', () => onSelect(a.axis))
        }
        svg.appendChild(g)
        return
      }

      const group = Dom.svg('g', {
        class: onSelect ? (a.selected ? 'tm-radar-label clickable selected' : 'tm-radar-label clickable') : 'tm-radar-label',
        ...(onSelect ? { tabindex: '0', role: 'button', 'data-axis-node': a.axis, 'aria-label': tipText } : {}),
      })
      const gTip = Dom.svg('title', {})
      gTip.appendChild(document.createTextNode(tipText))
      group.appendChild(gTip)

      const nameY = ly - 16
      const nameEl = Dom.svg('text', {
        x: lx.toFixed(1),
        y: nameY.toFixed(1),
        'text-anchor': anchor,
        'dominant-baseline': 'middle',
        fill: a.selected ? 'var(--accent)' : 'var(--ink)',
        'font-size': '12.5',
        'font-weight': '600',
      })
      nameEl.appendChild(document.createTextNode(a.label))
      group.appendChild(nameEl)

      if (a.value !== null) {
        const valEl = Dom.svg('text', {
          x: lx.toFixed(1),
          y: (ly + 4).toFixed(1),
          'text-anchor': anchor,
          'dominant-baseline': 'middle',
          fill: toneFor(a.value),
          'font-size': '20',
          'font-weight': '700',
        })
        valEl.appendChild(document.createTextNode(String(Math.round(a.value))))
        group.appendChild(valEl)
      }

      const subText = a.value === null ? (a.note ?? 'not enough data yet') : (a.trust ?? '')
      if (subText) {
        const subEl = Dom.svg('text', {
          x: lx.toFixed(1),
          y: (a.value === null ? ly + 2 : ly + 20).toFixed(1),
          'text-anchor': anchor,
          'dominant-baseline': 'middle',
          fill: 'var(--muted)',
          'font-size': '10.5',
        })
        subEl.appendChild(document.createTextNode(subText))
        group.appendChild(subEl)
      }

      if (options?.onHover) {
        group.addEventListener('mouseenter', () => options.onHover?.(a))
        group.addEventListener('mouseleave', () => options.onHover?.(null))
      }
      if (onSelect) {
        group.addEventListener('click', () => onSelect(a.axis))
      }
      svg.appendChild(group)
    })

    return svg
  }
}
