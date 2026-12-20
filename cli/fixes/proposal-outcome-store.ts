import type { OutcomeInput, ProposalOutcome } from './proposal-outcome'

export interface ProposalOutcomeStore {
  record(input: OutcomeInput): Promise<ProposalOutcome>
  list(): Promise<ProposalOutcome[]>                      // all, oldest first; rejections kept
  latestFor(optionId: string): Promise<ProposalOutcome | null>
}
