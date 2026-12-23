import { describe, expect, test } from 'bun:test'

import type { ProcessEvent } from '../../hooks/process/event'
import type { Flag } from '../../hooks/process/analysis/flags'
import { ProposalMaker, type Proposal } from '../../hooks/process/analysis/proposals'
import type { FixContext } from './fix-context'
import { RankedFixCatalogue } from './ranked-fix-catalogue'
import { SyntaxLintHook } from './syntax-lint-hook'

const catalogue = new RankedFixCatalogue()
const CLAUDE = '~/.claude/CLAUDE.md'
const KEY = 'sk-abcdef1234567890XYZ'

const ctx = (over: Partial<FixContext> = {}): FixContext => ({
  evidence_step_ids: Array.from({ length: 12 }, (_, n) => `s${n}`),
  sessions: 3,
  proposals: [],
  ...over,
})

const proposal = (over: Partial<Proposal>): Proposal => ({
  id: 'p1',
  finding: 'A finding.',
  evidence: ['e1', 'e2'],
  flagIds: [],
  kinds: ['loop'],
  target: CLAUDE,
  text: 'Proposal wording.',
  saving: { ms: 0, tokens: 0, basis: '' },
  status: 'open',
  ...over,
})

const ev = (over: Partial<ProcessEvent> = {}): ProcessEvent => ({
  v: 1,
  id: 'e',
  ts: 0,
  run_id: 'r1',
  session_id: 's1',
  task_id: 'T-1',
  case: 'c',
  stage: 'Requirements',
  event_type: 'tool_call',
  raw_tool: '',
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
})

const flag = (over: Partial<Flag>): Flag => ({
  id: 'f',
  kind: 'loop',
  trace_id: 'T1',
  label: 'Run tests/pytest',
  evidence: [],
  at: 0,
  measure: 0,
  unit: 'count',
  ...over,
})

const loop = (trace: string): Flag =>
  flag({ id: `loop:${trace}:${trace}:a`, kind: 'loop', trace_id: trace, evidence: [`${trace}:a`, `${trace}:b`, `${trace}:c`], measure: 3 })

const moves: ProcessEvent[] = [
  ev({ id: 'D:1', ts: 0, stage: 'Requirements', event_type: 'stage_move' }),
  ev({ id: 'D:2', ts: 1000, stage: 'Backend', event_type: 'stage_move' }),
]

const kinds = (modeId: string, c: FixContext = ctx()): string[] => catalogue.options(modeId, c).map((o) => o.kind)

describe('RankedFixCatalogue', () => {
  test('D-04: syntax_edit ranks hook, guard, claude_md 1 to 3; the hook carries the install command and config text', () => {
    const options = catalogue.options('syntax_edit', ctx())
    expect(options.map((o) => o.kind)).toEqual(['hook', 'guard', 'claude_md'])
    expect(options.map((o) => o.rank)).toEqual([1, 2, 3])
    expect(options.map((o) => o.id)).toEqual(['syntax_edit:hook:1', 'syntax_edit:guard:1', 'syntax_edit:claude_md:1'])
    const hook = options[0]
    expect(hook.copy_text).not.toBe('')
    expect(hook.copy_text).toBe(SyntaxLintHook.installCommand())
    expect(hook.config_text).toBe(SyntaxLintHook.configText())
    expect(hook.target).toBe('.claude/settings.json')
    expect(hook.planned).toBe(false)
  })

  test('D-04: loop and the other modes give guard then claude_md; hook_block gives only claude_md', () => {
    for (const mode of ['loop', 'rework', 'permission_denial', 'tool_error', 'wrong_file']) {
      expect(kinds(mode)).toEqual(['guard', 'claude_md'])
    }
    expect(kinds('hook_block')).toEqual(['claude_md'])
    expect(catalogue.options('loop', ctx()).map((o) => o.rank)).toEqual([1, 2])
  })

  // the requirement changed: loop and tool_error ship a warning guard (tracemill guards), so only the other guards are planned
  test('D-04: guards are planned with no copy text, except where a warning guard ships; every other option is not planned', () => {
    const all = ['syntax_edit', 'loop', 'rework', 'permission_denial', 'tool_error', 'wrong_file', 'hook_block']
      .flatMap((m) => catalogue.options(m, ctx()))
    const guards = all.filter((o) => o.kind === 'guard')
    expect(guards.length).toBe(6)
    for (const g of guards) {
      const ships = g.mode_id === 'loop' || g.mode_id === 'tool_error'
      expect(g.planned).toBe(!ships)
      expect(g.copy_text).toBe('')
      expect(g.cost).toBe(ships ? 'No tokens: a local check that prints a warning.' : 'Not available yet.')
      expect(g.target).toBe('')
    }
    expect(all.filter((o) => o.kind !== 'guard').every((o) => o.planned === false)).toBe(true)
  })

  test('D-04: every option has a cost and evidence; evidence reads for many, one and no steps', () => {
    const all = ['syntax_edit', 'loop', 'hook_block'].flatMap((m) => catalogue.options(m, ctx()))
    expect(all.every((o) => o.cost.length > 0 && o.evidence.length > 0)).toBe(true)
    expect(all[0].evidence).toBe('Seen in 12 steps over 3 sessions')
    const one = catalogue.options('loop', ctx({ evidence_step_ids: ['s1'], sessions: 1 }))
    expect(one[0].evidence).toBe('Seen in 1 step over 1 session')
    const none = catalogue.options('loop', ctx({ evidence_step_ids: [], sessions: 0 }))
    expect(none.every((o) => o.evidence === 'No recorded events yet')).toBe(true)
  })

  test('D-04: a real ProposalMaker proposal supplies the loop wording and target; no proposal gives the static line', () => {
    const proposals = ProposalMaker.make([loop('T1'), loop('T2')], moves, [])
    const real = proposals.find((p) => p.kinds.includes('loop'))!
    expect(real.text).toBe('After two failed runs of Run tests/pytest, stop and report the failure before a third attempt.')
    const withProposal = catalogue.options('loop', ctx({ proposals }))
    const claude = withProposal.find((o) => o.kind === 'claude_md')!
    expect(claude.copy_text).toBe(real.text)
    expect(claude.target).toBe(real.target)
    expect(claude.summary).toBe(real.finding)
    expect(claude.evidence_step_ids).toEqual(real.evidence.slice(0, 20))

    const fallback = catalogue.options('loop', ctx({ proposals: [] })).find((o) => o.kind === 'claude_md')!
    expect(fallback.copy_text).toBe('After two failed runs of the same step, stop and report the failure before a third attempt.')
    expect(fallback.target).toBe(CLAUDE)
    // a general line says what it is for, without apologising for being general
    expect(fallback.summary).toBe('A rule that helps with this pattern in any project.')
    expect(fallback.title).toBe(`Add a line to ${CLAUDE}`)
    expect(fallback.cost).toBe(`About ${Math.ceil(fallback.copy_text.length / 4)} tokens in every session that reads the file.`)
  })

  test('empty: unknown or empty mode id gives []', () => {
    expect(catalogue.options('nomode', ctx())).toEqual([])
    expect(catalogue.options('', ctx())).toEqual([])
  })

  test('huge: evidence ids are cut to 20; a 5 KB proposal text is cut to 300 code points', () => {
    const big = catalogue.options('syntax_edit', ctx({ evidence_step_ids: Array.from({ length: 10000 }, (_, n) => `s${n}`) }))
    expect(big.every((o) => o.evidence_step_ids.length === 20)).toBe(true)
    const long = [proposal({ text: 'x'.repeat(5000), evidence: ['e1'] })]
    const claude = catalogue.options('loop', ctx({ proposals: long })).find((o) => o.kind === 'claude_md')!
    expect(Array.from(claude.copy_text).length).toBe(300)
  })

  test('hostile: a secret in a proposal text is redacted in the option', () => {
    const secret = [proposal({ text: `Use key ${KEY} for the run.` })]
    const claude = catalogue.options('loop', ctx({ proposals: secret })).find((o) => o.kind === 'claude_md')!
    expect(claude.copy_text.includes(KEY)).toBe(false)
    expect(claude.copy_text).toContain('[redacted]')
  })

  test('the catalogue is pure: two calls give equal results', () => {
    const c = ctx({ proposals: ProposalMaker.make([loop('T1'), loop('T2')], moves, []) })
    expect(catalogue.options('loop', c)).toEqual(catalogue.options('loop', c))
    expect(catalogue.options('syntax_edit', c)).toEqual(catalogue.options('syntax_edit', c))
  })
})

describe('RankedFixCatalogue static wording', () => {
  test('a claude_md option uses the static line when no proposal covers the mode (rework)', () => {
    const rework = catalogue.options('rework', ctx()).find((o) => o.kind === 'claude_md')!
    expect(rework.copy_text).toBe('Do not go back to an earlier stage without saying why and what changed.')
  })
})

test('a tool error whose kind is known gets a line about that error, for the project; others keep the general one', () => {
  const line = (errors?: string[]) => new RankedFixCatalogue().options('tool_error', { evidence_step_ids: ['a'], sessions: 1, proposals: [], errors }).find((o) => o.kind === 'claude_md')!
  expect(line(['module_not_found', 'file_not_read', 'timeout']).copy_text).toMatch(/PYTHONPATH.*Read a file before the first edit/)
  expect(line(['module_not_found']).target).toBe('./CLAUDE.md')
  expect(line(['network']).copy_text).toBe(line().copy_text)
})

describe('guard wording', () => {
  // the requirement changed: where a warning guard ships, the option is not tagged "not in this version yet", and one sentence says what exists and what does not
  test('where a warning guard ships, the guard option is available and says in one sentence what exists now and what does not', () => {
    const ctx: FixContext = { evidence_step_ids: [], sessions: 1, proposals: [], errors: [] }
    for (const mode of ['loop', 'tool_error']) {
      const guard = new RankedFixCatalogue().options(mode, ctx).find((o) => o.kind === 'guard')!
      expect(guard.planned).toBe(false)
      expect(guard.summary).toMatch(/^A guard that warns .+ is in this version \(tracemill guards\); one that .+ is not yet\.$/)
    }
  })

  test('where no guard ships, the option stays tagged as not in this version', () => {
    const ctx: FixContext = { evidence_step_ids: [], sessions: 1, proposals: [], errors: [] }
    for (const mode of ['syntax_edit', 'rework', 'permission_denial', 'wrong_file']) {
      const guard = new RankedFixCatalogue().options(mode, ctx).find((o) => o.kind === 'guard')!
      expect(guard.planned).toBe(true)
      expect(guard.summary).not.toContain('handoff')
    }
  })
})
