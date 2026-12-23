import { Dom } from './dom'
import { Router } from './router'
import { ENDINGS, TaskEndings, type Ending } from '../../../hooks/process/analysis/task-endings'
import { GraphView, type ViewerData } from './graph-view'
import type { ViewState } from './state'
import { ActivityMapper } from '../../../hooks/process/activity-map'
import type { FlagInput } from '../../../hooks/process/analysis/flags'
import { LoopFlag } from '../../../hooks/process/analysis/loop-flag'
import { ReworkFlag } from '../../../hooks/process/analysis/rework-flag'
import { TraceBuilder, type Trace } from '../../../hooks/process/analysis/trace-builder'
import { TaskRounds } from '../../../hooks/process/analysis/task-rounds'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'
import type { ProcessEvent } from '../../../hooks/process/event'
import { Variants, type Variant } from '../../../hooks/process/analysis/variants'

const PAGE = 25
const SELECTED = '#2F4B6E'
/** this many paths taken once are a long tail worth folding away */
const FOLD_ONCE = 10
/** fewer tasks than this and a share would say more than the numbers can */
const ENOUGH = 10
const EXAMPLES = 10
const TITLE_MAX = 60
const WHAT = 'A task starts at your prompt and ends at the next one. Its path is what was done in between. Tasks done the same way share a row.'

export class VariantsView {
  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  render(into: HTMLElement): void {
    Dom.clear(into)
    const key = this.state.variantPaths === 'key'
    const events = this.state.run === null ? this.data.events : this.data.events.filter((e) => e.run_id === this.state.run)
    const mapper = ActivityMapper.shared(this.data.config.mapping)
    const tasks = TraceBuilder.build(events, 'task')
    const variants = key ? Variants.key(tasks, mapper) : Variants.of(tasks, mapper, 'group', true)
    if (variants.length === 0) into.appendChild(Dom.el('p', { class: 'empty' }, 'No variants in this view.'))
    else {
      const endings = TaskEndings.of(this.data.log ?? this.data.events, mapper)
      into.appendChild(VariantsView.ended(TaskEndings.count(endings, tasks.map((t) => t.id))))
      into.appendChild(Dom.el('p', { class: 'muted-note variants-what' }, WHAT))
      into.appendChild(this.choice(into))
      into.appendChild(this.list(variants, endings, key, tasks, mapper))
    }
    const input: FlagInput = { traces: [...tasks, ...TraceBuilder.build(events, 'run')], allEvents: events, mapper, config: this.data.config }
    const found = LoopFlag.find(input).length + ReworkFlag.find(input).length
    if (found) into.appendChild(Dom.el('a', { class: 'link variants-findings', href: Router.link('flags') }, `${found} rework and loop finding${found === 1 ? '' : 's'} on Flags`))
  }

  /** the switch between key steps and every step, with what the one shown leaves out */
  private choice(into: HTMLElement): HTMLElement {
    const chosen = this.state.variantPaths
    const button = (value: ViewState['variantPaths'], label: string): HTMLElement => {
      const el = Dom.el('button', { type: 'button', class: chosen === value ? 'chip on' : 'chip', 'data-control': `paths:${value}`, 'aria-pressed': String(chosen === value) }, label)
      el.addEventListener('click', () => {
        this.state.variantPaths = value
        this.render(into)
      })
      return el
    }
    const left = chosen === 'key'
      ? 'Paths compare changing, testing and committing only. Repeats count once.'
      : 'Stage changes and back-to-back repeats are left out when paths are compared.'
    return Dom.el('div', { class: 'path-choice' }, button('key', 'Key steps'), button('detailed', 'Detailed'), Dom.el('span', { class: 'muted-note' }, left))
  }

  /** the whole view's endings, which also says what each colour means */
  private static ended(n: Record<Ending, number>): HTMLElement {
    const total = n.corrected + n.failing + n.committed + n.passed + n.none
    return Dom.el('div', { class: 'endings' },
      Dom.el('p', { class: 'headline' }, `${n.committed} of ${total} task${total === 1 ? '' : 's'} ended in a commit with nothing left failing. ${n.passed} ended on passing tests with no commit. ${n.corrected} corrected, ${n.failing} ended with a failing test or step.`),
      Dom.el('p', { class: 'ending-keys' }, ...ENDINGS.map(([id, label]) => Dom.el('span', { class: 'ending-key' }, Dom.el('span', { class: `ending-swatch ${id}` }), `${label} ${n[id]}`))))
  }

  private static how(endings: Map<string, Ending>, v: Variant): HTMLElement {
    if (v.count < ENOUGH) return Dom.el('span', { class: 'ending-how ending-few' }, `${v.count} task${v.count === 1 ? '' : 's'}: too few to judge`)
    const n = TaskEndings.count(endings, v.traceIds)
    const words = `${n.corrected} corrected · ${n.failing} failing · ${n.committed} committed${n.passed > 0 ? ` · ${n.passed} tests passed` : ''}`
    const parts = ENDINGS.filter(([id]) => n[id] > 0).map(([id]) => Dom.el('span', { class: `ending-part ${id}`, style: `flex-grow: ${n[id]}` }))
    return Dom.el('span', { class: 'ending-how', title: `${words} · ${n.none} no commit or test` }, Dom.el('span', { class: 'ending-bar' }, ...parts), Dom.el('span', { class: 'ending-words muted' }, words))
  }

  private list(variants: Variant[], endings: Map<string, Ending>, key: boolean, tasks: Trace[], mapper: ActivityMapper): HTMLElement {
    const byId = new Map(tasks.map((t) => [t.id, t]))
    const prompts = VariantsView.prompts(this.data.log ?? this.data.events)
    const body = Dom.el('div', { class: 'variants-body' })
    const head = Dom.el('div', { class: 'variants-head' }, Dom.el('span', {}, 'Path, and a task that took it'), Dom.el('span', {}, 'Tasks'), Dom.el('span', {}, 'Mean time'), Dom.el('span', {}, 'Went round again'), Dom.el('span', {}, 'How they ended'))
    let shown = PAGE
    const repeated = variants.filter((v) => v.count > 1)
    const once = variants.length - repeated.length
    const folds = repeated.length > 0 && once >= FOLD_ONCE
    const draw = (): void => {
      Dom.clear(body)
      const listed = folds && !this.state.showOnce ? repeated : variants
      for (const v of listed.slice(0, shown)) {
        const selected = VariantsView.same(this.state.selectedVariant, v.path)
        const label: Record<string, string> = selected ? { class: 'variant-path', style: `color: ${SELECTED}` } : { class: 'variant-path' }
        const row = Dom.el('div', { class: key ? 'variant plain' : 'variant' },
          Dom.el('div', { class: 'variant-what' },
            Dom.el('span', label, v.path.map(GraphView.words).join(' › ') || 'No change, test or commit'),
            VariantsView.examples(v, prompts)),
          Dom.el('span', { class: 'num' }, String(v.count)),
          Dom.el('span', { class: 'num' }, GraphView.duration(v.meanMs)),
          VariantsView.again(v.traceIds.map((id) => byId.get(id)!), mapper),
          VariantsView.how(endings, v))
        // the graph draws every step, so only a detailed path can be shown on it
        if (!key) row.addEventListener('click', () => {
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

  private static again(tasks: Trace[], mapper: ActivityMapper): HTMLElement {
    const words = TaskRounds.say(tasks, mapper)
    return Dom.el('span', { class: words === 'none' ? 'variant-again muted' : 'variant-again round' }, words)
  }

  /** each task's first prompt, from the whole log: a filter may leave it out */
  private static prompts(events: ProcessEvent[]): Map<string, { text: string; id: string }> {
    const out = new Map<string, { text: string; id: string }>()
    for (const e of events) {
      if (e.event_type === 'user_prompt' && e.intent !== '' && !out.has(TaskTags.key(e))) out.set(TaskTags.key(e), { text: e.intent, id: e.id })
    }
    return out
  }

  private static examples(v: Variant, prompts: Map<string, { text: string; id: string }>): HTMLElement {
    const found = v.traceIds.flatMap((id) => prompts.get(id) ?? [])
    if (found.length === 0) return Dom.el('span', { class: 'variant-none muted' }, 'no prompt recorded')
    const links = found.slice(0, EXAMPLES).map((p) => Dom.el('a', { class: 'link', href: Router.link('event', p.id) }, p.text))
    const more = found.length > EXAMPLES ? [Dom.el('span', { class: 'muted-note' }, `and ${found.length - EXAMPLES} more on the Timeline`)] : []
    const box = Dom.el('details', { class: 'variant-tasks' }, Dom.el('summary', {}, `e.g. “${VariantsView.short(found[0].text)}”`), ...links, ...more)
    // opening the tasks is not picking the path
    box.addEventListener('click', (e) => e.stopPropagation())
    return box
  }

  private static short(text: string): string {
    return text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX - 1)}…` : text
  }
}
