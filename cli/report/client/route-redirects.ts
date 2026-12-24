import type { ReportRoute } from '../report-data'

/** harness sections that moved to the merged tab under the same name */
const MOVED_HARNESS = new Set(['growth', 'process', 'stage'])

/** Sends a parsed old route to where that page lives now, keeping its id and query. */
export class RouteRedirects {
  static apply(route: ReportRoute): ReportRoute {
    const { tab, section, query } = route
    if (tab === 'harness') {
      if (MOVED_HARNESS.has(section)) return { ...route, tab: 'problems' }
      const all = section === 'gaps' ? { query: { ...query, state: 'all' } } : {}
      return { ...route, tab: 'problems', section: 'mistakes', ...all }
    }
    if (tab === 'problems') {
      if (section === 'causes') return { ...route, section: 'mistakes' }
      if (section === 'rules') return { ...route, section: 'evidence', query: { ...query, tag: 'rules' } }
      if (section === 'findings') {
        if (query?.kind === undefined) return { ...route, section: 'evidence' }
        const { kind, ...rest } = query
        return { ...route, section: 'evidence', query: { ...rest, tag: kind } }
      }
    }
    if (tab === 'settings' && section === 'judge') return { ...route, tab: 'score' }
    if (tab === 'score' && section === 'method') return { ...route, section: 'score', query: { ...query, more: 'method' } }
    if (tab === 'compare' && section === 'cost') return { ...route, tab: 'work' }
    return route
  }
}
