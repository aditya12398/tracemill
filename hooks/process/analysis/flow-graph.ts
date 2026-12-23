import { LoopFlag } from './loop-flag'
import type { Activity, ActivityMapper } from '../activity-map'
import type { ProcessConfig } from '../config'
import type { ProcessEvent } from '../event'
import type { Flag, FlagKind } from './flags'
import type { Trace } from './trace-builder'

export type Detail = 'group' | 'step'

export interface IntentEvent { id: string; intent: string }

export interface GraphNode {
  id: string
  label: string
  group: string
  count: number
  traces: number
  meanMs: number
  /** mean of event index / trace length over the node's occurrences, 0 (start) to just under 1 (end) */
  position: number
  tokens: number
  /** output tokens only, the sum of the events' tokens.output */
  tokensOut: number
  failed: number
  loops: number
  idleWaits: number
  /** kinds of the flags whose evidence events belong to this node, each kind once */
  flagged: FlagKind[]
  intents: string[]
  intentEvents: IntentEvent[]
}

export interface GraphEdge { from: string; to: string; count: number; meanMs: number }
export interface Graph { nodes: GraphNode[]; edges: GraphEdge[]; traceCount: number }

interface Acc {
  group: string
  count: number
  traces: Set<number>
  ms: number
  msCount: number
  pos: number
  posCount: number
  tokens: number
  tokensOut: number
  failed: number
  loops: number
  idleWaits: number
  flagged: Set<FlagKind>
  intents: { ts: number; text: string; id: string }[]
}

interface Pair { from: string; to: string; count: number; total: number }

const INTENTS_MAX = 50

export class FlowGraph {
  private readonly mapper: ActivityMapper
  private readonly config: ProcessConfig

  constructor(mapper: ActivityMapper, config: ProcessConfig) {
    this.mapper = mapper
    this.config = config
  }

  build(traces: Trace[], detail: Detail, expanded: Set<string> = new Set(), splitByStage = false, flags: Flag[] = []): Graph {
    return this.analyse(traces, detail, expanded, splitByStage, flags).graph
  }

  /** The graph, and the node each event of the traces is drawn in (sessions are in no node). */
  analyse(traces: Trace[], detail: Detail, expanded: Set<string> = new Set(), splitByStage = false, flags: Flag[] = []): { graph: Graph; owner: Map<string, string> } {
    const nodes = new Map<string, Acc>()
    const pairs = new Map<string, Pair>()
    const owner = new Map<string, string>()
    traces.forEach((trace, index) => {
      const seq = trace.events
        .filter((e) => !FlowGraph.isSession(e))
        .map((e) => {
          const a = this.mapper.map(e)
          return { e, group: a.group, id: this.nodeId(a, e.stage, detail, expanded, splitByStage) }
        })
      const perTrace = new Map<string, ProcessEvent[]>()
      seq.forEach(({ e, group, id }, i) => {
        owner.set(e.id, id)
        const acc = FlowGraph.acc(nodes, id, group)
        acc.count += 1
        acc.traces.add(index)
        if (e.duration_ms !== 0 || e.outcome.status !== 'unknown') {
          acc.ms += e.duration_ms
          acc.msCount += 1
        }
        acc.pos += i / seq.length
        acc.posCount += 1
        acc.tokens += e.tokens.input + e.tokens.output + e.tokens.cache_write
        acc.tokensOut += e.tokens.output
        if (e.outcome.status === 'fail') acc.failed += 1
        if (e.intent !== '') acc.intents.push({ ts: e.ts, text: e.intent, id: e.id })
        const run = perTrace.get(id)
        if (run) run.push(e)
        else perTrace.set(id, [e])
        if (i === 0) return
        const prev = seq[i - 1]
        const gap = e.ts - prev.e.ts
        if (gap > this.config.thresholds.idleMs) acc.idleWaits += 1
        const pair = FlowGraph.pair(pairs, prev.id, id)
        pair.count += 1
        pair.total += gap
      })
      for (const [id, runs] of perTrace) {
        if (LoopFlag.isLoop(runs, this.config.thresholds)) FlowGraph.acc(nodes, id, '').loops += 1
      }
    })
    for (const flag of flags) {
      for (const eventId of flag.evidence) {
        const id = owner.get(eventId)
        if (id !== undefined) nodes.get(id)!.flagged.add(flag.kind)
      }
    }
    const graph: Graph = {
      nodes: [...nodes].sort(([a], [b]) => FlowGraph.text(a, b)).map(([id, acc]) => FlowGraph.node(id, acc)),
      edges: [...pairs.values()]
        .sort((a, b) => FlowGraph.text(a.from, b.from) || FlowGraph.text(a.to, b.to))
        .map((p) => ({ from: p.from, to: p.to, count: p.count, meanMs: p.total / p.count })),
      traceCount: traces.length,
    }
    return { graph, owner }
  }

  private nodeId(a: Activity, stage: string, detail: Detail, expanded: Set<string>, splitByStage: boolean): string {
    const base = detail === 'step' || expanded.has(a.group) ? `${a.group}/${a.step}` : a.group
    return splitByStage ? `${base} · ${stage}` : base
  }

  private static isSession(e: ProcessEvent): boolean {
    return e.event_type.startsWith('session_')
  }

  private static acc(nodes: Map<string, Acc>, id: string, group: string): Acc {
    const have = nodes.get(id)
    if (have) return have
    const fresh: Acc = { group, count: 0, traces: new Set(), ms: 0, msCount: 0, pos: 0, posCount: 0, tokens: 0, tokensOut: 0, failed: 0, loops: 0, idleWaits: 0, flagged: new Set(), intents: [] }
    nodes.set(id, fresh)
    return fresh
  }

  private static pair(pairs: Map<string, Pair>, from: string, to: string): Pair {
    // the length keeps two pairs apart whose joined text is the same
    const key = `${from.length}:${from}${to}`
    const have = pairs.get(key)
    if (have) return have
    const fresh: Pair = { from, to, count: 0, total: 0 }
    pairs.set(key, fresh)
    return fresh
  }

  private static node(id: string, acc: Acc): GraphNode {
    return {
      id,
      label: id,
      group: acc.group,
      count: acc.count,
      traces: acc.traces.size,
      meanMs: acc.msCount === 0 ? 0 : acc.ms / acc.msCount,
      position: acc.posCount === 0 ? 0 : acc.pos / acc.posCount,
      tokens: acc.tokens,
      tokensOut: acc.tokensOut,
      failed: acc.failed,
      loops: acc.loops,
      idleWaits: acc.idleWaits,
      flagged: [...acc.flagged],
      intents: FlowGraph.intents(acc.intents),
      intentEvents: FlowGraph.intentEvents(acc.intents),
    }
  }

  private static intents(list: { ts: number; text: string; id: string }[]): string[] {
    return FlowGraph.intentEvents(list).map((x) => x.intent)
  }

  private static intentEvents(list: { ts: number; text: string; id: string }[]): IntentEvent[] {
    const seen = new Set<string>()
    const out: IntentEvent[] = []
    for (const { text, id } of [...list].sort((a, b) => b.ts - a.ts)) {
      if (seen.has(text)) continue
      seen.add(text)
      out.push({ id, intent: text })
    }
    return out.slice(0, INTENTS_MAX)
  }

  private static text(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0
  }
}
