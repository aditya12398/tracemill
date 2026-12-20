import type { TaskFacts } from './task-facts'

let counter = 0

/** a finished, committed task with 10 steps and nothing wrong; override what the test needs */
export function task(over: Partial<TaskFacts> = {}): TaskFacts {
  counter += 1
  return {
    taskId: `s1/T-${counter}`, sessionId: 's1', project: 'demo', mode: 'build', typeTag: 'feature',
    started: 1_700_000_000_000, ended: 1_700_000_060_000, finished: true, outcome: 'committed',
    steps: 10, failedSteps: 0, repeatedSteps: 0, unfocusedSteps: 0, tokens: 1000, durationMs: 60_000,
    corrections: 0, permissionPrompts: 0, questions: 0, reverts: 0, finalTests: 'pass', signalsRecorded: true,
    lastStepId: `s1:last-${counter}`,
    evidence: { failed: [], repeated: [], unfocused: [], prompts: [], permission: [], reverts: [] },
    ...over,
  }
}
