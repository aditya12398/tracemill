import { Dom } from './dom'
import type { ViewerData } from './graph-view'
import type { Detail, Layout, Panel, ViewState } from './state'
import type { FilterSpec } from '../../../hooks/process/analysis/event-filter'
import { TAGS, TaskTags } from '../../../hooks/process/analysis/task-tags'
import type { CaseLevel } from '../../../hooks/process/analysis/trace-builder'

const LEVELS: [CaseLevel, string][] = [['run', 'Run'], ['session', 'Session'], ['task', 'Task'], ['agent_run', 'Agent run']]
const DETAILS: [Detail, string][] = [['simple', 'Simple'], ['expanded', 'Expanded'], ['all', 'All']]
const OUTCOMES: [string, string][] = [['', 'All'], ['ok', 'ok'], ['fail', 'fail'], ['unknown', 'unknown']]
const PATHS: [string, string][] = [['0.05', 'Main paths'], ['0.01', 'More paths'], ['0', 'All paths']]
const LAYOUTS: [string, string][] = [['flow', 'Flow'], ['folded', 'Folded'], ['flat', 'Flat']]
type Single = 'stages' | 'actors' | 'outcomes'
const SINGLES: [Single, string][] = [['stages', 'Stage'], ['actors', 'Actor'], ['outcomes', 'Outcome']]

export interface ControlOptions {
  /** the tab shown; the view options belong to the graph */
  tab?: string
  /** where the drop-down panels go, outside the scrolling row */
  host?: HTMLElement
}

export class Controls {
  static render(into: HTMLElement, state: ViewState, data: ViewerData, options: ControlOptions = {}): void {
    const host = options.host ?? into
    const graph = (options.tab ?? 'graph') === 'graph'
    const filters = Controls.filters(state, data)
    into.appendChild(filters.button)
    into.appendChild(filters.chips)
    host.appendChild(filters.panel)
    const view = graph ? Controls.view(state) : null
    const rulesText = Dom.el('pre', { class: 'rules', 'data-control': 'rules-text' })
    const rules = Dom.el('span', { class: 'link', 'data-control': 'rules' }, 'Rules')
    rules.addEventListener('click', () => state.set({ panel: state.panel === 'rules' ? null : 'rules' }))
    if (view) {
      into.appendChild(view.button)
      host.appendChild(view.panel)
      into.appendChild(rules)
      into.appendChild(rulesText)
    }
    const sync = (): void => {
      filters.sync()
      view?.sync()
      const text = state.panel === 'rules' ? `How events are named (Esc closes)\n\n${JSON.stringify(data.config.mapping, null, 2)}` : ''
      if (rulesText.textContent !== text) rulesText.textContent = text
    }
    state.on(sync)
    sync()
  }

  /** the Filters button, its panel of choices, and a removable chip for each filter in force */
  private static filters(state: ViewState, data: ViewerData): { button: HTMLElement; chips: HTMLElement; panel: HTMLElement; sync: () => void } {
    const unique = (values: (string | undefined)[]): string[] => [...new Set(values.filter((v): v is string => !!v))].sort()
    const stage = Controls.select('stage', [['', 'All'], ...unique(data.events.map((e) => e.stage)).map((s): [string, string] => [s, s])])
    const actors = unique(data.events.map((e) => e.actor.agent_type))
    const actor = Controls.select('actor', [['', 'All'], ['main', 'main'], ...actors.map((a): [string, string] => [a, a])])
    const outcome = Controls.select('outcome', OUTCOMES)
    const selects: [Single, HTMLSelectElement][] = [['stages', stage], ['actors', actor], ['outcomes', outcome]]
    const set = (patch: FilterSpec): void => state.set({ filter: { ...state.filter, ...patch }, selected: null, selectedVariant: null, selectedFinding: null })
    for (const [key, el] of selects) el.addEventListener('change', () => set({ [key]: el.value === '' ? [] : [el.value] }))

    const counts = TaskTags.counts(data.events)
    const toggle = (tag: string): void => {
      const have = state.filter.tags ?? []
      set({ tags: have.includes(tag) ? have.filter((t) => t !== tag) : [...have, tag] })
    }
    const tags = TAGS.filter(([t]) => counts[t] > 0).map(([tag, label]) => {
      const el = Dom.el('button', { type: 'button', class: 'chip', 'data-control': `tag:${tag}` }, `${label} `, Dom.el('span', { class: 'chip-count' }, String(counts[tag])))
      el.addEventListener('click', () => toggle(tag))
      return [tag, el] as const
    })
    const reset = Dom.el('button', { type: 'button', class: 'link', 'data-control': 'reset-filters' }, 'Reset all')
    reset.addEventListener('click', () => state.set({ filter: {}, selected: null, selectedVariant: null, selectedFinding: null }))

    const { button, panel, syncPanel } = Controls.drop(state, 'filters', 'filter-panel',
      Dom.el('div', { class: 'panel-row' }, Controls.ctl('Stage', stage), Controls.ctl('Actor', actor), Controls.ctl('Outcome', outcome)),
      Dom.el('p', { class: 'panel-head' }, 'Only tasks with'),
      Dom.el('div', { class: 'chips' }, ...tags.map(([, el]) => el)),
      reset)
    const chips = Dom.el('div', { class: 'active-chips' })
    const label = new Map<string, string>(TAGS)

    const sync = (): void => {
      for (const [key, el] of selects) el.value = state.filter[key]?.[0] ?? ''
      for (const [tag, el] of tags) el.setAttribute('class', state.filter.tags?.includes(tag) ? 'chip on' : 'chip')
      const inForce: [string, () => void][] = [
        ...SINGLES.flatMap(([key, name]): [string, () => void][] => (state.filter[key] ?? []).map((v) => [`${name}: ${v}`, () => set({ [key]: [] })])),
        ...(state.filter.tags ?? []).map((t): [string, () => void] => [label.get(t) ?? t, () => toggle(t)]),
      ]
      button.textContent = inForce.length ? `Filters ${inForce.length} ▾` : 'Filters ▾'
      Dom.clear(chips)
      for (const [text, remove] of inForce) {
        const chip = Dom.el('button', { type: 'button', class: 'chip-active' }, `${text} ✕`)
        chip.addEventListener('click', remove)
        chips.appendChild(chip)
      }
      syncPanel()
    }
    return { button, chips, panel, sync }
  }

  /** how the graph is drawn: none of these changes what is counted elsewhere */
  private static view(state: ViewState): { button: HTMLElement; panel: HTMLElement; sync: () => void } {
    const level = Controls.select('level', LEVELS)
    const detail = Controls.select('detail', DETAILS)
    const merge = Dom.el('input', { type: 'checkbox', 'data-control': 'merge' }) as HTMLInputElement
    const hint = Dom.el('span', { class: 'muted', 'data-control': 'merge-hint' })
    const split = Dom.el('input', { type: 'checkbox', 'data-control': 'split' }) as HTMLInputElement
    const paths = Controls.select('paths', PATHS)
    const layout = Controls.select('layout', LAYOUTS)
    level.addEventListener('change', () => state.set({ level: level.value as CaseLevel }))
    detail.addEventListener('change', () => state.set({ detail: detail.value as Detail }))
    merge.addEventListener('change', () => state.set({ merge: merge.checked }))
    split.addEventListener('change', () => state.set({ split: split.checked }))
    paths.addEventListener('change', () => state.set({ minEdgeShare: Number(paths.value) }))
    layout.addEventListener('change', () => state.set({ layout: layout.value as Layout }))

    const check = (text: string, box: HTMLElement, ...rest: HTMLElement[]): HTMLElement =>
      Dom.el('label', { class: 'ctl' }, Dom.el('span', { class: 'ctl-label' }, text), box, ...rest)
    const { button, panel, syncPanel } = Controls.drop(state, 'view', 'view-panel',
      Controls.ctl('Layout', layout), Controls.ctl('Detail', detail), Controls.ctl('Paths', paths), Controls.ctl('Trace', level),
      check('Split by stage', split), check('Merge concurrent sessions', merge, hint))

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
      button.textContent = `View: ${LAYOUTS.find(([v]) => v === state.layout)![1]} ▾`
      syncPanel()
    }
    return { button, panel, sync }
  }

  private static drop(state: ViewState, name: Exclude<Panel, null>, cls: string, ...content: HTMLElement[]): { button: HTMLElement; panel: HTMLElement; syncPanel: () => void } {
    const button = Dom.el('button', { type: 'button', class: 'drop-button', 'data-control': name })
    const panel = Dom.el('div', { class: `drop-panel ${cls}` }, ...content)
    button.addEventListener('click', () => state.set({ panel: state.panel === name ? null : name }))
    const syncPanel = (): void => {
      if (state.panel === name) panel.removeAttribute('hidden')
      else panel.setAttribute('hidden', '')
      button.setAttribute('aria-expanded', String(state.panel === name))
    }
    return { button, panel, syncPanel }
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
