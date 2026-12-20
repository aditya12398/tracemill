export type Fixture =
  | 'demo'
  | 'empty'
  | 'big'
  | 'hostile'
  | 'many_sessions'
  | 'few_tasks'
  | 'one_session'
  | 'no_tasks'
  | 'long_name'
  | 'no_axis_data'
  | 'no_judge'
  | 'no_database'
  | 'unreadable_log'
  | 'recorder_off'
  | 'log_gap'
  | 'zero_friction'
  | 'no_loops'
  | 'big_graph'
  | 'benchmarks_missing'
  | 'storage_blocked'

export type Step =
  | { click: string }
  | { hover: string }
  | { focus: string }
  | { key: string }
  | { type: { selector: string; text: string } }
  | { wait: number }
  | { reload: true }

export type ThemeName = 'light' | 'dark'

export interface CapturePage {
  board: number
  name: string
  state: string
  fixture: Fixture
  route: string
  steps: Step[]
  themes: ThemeName[]
  full?: boolean
  pin: boolean
  rows: string[]
  provisional?: boolean
}
