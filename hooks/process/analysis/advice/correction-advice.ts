import type { ProcessEvent } from '../../event'
import { ADVICE_TARGET, inProject, type Draft } from './draft'

const MOST = 3
/** shorter than this says too little to be a rule */
const WORDS = 5
const LENGTH = 150
const QUESTION = /^(why|is|are|do|does|did|what|how|can|could|should)\b|\bwhy (are|is|do|does|did)\b|\?/i
/** agreeing to go ahead, whatever else it says */
const APPROVAL = /^(yes|yeah|yep|sure|go|approved?|continue|looks good|lgtm)\b/i
/** true only this time */
const ONCE = /\b(yet|for now|this time)\b/i
/** a wish that would still hold next week */
const LASTING = /\b(never|always|don'?t|do not|instead|should|shouldn'?t|hate|prefer|stop)\b|(^|[,.;] )use\b/i
/** a wish this far into a message is usually a passing word in something longer */
const OPENING = 80

/** What you told the agent it got wrong, offered back as a rule for you to edit. */
export class CorrectionAdvice {
  static drafts(events: ProcessEvent[]): Draft[] {
    const seen = new Set<string>()
    const out: Draft[] = []
    for (const e of [...events].sort((a, b) => b.ts - a.ts)) {
      if (e.event_type !== 'user_prompt' || e.prompt_tag !== 'correction' || e.actor.kind !== 'main' || e.raw_tool === 'Command') continue
      const words = CorrectionAdvice.plain(e.intent)
      if (!CorrectionAdvice.isRule(words) || seen.has(words)) continue
      seen.add(words)
      out.push({
        target: ADVICE_TARGET,
        text: `${inProject(e)}, remember this correction: "${words}"`,
        finding: 'You corrected the agent. Edit this into a rule before applying it.',
        desc: '1 correction',
        flags: [],
        evidence: [e.id],
      })
      if (out.length === MOST) break
    }
    return out
  }

  private static isRule(words: string): boolean {
    return words.split(' ').length >= WORDS && LASTING.test(words.slice(0, OPENING)) && !APPROVAL.test(words) && !ONCE.test(words) && !QUESTION.test(words)
  }

  /** one line of ordinary text: nothing that reads as a heading, a fence or a quote end */
  private static plain(text: string): string {
    const line = text.replace(/[`#"<>]|~~~/g, ' ').replace(/\s+/g, ' ').trim()
    const points = Array.from(line)
    return points.length > LENGTH ? `${points.slice(0, LENGTH).join('').trim()}…` : line
  }
}
