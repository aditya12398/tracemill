import type { ProcessEvent, Tokens } from '../hooks/process/event'

export interface TotalsReport {
  events: number
  model_calls: number
  output_tokens: number
  agent_output_tokens: number
  agent_runs: number
  decisions: number
  compactions: number
  commits: number
  friction: number
}

export class Totals {
  static summarize(events: ProcessEvent[]): TotalsReport {
    const r: TotalsReport = {
      events: events.length,
      model_calls: 0,
      output_tokens: 0,
      agent_output_tokens: 0,
      agent_runs: 0,
      decisions: 0,
      compactions: 0,
      commits: 0,
      friction: 0,
    }
    for (const e of events) {
      if (Totals.carries(e.tokens)) r.model_calls += 1
      r.output_tokens += e.tokens.output
      if (e.actor.kind === 'agent') r.agent_output_tokens += e.tokens.output
      if (e.event_type === 'agent_return') r.agent_runs += 1
      if (e.event_type === 'decision') r.decisions += 1
      if (e.event_type === 'context_loss' && e.context_loss_kind === 'compaction') r.compactions += 1
      if (e.event_type === 'commit') r.commits += 1
      if (e.event_type === 'friction') r.friction += 1
    }
    return r
  }

  private static carries(t: Tokens): boolean {
    return t.input > 0 || t.output > 0 || t.cache_read > 0 || t.cache_write > 0
  }
}
