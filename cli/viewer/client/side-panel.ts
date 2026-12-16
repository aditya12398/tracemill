import { Dom } from './dom'
import { GraphView } from './graph-view'
import { Router } from './router'
import type { PanelTab } from './state'
import type { Flag } from '../../../hooks/process/analysis/flags'
import type { Variant } from '../../../hooks/process/analysis/variants'
import type { Graph, GraphNode, IntentEvent } from '../../../hooks/process/analysis/flow-graph'

const INTENTS_FIRST = 3
const SUBLINE_STEPS = 4
const STEP_NAME = /^[A-Za-z][A-Za-z0-9 _-]*$/
const TABS: [PanelTab, string][] = [['node', 'Node'], ['variants', 'Variants'], ['flags', 'Flags']]
const EMPTY_EXTRA: PanelExtra = {}
const FOLD_MEMBERS_MAX = 8

/** What the tabs below the node need: the tab picked, the variants and flags through the node, event numbers. */
export interface PanelExtra {
  tab?: PanelTab
  variants?: Variant[]
  flags?: Flag[]
  numbers?: Map<string, number>
  onTab?: (tab: PanelTab) => void
  onVariant?: (path: string[]) => void
  /** a folded node: its member steps (before folding) and the link that opens the chain */
  fold?: { members: GraphNode[]; onOpen: () => void }
  /** a step of an unfolded chain: the link that folds the chain again */
  chain?: { onFold: () => void }
}

export class SidePanel {
  /** `onExpand` toggles a group between collapsed and expanded */
  constructor(private readonly onExpand: (group: string) => void = () => {}) {}

  render(into: HTMLElement, node: GraphNode | null, graph: Graph, variants = 0, members: string[] = [], expanded = false, extra: PanelExtra = EMPTY_EXTRA): void {
    Dom.clear(into)
    const tab = extra.tab ?? 'node'
    into.appendChild(SidePanel.tabs(tab, extra.onTab))
    if (tab === 'variants') {
      into.appendChild(SidePanel.variantList(node, extra))
      return
    }
    if (tab === 'flags') {
      into.appendChild(SidePanel.flagList(node, extra))
      return
    }
    if (node === null) {
      into.appendChild(Dom.el('h2', { class: 'node-name' }, 'Whole graph'))
      into.appendChild(SidePanel.row('Traces', GraphView.abbrev(graph.traceCount)))
      into.appendChild(SidePanel.row('Events', GraphView.abbrev(graph.nodes.reduce((sum, n) => sum + n.count, 0))))
      into.appendChild(SidePanel.row('Variants', String(variants)))
      return
    }
    into.appendChild(Dom.el('h2', { class: 'node-name' }, GraphView.words(node.label)))
    if (extra.fold) {
      into.appendChild(Dom.el('p', { class: 'subline' }, `Folded group · ${extra.fold.members.length} steps`))
    } else {
      into.appendChild(Dom.el('p', { class: 'subline' }, SidePanel.subline(members)))
      if (node.id === node.group || expanded) into.appendChild(this.toggle(node, members, expanded))
    }
    if (extra.chain) into.appendChild(SidePanel.foldLink(extra.chain.onFold))
    into.appendChild(SidePanel.stats([
      ['Traces', GraphView.abbrev(node.traces)],
      ['Events', GraphView.abbrev(node.count)],
      ['Avg duration', GraphView.duration(node.meanMs)],
      ['Tokens out', GraphView.abbrev(node.tokensOut)],
    ]))
    into.appendChild(SidePanel.stats([
      ['Failed', `${GraphView.abbrev(node.failed)} (${Math.round((100 * node.failed) / Math.max(1, node.count))}%)`],
      ['Loops of 3+', GraphView.abbrev(node.loops)],
      ['Idle waits', GraphView.abbrev(node.idleWaits)],
    ]))
    if (extra.fold) into.appendChild(SidePanel.foldMembers(extra.fold.members))
    into.appendChild(Dom.el('div', { class: 'rule' }))
    into.appendChild(Dom.el('h3', { class: 'section-head' }, 'What it was trying to answer'))
    into.appendChild(SidePanel.intents(node.intentEvents))
    into.appendChild(Dom.el('div', { class: 'rule' }))
    into.appendChild(Dom.el('h3', { class: 'section-head' }, 'Failed or repeated'))
    into.appendChild(SidePanel.findings(node))
    if (extra.fold) {
      const open = Dom.el('span', { class: 'primary' }, `Open the ${extra.fold.members.length} steps`)
      open.addEventListener('click', () => extra.fold!.onOpen())
      into.appendChild(open)
      return
    }
    into.appendChild(Dom.el('a', { class: 'primary', href: Router.link('events', encodeURIComponent(node.id)) }, `Open the ${node.count} events`))
  }

  /** The member steps of a folded node: name and event count, at most eight, then `+k more`. */
  private static foldMembers(members: GraphNode[]): HTMLElement {
    const rows = members.slice(0, FOLD_MEMBERS_MAX).map((m) => Dom.el('li', {}, Dom.el('span', {}, GraphView.words(m.label)), Dom.el('span', { class: 'num' }, `${GraphView.abbrev(m.count)} events`)))
    const more = members.length - rows.length
    if (more > 0) rows.push(Dom.el('li', { class: 'muted' }, `+${more} more`))
    return Dom.el('ul', { class: 'fold-members' }, ...rows)
  }

  private static foldLink(onFold: () => void): HTMLElement {
    const link = Dom.el('span', { class: 'expand' }, 'Fold this chain')
    link.addEventListener('click', () => onFold())
    return link
  }

  /** Each row is [caption, value]; the stylesheet shows the value above its caption. */
  private static row(label: string, value: string): HTMLElement {
    return Dom.el('div', { class: 'row' }, Dom.el('span', { class: 'caption' }, label), Dom.el('span', { class: 'num' }, value))
  }

  /** "activity group · " and at most four step names that are words, then " +N more" */
  static subline(members: string[]): string {
    const words = members.filter((m) => STEP_NAME.test(m))
    const shown = words.slice(0, SUBLINE_STEPS)
    const more = words.length - shown.length
    return ['activity group', ...shown].join(' · ') + (more > 0 ? ` +${more} more` : '')
  }

  /** "▸ Expand into N steps" on a collapsed group; "◂ Collapse to <group>" on one of its steps */
  private toggle(node: GraphNode, members: string[], expanded: boolean): HTMLElement {
    const link = node.id === node.group
      ? Dom.el('span', { class: 'expand' }, `▸ Expand into ${members.length} ${members.length === 1 ? 'step' : 'steps'}`)
      : Dom.el('span', { class: 'expand' }, `◂ Collapse to ${GraphView.words(node.group)}`)
    link.addEventListener('click', () => this.onExpand(node.group))
    return link
  }

  private static tabs(current: PanelTab, onTab?: (tab: PanelTab) => void): HTMLElement {
    const tabs = TABS.map(([tab, name]) => {
      const el = Dom.el('span', { class: tab === current ? 'panel-tab active' : 'panel-tab' }, name)
      if (onTab) el.addEventListener('click', () => onTab(tab))
      return el
    })
    return Dom.el('nav', { class: 'panel-tabs' }, ...tabs)
  }

  /** The variants through the selected node, drawn like the Variants tab; a click picks one, as there. */
  private static variantList(node: GraphNode | null, extra: PanelExtra): HTMLElement {
    if (node === null) return Dom.el('p', { class: 'empty' }, 'Select a node to see its variants.')
    const list = extra.variants ?? []
    if (list.length === 0) return Dom.el('p', { class: 'empty' }, 'None')
    const max = Math.max(0, ...list.map((v) => v.count))
    const body = Dom.el('div', { class: 'variants' })
    for (const v of list) {
      const share = max === 0 ? 0 : (v.count / max) * 100
      const row = Dom.el('div', { class: 'variant' },
        Dom.el('span', { class: 'variant-bar', style: `width: ${share}%` }),
        Dom.el('span', { class: 'variant-path' }, v.path.map(GraphView.words).join(' › ')),
        Dom.el('span', { class: 'num' }, String(v.count)),
        Dom.el('span', { class: 'num' }, GraphView.duration(v.meanMs)))
      const onVariant = extra.onVariant
      if (onVariant) row.addEventListener('click', () => onVariant(v.path))
      body.appendChild(row)
    }
    return body
  }

  /** The flags whose evidence is in the selected node: kind in sentence case, the summary, event links. */
  private static flagList(node: GraphNode | null, extra: PanelExtra): HTMLElement {
    if (node === null) return Dom.el('p', { class: 'empty' }, 'Select a node to see its flags.')
    const list = extra.flags ?? []
    if (list.length === 0) return Dom.el('p', { class: 'empty' }, 'None')
    const numbers = extra.numbers ?? new Map<string, number>()
    return Dom.el('div', {}, ...list.map((f) => Dom.el('div', { class: 'flag' },
      Dom.el('span', { class: 'muted' }, SidePanel.sentence(f.kind.replace(/_/g, ' '))),
      Dom.el('span', {}, f.label),
      Dom.el('span', { class: 'evidence' }, ...f.evidence.map((id) => Dom.el('a', { class: 'link num', href: Router.link('event', id) }, `event ${numbers.get(id) ?? id}`))))))
  }

  private static sentence(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1)
  }

  private static stats(pairs: [string, string][]): HTMLElement {
    return Dom.el('div', { class: 'stats' }, ...pairs.map(([label, value]) => SidePanel.row(label, value)))
  }

  private static intents(list: IntentEvent[]): HTMLElement {
    const item = (x: IntentEvent): HTMLElement => Dom.el('li', {}, Dom.el('a', { href: Router.link('event', x.id) }, x.intent))
    const ul = Dom.el('ul', { class: 'intents' }, ...list.slice(0, INTENTS_FIRST).map(item))
    if (list.length <= INTENTS_FIRST) return ul
    const more = Dom.el('span', { class: 'more' }, `+ ${list.length - INTENTS_FIRST} more`)
    more.addEventListener('click', () => {
      Dom.clear(ul)
      for (const x of list) ul.appendChild(item(x))
      more.parentNode?.removeChild(more)
    })
    return Dom.el('div', {}, ul, more)
  }

  private static findings(node: GraphNode): HTMLElement {
    if (node.failed === 0 && node.loops === 0) return Dom.el('p', { class: 'empty' }, 'None')
    const lines: HTMLElement[] = []
    if (node.failed > 0) {
      const share = Math.round((100 * node.failed) / Math.max(1, node.count))
      lines.push(Dom.el('div', { class: 'finding' }, `${node.failed} failed`, Dom.el('span', { class: 'evidence' }, `${share}% of ${node.count} events`)))
    }
    if (node.loops > 0) {
      lines.push(Dom.el('div', { class: 'finding' }, `${node.loops} repeated`, Dom.el('span', { class: 'evidence' }, 'same step repeated with failures')))
    }
    return Dom.el('div', {}, ...lines)
  }
}
