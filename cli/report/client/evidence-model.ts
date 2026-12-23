import type { ProcessEvent } from '../../../hooks/process/event'
import { FailureEcho } from '../../../hooks/process/failure-echo'
import type { Flag, FlagKind } from '../../../hooks/process/analysis/flags'
import { FindingWords } from '../../viewer/client/finding-words'
import { FlagsView } from '../../viewer/client/flags-view'
import type { PageContext } from './page-registry'
import { EVIDENCE_V093_WORDS } from './words/evidence-v093-words'
import { ALLOWED_FRICTION_SET, PROBLEMS_WORDS, type AllowedFrictionKind } from './words/problems-words'

export interface EvidenceItem {
  id: string
  kind: string
  group: string
  time: number
  tool: string
  target: string
  reason: string
  /** the flag's own label, such as "Build -> Ship"; empty for a stopped or failed call */
  label: string
  /** what it is, in a sentence */
  what: string
  /** the rule that counted it */
  how: string
  /** the recorded events behind it, first first */
  eventIds: string[]
  sessionId: string
  stepIndex: number | null
  ruleId: string
  eventId: string
}

export interface RuleInfo {
  id: string
  checks: string
  example: string
}

const W = EVIDENCE_V093_WORDS
const FRICTION_KINDS = PROBLEMS_WORDS.findings.kindLabels
const FRICTION_DESCRIPTIONS = PROBLEMS_WORDS.findings.kindDescriptions
const FRICTION_RULES = PROBLEMS_WORDS.findings.kindRules
const FLAG_GROUPS: Partial<Record<FlagKind, string>> = {
  rework: W.groups.rework,
  loop: W.groups.loops,
  drift: W.groups.offTrack,
  high_cost: W.groups.highCost,
}

/** Findings merged for the Evidence page. Logic copied from problems-findings-page.ts (buildFrictionRows, buildFlagRows), which keeps it private. */
export class EvidenceModel {
  static items(ctx: PageContext): EvidenceItem[] {
    const positions = FlagsView.positions(ctx.events)
    const eventById = new Map<string, ProcessEvent>(ctx.events.map((e) => [e.id, e]))
    const friction = EvidenceModel.frictionItems(ctx.events, eventById, positions)
    const flags = EvidenceModel.flagItems(FlagsView.findings(ctx.events, ctx.data.config), eventById, positions)
    return [...friction, ...flags].sort((a, b) => b.time - a.time)
  }

  static groups(items: EvidenceItem[]): Array<{ label: string; count: number }> {
    const counts = new Map<string, number>()
    for (const item of items) counts.set(item.group, (counts.get(item.group) ?? 0) + 1)
    const canon: readonly string[] = W.groupOrder
    const rank = (label: string): number => {
      const i = canon.indexOf(label)
      return i < 0 ? canon.length : i
    }
    const labels = [...counts.keys()].sort((a, b) => rank(a) - rank(b))
    return [
      { label: W.groups.all, count: items.length },
      ...labels.map((label) => ({ label, count: counts.get(label) ?? 0 })),
    ]
  }

  static kindLabel(kind: string): string {
    if (ALLOWED_FRICTION_SET.has(kind)) return FRICTION_KINDS[kind as AllowedFrictionKind]
    return FlagsView.kindLabel(kind as FlagKind)
  }

  /** what a finding's rule checks, in one sentence */
  static checks(ruleId: string): string | undefined {
    return ALLOWED_FRICTION_SET.has(ruleId) ? FRICTION_RULES[ruleId as AllowedFrictionKind] : W.flagChecks[ruleId]
  }

  static rule(ctx: PageContext, ruleId: string): RuleInfo | null {
    const checks = EvidenceModel.checks(ruleId)
    if (checks === undefined) return null
    const first = EvidenceModel.items(ctx).find((item) => item.ruleId === ruleId)
    const example = first ? `${first.tool} ${first.target}: ${first.reason}` : ''
    return { id: ruleId, checks, example }
  }

  private static frictionItems(events: ProcessEvent[], eventById: Map<string, ProcessEvent>, positions: Map<string, number>): EvidenceItem[] {
    const items: EvidenceItem[] = []
    for (const e of events) {
      if (e.event_type !== 'friction') continue
      if (!e.friction_kind || !ALLOWED_FRICTION_SET.has(e.friction_kind)) continue
      const fk = e.friction_kind as AllowedFrictionKind
      // the echo of a failed call may carry less than the call itself
      const call = eventById.get(FailureEcho.callId(e.id))
      items.push({
        id: `friction:${e.id}`,
        kind: fk,
        group: W.groups.blocked,
        time: e.ts,
        tool: e.raw_tool || call?.raw_tool || 'Tool',
        target: e.command_head || e.file_paths[0] || call?.command_head || call?.file_paths[0] || '—',
        reason: e.intent || e.hook_decision?.reason || e.permission?.rule || FailureEcho.reason(call?.error_kind) || FRICTION_DESCRIPTIONS[fk],
        label: '',
        what: FRICTION_DESCRIPTIONS[fk],
        how: FRICTION_RULES[fk],
        eventIds: [e.id],
        sessionId: e.session_id,
        stepIndex: positions.get(e.id) ?? null,
        ruleId: fk,
        eventId: e.id,
      })
    }
    return items
  }

  private static flagItems(flags: Flag[], eventById: Map<string, ProcessEvent>, positions: Map<string, number>): EvidenceItem[] {
    return flags.map((f): EvidenceItem => {
      const firstEv = f.evidence.map((id) => eventById.get(id)).find(Boolean)
      const firstId = f.evidence.find((id) => eventById.has(id)) ?? ''
      return {
        id: `flag:${f.id}`,
        kind: f.kind,
        group: FLAG_GROUPS[f.kind] ?? FlagsView.kindLabel(f.kind),
        time: f.at,
        tool: firstEv?.raw_tool || f.kind,
        target: firstEv?.command_head || firstEv?.file_paths[0] || f.label,
        reason: FindingWords.of(f),
        label: f.label,
        what: FindingWords.of(f),
        how: W.flagRule(FlagsView.kindLabel(f.kind).toLowerCase(), FlagsView.measure(f)),
        eventIds: f.evidence,
        sessionId: firstEv?.session_id ?? '',
        stepIndex: firstId ? (positions.get(firstId) ?? null) : null,
        ruleId: f.kind,
        eventId: firstId,
      }
    })
  }
}
