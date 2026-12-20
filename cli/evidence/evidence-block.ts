import type { Evidence } from './evidence'

export interface EvidenceBlock {
  name: string                   // for example "Overview / Needs attention"
  evidence: Evidence | null
  needs_meaning?: boolean        // true for every Overview and Flow block (N3-02); default false
  tells_you?: string | null      // the one-line "what this tells you"
}
