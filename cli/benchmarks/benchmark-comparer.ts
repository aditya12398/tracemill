import type { BenchmarkComparison, BenchmarkFile, BenchmarkInfo, BenchmarkPoint, Relation, UserResult } from './benchmark-types'

const DEMO_CAVEAT = 'Demo figure, not checked against the source.'
const LAST_CAVEAT = 'Different tasks and scoring from the public benchmark: a reference point, not a ranking.'
const PERCENT_BAND = 5
const MINUTES_HIGH = 1.25
const MINUTES_LOW = 0.8

export class BenchmarkComparer {
  private readonly file: BenchmarkFile

  constructor(file: BenchmarkFile) {
    this.file = file
  }

  compare(results: UserResult[]): BenchmarkComparison[] {
    const out: BenchmarkComparison[] = []
    for (const benchmark of this.file.benchmarks) {
      const points = this.file.points
        .filter((p) => p.benchmark === benchmark.id)
        .sort((a, b) => b.value - a.value)
      for (const point of points) {
        for (const user of results) {
          if (user.kind !== point.kind) continue
          if (user.benchmarkId !== undefined && user.benchmarkId !== point.benchmark) continue
          if (!Number.isFinite(user.value)) continue
          out.push(BenchmarkComparer.row(user, point, benchmark))
        }
      }
    }
    return out
  }

  static describe(c: BenchmarkComparison): string {
    return `${c.user.label} ${c.user.value} vs ${c.point.subject} ${c.point.value} (${c.benchmark.name}, ${c.benchmark.metric}, ${c.point.date}): ${c.relation}${c.demo ? ' [demo]' : ''}`
  }

  private static row(user: UserResult, point: BenchmarkPoint, benchmark: BenchmarkInfo): BenchmarkComparison {
    const delta = user.value - point.value
    const caveats: string[] = []
    if (point.demo) caveats.push(DEMO_CAVEAT)
    if (user.n < 5) caveats.push(`Small sample: ${user.n} tasks.`)
    caveats.push(LAST_CAVEAT)
    return {
      user,
      point,
      benchmark,
      delta,
      relation: BenchmarkComparer.relation(user.value, point, delta),
      demo: point.demo,
      caveats,
    }
  }

  private static relation(value: number, point: BenchmarkPoint, delta: number): Relation {
    if (point.kind === 'percent') {
      if (delta > PERCENT_BAND) return 'above'
      if (delta < -PERCENT_BAND) return 'below'
      return 'near'
    }
    const ratio = value / point.value
    if (ratio > MINUTES_HIGH) return 'above'
    if (ratio < MINUTES_LOW) return 'below'
    return 'near'
  }
}
