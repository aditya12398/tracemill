import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'

import { CostView } from './cost-view'
import { FlagsView } from './flags-view'
import type { ViewerData } from './graph-view'
import { ProposalsView } from './proposals-view'
import { ViewState } from './state'
import { FakeDocument, FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import type { Proposal } from '../../../hooks/process/analysis/proposals'

// these tests are about counting and drawing loops, so any repeat counts; loop-rule.spec.ts covers what qualifies
const ANY_REPEAT = { ...DEFAULT_CONFIG, thresholds: { ...DEFAULT_CONFIG.thresholds, loopFailures: 0 } }

function ev(task: string, ts: number, over: Partial<ProcessEvent> = {}): ProcessEvent {
  return {
    v: 1,
    id: `e${ts}-${task}`,
    ts,
    run_id: 'r1',
    session_id: 's1',
    task_id: task,
    case: 'c',
    stage: 'Backend',
    event_type: 'tool_call',
    raw_tool: 'Edit',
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
    ...over,
  }
}

const MIN = 60000

const SOFTDEV: ProcessEvent[] = [
  ev('T-1', 0, { id: 'd0', event_type: 'stage_move', stage: 'Requirements', raw_tool: '' }),
  ev('T-1', 1000, { id: 'd1', event_type: 'stage_move', stage: 'Backend', raw_tool: '' }),
  ev('T-1', 2000, { id: 'l1' }),
  ev('T-1', 3000, { id: 'l2' }),
  ev('T-1', 4000, { id: 'l3' }),
  ev('T-2', 4000, { id: 'i0', raw_tool: 'Read' }),
  ev('T-2', 4000 + 41 * MIN, { id: 'i1', raw_tool: 'Read' }),
  ev('T-3', 0, { id: 'u0', event_type: 'decision', raw_tool: '' }),
  ev('T-3', 15 * MIN, { id: 'u1', raw_tool: 'Read' }),
  ev('T-4', 0, { id: 'm0', raw_tool: 'Read', actor: { kind: 'main', model: 'm-small' }, tokens: { input: 0, output: 5, cache_read: 0, cache_write: 0 } }),
  ev('T-5', 0, { id: 'm1', raw_tool: 'Read', actor: { kind: 'main', model: 'm-big' }, tokens: { input: 0, output: 500, cache_read: 0, cache_write: 0 } }),
]

const NON_SOFTDEV: ProcessEvent[] = [
  ev('T-1', 0, { id: 'n0', stage: 'Build' }),
  ev('T-1', 1000, { id: 'n1', stage: 'Build' }),
  ev('T-1', 2000, { id: 'n2', stage: 'Build' }),
  ev('T-2', 0, { id: 'n3', stage: 'Build', raw_tool: 'Read' }),
  ev('T-2', 41 * MIN, { id: 'n4', stage: 'Build', raw_tool: 'Read' }),
]

const data = (events: ProcessEvent[]): ViewerData => ({ events, config: ANY_REPEAT })

function walk(node: FakeNode, pred: (n: FakeNode) => boolean): FakeNode[] {
  const out: FakeNode[] = []
  const visit = (n: FakeNode): void => {
    if (pred(n)) out.push(n)
    n.children.forEach(visit)
  }
  visit(node)
  return out
}

function section(root: FakeNode, title: string): FakeNode | undefined {
  return walk(root, (n) => n.nodeName === 'section' && (n.firstChild?.textContent ?? '').startsWith(title))[0]
}

function button(root: FakeNode, label: string): FakeNode {
  const found = walk(root, (n) => n.nodeName === 'button' && n.textContent === label)[0]
  if (found === undefined) throw new Error(`no button ${label}`)
  return found
}

const HOSTILE = `it's "x" <img src=x onerror=alert(1)> $(rm -rf ~)\nsecond line`

function quoteFor(text: string): string {
  return ProposalsView.quote(text)
}

const g = globalThis as { document?: unknown; localStorage?: unknown; navigator?: unknown }
let saved: { document?: unknown; localStorage?: unknown; navigator?: unknown } = {}
let store: Map<string, string>

beforeEach(() => {
  saved = { document: g.document, localStorage: g.localStorage, navigator: g.navigator }
  g.document = new FakeDocument(['app'])
  store = new Map()
  g.localStorage = {
    getItem: (k: string): string | null => store.get(k) ?? null,
    setItem: (k: string, v: string): void => {
      store.set(k, v)
    },
  }
})

afterEach(() => {
  g.document = saved.document
  g.localStorage = saved.localStorage
  g.navigator = saved.navigator
})

describe('FlagsView', () => {
  test('findings carry their exact measures and evidence links', () => {
    const root = new FakeNode('div')
    new FlagsView(new ViewState(), data(SOFTDEV)).render(root as unknown as HTMLElement)
    const text = root.textContent
    expect(text).toContain('3 runs')
    expect(text).toContain('41m 0s')
    expect(text).toContain('15m 0s')
    expect(text).toContain('1 run')
    expect(text).not.toContain('Rework')
    const loop = walk(root, (n) => (n.attributes.class ?? '').startsWith('finding-block') && n.textContent.includes('Loop')) [0] as FakeNode
    const links = walk(loop, (n) => n.nodeName === 'a').map((n) => n.attributes.href)
    expect(links).toEqual(['#event/l1', '#event/l2', '#event/l3'])
  })

  test('the board summary counts the findings', () => {
    const root = new FakeNode('div')
    new FlagsView(new ViewState(), data(SOFTDEV)).render(root as unknown as HTMLElement)
    const count = FlagsView.findings(SOFTDEV, ANY_REPEAT).length
    expect(walk(root, (n) => n.attributes.class === 'summary')[0].textContent).toContain(`${count} findings`)
  })

  test('a non-SoftDev log shows the notice and no deviation finding', () => {
    const root = new FakeNode('div')
    new FlagsView(new ViewState(), data(NON_SOFTDEV)).render(root as unknown as HTMLElement)
    expect(root.textContent).toContain('Non-SoftDev log: only loop, idle and cost flags are shown.')
    expect(root.textContent).not.toContain('Deviation')
    expect(root.textContent).toContain('3 runs')
    expect(root.textContent).toContain('41m 0s')
  })

  test('no flags shows No findings.', () => {
    const root = new FakeNode('div')
    new FlagsView(new ViewState(), data([ev('T-1', 0, { id: 'x0' })])).render(root as unknown as HTMLElement)
    expect(root.textContent).toContain('No findings.')
  })

  test('the cost section sorts each table by output tokens', () => {
    const root = new FakeNode('div')
    new FlagsView(new ViewState(), data(SOFTDEV)).render(root as unknown as HTMLElement)
    const model = section(root, 'By model')?.textContent ?? ''
    expect(model.indexOf('m-big')).toBeGreaterThan(-1)
    expect(model.indexOf('m-big')).toBeLessThan(model.indexOf('m-small'))
  })

  test('CostView renders the four tables', () => {
    const root = new FakeNode('div')
    new CostView(new ViewState(), data(SOFTDEV)).render(root as unknown as HTMLElement)
    for (const title of ['By activity', 'By agent type', 'By model', 'By stage']) {
      expect(section(root, title)).toBeDefined()
    }
  })
})

describe('ProposalsView', () => {
  test('proposal text is the value of the textarea, never markup', () => {
    const proposal: Proposal = {
      id: 'abc12345',
      finding: 'Finding',
      evidence: [],
      target: '~/.claude/CLAUDE.md',
      text: HOSTILE,
      saving: { ms: 0, tokens: 0, basis: '' },
      status: 'open',
    }
    const root = new FakeNode('div')
    new ProposalsView(new ViewState(), data([])).list(root as unknown as HTMLElement, [proposal])
    const area = walk(root, (n) => n.nodeName === 'textarea')[0]
    expect(area.value).toBe(HOSTILE)
    expect(area.children.length).toBe(0)
    expect(walk(root, (n) => n.nodeName === 'img').length).toBe(0)
  })

  test('render shows the generated proposal with its target and text', () => {
    const root = new FakeNode('div')
    new ProposalsView(new ViewState(), data(SOFTDEV)).render(root as unknown as HTMLElement)
    expect(root.textContent).toContain('Stage moved out of order, to Backend.')
    expect(root.textContent).toContain('~/.claude/skills/softdev/SKILL.md')
    const area = walk(root, (n) => n.nodeName === 'textarea')[0]
    expect(area.value).toBe('Do not move to Backend before Specs+lookup is approved.')
  })

  test('the apply command round-trips through sh printf', () => {
    for (const text of [`it's "x" $(y)`, HOSTILE]) {
      const out = execFileSync('sh', ['-c', `printf %s ${quoteFor(text)}`], { encoding: 'utf8' })
      expect(out).toBe(text)
    }
    expect(ProposalsView.applyCommand('abc12345', `it's`)).toBe(`bun cli/main.ts apply abc12345 --text ${quoteFor(`it's`)}`)
    expect(quoteFor(`it's`)).toBe(`'it'\\''s'`)
  })

  test('Copy apply command writes the command and shows the run notice', () => {
    const written: string[] = []
    g.navigator = { clipboard: { writeText: async (t: string): Promise<void> => { written.push(t) } } }
    const root = new FakeNode('div')
    const proposal: Proposal = {
      id: 'abc12345',
      finding: 'Finding',
      evidence: [],
      target: '~/.claude/CLAUDE.md',
      text: HOSTILE,
      saving: { ms: 0, tokens: 0, basis: '' },
      status: 'open',
    }
    new ProposalsView(new ViewState(), data([])).list(root as unknown as HTMLElement, [proposal])
    button(root, 'Copy apply command').dispatch('click')
    expect(written).toEqual([ProposalsView.applyCommand('abc12345', HOSTILE)])
    expect(root.textContent).toContain('Run this in a terminal to apply.')
  })

  test('Dismiss stores the id in the process-dismissed localStorage key', () => {
    const root = new FakeNode('div')
    const proposal: Proposal = {
      id: 'abc12345',
      finding: 'Finding',
      evidence: [],
      target: '~/.claude/CLAUDE.md',
      text: 'text',
      saving: { ms: 0, tokens: 0, basis: '' },
      status: 'open',
    }
    new ProposalsView(new ViewState(), data([])).list(root as unknown as HTMLElement, [proposal])
    button(root, 'Dismiss').dispatch('click')
    expect(JSON.parse(store.get('process-dismissed') ?? 'null')).toEqual(['abc12345'])
  })
})
