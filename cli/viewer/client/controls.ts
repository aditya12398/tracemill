import { Dom } from './dom'
import type { ViewerData } from './graph-view'
import type { Detail, ViewState } from './state'
import type { CaseLevel } from '../../../hooks/process/analysis/trace-builder'

const LEVELS: [CaseLevel, string][] = [['run', 'Run'], ['session', 'Session'], ['task', 'Task'], ['agent_run', 'Agent run']]
const DETAILS: [Detail, string][] = [['simple', 'Simple'], ['expanded', 'Expanded'], ['all', 'All']]
const OUTCOMES: [string, string][] = [['', 'All'], ['ok', 'ok'], ['fail', 'fail'], ['unknown', 'unknown']]
const PATHS: [string, string][] = [['0.05', 'Main paths'], ['0.01', 'More paths'], ['0', 'All paths']]
const LAYOUTS: [string, string][] = [['folded', 'Folded'], ['flat', 'Flat']]

export class Controls {
  static render(into: HTMLElement, state: ViewState, data: ViewerData): void {
    const level = Controls.select('level', LEVELS)
    const detail = Controls.select('detail', DETAILS)
    const merge = Dom.el('input', { type: 'checkbox', 'data-control': 'merge' }) as HTMLInputElement
    const hint = Dom.el('span', { class: 'muted', 'data-control': 'merge-hint' })
    const split = Dom.el('input', { type: 'checkbox', 'data-control': 'split' }) as HTMLInputElement
    const stages = [...new Set(data.events.map((e) => e.stage))].sort()
    const actors = [...new Set(data.events.map((e) => e.actor.agent_type).filter((t): t is string => t !== undefined))].sort()
    const stage = Controls.select('stage', [['', 'All'], ...stages.map((s): [string, string] => [s, s])])
    const actor = Controls.select('actor', [['', 'All'], ['main', 'main'], ...actors.map((a): [string, string] => [a, a])])
    const outcome = Controls.select('outcome', OUTCOMES)
    const paths = Controls.select('paths', PATHS)
    const layout = Controls.select('layout', LAYOUTS)
    const rulesText = Dom.el('pre', { class: 'rules', 'data-control': 'rules-text' })
    const rules = Dom.el('span', { class: 'link', 'data-control': 'rules' }, 'Rules')
    let open = false

    level.addEventListener('change', () => state.set({ level: level.value as CaseLevel }))
    detail.addEventListener('change', () => state.set({ detail: detail.value as Detail }))
    merge.addEventListener('change', () => state.set({ merge: merge.checked }))
    split.addEventListener('change', () => state.set({ split: split.checked }))
    stage.addEventListener('change', () => state.set({ filter: { ...state.filter, stages: stage.value === '' ? [] : [stage.value] } }))
    actor.addEventListener('change', () => state.set({ filter: { ...state.filter, actors: actor.value === '' ? [] : [actor.value] } }))
    outcome.addEventListener('change', () => state.set({
      filter: { ...state.filter, outcomes: outcome.value === '' ? [] : [outcome.value as 'ok' | 'fail' | 'unknown'] },
    }))
    paths.addEventListener('change', () => state.set({ minEdgeShare: Number(paths.value) }))
    layout.addEventListener('change', () => state.set({ layout: layout.value as 'folded' | 'flat' }))
    rules.addEventListener('click', () => {
      open = !open
      rulesText.textContent = open ? JSON.stringify(data.config.mapping, null, 2) : ''
    })

    const sync = (): void => {
      level.value = state.level
      detail.value = state.detail
      merge.checked = state.merge
      split.checked = state.split
      paths.value = String(state.minEdgeShare)
      layout.value = state.layout
      if (state.level === 'run') {
        merge.setAttribute('disabled', '')
        merge.setAttribute('title', 'Not available at run level.')
      } else {
        merge.removeAttribute('disabled')
        merge.removeAttribute('title')
      }
    }
    state.on(sync)
    sync()

    into.appendChild(Controls.ctl('Trace', level))
    into.appendChild(Controls.ctl('Detail', detail))
    into.appendChild(Controls.ctl('Layout', layout))
    into.appendChild(Controls.ctl('Stage', stage))
    into.appendChild(Controls.ctl('Actor', actor))
    into.appendChild(Controls.ctl('Outcome', outcome))
    into.appendChild(Dom.el('label', { class: 'ctl' }, Dom.el('span', { class: 'ctl-label' }, 'Merge concurrent sessions'), merge, hint))
    into.appendChild(Dom.el('label', { class: 'ctl' }, Dom.el('span', { class: 'ctl-label' }, 'Split by stage'), split))
    into.appendChild(Controls.ctl('Paths', paths))
    into.appendChild(rules)
    into.appendChild(rulesText)
  }

  /** Label first, then the value, then a caret: "Trace  Task ▾". */
  private static ctl(label: string, control: HTMLSelectElement): HTMLElement {
    return Dom.el('label', { class: 'ctl' }, Dom.el('span', { class: 'ctl-label' }, label), control, Dom.el('span', { class: 'caret' }, '▾'))
  }

  private static select(name: string, options: [string, string][]): HTMLSelectElement {
    const el = Dom.el('select', { 'data-control': name }, ...options.map(([v, text]) => Dom.el('option', { value: v }, text)))
    return el as HTMLSelectElement
  }
}
