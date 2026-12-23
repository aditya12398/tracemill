import type { ReportData, ReportRoute } from '../../report-data'
import type { HarnessData } from './harness-data'
import { HarnessSample } from './harness-sample'

export interface HarnessView {
  data: HarnessData
  /** true when the numbers are made up and must be labelled as sample data on every view */
  sample: boolean
  /** true for the built-in example of what the unbuilt pages will show */
  example?: boolean
}

/** Where the Harness pages get their data: the report's own `harness` field, or labelled sample data when asked for with ?sample=1, and in the demo report on the pages that are not built yet. Measured rounds always win; gaps seen in everyday logs, with no round yet, do not hide the sample. */
export class HarnessSource {
  static of(data: ReportData, route: ReportRoute): HarnessView | null {
    const real = (data as ReportData & { harness?: HarnessData | null }).harness
    const asked = route.query?.sample === '1' || (data.demo === true && route.section !== 'gaps')
    if (asked && !real?.rounds.length) return { data: HarnessSample.data(), sample: true, example: true }
    return real ? { data: real, sample: real.source === 'sample' } : null
  }

  /** the same route with sample data switched on */
  static sampleLink(route: ReportRoute): string {
    const id = route.id ? `/${encodeURIComponent(route.id)}` : ''
    return `#harness/${route.section}${id}?sample=1`
  }
}
