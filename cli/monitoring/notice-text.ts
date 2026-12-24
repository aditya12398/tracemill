import type { Notice } from './notice'

const DETAILS_PATH = '~/.claude/pipeline/errors.log'

export class NoticeText {
  static line(n: Notice): string {
    const label = n.source === 'judge' ? 'The last judge run failed' : 'The last import failed'
    return `${label}: ${n.message}. Details: ${DETAILS_PATH}`
  }

  /** Short suffix for the status line (Task 20), empty when no notices exist. */
  static statusSuffix(notices: Notice[]): string {
    if (notices.length === 0) return ''
    const parts: string[] = []
    if (notices.some((n) => n.source === 'ingest')) parts.push('import failed, see errors.log')
    if (notices.some((n) => n.source === 'judge')) parts.push('judge run failed, see errors.log')
    return parts.length === 0 ? '' : ` · ${parts.join(' · ')}`
  }
}
