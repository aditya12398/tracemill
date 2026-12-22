import { expect, mock, test } from 'claude-code/testing'

import { GuardFile, type GuardMode } from './process/guard/guard-file'
import type { GuardRule } from './process/guard/guard-rule'

const FILE = '/home/u/.claude/pipeline/guards/app.json'
const FIRES = '/home/u/.claude/pipeline/guards/app/sess1.jsonl'
const start = { cwd: '/work/app', surface: 'terminal', isInteractive: false } as const

const rule = (over: Partial<GuardRule>): GuardRule => ({
  v: 1, id: 'read-first', title: 't', on: { tools: ['Edit'] }, action: 'deny', message: 'read it first', fromMistakes: [],
  condition: { kind: 'needs', before: { tools: ['Read'] }, sameFile: true, since: 'session' }, ...over,
})
const hint = rule({ id: 'again', action: 'hint', message: 'failed twice', on: { tools: ['Bash'] }, condition: { kind: 'repeat', times: 2 } })
const commit = rule({ id: 'test-first', action: 'ask', message: 'no test ran', on: { heads: ['git'], subs: ['commit'] }, condition: { kind: 'needs', before: { heads: ['bun'], subs: ['test'] }, sameFile: false, since: 'last-edit' } })
const saved = (r: GuardRule, mode: GuardMode): string => GuardFile.text([{ mode, rule: r }])

function world(on: any, files: Record<string, string>, state: { fail?: boolean; ran: string[]; verdict?: string; text?: string }) {
  mock.clock(on)
  on('env.get', () => ({ value: '/home/u' }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'x' } }))
  on('ui.toast', () => ({ value: undefined }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '' } }))
  on('session.info', () => ({ value: { transcriptPath: '/t/sess1.jsonl' } }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('fs.read', (_: unknown, e: { path: string }) => {
    if (files[e.path] === undefined) throw new Error('missing')
    return { value: files[e.path] }
  })
  on('fs.write', (_: unknown, e: { path: string; text: string }) => {
    files[e.path] = e.text
    return { value: undefined }
  })
  on('fs.stat', () => { throw new Error('missing') })
  on('fs.list', () => ({ value: [] }))
  on('tool.check', () => ({ decision: state.verdict ?? 'allow' }))
  on('tool.call', (_: unknown, e: { tool: string }) => {
    state.ran.push(e.tool)
    return state.fail ? { isError: true, result: 'x', text: state.text ?? 'x' } : { result: {} }
  })
}

const fires = (files: Record<string, string>): any[] => (files[FIRES] ?? '').split('\n').filter(Boolean).map((l) => JSON.parse(l))

test('no guard file: calls run and nothing is written', async ($, on) => {
  const files: Record<string, string> = {}
  const state = { ran: [] as string[] }
  world(on, files, state)
  await $.session.start(start)
  await $.tool.call({ tool: 'Edit', file_path: '/a.ts', old_string: 'a', new_string: 'b' })
  expect(state.ran).toEqual(['Edit'])
  expect(Object.keys(files).filter((p) => p.includes('/guards/'))).toEqual([])
})

test('a rule that is on refuses the call before it runs, and the refusal is recorded', async ($, on) => {
  const files: Record<string, string> = { [FILE]: saved(rule({}), 'on') }
  const state = { ran: [] as string[] }
  world(on, files, state)
  await $.session.start(start)
  const out = await $.tool.call({ tool: 'Edit', file_path: '/a.ts', old_string: 'a', new_string: 'b' })
  expect(out).toEqual({ deny: 'read it first' })
  expect(state.ran).toEqual([])
  expect(fires(files)).toMatchObject([{ rule: 'read-first', mode: 'on', ok: null }])
  await $.tool.call({ tool: 'Read', file_path: '/a.ts' } as any)
  await $.tool.call({ tool: 'Edit', file_path: '/a.ts', old_string: 'a', new_string: 'b' })
  expect(state.ran).toEqual(['Read', 'Edit'])
})

test('a watched rule lets the call run and records how it went, with no path or command', async ($, on) => {
  const files: Record<string, string> = { [FILE]: saved(rule({}), 'watch') }
  const state = { ran: [] as string[], fail: true }
  world(on, files, state)
  await $.session.start(start)
  await $.tool.call({ tool: 'Edit', file_path: '/secret-name.ts', old_string: 'a', new_string: 'b' })
  expect(state.ran).toEqual(['Edit'])
  expect(fires(files)).toMatchObject([{ rule: 'read-first', mode: 'watch', ok: false }])
  expect(files[FIRES]).not.toContain('secret-name')
})

test('a hint reaches the model after the result, and the call still runs', async ($, on) => {
  const files: Record<string, string> = { [FILE]: saved(hint, 'on') }
  const state = { ran: [] as string[], fail: true }
  world(on, files, state)
  await $.session.start(start)
  const run = () => $.tool.call({ tool: 'Bash', command: 'npm run x' } as any)
  await run()
  await run()
  const third = await run()
  expect(state.ran.length).toBe(3)
  expect((third as { context?: string[] }).context).toEqual(['failed twice'])
})

test('a broken guard file turns nothing on', async ($, on) => {
  const files: Record<string, string> = { [FILE]: '{"v":1,"guards":[{"mode":"on","rule":{"id":"x"}}]}' }
  const state = { ran: [] as string[] }
  world(on, files, state)
  await $.session.start(start)
  await $.tool.call({ tool: 'Edit', file_path: '/a.ts', old_string: 'a', new_string: 'b' })
  expect(state.ran).toEqual(['Edit'])
})

test('an ask rule turns an allowed call into a question; with nobody to answer it does not run, and that is not counted as a failed step', async ($, on) => {
  const files: Record<string, string> = { [FILE]: saved(commit, 'on') }
  const state = { ran: [] as string[] }
  world(on, files, state)
  await $.session.start(start)
  await $.tool.call({ tool: 'Bash', command: 'git commit -m x' } as any)
  expect(state.ran).toEqual([])
  expect(fires(files)).toMatchObject([{ rule: 'test-first', action: 'ask', ok: null }])
  await $.tool.call({ tool: 'Bash', command: 'bun test && git commit -m x' } as any)
  expect(state.ran).toEqual(['Bash'])
})

test('touching another project\'s manifest leaves this session\'s rules and what they remember in place', async ($, on) => {
  const files: Record<string, string> = { [FILE]: saved(rule({}), 'on'), '/work/other/PROJECT_MANIFEST.md': 'Stage: Build' }
  const state = { ran: [] as string[] }
  world(on, files, state)
  await $.session.start(start)
  await $.tool.call({ tool: 'Read', file_path: '/a.ts' } as any)
  await $.tool.call({ tool: 'Read', file_path: '/work/other/PROJECT_MANIFEST.md' } as any)
  expect(await $.tool.call({ tool: 'Edit', file_path: '/b.ts', old_string: 'a', new_string: 'b' })).toEqual({ deny: 'read it first' })
  await $.tool.call({ tool: 'Edit', file_path: '/a.ts', old_string: 'a', new_string: 'b' })
  expect(state.ran).toEqual(['Read', 'Read', 'Edit'])
})

test('five parallel fires at the start of a session are five lines', async ($, on) => {
  const files: Record<string, string> = { [FILE]: saved(rule({}), 'watch') }
  world(on, files, { ran: [], fail: true })
  await $.session.start(start)
  await Promise.all([1, 2, 3, 4, 5].map((n) => $.tool.call({ tool: 'Edit', file_path: `/f${n}.ts`, old_string: 'a', new_string: 'b' })))
  expect(fires(files).length).toBe(5)
})

test('a step the person declined is not counted as failed on a watched rule', async ($, on) => {
  const files: Record<string, string> = { [FILE]: saved(rule({}), 'watch') }
  world(on, files, { ran: [], fail: true, text: "The user doesn't want to proceed with this tool use." })
  await $.session.start(start)
  await $.tool.call({ tool: 'Edit', file_path: '/a.ts', old_string: 'a', new_string: 'b' })
  expect(fires(files)).toMatchObject([{ ok: null }])
})

test('a session started above the project gets the rules of the first project it opens, and keeps them', async ($, on) => {
  const files: Record<string, string> = { [FILE]: saved(rule({}), 'on'), '/work/app/PROJECT_MANIFEST.md': 'Stage: Build', '/work/other/PROJECT_MANIFEST.md': 'Stage: Build' }
  world(on, files, { ran: [] })
  await $.session.start({ ...start, cwd: '/work' } as any)
  await $.tool.call({ tool: 'Read', file_path: '/work/app/PROJECT_MANIFEST.md' } as any)
  expect(await $.tool.call({ tool: 'Edit', file_path: '/b.ts', old_string: 'a', new_string: 'b' })).toEqual({ deny: 'read it first' })
  await $.tool.call({ tool: 'Read', file_path: '/work/other/PROJECT_MANIFEST.md' } as any)
  expect(await $.tool.call({ tool: 'Edit', file_path: '/b.ts', old_string: 'a', new_string: 'b' })).toEqual({ deny: 'read it first' })
})
