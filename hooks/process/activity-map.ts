import type { MappingRule } from './config'
import type { ProcessEvent } from './event'

export interface Activity { group: string; step: string }

type Input = Pick<ProcessEvent, 'event_type' | 'raw_tool' | 'command_head' | 'command_sub' | 'file_paths'>
type Compiled = { rule: MappingRule; path: RegExp | null }

const FIXED: Record<string, Activity> = {
  stage_move: { group: 'Stage move', step: 'stage move' },
  decision: { group: 'Ask user', step: 'decision' },
  user_prompt: { group: 'Prompt', step: 'prompt' },
  context_loss: { group: 'Context loss', step: 'context loss' },
  friction: { group: 'Friction', step: 'friction' },
  commit: { group: 'Commit', step: 'commit' },
  agent_spawn: { group: 'Spawn agent', step: 'spawn' },
  agent_return: { group: 'Agent return', step: 'return' },
  model_turn: { group: 'Think', step: 'think' },
}

export class ActivityMapper {
  private static readonly shares = new WeakMap<MappingRule[], ActivityMapper>()
  private readonly rules: Compiled[]
  /** the activity of each event already mapped by this mapper, so every consumer of one render shares one pass */
  private readonly memo = new WeakMap<Input, Activity>()

  /** One mapper per rule list: a changed list (a new config) gets a new mapper and an empty memo. */
  static shared(rules: MappingRule[]): ActivityMapper {
    const have = ActivityMapper.shares.get(rules)
    if (have) return have
    const fresh = new ActivityMapper(rules)
    ActivityMapper.shares.set(rules, fresh)
    return fresh
  }

  constructor(rules: MappingRule[]) {
    this.rules = rules.flatMap((rule): Compiled[] => {
      if (rule.path === undefined) return [{ rule, path: null }]
      try {
        return [{ rule, path: new RegExp(rule.path) }]
      } catch {
        return []
      }
    })
  }

  map(e: Input): Activity {
    const have = this.memo.get(e)
    if (have) return have
    const a = this.compute(e)
    this.memo.set(e, a)
    return a
  }

  private compute(e: Input): Activity {
    if (e.event_type === 'session_start' || e.event_type === 'session_end') {
      return { group: 'Session', step: e.event_type }
    }
    const fixed = FIXED[e.event_type]
    if (fixed) return fixed
    const hit = this.rules.find((c) => ActivityMapper.matches(c, e))
    if (hit) return { group: ActivityMapper.resolve(hit.rule.group, e), step: ActivityMapper.resolve(hit.rule.step, e) }
    return { group: e.raw_tool || 'Other', step: e.raw_tool || 'unknown' }
  }

  private static matches({ rule, path }: Compiled, e: Input): boolean {
    if (rule.tool !== undefined && rule.tool !== e.raw_tool) return false
    if (rule.toolPrefix !== undefined && !e.raw_tool.startsWith(rule.toolPrefix)) return false
    if (rule.head !== undefined && rule.head !== e.command_head) return false
    if (rule.sub !== undefined && rule.sub !== e.command_sub) return false
    if (path !== null && !e.file_paths.some((p) => path.test(p))) return false
    return true
  }

  private static resolve(text: string, e: Input): string {
    if (!text.includes('$')) return text
    return text.replace(/\$(tool|head|sub|server)/g, (_, key: string) => {
      if (key === 'tool') return ActivityMapper.tool(e.raw_tool)
      if (key === 'head') return e.command_head
      if (key === 'server') return ActivityMapper.server(e.raw_tool)
      return e.command_sub || e.command_head || 'unknown'
    })
  }

  /** The part after the server for `mcp__<server>__<tool>`, else the raw name. */
  private static tool(raw: string): string {
    if (!raw.startsWith('mcp__')) return raw
    return raw.split('__').at(-1) ?? raw
  }

  /** The server of `mcp__<server>__<tool>`, with `_` and `-` as spaces and the first letter upper-cased. */
  private static server(raw: string): string {
    const server = raw.startsWith('mcp__') ? raw.split('__')[1] : undefined
    if (server === undefined || server === '') return 'unknown'
    const words = server.replace(/[_-]/g, ' ')
    return words.charAt(0).toUpperCase() + words.slice(1)
  }
}
