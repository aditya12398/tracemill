import type { JudgeVerdict } from './judge-adapter'
import { JudgeText } from './judge-text'

const MAX_REPLY = 4000

/** Reads a model reply as data: only a bare yes, no or unsure counts. Nothing in the text is run or followed. */
export class VerdictParser {
  static parse(raw: string): { verdict: JudgeVerdict; reason: string } {
    if (typeof raw !== 'string' || raw.length > MAX_REPLY * 4 && raw.trim() === '') return { verdict: 'unsure', reason: 'empty reply' }
    if (raw.length > MAX_REPLY) return { verdict: 'unsure', reason: 'reply too long' }
    if (raw.trim() === '') return { verdict: 'unsure', reason: 'empty reply' }
    const lines = raw.split('\n')
    const at = lines.findIndex((l) => l.trim() !== '')
    const first = lines[at].trim().toLowerCase()
    if (first !== 'yes' && first !== 'no' && first !== 'unsure') {
      return { verdict: 'unsure', reason: 'reply was not one of yes, no, unsure' }
    }
    return { verdict: first, reason: JudgeText.clean(lines.slice(at + 1).join(' ')) }
  }
}
