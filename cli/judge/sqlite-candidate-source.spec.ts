import { afterEach, beforeEach, expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import { SqliteCandidateSource } from './sqlite-candidate-source'

let dir = ''
let path = ''
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'csrc-'))
  path = join(dir, 'trajectories.db')
  const t = new SqliteTrajectoryStore()
  t.open(path)
  t.close()
})
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

function seed(opts: { tool?: string; cmdSub?: string; caseName?: string; sessions?: number; per?: number; flag?: (s: number, k: number) => boolean } = {}) {
  const db = new Database(path)
  const ins = db.query('INSERT INTO step (id, case_name, session_id, task_id, ts, stage, event_type, tool, cmd_head, cmd_sub, outcome, tokens_in, tokens_out, cache_read, cache_write, duration_ms, actor_kind, agent_type, model, friction_kind, failure_mode_id, commit_sha, src_file, src_offset) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, ?, ?, ?, ?, ?, ?, ?, 0)')
  const f = db.query('INSERT INTO step_file (step_id, path) VALUES (?, ?)')
  for (let s = 0; s < (opts.sessions ?? 5); s++) {
    for (let k = 0; k < (opts.per ?? 10); k++) {
      const id = `st-${s}-${k}`
      ins.run(id, opts.caseName ?? 'proj', `sess${s}`, `t${s}`, 'build', 'tool', opts.tool ?? 'Bash', 'bun', opts.cmdSub ?? 'test', 'ok', 'main', '', '', '', opts.flag?.(s, k) ? 'repeat-loop' : '', '', '')
      f.run(id, `src/${id}.ts`)
    }
  }
  db.close()
}

test('5: spread over sessions, excluded skipped, only real tools; missing db throws', () => {
  seed()
  const src = new SqliteCandidateSource(path)
  const c = src.candidates(new Set(['st-0-0']), 10)
  expect(c.length).toBe(10)
  const bySession = new Map<string, number>()
  for (const x of c) bySession.set(x.step.id.split('-')[1], (bySession.get(x.step.id.split('-')[1]) ?? 0) + 1)
  for (const n of bySession.values()) expect(n).toBeLessThanOrEqual(2)
  expect(c.some((x) => x.step.id === 'st-0-0')).toBe(false)
  expect(c[0].step.files.length).toBe(1)
  expect(c[0].goal).toBe('Work on proj')
  expect(c[0].step.outcome).toBe('ok')
  expect(() => new SqliteCandidateSource(join(dir, 'none.db')).candidates(new Set(), 1)).toThrow('no trajectory database yet')
})

test('5: only empty-tool steps gives []', () => {
  seed({ tool: '', sessions: 2, per: 3 })
  expect(new SqliteCandidateSource(path).candidates(new Set(), 10)).toEqual([])
})

test('6: prompt_head from task when present; else empty and Work on', () => {
  seed({ sessions: 1, per: 2 })
  const db = new Database(path)
  db.run('DROP TABLE task')
  db.close()
  const d = new SqliteCandidateSource(path).candidates(new Set(), 2)
  expect([d[0].prompt_head, d[0].goal]).toEqual(['', 'Work on proj'])
})

test('6: task table with prompt_head is used', () => {
  seed({ sessions: 1, per: 2 })
  const db = new Database(path)
  db.query("INSERT INTO task (id, session_id, task_id, case_name, prompt_head, started, ended, type_tag, type_reason, mode, outcome, finished, steps_to_finish, step_count, failed_steps, commit_count, edit_count, corrections, loops, rework, tokens_in, tokens_out, cache_read, cache_write, wall_ms, active_ms) VALUES ('x', 'sess0', 't0', 'proj', 'make the tests pass', 0,0,'','','','',0,0,0,0,0,0,0,0,0,0,0,0,0,0,0)").run()
  db.close()
  const c = new SqliteCandidateSource(path).candidates(new Set(), 2)
  expect(c[0].prompt_head).toBe('make the tests pass')
  expect(c[0].goal).toBe('make the tests pass')
})

test('7: hostile text cleaned; exclude is not SQL; db bytes unchanged', async () => {
  seed({ sessions: 2, per: 2, cmdSub: 'sk-ant-api03-' + 'a'.repeat(20) + ' <b>\n' + 'q'.repeat(4096), caseName: 'p\u0007<x>' })
  const before = await readFile(path)
  const c = new SqliteCandidateSource(path).candidates(new Set(["x'; DROP TABLE step;--"]), 4)
  expect(c.length).toBe(4)
  for (const x of c) {
    expect(x.step.cmd_sub.length).toBeLessThanOrEqual(200)
    expect(JSON.stringify(x)).not.toMatch(/sk-ant|[<>\u0007\n]/)
  }
  expect((await readFile(path)).equals(before)).toBe(true)
})

test('8: flagged and unflagged steps alternate, one each, and the candidate carries no flag', () => {
  seed({ sessions: 5, per: 10, flag: (_s, k) => k % 2 === 0 })
  const c = new SqliteCandidateSource(path).candidates(new Set(), 10)
  expect(c).toHaveLength(10)
  const flagged = (id: string) => Number(id.split('-')[2]) % 2 === 0
  expect(c.map((x) => flagged(x.step.id))).toEqual([true, false, true, false, true, false, true, false, true, false])
  expect(JSON.stringify(c)).not.toContain('repeat-loop')
  expect(Object.keys(c[0]).sort()).toEqual(['goal', 'project', 'prompt_head', 'step'])
})

test('8: when flagged steps run short, the rest are filled from unflagged steps', () => {
  seed({ sessions: 5, per: 10, flag: (s, k) => s === 0 && k < 2 })
  const isFlag = (id: string) => id.startsWith('st-0-') && Number(id.split('-')[2]) < 2
  const short = new SqliteCandidateSource(path).candidates(new Set(), 2)
  expect(short.map((x) => isFlag(x.step.id))).toEqual([true, false])
  const filled = new SqliteCandidateSource(path).candidates(new Set(), 6)
  expect(filled).toHaveLength(6)
  expect(isFlag(filled[0].step.id)).toBe(true)
  expect(isFlag(filled[1].step.id)).toBe(false)
})
