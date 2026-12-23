import type { FailureMode } from '../failure-modes/failure-mode'
import type { StepRow } from '../trajectory/step-row'

export interface WhyInput {
  mode: FailureMode
  hit_reason: string     // ModeHit.reason
  steps: StepRow[]       // the evidence steps, at most 20 used, in order
  count?: number         // all hits, when `steps` holds only the first of them
}

export interface WhyResult {
  text: string           // chain.join('\n')
  chain: string[]        // exactly 5 lines
  source: 'template' | 'model'
  model: string          // 'haiku' | 'sonnet' for source 'model', else ''
  tokens: number         // tokens the model call cost; 0 for the template
  steps_cited: string[]  // up to 5 step ids, for links
  evidence_lines: string[] // one short line per cited step, same order
  note: string           // '' normally; 'budget exhausted', 'model unavailable: <message>', 'model output rejected'
}

export interface WhyWriter { write(input: WhyInput): Promise<WhyResult> }
