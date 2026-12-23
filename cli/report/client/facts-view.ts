import type { ProcessEvent } from '../../../hooks/process/event'
import type { Fact, FactId } from '../facts/fact'
import { ReportFacts } from '../facts/report-facts'
import type { ReportData } from '../report-data'

/**
 * The facts a page shows. With no filter it is the set built with the report; with a filter it is the same
 * rules run on the filtered events, so a filtered page and the full report never use two ways of counting.
 */
export class FactsView {
  private static readonly cache = new WeakMap<object, Map<FactId, Fact>>()

  static of(ctx: { data: ReportData; events: ProcessEvent[] }): Map<FactId, Fact> {
    // pages get a filtered copy even with no filter set; a subset as long as the whole is the whole
    if (ctx.data.facts && ctx.events.length === ctx.data.events.length) return FactsView.embedded(ctx.data)
    const hit = FactsView.cache.get(ctx.events)
    if (hit) return hit
    const map = ReportFacts.byId(ReportFacts.compute(ReportFacts.inputOf(ctx.data, ctx.events)))
    FactsView.cache.set(ctx.events, map)
    return map
  }

  private static embedded(data: ReportData): Map<FactId, Fact> {
    const key = data.facts as object
    const hit = FactsView.cache.get(key)
    if (hit) return hit
    const map = ReportFacts.byId(data.facts!.facts)
    FactsView.cache.set(key, map)
    return map
  }
}
