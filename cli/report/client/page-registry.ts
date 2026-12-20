import type { ProcessEvent } from '../../../hooks/process/event'
import type { ReportData, ReportRoute, ReportTab } from '../report-data'
import type { ReportState } from './report-state'

export interface PageContext {
  data: ReportData
  events: ProcessEvent[]
  route: ReportRoute
  state: ReportState
  navigate(hash: string): void
  rerender(): void
}

export type PageRenderer = (host: HTMLElement, ctx: PageContext) => void

export interface PageRegistry {
  get(tab: ReportTab, section: string): PageRenderer | undefined
  firstRun?: PageRenderer
}
