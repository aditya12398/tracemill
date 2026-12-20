export interface ModeHit {
  step_id: string             // a step that shows the mode
  mode_id: string
  reason: string              // plain words, goes into {label}
  evidence_step_ids: string[] // all steps behind the finding (includes step_id), at most 20
}
