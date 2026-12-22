import { expect, mock, test } from 'claude-code/testing'

import { GuardFile } from './process/guard/guard-file'
import type { GuardRule } from './process/guard/guard-rule'

const start = { cwd: '/tmp/run-1', surface: 'terminal', isInteractive: false } as const
const rule: GuardRule = {
  v: 1, id: 'read-first', title: 't', on: { tools: ['Edit'] }, action: 'deny', message: 'read it first', fromMistakes: [],
  condition: { kind: 'needs', before: { tools: ['Read'] }, sameFile: true, since: 'session' },
}

/** a session inside a lab run: TRACEMILL_LAB names the rule file, or says none */
function world(on: any, lab: string, files: Record<string, string>) {
  const did = { writes: [] as string[], ran: [] as string[], processes: 0 }
  mock.clock(on)
  on('env.get', (_: unknown, e: { name: string }) => ({ value: e.name === 'TRACEMILL_LAB' ? lab : '/home/u' }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'x' } }))
  on('ui.toast', () => ({ value: undefined }))
  on('process.run', () => { did.processes++; return { value: { exitCode: 1, stdout: '', stderr: '' } } })
  on('session.info', () => ({ value: { transcriptPath: '/t/sess1.jsonl' } }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('fs.read', (_: unknown, e: { path: string }) => {
    if (files[e.path] === undefined) throw new Error('missing')
    return { value: files[e.path] }
  })
  on('fs.write', (_: unknown, e: { path: string }) => { did.writes.push(e.path); return { value: undefined } })
  on('fs.stat', () => { throw new Error('missing') })
  on('fs.list', () => ({ value: [] }))
  on('tool.check', () => ({ decision: 'allow' }))
  on('tool.call', (_: unknown, e: { tool: string }) => { did.ran.push(e.tool); return { result: {} } })
  return did
}
const edit = { tool: 'Edit', file_path: '/a.ts', old_string: 'a', new_string: 'b' } as const

test('a lab run with a rule file: the rule acts, and nothing is recorded, built or asked', async ($, on) => {
  const did = world(on, '/w/rules-1a.json', { '/w/rules-1a.json': GuardFile.text([{ mode: 'on', rule }]) })
  await $.session.start(start)
  expect(await $.tool.call(edit)).toEqual({ deny: 'read it first' })
  await $.tool.call({ tool: 'Read', file_path: '/a.ts' } as any)
  await $.tool.call(edit)
  expect(did.ran).toEqual(['Read', 'Edit'])
  expect(did.writes).toEqual([])
  expect(did.processes).toBe(0)
})

test('a lab run without a rule: the guards the user switched on do not act', async ($, on) => {
  const did = world(on, 'none', { '/home/u/.claude/pipeline/guards/run-1.json': GuardFile.text([{ mode: 'on', rule }]) })
  await $.session.start(start)
  await $.tool.call(edit)
  expect(did.ran).toEqual(['Edit'])
  expect(did.writes).toEqual([])
})

test('any other value is a normal session: the user\'s own guards act', async ($, on) => {
  const did = world(on, '/home/u', { '/home/u/.claude/pipeline/guards/run-1.json': GuardFile.text([{ mode: 'on', rule }]) })
  await $.session.start(start)
  expect(await $.tool.call(edit)).toEqual({ deny: 'read it first' })
  expect(did.processes).toBeGreaterThan(0)
})
