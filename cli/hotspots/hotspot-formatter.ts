import type { FileHotspot, HotspotReport } from './hotspot-types'

/** turns a report into text lines or JSON */
export class HotspotFormatter {
  static text(report: HotspotReport, limit: number): string[] {
    const lines = [`Hotspots for ${report.case_name} (${report.window}): ${report.rankedFiles} ranked of ${report.totalFiles} files`]
    for (const f of report.files.slice(0, limit)) lines.push(HotspotFormatter.line(f))
    if (report.signalsMissing.length > 0) lines.push(`Missing signals: ${report.signalsMissing.join(', ')}`)
    return lines
  }

  static json(report: HotspotReport): string {
    return JSON.stringify(report, null, 2)
  }

  private static line(f: FileHotspot): string {
    const b = f.breakdown
    const counts = `loops ${b.loops.count} rework ${b.rework.count} failed tests ${b.failedTests.count} tool errors ${b.toolErrors.count} corrections ${b.corrections.count}`
    return `#${f.rank ?? '-'} ${f.path}  ${f.perTouch} per touch  (${f.troubleEvents} trouble in ${f.touches} touches, ${f.sessions} sessions)  ${counts}${f.lowConfidence ? '  low confidence' : ''}`
  }
}
