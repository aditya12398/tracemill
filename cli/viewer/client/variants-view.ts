import { Dom } from './dom'
import { Router } from './router'
import { FlagsView } from './flags-view'
import { Format } from './format'
import { ENDINGS, TaskEndings, type Ending } from '../../../hooks/process/analysis/task-endings'
import { GraphView, type ViewerData } from './graph-view'
import type { ViewState } from './state'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import { type Flag, type FlagInput } from '../../../hooks/process/analysis/flags'
import { LoopFlag } from '../../../hooks/process/analysis/loop-flag'
import { ReworkFlag } from '../../../hooks/process/analysis/rework-flag'
import { TraceBuilder } from '../../../hooks/process/analysis/trace-builder'
import { Variants, type Variant } from '../../../hooks/process/analysis/variants'

const PAGE = 25
const SELECTED = '#2F4B6E'
/** this many paths taken once are a long tail worth folding away */
const FOLD_ONCE = 10
/** fewer tasks than this and a share would say more than the numbers can */
const ENOUGH = 10

export class VariantsView {
  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  render(into: HTMLElement): void {
    Dom.clear(into)
    const events = this.state.run === null ? this.data.events : this.data.events.filter((e) => e.run_id === this.state.run)
    const mapper = ActivityMapper.shared(this.data.config.mapping)
    const tasks = TraceBuilder.build(events, 'task')
    const variants = Variants.of(tasks, mapper, 'group')
    if (variants.length === 0) into.appendChild(Dom.el('p', { class: 'empty' }, 'No variants in this view.'))
    else {
      const endings = TaskEndings.of(this.data.log ?? this.data.events, mapper)
      into.appendChild(VariantsView.ended(TaskEndings.count(endings, tasks.map((t) => t.id))))
      into.appendChild(this.list(variants, endings))
    }
    const input: FlagInput = { traces: [...tasks, ...TraceBuilder.build(events, 'run')], allEvents: events, mapper, config: this.data.config }
    into.appendChild(VariantsView.flags([...LoopFlag.find(input), ...ReworkFlag.find(input)]))
  }

  /** the whole view's endings, which also says what each colour means */
  private static ended(n: Record<Ending, number>): HTMLElement {
    const total = n.corrected + n.failing + n.committed + n.none
    return Dom.el('div', { class: 'endings' },
      Dom.el('p', { class: 'headline' }, `${n.committed} of ${total} task${total === 1 ? '' : 's'} ended in a commit. ${n.corrected} corrected, ${n.failing} left failing.`),
      Dom.el('p', { class: 'ending-keys' }, ...ENDINGS.map(([id, label]) => Dom.el('span', { class: 'ending-key' }, Dom.el('span', { class: `ending-swatch ${id}` }), `${label} ${n[id]}`))))
  }

  private static how(endings: Map<string, Ending>, v: Variant): HTMLElement {
    if (v.count < ENOUGH) return Dom.el('span', { class: 'ending-how ending-few' }, `${v.count} task${v.count === 1 ? '' : 's'}: too few to judge`)
    const n = TaskEndings.count(endings, v.traceIds)
    const words = `${n.corrected} corrected · ${n.failing} failing · ${n.committed} committed`
    const parts = ENDINGS.filter(([id]) => n[id] > 0).map(([id]) => Dom.el('span', { class: `ending-part ${id}`, style: `flex-grow: ${n[id]}` }))
    return Dom.el('span', { class: 'ending-how', title: `${words} · ${n.none} no signal` }, Dom.el('span', { class: 'ending-bar' }, ...parts), Dom.el('span', { class: 'ending-words muted' }, words))
  }

  private list(variants: Variant[], endings: Map<string, Ending>): HTMLElement {
    const max = Math.max(0, ...variants.map((v) => v.count))
    const body = Dom.el('div', { class: 'variants-body' })
    const head = Dom.el('div', { class: 'variants-head' }, Dom.el('span', {}, 'Path'), Dom.el('span', {}, 'Tasks'), Dom.el('span', {}, 'Mean time'), Dom.el('span', {}, 'How they ended'))
    let shown = PAGE
    const repeated = variants.filter((v) => v.count > 1)
    const once = variants.length - repeated.length
    const folds = repeated.length > 0 && once >= FOLD_ONCE
    const draw = (): void => {
      Dom.clear(body)
      const listed = folds && !this.state.showOnce ? repeated : variants
      for (const v of listed.slice(0, shown)) {
        const share = max === 0 ? 0 : (v.count / max) * 100
        const selected = VariantsView.same(this.state.selectedVariant, v.path)
        const label: Record<string, string> = selected ? { class: 'variant-path', style: `color: ${SELECTED}` } : { class: 'variant-path' }
        const row = Dom.el('div', { class: 'variant' },
          Dom.el('span', { class: 'variant-bar', style: `width: ${share}%` }),
          Dom.el('span', label, v.path.map(GraphView.words).join(' › ')),
          Dom.el('span', { class: 'num' }, String(v.count)),
          Dom.el('span', { class: 'num' }, GraphView.duration(v.meanMs)),
          VariantsView.how(endings, v))
        row.addEventListener('click', () => {
          this.state.set({ selectedVariant: selected ? null : v.path })
          draw()
        })
        body.appendChild(row)
        if (selected) body.appendChild(Dom.el('a', { class: 'link variant-show', href: Router.link('graph') }, 'Show this path on the graph'))
      }
      if (folds) {
        const tail = Dom.el('button', { type: 'button', class: 'link', 'data-control': 'show-once' }, this.state.showOnce ? 'Hide paths taken once' : `Show ${once} paths taken once`)
        tail.addEventListener('click', () => {
          this.state.showOnce = !this.state.showOnce
          draw()
        })
        body.appendChild(tail)
      }
      if (shown < listed.length) {
        const more = Dom.el('span', { class: 'link' }, 'Show more')
        more.addEventListener('click', () => {
          shown += PAGE
          draw()
        })
        body.appendChild(more)
      }
    }
    draw()
    return Dom.el('div', { class: 'variants' }, head, body)
  }

  private static same(selected: string[] | null, path: string[]): boolean {
    return selected !== null && selected.length === path.length && selected.every((id, i) => id === path[i])
  }

  private static flags(flags: Flag[]): HTMLElement {
    const section = Dom.el('section', { class: 'flags' }, Dom.el('h3', { class: 'muted' }, 'Rework and loops'))
    if (flags.length === 0) section.appendChild(Dom.el('p', { class: 'empty' }, 'None'))
    for (const f of flags) {
      const kind = f.kind === 'loop' ? 'Loop' : 'Rework'
      section.appendChild(Dom.el('div', { class: 'flag' }, Dom.el('span', { class: 'muted' }, kind), Format.flagLabel(f.label), Dom.el('span', { class: 'num' }, FlagsView.measure(f))))
    }
    return section
  }
}
