import type { TaggerRules } from './config'
import type { PromptTag } from './event'

const LONG_MAX = 400
const APPROVAL_MAX = 120
const NEVER = '(?!)'

export class PromptTagger {
  private readonly approval: RegExp
  private readonly correction: RegExp

  constructor(rules: TaggerRules) {
    this.approval = PromptTagger.compile(rules.approval)
    this.correction = PromptTagger.compile(rules.correction)
  }

  tag(text: string): PromptTag {
    const t = text.trim()
    const length = Array.from(t).length
    if (length === 0 || length > LONG_MAX) return 'new_request'
    if (this.approval.test(t) && length < APPROVAL_MAX && !this.correction.test(t)) return 'approval'
    if (this.correction.test(t)) return 'correction'
    return 'new_request'
  }

  private static compile(source: string): RegExp {
    try {
      return new RegExp(source, 'i')
    } catch {
      return new RegExp(NEVER, 'i')
    }
  }
}
