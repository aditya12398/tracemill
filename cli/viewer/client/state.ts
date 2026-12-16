import type { FilterSpec } from '../../../hooks/process/analysis/event-filter'
import type { CaseLevel } from '../../../hooks/process/analysis/trace-builder'

export type Detail = 'simple' | 'expanded' | 'all'
/** the side panel's tabs: the selected node, the variants through it, its flags */
export type PanelTab = 'node' | 'variants' | 'flags'
/** the Compare tab's bar measure */
export type CompareMeasure = 'time' | 'output' | 'loops'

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
  sessions?: string[]
  layout?: 'folded' | 'flat'
  unfolded?: Set<string>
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
  /** the sessions every tab but Compare shows; empty means all */
  sessions: string[] = []
  /** folded: chains of single-path steps show as one group node; flat: every step is a node, as before */
  layout: 'folded' | 'flat' = 'folded'
  /** fold ids of the chains the user opened */
  unfolded: Set<string> = new Set()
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
