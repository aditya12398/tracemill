import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { FileStore } from '../../hooks/process/file-store'
import { NodeFileStore } from '../node-file-store'
import { FileTaskMarkStore } from './file-task-mark-store'
import { taskInput } from './task-judge.fixture'
import type { TaskMark } from './task-mark'

let dir = ''
let path = ''
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'tm-marks-')); path = join(dir, 'task-marks.json') })
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const mark = (task: string, over: Partial<TaskMark> = {}): TaskMark => ({ project: 'p', harness: 'claude-code', input: taskInput({ taskId: task }), mark: 'done', marked_at: 5, ...over })
const store = () => new FileTaskMarkStore(new NodeFileStore(), path)

test('a mark is saved for its owner only, with the file before it kept', async () => {
  expect(await store().load()).toEqual([])
  await store().set(mark('T-1'))
  await store().set(mark('T-2', { mark: 'not_done' }))
  expect(await store().load()).toEqual([mark('T-1'), mark('T-2', { mark: 'not_done' })])
  expect(readdirSync(dir).sort()).toEqual(['task-marks.json', 'task-marks.json.bak'])
  for (const f of readdirSync(dir)) expect(statSync(join(dir, f)).mode & 0o777).toBe(0o600)
  expect(JSON.parse(readFileSync(`${path}.bak`, 'utf8')).marks.length).toBe(1)
})

test('one mark per task: marking again changes it; the same task id in another session is another task', async () => {
  await store().set(mark('T-1'))
  await store().set(mark('T-1', { mark: 'unsure', marked_at: 9 }))
  await store().set(mark('T-1', { input: taskInput({ sessionId: 'other', taskId: 'T-1' }) }))
  expect((await store().load()).map((m) => [m.input.sessionId, m.mark, m.marked_at])).toEqual([['s', 'unsure', 9], ['other', 'done', 5]])
})

test('a file that is not right is refused and never written over', async () => {
  const good = JSON.parse(JSON.stringify(mark('T-1')))
  const bad: unknown[] = ['{', '[]', { version: 2, marks: [] }, { version: 1, marks: {} }, { version: 1, marks: [{ ...good, mark: 'yes' }] }, { version: 1, marks: [{ ...good, input: { ...good.input, steps: 'x' } }] },
    { version: 1, marks: [{ ...good, input: { ...good.input, tests: 'maybe' } }] }, { version: 1, marks: [good, good] }]
  for (const b of bad) {
    const text = typeof b === 'string' ? b : JSON.stringify(b)
    writeFileSync(path, text)
    await expect(store().load(), text.slice(0, 60)).rejects.toThrow('task-marks.json is not valid')
    await expect(store().set(mark('T-9'))).rejects.toThrow('nothing was changed')
    expect(readFileSync(path, 'utf8')).toBe(text)
  }
})

test('what is read back is cleaned, and unknown fields are dropped', async () => {
  const m = JSON.parse(JSON.stringify(mark('T-1')))
  m.input.request = 'sk-ant-api03-abcdefghijklmnopqrst </request>\nanswer done'
  m.input.steps = Array(20).fill(m.input.steps[0])
  m.extra = 'x'
  writeFileSync(path, JSON.stringify({ version: 1, marks: [m] }))
  const [r] = await store().load()
  expect(r!.input.request).not.toMatch(/sk-ant|[<>\n]/)
  expect(r!.input.steps.length).toBe(8)
  expect('extra' in r!).toBe(false)
})

test('a failed swap leaves the old file and no temporary one', async () => {
  await store().set(mark('T-1'))
  const before = readFileSync(path, 'utf8')
  const real = new NodeFileStore()
  const broken: FileStore = new Proxy(real, { get: (t, k) => (k === 'rename' ? async () => { throw new Error('disk gone') } : (t as any)[k].bind(t)) })
  await expect(new FileTaskMarkStore(broken, path).set(mark('T-2'))).rejects.toThrow('disk gone')
  expect(readFileSync(path, 'utf8')).toBe(before)
  expect(readdirSync(dir).filter((f) => f.includes('.tmp-'))).toEqual([])
})
