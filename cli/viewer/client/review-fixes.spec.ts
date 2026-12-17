import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { FlagsView } from './flags-view'
import type { ViewerData } from './graph-view'
import { ProposalsView } from './proposals-view'
import { ViewState } from './state'
import { FakeDocument, FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG, type ProcessConfig } from '../../../hooks/process/config'
import type { Flag } from '../../../hooks/process/analysis/flags'
import { ProposalMaker } from '../../../hooks/process/analysis/proposals'

const MIN = 60000
const g = globalThis as { document?: unknown; localStorage?: unknown }

const wait = (id: string, at: number, measure: number): Flag => ({ id, kind: 'idle_wait', trace_id: id, label: 'x', evidence: [id], at, measure, unit: 'ms' })
const config = (thresholds: Partial<ProcessConfig['thresholds']>): ProcessConfig => ({
  ...DEFAULT_CONFIG,
  thresholds: { ...DEFAULT_CONFIG.thresholds, ...thresholds },
})

describe('proposals use the given config', () => {
  const waits = [wait('a', 0, 5 * MIN), wait('b', 0, 5 * MIN), wait('c', 0, 5 * MIN)]

  test('a lower idle threshold makes shorter waits long', () => {
    expect(ProposalMaker.make(waits, [], [])).toEqual([])
    expect(ProposalMaker.make(waits, [], [], config({ idleMs: MIN }))[0].finding).toContain('3 waits over 2 min')
  })

  test('the cost text states the configured token limit', () => {
    const cost = (id: string): Flag => ({ ...wait(id, 0, 90000), kind: 'high_cost', unit: 'tokens' })
    const [p] = ProposalMaker.make([cost('a'), cost('b')], [], [], config({ costTokens: 80000 }))
    expect(p.text).toContain('after 80k tokens')
  })
})

describe('the proposal beside a flag', () => {
  test('is one built from that flag, not one that only shares an event', () => {
    const loop = (id: string): Flag => ({ ...wait(id, 0, 3), kind: 'loop', label: 'Edit code/source file', unit: 'count', evidence: ['shared'] })
    const long = ['a', 'b', 'c'].map((id) => ({ ...wait(id, 0, 30 * MIN), evidence: [id === 'a' ? 'shared' : id] }))
    const proposals = ProposalMaker.make([loop('L1'), loop('L2'), ...long], [], [])
    expect(proposals.length).toBe(2)
    expect(FlagsView.proposalFor(long[0], proposals)?.text).toContain('When waiting on the user')
    expect(FlagsView.proposalFor(loop('L1'), proposals)?.text).toContain('After two failed runs')
    expect(FlagsView.proposalFor({ ...wait('short', 0, MIN), evidence: ['shared'] }, proposals)).toBeUndefined()
  })
})

describe('flagged time', () => {
  test('overlapping time is counted once', () => {
    const flags = [wait('a', 10 * MIN, 10 * MIN), wait('b', 15 * MIN, 10 * MIN), wait('c', 30 * MIN, 5 * MIN)]
    expect(FlagsView.flaggedMs(flags)).toBe(20 * MIN)
  })

  test('token and count flags add no time', () => {
    expect(FlagsView.flaggedMs([{ ...wait('a', MIN, 500), unit: 'tokens' }])).toBe(0)
  })
})

describe('apply command', () => {
  test('names the CLI file, the case and the events root, quoted', () => {
    const apply = { cli: "/m o'd/cli/main.ts", caseName: 'my case', root: '/r' }
    expect(ProposalsView.applyCommand('abc', 'T', apply)).toBe(
      `cd '/m o'\\''d/cli' && bun '/m o'\\''d/cli/main.ts' apply abc --text 'T' --case 'my case' --root '/r'`,
    )
  })
})

describe('dismissed list from the builder', () => {
  beforeEach(() => {
    g.document = new FakeDocument([])
    g.localStorage = { getItem: () => '["local"]', setItem: () => {} }
  })
  afterEach(() => {
    delete g.document
    delete g.localStorage
  })

  test('is merged with the ids dismissed in the browser', () => {
    expect(ProposalsView.dismissed(['saved']).sort()).toEqual(['local', 'saved'])
  })

  test('hides that proposal on the Proposals tab', () => {
    const events = [0, 1, 2].flatMap((n) =>
      [0, 41 * MIN].map((ts) => ({
        v: 1, id: `e${n}-${ts}`, ts, run_id: 'r', session_id: 's', task_id: `T${n}`, case: 'c', stage: 'Build',
        event_type: 'tool_call' as const, raw_tool: 'Read', command_head: '', command_sub: '', file_paths: [],
        actor: { kind: 'main' as const }, intent: '', outcome: { status: 'ok' as const },
        tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '',
        source: 'live' as const, approximate: false,
      })),
    )
    const data: ViewerData = { events, config: DEFAULT_CONFIG }
    const ids = ProposalMaker.make(FlagsView.findings(events, DEFAULT_CONFIG), events, []).map((p) => p.id)
    expect(ids.length).toBeGreaterThan(0)
    const root = new FakeNode('div')
    new ProposalsView(new ViewState(), { ...data, dismissed: ids }).render(root as unknown as HTMLElement)
    expect(root.textContent).toContain('No proposals.')
  })
})
