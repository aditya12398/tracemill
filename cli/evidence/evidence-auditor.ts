import type { AuditEntry, AuditStatus } from './audit-entry'
import type { EvidenceBlock } from './evidence-block'
import type { WorkItemLog, WorkItemRequest } from './work-item-log'

const MEANING = 'no one-line meaning'
const MAX_MEANING = 140

/** Audits blocks: a block without evidence is never shown, and each failure is logged as a work item. */
export class EvidenceAuditor {
  constructor(private readonly log: WorkItemLog) {}

  async audit(blocks: EvidenceBlock[]): Promise<AuditEntry[]> {
    const entries: AuditEntry[] = []
    const requests: WorkItemRequest[] = []
    for (const block of blocks) {
      const problems = EvidenceAuditor.check(block)
      const status = statusOf(problems)
      if (status === 'no evidence yet') requests.push({ kind: 'no_evidence', block: block.name, detail: problems.join('; ') })
      if (status === 'no meaning line') requests.push({ kind: 'no_meaning', block: block.name, detail: MEANING })
      entries.push({ name: block.name, status, visible: status === 'ok', problems })
    }
    // logged before any entry is returned: a failed write rejects the whole audit
    if (requests.length > 0) await this.log.openMany(requests)
    return entries
  }

  static check(block: EvidenceBlock): string[] {
    const evidence = block.evidence
    if (evidence === null) return ['no evidence']
    const problems: string[] = []
    if (evidence.what.trim() === '') problems.push('what is empty')
    if (evidence.how.trim() === '') problems.push('how is empty')
    if (evidence.refs.length === 0) problems.push('no linked events')
    evidence.refs.forEach((ref, i) => {
      if (ref.src_file === '' || !Number.isInteger(ref.src_offset) || ref.src_offset < 0) {
        problems.push(`event link ${i} is malformed`)
      }
    })
    if (block.needs_meaning === true && !meaningOk(block.tells_you)) problems.push(MEANING)
    return problems
  }
}

function statusOf(problems: string[]): AuditStatus {
  if (problems.some(p => p !== MEANING)) return 'no evidence yet'
  if (problems.length > 0) return 'no meaning line'
  return 'ok'
}

function meaningOk(text: string | null | undefined): boolean {
  if (text === null || text === undefined || text.trim() === '') return false
  return Array.from(text).length <= MAX_MEANING && !text.includes('\n')
}
