import type { ReportData, ReportRoute } from '../report-data'

/** pages of what comes next: a report has no numbers for them yet */
const NOT_BUILT = new Set(['growth', 'process', 'stage'])

/** The demo report shows what is not built yet with labelled sample data. A report of real work shows it only when asked, with ?sample=1. */
export class DemoRoute {
  static apply(route: ReportRoute, data: ReportData): ReportRoute {
    if (data.demo !== true || route.tab !== 'problems' || !NOT_BUILT.has(route.section)) return route
    return { ...route, query: { ...route.query, sample: '1' } }
  }
}
