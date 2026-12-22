import type { FilterSpec } from '../../../hooks/process/analysis/event-filter'
import type { TaskMode } from '../../score/task-mode'

export type ReportMenu = 'sessions' | 'filters' | 'export' | 'settings' | 'search' | 'mode' | 'demo' | null
export type ReportPeriod = '30d' | 'all' | '7d'

export interface ReportStatePatch {
  sessions?: string[]
  filter?: FilterSpec
  period?: ReportPeriod
  taskType?: string | null
  scoringMode?: TaskMode | 'auto'
  openMenu?: ReportMenu
  searchQuery?: string
  sessionsTab?: 'sessions' | 'saved'
  flowMode?: 'main' | 'loops' | 'full'
}

export class ReportState {
  sessions: string[] = []
  filter: FilterSpec = {}
  period: ReportPeriod = 'all'
  taskType: string | null = null
  scoringMode: TaskMode | 'auto' = 'auto'
  openMenu: ReportMenu = null
  searchQuery = ''
  sessionsTab: 'sessions' | 'saved' = 'sessions'
  flowMode: 'main' | 'loops' | 'full' = 'loops'
  lastHash: string | null = null
  prevHash: string | null = null
  lastTab: string | null = null
  historyStack: string[] = []
  private readonly listeners: Array<() => void> = []

  on(fn: () => void): void {
    this.listeners.push(fn)
  }

  clearListeners(): void {
    this.listeners.length = 0
  }

  set(patch: ReportStatePatch): void {
    Object.assign(this, patch)
    for (const fn of this.listeners) fn()
  }
}
