export interface SessionRow {
  id: string
  case_name: string
  project: string          // project title; equals case_name
  started: number          // epoch ms, first event
  ended: number            // epoch ms, last event
  branch: string           // '' when unknown
  title: string            // '' when unknown
  harness: string          // which tool recorded it, e.g. claude-code; '' when unknown
}
