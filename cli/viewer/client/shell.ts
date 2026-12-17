import type { ProcessEvent } from '../../../hooks/process/event'
import { AgentRunsView } from './agent-runs-view'
import { ChecksView } from './checks-view'
import { CompareTab } from './compare-tab'
import { Controls } from './controls'
import { Dom } from './dom'
import { ThemeSwitch } from './theme-switch'
import { OverviewView } from './overview-view'
import { TimelineView } from './timeline-view'
import { TotalsView } from './totals-view'
import { EventFilter } from '../../../hooks/process/analysis/event-filter'
import { EventDetailView } from './event-detail-view'
import { FlagsView } from './flags-view'
import { GraphView, type ViewerData } from './graph-view'
import { ProposalsView } from './proposals-view'
import { Router } from './router'
import { SavedGroups } from './saved-groups'
import { SessionList } from './session-list'
import { SessionPicker } from './session-picker'
import { ScrollAnchor } from './scroll-anchor'
import { SidePanel, type PanelExtra } from './side-panel'
import { ViewState } from './state'
import { VariantsView } from './variants-view'

export interface ShellData extends ViewerData {
  caseName: string
  truncated: { shown: number; total: number } | null
  /** the second case of `view --compare`; only the Compare tab reads it */
  other?: { caseName: string; events: ProcessEvent[] }
}

const TABS: [string, string | null][] = [['Overview', 'overview'], ['Graph', 'graph'], ['Timeline', 'timeline'], ['Variants', 'variants'], ['Flags', 'flags'], ['Checks', 'checks'], ['Agent runs', 'agents'], ['Usage', 'totals'], ['Compare', 'compare'], ['Proposals', 'proposals']]

/** what each tab answers, said on hover */
const ABOUT: Record<string, string> = {
  overview: 'What happened and what to do next',
  graph: 'The steps the work took, start to end',
  timeline: 'Every task in order',
  variants: 'The different paths tasks took through the steps',
  flags: 'Rework, loops, cost and waits',
  checks: 'How often your rules of working held',
  agents: 'What each subagent did and cost',
  totals: 'Calls, tokens and time, by activity, stage, agent or model',
  compare: 'Setups and runs side by side',
  proposals: 'Suggested rules, to approve or dismiss',
}

export class Shell {
  // one state per page, so filters, level and a picked variant survive a change of tab
  private static readonly states = new WeakMap<object, ViewState>()

  /** the events the Compare tab chooses runs from: this case, plus the one given with --compare */
  static compareEvents(data: ShellData): ProcessEvent[] {
    return data.other ? [...data.events, ...data.other.events] : data.events
  }

  static render(root: HTMLElement, data: ShellData): void {
    const route = Router.parse(typeof location === 'undefined' ? '' : location.hash)
    const anchor = route.tab === 'event' ? ScrollAnchor.capture(root, route.event ?? '') : null
    Dom.clear(root)
    root.setAttribute('class', 'app')
    const state = Shell.states.get(root) ?? new ViewState()
    Shell.states.set(root, state)
    state.clearListeners()
    if (state.tab !== route.tab) state.panel = null
    state.tab = route.tab
    const full = data
    const rows = SessionList.rows(full.events, full.sessionNames, full.sessionBranches, full.config.thresholds.idleMs)
    const chosen = state.sessions.filter((id) => rows.some((r) => r.id === id))
    if (chosen.length) data = { ...full, events: full.events.filter((e) => chosen.includes(e.session_id)) }
    // the graph re-lays out when the window size changes, but only while the Graph tab is shown
    if (typeof window !== 'undefined') window.onresize = null
    // the events route belongs to the graph: its node's events are opened from the graph
    const current = (tab: string): boolean => tab === route.tab || (route.tab === 'events' && tab === 'graph')
    const tabs = TABS.map(([name, tab]) => tab === null
      ? Dom.el('span', { class: 'tab' }, name)
      : Dom.el('a', { class: current(tab) ? 'tab active' : 'tab', href: Router.link(tab), title: ABOUT[tab] }, name))
    const controls = Dom.el('div', { class: 'controls' })
    root.appendChild(Dom.el('header', { class: 'top' }, Dom.el('h1', {}, 'Process tracking'), Dom.el('span', { class: 'subtitle' }, Shell.subtitle(data, chosen.length ? `${chosen.length} of ${rows.length} sessions` : '')), Dom.el('nav', { class: 'tabs' }, ...tabs), ThemeSwitch.button()))
    const filters = Dom.el('div', { class: 'filters' }, controls)
    root.appendChild(filters)
    const content = Dom.el('div', { class: 'content' })
    root.appendChild(content)
    if (data.truncated) {
      content.appendChild(Dom.el('p', { class: 'notice' }, `Showing the most recent ${data.truncated.shown} of ${data.truncated.total} events. The log is not changed.`))
    }
    const graph = Dom.el('section', { class: 'graph' })
    const side = Dom.el('aside', { class: 'side' })
    const main = Dom.el('div', { class: 'main' }, graph)
    content.appendChild(main)
    if (data.events.length === 0) {
      graph.appendChild(Dom.el('p', { class: 'empty' }, `No events for ${data.caseName} yet.`))
      return
    }
    let closeSessions = (): boolean => false
    if (rows.length > 1) {
      closeSessions = new SessionPicker(rows, chosen, new SavedGroups(full.caseName), (ids) => {
        // a node, run or finding picked before may not be in the new selection
        state.clearListeners()
        state.set({ sessions: ids, selected: null, selectedVariant: null, selectedFinding: null, run: null, unfolded: new Set() })
        Shell.render(root, full)
      }, () => state.set({ panel: null })).render(controls, filters)
    }
    // one drop-down at a time: a panel of the filter bar closes the session list
    state.on(() => {
      if (state.panel !== null) closeSessions()
    })
    // closes what is open over the page, saying whether anything was
    const closeOpen = (): boolean => {
      const sessions = closeSessions()
      if (state.panel === null) return sessions
      state.set({ panel: null })
      return true
    }
    const unselect = (): void => {
      if (route.tab === 'graph' && (state.selected !== null || state.selectedVariant !== null)) state.set({ selected: null, selectedVariant: null })
    }
    // a click on the page behind closes a drop-down and lets go of the chosen step
    graph.addEventListener('click', () => {
      closeOpen()
      unselect()
    })
    if (typeof window !== 'undefined') window.onkeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !closeOpen()) unselect()
    }
    // Compare has its own choices; one event's page shows that event whatever the filters say
    if (!['compare', 'event', 'events'].includes(route.tab)) Controls.render(controls, state, data, { tab: route.tab, host: filters })
    if (typeof window !== 'undefined') window.onhashchange = () => Shell.render(root, full)
    // the graph applies the filter itself; the other tabs are given the events it keeps
    if (!['graph', 'compare', 'event', 'events'].includes(route.tab)) {
      data = { ...data, log: data.events, events: EventFilter.apply(data.events, state.filter) }
      const applied = JSON.stringify(state.filter)
      state.on(() => {
        if (JSON.stringify(state.filter) !== applied) Shell.render(root, full)
      })
      if (data.events.length === 0) {
        graph.appendChild(Dom.el('p', { class: 'empty' }, 'No events match these filters.'))
        return
      }
    }
    if (route.tab === 'overview') return new OverviewView(state, data).render(graph)
    if (route.tab === 'timeline') return new TimelineView(state, data).render(graph)
    if (route.tab === 'variants') return new VariantsView(state, data).render(graph)
    if (route.tab === 'agents') return route.agent ? new AgentRunsView(state, data).renderAgent(graph, route.agent) : new AgentRunsView(state, data).render(graph)
    if (route.tab === 'totals') return new TotalsView(state, data).render(graph)
    if (route.tab === 'checks') return new ChecksView(state, data).render(graph)
    if (route.tab === 'flags') return new FlagsView(state, data).render(graph)
    // Compare chooses its own sessions, so it gets them all
    if (route.tab === 'compare') return new CompareTab(state, { ...full, events: Shell.compareEvents(full) }).render(graph)
    if (route.tab === 'proposals') return new ProposalsView(state, data).render(graph)
    if (route.tab === 'event') {
      new EventDetailView(state, data).render(graph, route.event ?? '')
      anchor?.restore(root)
      return
    }
    if (route.tab === 'events') return new EventDetailView(state, data).renderNode(graph, route.node ?? '', GraphView.nodeEvents(state, data, route.node ?? ''))
    main.appendChild(side)
    const view = new GraphView(state, data)
    const panel = new SidePanel((group) => {
      const expanded = new Set(state.expanded)
      if (expanded.has(group)) expanded.delete(group)
      else expanded.add(group)
      // the step picked is redrawn as several, or folded into one: nothing is left to stand for it
      state.set({ expanded, selected: null })
    })
    const draw = (): void => {
      const model = view.render(graph)
      const node = model.graph.nodes.find((n) => n.id === state.selected) ?? null
      const chainId = node === null ? undefined : model.chainOf.get(node.id)
      const members = node === null ? undefined : model.folded.get(node.id)
      const extra: PanelExtra = {
        tab: state.panelTab,
        variants: node === null ? [] : model.variantsOf.get(node.id) ?? [],
        flags: node === null ? [] : model.flagsOf.get(node.id) ?? [],
        numbers: model.numbers,
        onTab: (tab) => state.set({ panelTab: tab }),
        onVariant: (path) => state.set({ selectedVariant: Shell.same(state.selectedVariant, path) ? null : path }),
        fold: node !== null && members !== undefined ? { members, onOpen: () => state.set({ unfolded: new Set([...state.unfolded, node.id]) }) } : undefined,
        chain: chainId !== undefined && state.unfolded.has(chainId) ? { onFold: () => state.set({ unfolded: Shell.without(state.unfolded, chainId), selected: chainId }) } : undefined,
      }
      panel.render(side, node, model.graph, model.variants, node === null ? [] : model.members.get(node.group) ?? [], node !== null && state.expanded.has(node.group), extra)
    }
    let pending = false
    state.on(() => {
      if (pending) return
      pending = true
      Shell.frame(() => {
        pending = false
        draw()
      })
    })
    if (typeof window !== 'undefined') {
      let resizing = false
      window.onresize = () => {
        if (resizing) return
        resizing = true
        Shell.frame(() => {
          resizing = false
          draw()
        })
      }
    }
    draw()
  }

  /** "<case> · run <n> · <n> stages · <n> agents" */
  static subtitle(data: ShellData, sessions = ''): string {
    const runs = new Set(data.events.map((e) => e.run_id)).size
    const stages = new Set(data.events.map((e) => e.stage)).size
    const agents = new Set(data.events.map((e) => e.actor.agent_type).filter((t): t is string => t !== undefined)).size
    return `${data.caseName} · ${sessions ? `${sessions} · ` : ''}run ${runs} · ${stages} stages · ${agents} agent types`
  }

  private static without(set: Set<string>, id: string): Set<string> {
    const out = new Set(set)
    out.delete(id)
    return out
  }

  private static same(selected: string[] | null, path: string[]): boolean {
    return selected !== null && selected.length === path.length && selected.every((id, i) => id === path[i])
  }

  private static frame(fn: () => void): void {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => fn())
    else fn()
  }
}
