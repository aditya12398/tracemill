export type FixKind = 'tool' | 'hook' | 'guard' | 'claude_md'

export interface FixOption {
  id: string                 // `${mode_id}:${kind}:${n}`, n counts options of that kind within the mode from 1
  mode_id: string
  rank: number               // 1-based position in the returned list
  kind: FixKind
  title: string
  summary: string            // one sentence
  planned: boolean           // true for guard (wave 2): shown as planned, nothing to install
  cost: string               // what it costs the user, in words
  evidence: string           // for example "Seen in 12 steps over 3 sessions"
  evidence_step_ids: string[]// at most 20
  copy_text: string          // hook: the install command; claude_md: the line; '' otherwise
  config_text: string        // hook: the exact settings text; '' otherwise
  target: string             // hook: '.claude/settings.json'; claude_md: the file from the proposal; '' for guard
}
