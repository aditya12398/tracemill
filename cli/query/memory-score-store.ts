import type { CurveAnchorRow, ScoreStore } from '../score/score-store'
import type { ScoreResult } from '../score/score-result'
import type { Scope } from '../score/scope'
import type { TaskMode } from '../score/task-mode'

/** keeps results in memory: the runner wants a store, a query must write nothing */
export class MemoryScoreStore implements ScoreStore {
  private readonly results: ScoreResult[] = []
  private readonly curves = new Map<string, CurveAnchorRow[]>()

  open(): void {}
  close(): void {}

  save(result: ScoreResult): void {
    this.results.push(result)
  }

  find(scope: Scope, mode: TaskMode): ScoreResult | null {
    const hits = this.results.filter((r) => r.scope.kind === scope.kind && r.scope.id === scope.id && r.mode === mode)
    return hits.length === 0 ? null : hits[hits.length - 1]!
  }

  saveCurve(version: string, rows: CurveAnchorRow[]): void {
    this.curves.set(version, rows)
  }

  curveRows(version: string): CurveAnchorRow[] {
    return this.curves.get(version) ?? []
  }
}
