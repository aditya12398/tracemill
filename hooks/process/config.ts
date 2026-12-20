import { NAMES } from '../manifest-stage'
import { RuleSettings, type RuleSetting } from './conformance/rule-settings'
import { SignalSettings } from './signals/signal-settings'
import type { SignalSetting } from './signals/signal-setting'
import { StageSettings, type StageSetting } from './stages/stage-setting'

/** tool/head/sub are exact matches; path is a regex tested on any file path; all given fields must match. */
export interface MappingRule {
  tool?: string
  /** matches any tool whose name starts with this */
  toolPrefix?: string
  head?: string
  sub?: string
  path?: string
  group: string
  /** a literal, or a placeholder: $tool, $head, $sub (falls back to head when sub is empty), $server (mcp server) */
  step: string
}

export interface TaggerRules { approval: string; correction: string }

export interface ProcessConfig {
  stageOrder: string[]
  allowedSkips: string[]
  allowedLoops: [string, string][]
  thresholds: { idleMs: number; awayMs: number; loopCount: number; loopFailures: number; costTokens: number; costMs: number; tooFew: number; stallCalls: number }
  rotation: { maxBytes: number; keep: number }
  intentMax: number
  mapping: MappingRule[]
  tagger: TaggerRules
  scale: { maxEvents: number }
  /** autoBuild: rebuild the viewer file at session start and end. openOnStart: also open it in the browser at session start. */
  viewer: { autoBuild: boolean; openOnStart: boolean }
  /** absent until the user has been asked how they work */
  stages?: StageSetting
  /** a notice on screen when a step of the task in hand keeps failing */
  warnings: boolean
  /** built-in rules switched off, and the user's own */
  rules?: RuleSetting
  /** which extra signals the recorder writes: counts and times on, free text off */
  signals: SignalSetting
}

export const DEFAULT_CONFIG: ProcessConfig = {
  stageOrder: [...NAMES],
  allowedSkips: ['Beta', 'Release'],
  allowedLoops: [['Test loop', 'Approvals']],
  thresholds: { idleMs: 600000, awayMs: 3600000, loopCount: 3, loopFailures: 2, costTokens: 50000, costMs: 900000, tooFew: 5, stallCalls: 25 },
  rotation: { maxBytes: 52428800, keep: 5 },
  intentMax: 200,
  mapping: [
    { tool: 'Bash', head: 'pytest', group: 'Run tests', step: 'pytest' },
    { tool: 'Bash', head: 'vitest', group: 'Run tests', step: 'vitest' },
    { tool: 'Bash', head: 'jest', group: 'Run tests', step: 'jest' },
    { tool: 'Bash', head: 'bun', sub: 'test', group: 'Run tests', step: 'bun test' },
    { tool: 'Bash', head: 'npm', sub: 'test', group: 'Run tests', step: 'npm test' },
    { tool: 'Bash', head: 'npx', sub: 'vitest', group: 'Run tests', step: 'vitest' },
    { tool: 'Bash', head: 'python3', sub: 'pytest', group: 'Run tests', step: 'pytest' },
    { tool: 'Bash', head: 'python', sub: 'pytest', group: 'Run tests', step: 'pytest' },
    { tool: 'Edit', path: String.raw`\.(test|spec)\.[a-z]+$|/tests?/`, group: 'Edit test', step: 'test file' },
    { tool: 'Write', path: String.raw`\.(test|spec)\.[a-z]+$|/tests?/`, group: 'Edit test', step: 'test file' },
    { tool: 'NotebookEdit', path: String.raw`\.(test|spec)\.[a-z]+$|/tests?/`, group: 'Edit test', step: 'test file' },
    { tool: 'Edit', group: 'Edit code', step: 'source file' },
    { tool: 'Write', group: 'Edit code', step: 'source file' },
    { tool: 'Read', group: 'Read code', step: '$tool' },
    { tool: 'Grep', group: 'Read code', step: '$tool' },
    { tool: 'Glob', group: 'Read code', step: '$tool' },
    { tool: 'Bash', head: 'git', sub: 'commit', group: 'Commit', step: 'git commit' },
    { tool: 'Bash', head: 'git', group: 'Git', step: '$sub' },
    { tool: 'Agent', group: 'Spawn agent', step: 'agent' },
    { tool: 'AskUserQuestion', group: 'Ask user', step: 'question' },
    { tool: 'WebSearch', group: 'Research', step: '$tool' },
    { tool: 'WebFetch', group: 'Research', step: '$tool' },
    { toolPrefix: 'mcp__penpot', group: 'Design', step: 'penpot' },
    { toolPrefix: 'mcp__claude-in-chrome', group: 'Browser', step: 'chrome' },
    { toolPrefix: 'mcp__ouroboros', group: 'Interview', step: '$tool' },
    { toolPrefix: 'mcp__context7', group: 'Research', step: 'docs' },
    { toolPrefix: 'mcp__', group: '$server', step: '$tool' },
    { tool: 'SubagentHandback', group: 'Agent return', step: 'handback' },
    { tool: 'SendMessage', group: 'Message', step: 'message' },
    { tool: 'ToolSearch', group: 'Read code', step: 'tool search' },
    { tool: 'Bash', group: 'Run command', step: '$head' },
  ],
  tagger: {
    approval: String.raw`^\s*(yes|yep|yeah|y|ok|okay|go|continue|approve|approved|sure|do it|looks good|lgtm|i am aligned|accept)\b`,
    correction: String.raw`\b(why (are|is|do|does|dos|did)|that'?s not|not what i|wrong|instead|don'?t|do not|stop|i said|should(n'?t| not| have)|isn'?t|aren'?t|no[,.! ]|undo|revert|hate|fix this)\b`,
  },
  scale: { maxEvents: 200000 },
  viewer: { autoBuild: true, openOnStart: false },
  warnings: true,
  signals: SignalSettings.DEFAULTS,
}

export class ConfigLoader {
  /** Merges a user's partial config over the defaults. Never throws. */
  static merge(user: unknown): ProcessConfig {
    const o = ConfigLoader.record(user) ?? {}
    const d = DEFAULT_CONFIG
    const t = ConfigLoader.record(o.thresholds) ?? {}
    const r = ConfigLoader.record(o.rotation) ?? {}
    const g = ConfigLoader.record(o.tagger) ?? {}
    const s = ConfigLoader.record(o.scale) ?? {}
    const w = ConfigLoader.record(o.viewer) ?? {}
    return {
      ...(o.stages === undefined ? {} : { stages: StageSettings.parse(o.stages) }),
      ...(o.rules === undefined ? {} : { rules: RuleSettings.parse(o.rules) }),
      stageOrder: ConfigLoader.list(o.stageOrder, d.stageOrder),
      allowedSkips: ConfigLoader.list(o.allowedSkips, d.allowedSkips),
      allowedLoops: ConfigLoader.pairs(o.allowedLoops, d.allowedLoops),
      thresholds: {
        idleMs: ConfigLoader.num(t.idleMs, d.thresholds.idleMs),
        awayMs: ConfigLoader.num(t.awayMs, d.thresholds.awayMs),
        loopCount: ConfigLoader.num(t.loopCount, d.thresholds.loopCount),
        loopFailures: ConfigLoader.num(t.loopFailures, d.thresholds.loopFailures),
        costTokens: ConfigLoader.num(t.costTokens, d.thresholds.costTokens),
        costMs: ConfigLoader.num(t.costMs, d.thresholds.costMs),
        tooFew: ConfigLoader.whole(t.too_few, d.thresholds.tooFew),
        stallCalls: ConfigLoader.whole(t.stallCalls, d.thresholds.stallCalls),
      },
      rotation: {
        maxBytes: ConfigLoader.num(r.maxBytes, d.rotation.maxBytes),
        keep: ConfigLoader.num(r.keep, d.rotation.keep),
      },
      intentMax: ConfigLoader.num(o.intentMax, d.intentMax),
      mapping: Array.isArray(o.mapping) ? ConfigLoader.rules(o.mapping) : d.mapping,
      tagger: {
        approval: ConfigLoader.regex(g.approval, d.tagger.approval),
        correction: ConfigLoader.regex(g.correction, d.tagger.correction),
      },
      scale: { maxEvents: ConfigLoader.num(s.maxEvents, d.scale.maxEvents) },
      viewer: {
        autoBuild: typeof w.autoBuild === 'boolean' ? w.autoBuild : d.viewer.autoBuild,
        openOnStart: typeof w.openOnStart === 'boolean' ? w.openOnStart : d.viewer.openOnStart,
      },
      warnings: o.warnings !== false,
      signals: SignalSettings.parse(o.signals),
    }
  }

  private static record(v: unknown): Record<string, unknown> | null {
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  }

  private static num(v: unknown, fallback: number): number {
    return typeof v === 'number' ? v : fallback
  }

  /** a whole number of at least 1, else the fallback */
  private static whole(v: unknown, fallback: number): number {
    return typeof v === 'number' && Number.isInteger(v) && v >= 1 ? v : fallback
  }

  private static list(v: unknown, fallback: string[]): string[] {
    return Array.isArray(v) && v.every((x) => typeof x === 'string') ? [...v] : [...fallback]
  }

  private static pairs(v: unknown, fallback: [string, string][]): [string, string][] {
    const ok = Array.isArray(v) && v.every((p) => Array.isArray(p) && p.length === 2 && p.every((x) => typeof x === 'string'))
    return ok ? (v as [string, string][]).map(([a, b]) => [a, b]) : fallback.map(([a, b]) => [a, b])
  }

  private static regex(v: unknown, fallback: string): string {
    return typeof v === 'string' && ConfigLoader.valid(v) ? v : fallback
  }

  private static rules(v: unknown[]): MappingRule[] {
    return v.filter((r): r is MappingRule => {
      const o = ConfigLoader.record(r)
      if (!o || typeof o.group !== 'string' || typeof o.step !== 'string') return false
      if (o.path !== undefined && (typeof o.path !== 'string' || !ConfigLoader.valid(o.path))) return false
      return true
    })
  }

  private static valid(source: string): boolean {
    try {
      new RegExp(source)
      return true
    } catch {
      return false
    }
  }
}
