import { expect, test } from 'bun:test'
import { createHash } from 'node:crypto'

import { JevJudge } from './jev-judge'
import type { JudgeStep } from './judge-adapter'
import { JudgeRubric } from './judge-rubric'
import { RubricJudge } from './rubric-judge'
import { taskInput } from './task-judge.fixture'
import type { TaskJudgeInput } from './task-judge-input'

/** The notices promise these fields about a whole task and no others. A new field here needs a new yes. */
const TASK_FIELDS = ['request', 'task_type', 'step_count', 'failed_steps', 'last_test_run', 'commit_made', 'steps']
const STEP_FIELDS = ['number', 'tool', 'command', 'files', 'result']

/** a task carrying more than may be sent, each extra with a word of its own */
function rich(): TaskJudgeInput {
  const step = (i: number) => ({
    id: `LEAK-step-${i}`, tool: `tool${i}`, cmd_head: `head${i}`, cmd_sub: `sub${i}`, outcome: 'ok' as const, files: Array.from({ length: 12 }, (_, f) => `f${i}-${f}.ts`),
    stage: 'LEAK-stage', intent: 'LEAK-intent', output: 'LEAK-output', failure_mode_id: 'LEAK-mode',
  })
  return {
    ...taskInput({ sessionId: 'LEAK-session', taskId: 'LEAK-task', request: 'the request', taskType: 'fix', steps: Array.from({ length: 10 }, (_, i) => step(i)) }),
    harness: 'LEAK-harness', project: 'LEAK-project', outcome: 'LEAK-ending', reply: 'LEAK-reply',
  } as TaskJudgeInput
}

test('a prompt about a task holds the promised fields only', async () => {
  let sent = ''
  const caller = { complete: async (prompt: string) => { sent = prompt; return { text: 'unsure\n0\nr', tokens: 1 } } }
  await new RubricJudge(caller, 'haiku').runTask(rich())
  expect(sent).not.toContain('LEAK')
  for (const part of ['the request', 'task type: fix', 'steps: 3, 1 failed', 'last test run: passed', 'commit made: yes', 'tool7 head7 sub7', 'f7-9.ts', 'result: ok']) expect(sent).toContain(part)
  // at most 8 steps, at most 10 files each
  for (const part of ['tool8', 'f0-10.ts']) expect(sent).not.toContain(part)
  const data = sent.slice(sent.indexOf('\n<request>') + 1, sent.lastIndexOf('\n</steps>'))
  expect(data.split('\n').filter((l) => !/^\d+\. /.test(l))).toEqual(['<request>the request</request>', 'task type: fix', 'steps: 3, 1 failed', 'last test run: passed', 'commit made: yes', '<steps>'])
})

test('the data sent to Jev about a task holds the promised fields only', async () => {
  let body = ''
  const fetch = (async (_url: unknown, init: { body: string }) => { body = init.body; return new Response('{}', { status: 400 }) }) as never
  await new JevJudge({ model: null, keyEnv: null, env: { TYPESAFE_API_KEY: 'k' }, fetch, wait: async () => {} }).judgeTask(rich()).catch(() => undefined)
  expect(body).not.toBe('')
  expect(body).not.toContain('LEAK')
  const find = (v: unknown): Record<string, unknown> | null => {
    if (typeof v !== 'object' || v === null) return null
    if ('last_test_run' in v) return v as Record<string, unknown>
    for (const x of Object.values(v)) { const hit = find(x); if (hit) return hit }
    return null
  }
  const state = find(JSON.parse(body))!
  expect(Object.keys(state)).toEqual(TASK_FIELDS)
  for (const s of state.steps as object[]) expect(Object.keys(s)).toEqual(STEP_FIELDS)
})

test('the prompt about a step is byte for byte what stored answers were given to', () => {
  const step: JudgeStep = { id: 's1', stage: 'Build', tool: 'Bash', cmd_head: 'bun', cmd_sub: 'test', outcome: 'fail', files: ['src/a.ts', 'src/b.ts'], context: { taskType: 'fix', stepsInTask: 7, failedInTask: 2 } }
  const digest = createHash('sha256').update(`${JudgeRubric.SYSTEM}\n${JudgeRubric.prompt(step, 'fix the cart')}`).digest('hex')
  expect(digest).toBe('b8d0719b5fab8592373303c5ffd3b1082b292e00cf8a3eae6c50aac23704c92e')
})
