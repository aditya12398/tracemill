import type { FlagKind } from '../../hooks/process/analysis/flags'
import type { Proposal } from '../../hooks/process/analysis/proposals'
import { EventLine } from '../../hooks/process/event'
import { FailureModeTaxonomy } from '../failure-modes/failure-mode-taxonomy'
import type { FixCatalogue } from './fix-catalogue'
import type { FixContext } from './fix-context'
import type { FixKind, FixOption } from './fix-option'
import { SyntaxLintHook } from './syntax-lint-hook'

type Draft = Omit<FixOption, 'id' | 'rank' | 'mode_id' | 'evidence' | 'evidence_step_ids'> & { steps?: string[] }

const CLAUDE = '~/.claude/CLAUDE.md'
const EVIDENCE_MAX = 20
const TEXT_MAX = 300
const UNPLANNED_COST = 'Not available yet.'

/** the flag kind whose ProposalMaker wording a mode reuses */
const FLAG_KIND: Record<string, FlagKind> = { loop: 'loop', cost: 'high_cost', wrong_file: 'handoff_gap' }

const GUARD: Record<string, string> = {
  syntax_edit: 'Hold the next step until the edited file parses.',
  loop: 'Stop a step after two failed runs and ask.',
  rework: 'Ask before going back to an earlier stage.',
  cost: 'Pause for a scope check after a set number of tokens without a commit.',
  permission_denial: 'Ask once and remember the answer instead of retrying a denied call.',
  tool_error: 'Block an identical repeat of a call that just failed.',
  wrong_file: 'After a handoff, list the changed files and the branch before the first edit.',
}

const LINE: Record<string, string> = {
  syntax_edit: 'After editing a file, check that it parses before you move on.',
  loop: 'After two failed runs of the same step, stop and report the failure before a third attempt.',
  rework: 'Do not go back to an earlier stage without saying why and what changed.',
  cost: 'Check scope and cost after 50k tokens without a commit, test gain or stage move.',
  permission_denial: 'When a tool call is denied, do not retry it; ask which permission to grant or choose another way.',
  tool_error: 'When a tool call fails, read the error before the next attempt; do not repeat the same call unchanged.',
  wrong_file: 'After a handoff or compaction, check the changed files, the branch and the last test result before changing anything.',
  hook_block: 'When a hook blocks a step, read the block message and change the step; do not repeat it.',
}

const HOOK_TITLE = 'Check each edited file with a hook'
const HOOK_SUMMARY = 'A hook runs a syntax check on every file Claude edits and shows the error straight away.'
const HOOK_COST = 'One quick check after each edit, a few milliseconds, no tokens. Needs jq, and bun or python3, installed.'

/** ranked fix options per failure mode: a tool or hook, a planned guard, then a CLAUDE.md line; pure, nothing applied */
export class RankedFixCatalogue implements FixCatalogue {
  options(modeId: string, ctx: FixContext): FixOption[] {
    const mode = FailureModeTaxonomy.byId(modeId)
    if (mode === null) return []
    const drafts: Draft[] = [...this.hook(mode.id), ...this.guard(mode.id), this.claudeMd(mode.id, ctx.proposals)]
    const evidence = this.evidenceText(ctx)
    const seen = new Map<FixKind, number>()
    return drafts.map((d, i): FixOption => {
      const n = (seen.get(d.kind) ?? 0) + 1
      seen.set(d.kind, n)
      return {
        id: `${mode.id}:${d.kind}:${n}`,
        mode_id: mode.id,
        rank: i + 1,
        kind: d.kind,
        title: d.title,
        summary: d.summary,
        planned: d.planned,
        cost: d.cost,
        evidence,
        evidence_step_ids: (d.steps ?? ctx.evidence_step_ids).slice(0, EVIDENCE_MAX),
        copy_text: d.copy_text,
        config_text: d.config_text,
        target: d.target,
      }
    })
  }

  private hook(modeId: string): Draft[] {
    if (modeId !== 'syntax_edit') return []
    return [{
      kind: 'hook',
      title: HOOK_TITLE,
      summary: HOOK_SUMMARY,
      planned: false,
      cost: HOOK_COST,
      copy_text: SyntaxLintHook.installCommand(),
      config_text: SyntaxLintHook.configText(),
      target: '.claude/settings.json',
    }]
  }

  private guard(modeId: string): Draft[] {
    if (modeId === 'hook_block') return []
    return [{
      kind: 'guard',
      title: 'Guard (planned for wave 2)',
      summary: GUARD[modeId],
      planned: true,
      cost: UNPLANNED_COST,
      copy_text: '',
      config_text: '',
      target: '',
    }]
  }

  private claudeMd(modeId: string, proposals: Proposal[]): Draft {
    const kind = FLAG_KIND[modeId]
    const proposal = proposals.find((p) => kind !== undefined && p.kinds.includes(kind))
    if (proposal !== undefined) {
      const text = EventLine.cut(proposal.text, TEXT_MAX)
      return this.claudeDraft(proposal.target, EventLine.cut(proposal.finding, TEXT_MAX), text, proposal.evidence)
    }
    const text = LINE[modeId]
    return this.claudeDraft(CLAUDE, 'A general rule for this pattern. None of your own sessions has suggested a closer wording yet.', text)
  }

  private claudeDraft(target: string, summary: string, text: string, steps?: string[]): Draft {
    return {
      kind: 'claude_md',
      title: `Add a line to ${target}`,
      summary,
      planned: false,
      cost: `About ${Math.ceil(text.length / 4)} tokens in every session that reads the file.`,
      copy_text: text,
      config_text: '',
      target,
      steps,
    }
  }

  private evidenceText(ctx: FixContext): string {
    const n = ctx.evidence_step_ids.length
    if (n === 0) return 'No recorded events yet'
    return `Seen in ${n} ${n === 1 ? 'step' : 'steps'} over ${ctx.sessions} ${ctx.sessions === 1 ? 'session' : 'sessions'}`
  }
}
