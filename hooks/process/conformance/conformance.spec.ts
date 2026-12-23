import { describe, expect, test } from 'bun:test'

import { ConfigLoader, DEFAULT_CONFIG } from '../config'
import type { ProcessEvent } from '../event'
import { Conformance } from './conformance'

let n = 0
function ev(over: Partial<ProcessEvent>): ProcessEvent {
  n += 1
  return { id: `e${n}`, ts: n, session_id: 's', task_id: 'T', event_type: 'tool_call', raw_tool: 'Bash', command_head: 'ls', command_sub: '', file_paths: [], outcome: { status: 'ok' }, ...over } as ProcessEvent
}
const read = (path: string, task = 'T') => ev({ raw_tool: 'Read', command_head: '', file_paths: [path], task_id: task })
const write = (path: string) => ev({ raw_tool: 'Write', command_head: '', file_paths: [path] })
const edit = (path: string, task = 'T') => ev({ raw_tool: 'Edit', command_head: '', file_paths: [path], task_id: task })
const run = (status: 'ok' | 'fail' = 'ok') => ev({ command_head: 'bun', command_sub: 'test', outcome: { status } })
const commit = () => ev({ event_type: 'commit', raw_tool: '', command_head: '' })

const check = (id: string, events: ProcessEvent[], config = DEFAULT_CONFIG) => {
  const r = Conformance.of(events, config).find((x) => x.id === id)!
  return { held: r.held, applies: r.applies, broke: r.broken.map((b) => b.key) }
}

describe('test before commit', () => {
  test('holds when tests ran after the last edit', () => {
    expect(check('test-before-commit', [edit('/a.ts'), run(), commit()])).toEqual({ held: 1, applies: 1, broke: [] })
  })
  test('breaks when the code changed after the last test run', () => {
    expect(check('test-before-commit', [edit('/a.ts'), run(), edit('/a.ts'), commit()]).broke).toEqual(['s/T'])
  })
  test('says nothing about a task with no code change, or no commit', () => {
    expect(check('test-before-commit', [commit()]).applies).toBe(0)
    expect(check('test-before-commit', [edit('/README.md'), commit()]).applies).toBe(0)
    expect(check('test-before-commit', [edit('/a.ts'), run()]).applies).toBe(0)
  })
})

describe('read before edit', () => {
  test('holds for a file read or created earlier in the session, even in another task', () => {
    expect(check('read-before-edit', [read('/a.ts', 'A'), edit('/a.ts', 'B')])).toEqual({ held: 1, applies: 1, broke: [] })
    expect(check('read-before-edit', [write('/new.ts'), edit('/new.ts')]).broke).toEqual([])
  })
  test('breaks for a file changed unseen', () => {
    expect(check('read-before-edit', [edit('/a.ts')]).broke).toEqual(['s/T'])
  })
  test('a read that comes after the edit does not count, in a later task or the same one', () => {
    expect(check('read-before-edit', [edit('/a.ts', 'A'), read('/a.ts', 'B')]).broke).toEqual(['s/A'])
    expect(check('read-before-edit', [edit('/a.ts'), read('/a.ts')]).broke).toEqual(['s/T'])
  })
  test('another session’s reading does not count', () => {
    expect(check('read-before-edit', [{ ...read('/a.ts'), session_id: 'other' }, edit('/a.ts')]).broke).toEqual(['s/T'])
  })
})

describe('stop after two failures', () => {
  test('breaks on a third go at the same step', () => {
    expect(check('stop-after-two-failures', [run('fail'), run('fail'), run()]).broke).toEqual(['s/T'])
  })
  test('a success in between starts the count again', () => {
    expect(check('stop-after-two-failures', [run('fail'), run(), run('fail'), run()]).broke).toEqual([])
  })
  test('two failures and no third go holds', () => {
    expect(check('stop-after-two-failures', [run('fail'), run('fail')])).toEqual({ held: 1, applies: 1, broke: [] })
  })
})

describe('your own rules', () => {
  const config = ConfigLoader.merge({ rules: { off: ['read-before-edit'], custom: [{ name: 'Look before commit', before: 'Commit', needs: 'Read code' }, { name: 'broken' }, 3] } })

  test('turn built-in ones off and add others, ignoring what cannot be read', () => {
    expect(Conformance.of([], config).map((r) => r.id)).toEqual(['test-before-commit', 'stop-after-two-failures', 'custom:Look before commit'])
  })
  test('hold when the needed activity came earlier in the task', () => {
    expect(check('custom:Look before commit', [read('/a.ts'), commit()], config)).toEqual({ held: 1, applies: 1, broke: [] })
    expect(check('custom:Look before commit', [commit(), read('/a.ts')], config).broke).toEqual(['s/T'])
  })
})
