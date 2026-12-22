import type { GuardRule } from '../../hooks/process/guard/guard-rule'
import type { TaskSet } from '../harness/run-record'

export interface LabTask {
  id: string
  set: TaskSet
  /** folder copied fresh for each run */
  dir: string
  prompt: string
  /** argv run in the copy after the agent; exit 0 = passed */
  check: string[]
  /** files of the copy that are put back from `dir` before the check, so an agent cannot edit the test */
  protect: string[]
}

export interface LabHarness {
  id: string
  model: string
  /** argv; {prompt} and {dir} are replaced inside an argument */
  command: string[]
  env: Record<string, string>
  /** argv that must exit 0 before a run, for example a check that the model answers */
  ready?: string[]
  /** a Tracemill guard that is on in these runs and in no other */
  guard?: GuardRule
}

export interface LabPlan {
  v: 1
  name: string
  seed: number
  repeats: number
  timeoutMs: number
  checkTimeoutMs: number
  tasks: LabTask[]
  harnesses: LabHarness[]
}
