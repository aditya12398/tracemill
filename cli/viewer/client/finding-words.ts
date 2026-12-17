import { Format } from './format'
import type { Flag } from '../../../hooks/process/analysis/flags'

const HOUR = 3_600_000
const EVENT_WORDS: Record<string, string> = {
  user_prompt: 'a prompt', agent_return: 'an agent’s answer', agent_spawn: 'an agent’s start', tool_call: 'a step',
  decision: 'a question', context_loss: 'context loss', stage_move: 'a stage change', model_turn: 'a reply', commit: 'a commit',
  friction: 'a blocked step', session_start: 'the session’s start', session_end: 'the session’s end',
}
const PARTS: Record<string, string> = { failed: 'a step failed', corrected: 'you corrected it', reread: 'files were read again' }
const BREAKS: Record<string, string> = { compaction: 'Context was compacted', handoff: 'Work was handed off', restart: 'The session restarted', context_loss: 'Context was lost' }

/** A finding as a sentence a person would say. */
export class FindingWords {
  static of(f: Flag): string {
    const [from, to] = f.label.split(' -> ')
    switch (f.kind) {
      case 'idle_wait':
      case 'user_wait':
        return `${f.kind === 'user_wait' ? 'Waited for you' : 'Quiet'} for ${FindingWords.span(f.measure)} between ${FindingWords.event(from)} and ${FindingWords.event(to)}`
      case 'loop':
        return `${f.label.replace('/', ': ')} ran ${f.measure} times in a row`
      case 'rework':
        return `Went back to ${f.label} ${f.measure === 1 ? 'once more' : `${f.measure} more times`}`
      case 'high_cost':
        return f.unit === 'tokens' ? `${Format.tokens(f.measure).replace(/ tokens?$/, '')} output tokens with nothing to show for them` : `${FindingWords.span(f.measure)} with nothing to show for it`
      case 'deviation':
        return `Skipped ahead from ${from} to ${to}`
      case 'context_break':
        return BREAKS[f.label] ?? f.label
      case 'drift':
        return f.label === 'stall' ? `${f.measure} steps with no edit, commit or passing test` : 'Changed a test after it failed, before the code'
      case 'handoff_gap':
        return `After a handoff: ${f.label.split('+').map((part) => PARTS[part] ?? part).join(' and ')}`
    }
  }

  private static event(type: string): string {
    return EVENT_WORDS[type] ?? type
  }

  private static span(ms: number): string {
    return ms >= HOUR ? `${Math.round(ms / HOUR)} h` : Format.duration(ms)
  }
}
