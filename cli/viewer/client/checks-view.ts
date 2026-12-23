import { Dom } from './dom'
import type { ViewerData } from './graph-view'
import { Router } from './router'
import type { ViewState } from './state'
import { Conformance, type Breach, type RuleResult } from '../../../hooks/process/conformance/conformance'
import { TaskTags } from '../../../hooks/process/analysis/task-tags'

const SHOWN = 3
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const HOW = 'Turn rules off or add your own under "rules" in ~/.claude/pipeline/process-config.json'

/** How often each way of working held, and the tasks where it did not. */
export class ChecksView {
  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  /** judged on whole tasks, then narrowed to the tasks the page shows */
  static results(data: ViewerData): RuleResult[] {
    const all = Conformance.of(data.log ?? data.events, data.config)
    if (data.log === undefined || data.log.length === data.events.length) return all
    const shown = new Map<string, boolean>(data.events.map((e) => [TaskTags.key(e), true]))
    return all.map((r) => {
      const broken = r.broken.filter((b) => shown.has(b.key))
      const gone = r.broken.length - broken.length
      return { ...r, broken, applies: r.applies - gone }
    })
  }

  static sentence(results: RuleResult[]): string {
    const applies = results.reduce((n, r) => n + r.applies, 0)
    const held = results.reduce((n, r) => n + r.held, 0)
    return applies === 0 ? 'No rule had anything to check here.' : `The rules held in ${Math.round((100 * held) / applies)}% of their checks. A check is one rule on one task.`
  }

  render(into: HTMLElement): void {
    Dom.clear(into)
    const results = ChecksView.results(this.data)
    into.appendChild(Dom.el('section', { class: 'checks' },
      Dom.el('p', { class: 'headline' }, ChecksView.sentence(results)),
      ...results.map((r) => this.row(r)),
      Dom.el('p', { class: 'muted-note' }, HOW)))
  }

  private row(r: RuleResult): HTMLElement {
    const list = Dom.el('div', { class: 'breaches' })
    let all = false
    const draw = (): void => {
      Dom.clear(list)
      for (const b of all ? r.broken : r.broken.slice(0, SHOWN)) list.appendChild(this.breach(b))
      if (!all && r.broken.length > SHOWN) {
        const more = Dom.el('button', { type: 'button', class: 'link' }, `${r.broken.length - SHOWN} more`)
        more.addEventListener('click', () => {
          all = true
          draw()
        })
        list.appendChild(more)
      }
    }
    draw()
    const share = r.applies === 0 ? 0 : (100 * r.held) / r.applies
    const head = [
      Dom.el('span', { class: 'rule-say' }, Dom.el('span', { class: 'rule-name' }, r.name), Dom.el('span', { class: 'muted-note' }, r.builtIn ? 'Built in' : 'Yours, from process-config.json')),
      Dom.el('span', { class: 'rule-track' }, Dom.el('span', { class: 'rule-bar', style: `width: ${share}%` })),
      Dom.el('span', { class: 'rule-count num' }, r.applies === 0 ? 'Nothing to check yet' : `${r.held} of ${r.applies} tasks`),
      Dom.el('span', { class: 'rule-broke' }, r.broken.length ? `${r.broken.length} broke it` : ''),
    ]
    if (r.broken.length === 0) return Dom.el('div', { class: 'rule-row' }, Dom.el('div', { class: 'rule-head' }, ...head))
    return Dom.el('details', { class: 'rule-row' }, Dom.el('summary', { class: 'rule-head' }, ...head), list)
  }

  private breach(b: Breach): HTMLElement {
    const d = new Date(b.ts)
    const link = Dom.el('a', { class: 'link breach-task', href: Router.link('timeline') }, b.prompt || 'Work with no prompt recorded')
    link.addEventListener('click', () => {
      this.state.search = ''
      this.state.openTasks.add(b.key)
      this.state.focusTask = b.key
    })
    return Dom.el('div', { class: 'breach' }, link,
      Dom.el('span', { class: 'muted num' }, `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.toISOString().slice(11, 16)}`),
      Dom.el('span', { class: 'breach-why' }, b.why))
  }
}
