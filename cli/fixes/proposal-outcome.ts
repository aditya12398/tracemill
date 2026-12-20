export type Decision = 'accept' | 'edit' | 'reject'

export interface ProposalOutcome {
  id: string; ts: number
  option_id: string; mode_id: string
  decision: Decision
  edited_text: string   // '' unless decision is 'edit'
  note: string
}

export interface OutcomeInput { option_id: string; decision: Decision; edited_text?: string; note?: string }
