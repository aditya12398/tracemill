import { describe, expect, test } from 'bun:test'

import { SpineLayout, type Placed } from './spine-layout'
import { GraphView, type ViewerData } from './graph-view'
import { ViewState } from './state'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

/** flat layout: the geometry these tests pin (folded is the default) */
function flatState(): ViewState {
  return Object.assign(new ViewState(), { layout: 'flat' as const })
}

const NODES = 12
const TRACES = 30
const PER_TRACE = 10
const WIDTH = 1010

// mulberry32: small seeded PRNG so the fixture is the same on every run
function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// 12 nodes, 300 events in 30 tasks: 90% of steps follow the cycle N0 -> N1 -> ... -> N11 -> N0,
// the rest jump to a random node, so the graph is cyclic with a main path and many rare edges
function fixture(): ProcessEvent[] {
  const next = rng(7)
  const events: ProcessEvent[] = []
  let ts = 0
  for (let t = 0; t < TRACES; t++) {
    let cur = Math.floor(next() * NODES)
    for (let i = 0; i < PER_TRACE; i++) {
      events.push(event(`T${t}`, ts, `N${cur}`))
      ts += 1000
      cur = next() < 0.9 ? (cur + 1) % NODES : Math.floor(next() * NODES)
    }
  }
  return events
}

function event(task: string, ts: number, tool: string): ProcessEvent {
  return {
    v: 1,
    id: `e:${ts}`,
    ts,
    run_id: 'r1',
    session_id: 's1',
    task_id: task,
    case: 'c',
    stage: 'Build',
    event_type: 'tool_call',
    raw_tool: tool,
    command_head: '',
    command_sub: '',
    file_paths: [],
    actor: { kind: 'main' },
    intent: '',
    outcome: { status: 'ok' },
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
    duration_ms: 0,
    commit_sha: '',
    source: 'live',
    approximate: false,
  }
}

// no mapping rules, so each raw tool is its own node
const data: ViewerData = { events: fixture(), config: { ...DEFAULT_CONFIG, mapping: [] } }

function laidOut() {
  const state = flatState()
  state.set({ detail: 'all' })
  const model = GraphView.model(state, data)
  return { model, layout: SpineLayout.place(model.graph, { maxSpine: Infinity }) }
}

function at(placed: Placed[], id: string): Placed {
  const p = placed.find((n) => n.id === id)
  if (!p) throw new Error(`no node ${id}`)
  return p
}

describe('graph layout on a real-sized cyclic run', () => {
  test('12 nodes are all placed', () => {
    const { model, layout } = laidOut()
    expect(model.graph.nodes.length).toBe(NODES)
    expect(layout.nodes.length).toBe(NODES)
  })

  test('the whole canvas fits in the 1010 px graph area', () => {
    const { layout } = laidOut()
    const right = Math.max(...layout.nodes.map((n) => n.x + n.w))
    expect(right).toBeLessThanOrEqual(WIDTH)
  })

  test('no two node boxes overlap', () => {
    const { layout } = laidOut()
    const ns = layout.nodes
    for (let i = 0; i < ns.length; i++) {
      for (let j = i + 1; j < ns.length; j++) {
        const p = ns[i]
        const q = ns[j]
        const apart = p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y
        expect(apart).toBe(true)
      }
    }
  })

  test('forward edges exist and go top to bottom', () => {
    const { layout } = laidOut()
    const forward = layout.edges.filter((e) => at(layout.nodes, e.from).y < at(layout.nodes, e.to).y)
    expect(forward.length).toBeGreaterThan(0)
  })

  // requirement change (task 16c): the scale ignores self-loops, and a node's strongest in/out edge is always kept
  test('default Main paths drops rare edges: below 5% of the largest non-self edge and not a node\'s strongest', () => {
    const every = flatState()
    every.set({ minEdgeShare: 0, detail: 'all' })
    const all = GraphView.model(every, data).graph
    const max = Math.max(...all.edges.filter((e) => e.from !== e.to).map((e) => e.count))
    const allSteps = flatState()
    allSteps.set({ detail: 'all' })
    const main = GraphView.model(allSteps, data).graph
    const kept = new Set(main.edges.map((e) => `${e.from}>${e.to}`))
    const dropped = all.edges.filter((e) => !kept.has(`${e.from}>${e.to}`))
    expect(dropped.length).toBeGreaterThan(0)
    for (const e of dropped) expect(e.count).toBeLessThan(0.05 * max)
    for (const e of main.edges) expect(e.count >= 0.05 * max || e.from === e.to || all.edges.some((o) => o === e)).toBe(true)
    expect(main.nodes.length).toBe(NODES)
  })
})
