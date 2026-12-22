import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EventLine } from '../../hooks/process/event'
import { GuardFile } from '../../hooks/process/guard/guard-file'
import { call } from '../mining/mining-test-data'
import { NodeFileStore } from '../node-file-store'
import { FileLock } from '../proof/file-lock'
import type { CliEnv } from './cli-env'
import { GuardsCommand } from './guards-command'

let root = ''
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'tm-guards-')) })
afterEach(async () => { await rm(root, { recursive: true, force: true }) })

test('two guards switched at the same time are both kept', async () => {
  const files = new NodeFileStore()
  const env: CliEnv = { pipelineDir: root, eventsRoot: join(root, 'events'), out: () => {}, err: () => {}, files, now: () => 9, lock: (path, work) => FileLock.hold(path, work) }
  for (let i = 0; i < 12; i++) {
    const steps = [
      call({ tool: 'Edit', path: 'src/a.ts', status: 'fail', friction: 'tool_error', tokens: 5 }),
      call({ tool: 'Bash', head: 'bun', sub: 'test' }),
      { ...call({ tool: 'Bash', head: 'git', sub: 'commit' }), event_type: 'commit' as const },
    ]
    const text = steps.map((e, k) => EventLine.serialize({ ...e, id: `s${i}:${k}`, session_id: `s${i}`, task_id: 'task', case: 'demo', ts: i * 10 + k })).join('\n')
    await files.write(join(root, 'events', 'demo', `s${i}.jsonl`), `${text}\n`)
  }
  const ids = ['read-before-edit', 'test-before-commit']
  expect(await Promise.all(ids.map((id) => GuardsCommand.run(['demo', '--watch', id], env)))).toEqual([0, 0])
  expect(GuardFile.parse(await files.read(GuardFile.path(root, 'demo'))).map((g) => g.rule.id).sort()).toEqual(ids)
})
