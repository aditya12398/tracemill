import type { ReportData, ReportRoute } from '../report-data'

/** The demo report opens every page as a report of real work does: what is not built yet says coming soon, and the sample opens only with ?sample=1. */
export class DemoRoute {
  static apply(route: ReportRoute, _data: ReportData): ReportRoute {
    return route
  }
}
