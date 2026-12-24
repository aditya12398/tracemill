import { AXIS_IDS } from './axis-id'
import type { AxisMeasure } from './axis-measure'
import type { AxisMeasureResult } from './axis-measure-result'
import { AutonomyMeasure } from './autonomy-measure'
import { EfficiencyMeasure } from './efficiency-measure'
import { FocusMeasure } from './focus-measure'
import type { GoalCheckSource } from './goal-check-source'
import type { HandcheckLookup } from './handcheck-lookup'
import type { MeasureSource } from './measure-source'
import { QualityMeasure } from './quality-measure'
import { ReliabilityMeasure } from './reliability-measure'
import type { Scope } from './scope'
import { SuccessMeasure } from './success-measure'
import { TaskSettler } from './task-settler'

/** the six raw measures for one scope */
export class ScopeMeasurer {
  constructor(private readonly source: MeasureSource, readonly measures: AxisMeasure[]) {}

  static standard(source: MeasureSource, handcheck: HandcheckLookup, goalChecks: GoalCheckSource, settler: TaskSettler = TaskSettler.logsOnly()): ScopeMeasurer {
    return new ScopeMeasurer(source, [
      new SuccessMeasure(settler), new ReliabilityMeasure(), new FocusMeasure(handcheck),
      new EfficiencyMeasure(), new AutonomyMeasure(handcheck), new QualityMeasure(goalChecks),
    ])
  }

  measure(scope: Scope): AxisMeasureResult[] {
    const tasks = this.source.tasksInScope(scope)
    const ctx = this.source.context()
    return AXIS_IDS.map((axis) => {
      const m = this.measures.find((x) => x.axis === axis)
      if (!m) throw new Error(`no measure for ${axis}`)
      return m.measure(tasks, ctx)
    })
  }
}
