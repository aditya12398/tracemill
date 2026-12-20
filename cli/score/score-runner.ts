import type { AxisMeasure } from './axis-measure'
import { CurveChooser } from './curve-chooser'
import type { MeasureSource } from './measure-source'
import { MeasuredHistorySource } from './measured-history-source'
import { OwnHistoryCurve } from './own-history-curve'
import { ScoreEngine } from './score-engine'
import type { ScoreResult } from './score-result'
import type { ScoreStore } from './score-store'
import type { Scope } from './scope'
import { TASK_MODES, type TaskMode } from './task-mode'

/** measures a scope, picks the curve, scores, stores and returns the result; never writes to the source */
export class ScoreRunner {
  private readonly engine = new ScoreEngine()

  constructor(
    private readonly source: MeasureSource,
    private readonly measures: AxisMeasure[],
    private readonly store: ScoreStore,
    private readonly config: { smallSampleBelow: number; now: () => number },
  ) {}

  run(scope: Scope, mode?: TaskMode): ScoreResult {
    const tasks = this.source.tasksInScope(scope)
    const chosen = mode ?? ScoreRunner.commonMode(tasks.map((t) => t.mode))
    const ctx = this.source.context()
    const axes = this.measures.map((m) => m.measure(tasks, ctx))
    const choice = CurveChooser.choose(new MeasuredHistorySource(this.source, this.measures), chosen)
    const result = this.engine.score({
      scope, mode: chosen, axes,
      tasksInScope: tasks.filter((t) => t.finished).length,
      finishedTotal: choice.finishedTotal, curve: choice.curve,
      smallSampleBelow: this.config.smallSampleBelow, now: this.config.now(),
    })
    if (choice.curve instanceof OwnHistoryCurve) this.store.saveCurve(choice.curve.version, choice.curve.snapshot())
    this.store.save(result)
    return result
  }

  /** the most common mode; a tie goes in the order build, fix, research, ops; no tasks gives build */
  private static commonMode(modes: TaskMode[]): TaskMode {
    let best: TaskMode = 'build'
    let bestCount = 0
    for (const m of TASK_MODES) {
      const n = modes.filter((x) => x === m).length
      if (n > bestCount) { best = m; bestCount = n }
    }
    return best
  }
}
