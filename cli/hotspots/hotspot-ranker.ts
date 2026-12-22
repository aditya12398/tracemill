import { EVIDENCE_MAX, MIN_TASKS, MIN_TOUCHES, WINDOW_DAYS } from './hotspot-types'
import type { FileBreakdown, FileHotspot, FileTally, HotspotReport, HotspotWindow, SessionTally, SignalCount } from './hotspot-types'
import type { HotspotSource } from './hotspot-source'
import { TallyFactory } from './tally-factory'

const DAY_MS = 86_400_000
const SIGNALS = ['loops', 'rework', 'failedTests', 'toolErrors', 'corrections', 'reverts'] as const

interface Merged { tally: FileTally; sessions: number }

/** ranks files by trouble events per touch; a file is ranked from 5 touches across 3 tasks */
export class HotspotRanker {
  static rank(source: HotspotSource, caseName: string, window: HotspotWindow, now: number, limit?: number): HotspotReport {
    const sinceTs = window === '30d' ? now - WINDOW_DAYS * DAY_MS : null
    const tallies = source.tallies(caseName, sinceTs)
    const { files, ranked } = HotspotRanker.rankTallies(tallies.map((tally) => ({ tally, weight: 1 })))
    return {
      case_name: caseName, window, generatedAt: now, totalFiles: files.length, rankedFiles: ranked,
      files: limit === undefined ? files : files.slice(0, limit),
      signalsMissing: source.signalsMissing(),
    }
  }

  static rankTallies(parts: { tally: SessionTally; weight: number }[]): { files: FileHotspot[]; ranked: number } {
    const merged = new Map<string, Merged>()
    for (const { tally, weight } of parts) {
      if (!(weight > 0)) continue
      for (const [path, t] of tally.files) {
        let m = merged.get(path)
        if (!m) merged.set(path, (m = { tally: TallyFactory.tally(), sessions: 0 }))
        m.sessions++
        HotspotRanker.add(m.tally, t, weight)
      }
    }
    const all = [...merged].map(([path, m]) => HotspotRanker.hotspot(path, m))
    const ranked = all.filter((f) => !f.lowConfidence).sort(HotspotRanker.byRank)
    ranked.forEach((f, i) => { f.rank = i + 1 })
    const low = all.filter((f) => f.lowConfidence).sort((a, b) => b.troubleEvents - a.troubleEvents || (a.path < b.path ? -1 : 1))
    return { files: [...ranked, ...low], ranked: ranked.length }
  }

  private static hotspot(path: string, m: Merged): FileHotspot {
    const t = m.tally
    const tasks = t.taskIds.size > 0 ? t.taskIds.size : m.sessions
    return {
      path, touches: t.touches, sessions: m.sessions, tasks, troubleEvents: t.troubleEvents,
      perTouch: t.touches === 0 ? 0 : Math.round((t.troubleEvents / t.touches) * 10_000) / 10_000,
      lowConfidence: tasks < MIN_TASKS || t.touches < MIN_TOUCHES, rank: null,
      agentTimeMs: t.ms, tokens: t.tokens, breakdown: t.breakdown,
    }
  }

  private static byRank(a: FileHotspot, b: FileHotspot): number {
    return b.perTouch - a.perTouch || b.troubleEvents - a.troubleEvents || b.touches - a.touches || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
  }

  private static add(into: FileTally, from: FileTally, w: number): void {
    into.touches += from.touches * w
    into.troubleEvents += from.troubleEvents * w
    into.ms += from.ms * w
    into.tokens += from.tokens * w
    for (const id of from.taskIds) into.taskIds.add(id)
    const a = into.breakdown
    const b = from.breakdown
    for (const s of SIGNALS) HotspotRanker.addSignal(a[s], b[s], w)
    a.edits.total += b.edits.total * w
    a.edits.churn += b.edits.churn * w
    a.edits.evidence = HotspotRanker.cut(a.edits.evidence, b.edits.evidence)
    a.testOutcome = HotspotRanker.outcome(a, b)
  }

  private static addSignal(into: SignalCount, from: SignalCount, w: number): void {
    into.count += from.count * w
    into.evidence = HotspotRanker.cut(into.evidence, from.evidence)
  }

  private static cut(a: string[], b: string[]): string[] {
    return a.length >= EVIDENCE_MAX || b.length === 0 ? a : [...a, ...b].slice(0, EVIDENCE_MAX)
  }

  /** a failing latest test in any session wins over a passing one */
  private static outcome(a: FileBreakdown, b: FileBreakdown): FileBreakdown['testOutcome'] {
    const rank = { none: 0, pass: 1, fail: 2 }
    return rank[b.testOutcome.last] > rank[a.testOutcome.last] ? { last: b.testOutcome.last, evidence: [...b.testOutcome.evidence] } : a.testOutcome
  }
}
