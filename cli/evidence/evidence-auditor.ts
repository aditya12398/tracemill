import type { AuditEntry } from './audit-entry'
import type { EvidenceBlock } from './evidence-block'
import type { WorkItemLog } from './work-item-log'

export class EvidenceAuditor {
  constructor(private readonly log: WorkItemLog) {}

  audit(blocks: EvidenceBlock[]): Promise<AuditEntry[]> {
    throw new Error('not implemented')
  }

  static check(block: EvidenceBlock): string[] {
    throw new Error('not implemented')
  }
}
