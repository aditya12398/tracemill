import type { CostPicks } from '../words/cost-words'
import type { CostFlowSet, FlowRecord, FlowTask } from './cost-flows'

/** What a pick keeps: the flows that pass through every picked name, one name per column at most. */
export class CostPick {
  readonly on: FlowRecord[]
  readonly total: number

  constructor(readonly set: CostFlowSet, readonly picks: CostPicks) {
    this.on = set.records.filter((r) => picks.every((p, col) => p === null || r.path[col] === p))
    this.total = CostPick.sum(this.on)
  }

  static none(): CostPicks {
    return [null, null, null]
  }

  /** a second click on a picked name undoes it; a name in a picked column replaces the pick there */
  static toggle(picks: CostPicks, col: number, id: string): CostPicks {
    const next: CostPicks = [...picks]
    next[col] = picks[col] === id ? null : id
    return next
  }

  get any(): boolean {
    return this.picks.some((p) => p !== null)
  }

  /** the kept amount in a node, and how many tasks it comes from */
  node(col: number, id: string): { value: number; tasks: number } {
    const list = this.on.filter((r) => r.path[col] === id)
    return { value: CostPick.sum(list), tasks: new Set(list.map((r) => r.task)).size }
  }

  /** a band between two columns: its full amount and the part the pick keeps */
  band(col: number, from: string, to: string): { all: number; on: number } {
    const match = (r: FlowRecord): boolean => r.path[col] === from && r.path[col + 1] === to
    return { all: CostPick.sum(this.set.records.filter(match)), on: CostPick.sum(this.on.filter(match)) }
  }

  /** the band's kept part that ends in a task that was not finished */
  bandUnfinished(col: number, from: string, to: string): number {
    return CostPick.sum(this.on.filter((r) => r.path[col] === from && r.path[col + 1] === to && r.path[2] === 'not'))
  }

  /** the tasks the pick keeps, each with its kept amount; in a node when given */
  tasks(col?: number, id?: string): Array<{ task: FlowTask; value: number }> {
    const byKey = new Map(this.set.tasks.map((t) => [t.key, t]))
    const amounts = new Map<string, number>()
    for (const r of this.on) {
      if (col !== undefined && r.path[col] !== id) continue
      amounts.set(r.task, (amounts.get(r.task) ?? 0) + r.v)
    }
    return [...amounts.entries()]
      .map(([key, value]) => ({ task: byKey.get(key)!, value }))
      .filter((t) => t.task !== undefined)
      .sort((a, b) => b.value - a.value || a.task.key.localeCompare(b.task.key))
  }

  private static sum(list: FlowRecord[]): number {
    return list.reduce((a, r) => a + r.v, 0)
  }
}
