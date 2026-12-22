import type { Proposal } from '../../hooks/process/analysis/proposals'

export interface FixContext {
  evidence_step_ids: string[]   // the steps with this mode
  sessions: number              // distinct sessions among them
  proposals: Proposal[]         // from ProposalMaker.make, may be []
  errors?: string[]             // known error kinds of these steps, most common first
}
