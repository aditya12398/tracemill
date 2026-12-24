import type { HotspotReport } from './hotspot-types'

const RANKED_MAX = 500
const LOW_MAX = 1500

export interface RankCacheJson {
  v: 1
  case_name: string
  built: number
  ranked: number
  files: Record<string, { rank: number | null; low: boolean }>
  /** status line suffix for failed imports or judge runs; absent when none */
  notice?: string
}

/** the small file the status line reads: file path to its rank, for one case */
export class HotspotRankCacheFile {
  static build(report: HotspotReport): RankCacheJson {
    const files: RankCacheJson['files'] = Object.create(null) as RankCacheJson['files']
    let ranked = 0
    let low = 0
    for (const f of report.files) {
      if (f.lowConfidence || f.rank === null) {
        if (low++ < LOW_MAX) files[f.path] = { rank: null, low: true }
      } else if (ranked++ < RANKED_MAX) files[f.path] = { rank: f.rank, low: false }
    }
    return { v: 1, case_name: report.case_name, built: report.generatedAt, ranked: report.rankedFiles, files: { ...files } }
  }

  /** the case name is made safe as in the event log folders */
  static path(pipelineDir: string, caseName: string): string {
    return `${pipelineDir}/hotspot-ranks/${caseName.replace(/[^A-Za-z0-9._-]/g, '_')}.json`
  }
}
