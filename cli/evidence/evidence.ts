import type { StepRow } from '../trajectory/step-row'

export interface EvidenceRef {
  src_file: string
  src_offset: number     // integer >= 0
  step_id?: string       // when present, the resolver checks the line really is this step
}

export interface Evidence {
  what: string           // what the block is
  how: string            // how it was computed: the rule or model and its thresholds
  refs: EvidenceRef[]    // the exact events behind it; at least one
}

export class EvidenceRefs {
  static fromSteps(steps: StepRow[], max = 20): EvidenceRef[] {
    return steps.slice(0, max).map(s => ({ src_file: s.src_file, src_offset: s.src_offset, step_id: s.id }))
  }
}
