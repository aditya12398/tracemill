import { DEFAULT_CONFIG, type ProcessConfig } from '../config'
import type { ProcessEvent } from '../event'
import { CommandAdvice } from './advice/command-advice'
import { CorrectionAdvice } from './advice/correction-advice'
import type { Draft } from './advice/draft'
import { RereadAdvice } from './advice/reread-advice'
import type { Flag } from './flags'

export interface Proposal {
  id: string
  finding: string
  evidence: string[]
  /** the flags this proposal was built from */
  flagIds: string[]
  /** the kinds of finding the rule is meant to stop */
  kinds: Flag['kind'][]
  target: string
  text: string
  saving: { ms: number; tokens: number; basis: string }
  status: 'open' | 'dismissed'
}

const CLAUDE = '~/.claude/CLAUDE.md'
const SOFTDEV = '~/.claude/skills/softdev/SKILL.md'
const MINUTE = 60000

export class ProposalMaker {
  static make(flags: Flag[], events: ProcessEvent[], dismissed: string[], config: ProcessConfig = DEFAULT_CONFIG): Proposal[] {
    const byId = new Map(events.map((e): [string, ProcessEvent] => [e.id, e]))
    // what names a command, your words or a file comes first: it is the most specific
    const drafts = [
      ...CommandAdvice.drafts(events),
      ...CorrectionAdvice.drafts(events),
      ...RereadAdvice.drafts(events),
      ProposalMaker.loop(flags, config),
      ProposalMaker.deviation(flags, byId, config),
      ProposalMaker.cost(flags, config),
      ProposalMaker.stall(flags, config),
      ProposalMaker.testFirst(flags),
      ProposalMaker.handoffGap(flags),
    ]
    const merged = new Map<string, Proposal>()
    for (const d of drafts) {
      if (d === null) continue
      const p = ProposalMaker.build(d, dismissed)
      if (!merged.has(p.id)) merged.set(p.id, p)
    }
    return [...merged.values()]
  }

  private static loop(flags: Flag[], config: ProcessConfig): Draft | null {
    const activities = ProposalMaker.literalActivities(config)
    const groups = new Map<string, Flag[]>()
    for (const f of flags) {
      if (f.kind !== 'loop' || !activities.has(f.label)) continue
      groups.set(f.label, [...(groups.get(f.label) ?? []), f])
    }
    const tasks = (list: Flag[]): number => new Set(list.map((f) => f.trace_id)).size
    const best = [...groups].filter(([, list]) => tasks(list) >= 2).sort((a, b) => tasks(b[1]) - tasks(a[1]))[0]
    if (!best) return null
    const [activity, list] = best
    return {
      target: CLAUDE,
      text: `After two failed runs of ${activity}, stop and report the failure before a third attempt.`,
      finding: `${activity} looped in ${tasks(list)} tasks.`,
      desc: `${ProposalMaker.count(list.length, 'loop')} of ${activity}`,
      flags: list,
    }
  }

  private static deviation(flags: Flag[], byId: Map<string, ProcessEvent>, config: ProcessConfig): Draft | null {
    const list = flags.filter((f) => f.kind === 'deviation')
    const first = list[0]
    if (!first) return null
    const [fromId, toId] = first.evidence
    const from = byId.get(fromId)
    const to = byId.get(toId)
    const order = config.stageOrder
    if (!from || !to || order.indexOf(from.stage) < 0 || order.indexOf(to.stage) < 0) return null
    const i = order.indexOf(to.stage)
    const missed = i > 0 ? order[i - 1] : from.stage
    return {
      target: SOFTDEV,
      text: `Do not move to ${to.stage} before ${missed} is approved.`,
      finding: `Stage moved out of order, to ${to.stage}.`,
      desc: ProposalMaker.count(list.length, 'stage deviation'),
      flags: list,
    }
  }

  private static cost(flags: Flag[], config: ProcessConfig): Draft | null {
    const list = flags.filter((f) => f.kind === 'high_cost')
    const tasks = new Set(list.map((f) => f.trace_id)).size
    if (tasks < 2) return null
    const { costTokens } = config.thresholds
    const limit = costTokens % 1000 === 0 ? `${costTokens / 1000}k` : `${costTokens}`
    return {
      target: CLAUDE,
      text: `Check scope and cost after ${limit} tokens without a commit, test gain or stage move.`,
      finding: `${tasks} tasks used over ${costTokens} tokens with no commit, test gain or stage move.`,
      desc: ProposalMaker.count(tasks, 'costly task'),
      flags: list,
    }
  }

  private static stall(flags: Flag[], config: ProcessConfig): Draft | null {
    const list = flags.filter((f) => f.kind === 'drift' && f.label === 'stall')
    return ProposalMaker.guardrail(list, {
      text: `After ${config.thresholds.stallCalls} tool calls with no edit, commit or passing test, stop and say what you are looking for and what you will do next.`,
      finding: 'tasks went that long with no progress.',
      desc: `${list.length} stalled stretches`,
    })
  }

  private static testFirst(flags: Flag[]): Draft | null {
    const list = flags.filter((f) => f.kind === 'drift' && f.label === 'test_first')
    return ProposalMaker.guardrail(list, {
      text: 'When a test fails, fix the code first; change the test only after saying why the test is wrong.',
      finding: 'tasks changed a test right after it failed.',
      desc: `${list.length} test changes after a failure`,
    })
  }

  private static handoffGap(flags: Flag[]): Draft | null {
    const list = flags.filter((f) => f.kind === 'handoff_gap')
    return ProposalMaker.guardrail(list, {
      text: 'After a handoff or compaction, check the changed files, the branch and the last test result before changing anything.',
      finding: 'tasks had trouble just after a handoff.',
      desc: `${list.length} handoff troubles`,
    })
  }

  /** a guardrail is offered only when its findings cover 2 or more tasks */
  private static guardrail(list: Flag[], rule: { text: string; finding: string; desc: string }): Draft | null {
    const tasks = new Set(list.map((f) => f.trace_id)).size
    if (tasks < 2) return null
    return { target: CLAUDE, text: rule.text, finding: `${tasks} ${rule.finding}`, desc: rule.desc, flags: list }
  }

  private static build(d: Draft, dismissed: string[]): Proposal {
    const ms = d.flags.filter((f) => f.unit === 'ms').reduce((sum, f) => sum + f.measure, 0)
    const tokens = d.flags.filter((f) => f.unit === 'tokens').reduce((sum, f) => sum + f.measure, 0)
    const parts = [d.desc, ms > 0 ? `${Math.round(ms / MINUTE)} min` : '', tokens > 0 ? `${tokens} tokens` : '']
    const id = ProposalMaker.hash(`${d.target}\n${d.text}`)
    return {
      id,
      finding: d.finding,
      evidence: [...new Set(d.evidence ?? d.flags.flatMap((f) => f.evidence))],
      flagIds: d.flags.map((f) => f.id),
      kinds: [...new Set(d.flags.map((f) => f.kind))],
      target: d.target,
      text: d.text,
      saving: { ms, tokens, basis: parts.filter((p) => p !== '').join(', ') },
      status: dismissed.includes(id) ? 'dismissed' : 'open',
    }
  }

  private static literalActivities(config: ProcessConfig): Set<string> {
    return new Set(
      config.mapping.filter((r) => !r.step.includes('$')).map((r) => `${r.group}/${r.step}`),
    )
  }

  private static count(n: number, word: string): string {
    return `${n} ${word}${n === 1 ? '' : 's'}`
  }

  private static hash(text: string): string {
    let h = 0x811c9dc5
    for (let k = 0; k < text.length; k++) {
      h ^= text.charCodeAt(k)
      h = Math.imul(h, 0x01000193)
    }
    return (h >>> 0).toString(16).padStart(8, '0')
  }
}
