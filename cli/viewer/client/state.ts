import type { CostDimension } from '../../../hooks/process/analysis/cost'
import type { FilterSpec } from '../../../hooks/process/analysis/event-filter'
import type { FlagKind } from '../../../hooks/process/analysis/flags'
import type { CaseLevel } from '../../../hooks/process/analysis/trace-builder'
import type { Dimension } from '../../../hooks/process/analysis/group-comparison'

export type Detail = 'simple' | 'expanded' | 'all'
export type Layout = 'flow' | 'folded' | 'flat'
export type Panel = 'filters' | 'view' | 'rules' | null
/** the side panel's tabs: the selected node, the variants through it, its flags */
export type PanelTab = 'node' | 'variants' | 'flags'
/** the Compare tab's bar measure */
export type CompareMeasure = 'time' | 'output' | 'loops'
/** the Compare tab's two views: by problem type, or the run-by-run stage screen */
export type CompareMode = 'type' | 'stage'

export interface StatePatch {
  level?: CaseLevel
  merge?: boolean
  split?: boolean
  expanded?: Set<string>
  selected?: string | null
  filter?: FilterSpec
  run?: string | null
  selectedVariant?: string[] | null
  minEdgeShare?: number
  detail?: Detail
  panelTab?: PanelTab
  selectedFinding?: string | null
  compareA?: string | null
  compareB?: string | null
  compareMeasure?: CompareMeasure
  compareMode?: CompareMode
  compareBy?: Dimension
  compareSides?: string[]
  compareOnly?: string
  compareOpen?: string | null
  compareAllTasks?: boolean
  sessions?: string[]
  layout?: Layout
  unfolded?: Set<string>
  panel?: Panel
}

export class ViewState {
  level: CaseLevel = 'task'
  merge = false
  split = false
  expanded = new Set<string>()
  selected: string | null = null
  filter: FilterSpec = {}
  run: string | null = null
  selectedVariant: string[] | null = null
  /** edges with fewer than this share of the largest edge count are hidden; 0.05 is `Main paths` */
  minEdgeShare = 0.05
  /** simple: main path only; expanded: every group, groups expandable; all: every step */
  detail: Detail = 'simple'
  panelTab: PanelTab = 'node'
  /** the Flags board's selected finding, by flag id; the first finding when none is picked */
  selectedFinding: string | null = null
  /** the Compare tab's runs by id; the earliest and the next run when null */
  compareA: string | null = null
  compareB: string | null = null
  compareMeasure: CompareMeasure = 'time'
  /** the Compare tab's view: by problem type (default) or by stage */
  compareMode: CompareMode = 'type'
  /** the dimension the problem-type table compares by; its sides are the values of it */
  compareBy: Dimension = 'model'
  /** the sides ticked; empty means all */
  compareSides: string[] = []
  /** the one filter, as `dim=value`; empty means everything */
  compareOnly = ''
  /** the open row, as its side, a newline and its problem class; null when none is open */
  compareOpen: string | null = null
  /** whether the open row lists every task, not the first three */
  compareAllTasks = false
  /** the sessions every tab but Compare shows; empty means all */
  sessions: string[] = []
  /** flow: one step per row, top to bottom; folded: chains show as one group node; flat: the older grid of every step */
  layout: Layout = 'flow'
  /** fold ids of the chains the user opened */
  unfolded: Set<string> = new Set()
  /** the open drop-down of the filter row; kept here so that it survives a redraw */
  panel: Panel = null
  /** the Timeline tab's search and opened tasks, kept so that Back returns to them */
  search = ''
  openTasks = new Set<string>()
  /** a task the Timeline is to bring into view, once */
  focusTask: string | null = null
  /** the tab last drawn, so that a drop-down does not follow the reader to another one */
  tab = ''
  /** the one kind of finding the Flags board shows; every kind when null */
  findingKind: FlagKind | null = null
  /** whether the Variants tab lists the paths taken only once */
  showOnce = false
  /** Variants compares the key steps, or every step */
  variantPaths: 'key' | 'detailed' = 'key'
  /** what the Totals tab breaks its figures down by */
  totalsBy: CostDimension = 'activity'
  private readonly listeners: (() => void)[] = []

  clearListeners(): void {
    this.listeners.length = 0
  }

  on(fn: () => void): void {
    this.listeners.push(fn)
  }

  set(patch: StatePatch): void {
    Object.assign(this, patch)
    for (const fn of this.listeners) fn()
  }
}
