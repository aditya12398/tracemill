import { Database } from 'bun:sqlite'
import { describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ReportBuilder } from './report-builder'
import { DemoData } from '../demo/demo-data'
import { OldTabScan } from '../evidence/old-tab-scan'
import { FailureReporter } from '../monitoring/failure-reporter'

describe('ReportBuilder', () => {
  test('the judge block says whether the active judge passed its test, on which rubric', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tm-rb-'))
    try {
      const demo = DemoData.build()
      const dbPath = join(dir, 'empty.db')
      writeFileSync(dbPath, '')
      const html = await new ReportBuilder().build({
        caseName: 'demo', periodLabel: 'last 30 days', dbPath, events: demo.events, config: demo.config, dismissed: [],
        sessionNames: demo.sessionNames, sessionBranches: demo.sessionBranches, generatedAt: Date.UTC(2026, 11, 20),
        maxEvents: demo.config.scale.maxEvents, cliPath: '/tmp/cli/main.ts', eventsRoot: dir, pipelineDir: dir, demo: true,
        judgeRun: async () => ({ judgeId: 'fake', kind: 'claude', name: 'Fake', tokensUsed: 0, answers: { yes: 0, no: 0, unsure: 0 }, notice: null, tested: 'passed' }),
      })
      const json = /<script id="data" type="application\/json">([\s\S]*?)<\/script>/.exec(html)![1]
      const judge = (JSON.parse(json) as { judge: { tested: string; rubricVersion: number } }).judge
      expect([judge.tested, judge.rubricVersion]).toEqual(['passed', 3])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('the judge row carries its test result and the tokens it used, the other rows do not', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tm-rb-'))
    try {
      const demo = DemoData.build()
      const dbPath = join(dir, 'empty.db')
      writeFileSync(dbPath, '')
      const html = await new ReportBuilder().build({
        caseName: 'demo', periodLabel: 'last 30 days', dbPath, events: demo.events, config: demo.config, dismissed: [],
        sessionNames: demo.sessionNames, sessionBranches: demo.sessionBranches, generatedAt: Date.UTC(2026, 11, 20),
        maxEvents: demo.config.scale.maxEvents, cliPath: '/tmp/cli/main.ts', eventsRoot: dir, pipelineDir: dir, demo: true,
        judgeRun: async () => ({ judgeId: 'fake', kind: 'claude', name: 'Fake', tokensUsed: 1234, answers: { yes: 0, no: 0, unsure: 0 }, notice: null, tested: 'passed', testedRight: 29, testedOf: 30 }),
      })
      const json = /<script id="data" type="application\/json">([\s\S]*?)<\/script>/.exec(html)![1]
      const judge = (JSON.parse(json) as { judge: { tokensUsed: number; rows: { id: string; testedRight: number | null; testedOf: number }[] } }).judge
      const row = (id: string) => judge.rows.find((r) => r.id === id)
      expect([judge.tokensUsed, row('claude')?.testedRight, row('claude')?.testedOf, row('local')?.testedRight, row('local')?.testedOf]).toEqual([1234, 29, 30, null, 30])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('builds one self-contained HTML file with strict CSP and escaped JSON', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tm-rb-'))
    try {
      const demo = DemoData.build()
      const hostile = '</script><script>alert(1)</script>'
      const html = await new ReportBuilder().build({
        caseName: hostile,
        periodLabel: 'last 30 days',
        dbPath: join(dir, 'missing.db'),
        events: demo.events,
        config: demo.config,
        dismissed: [],
        sessionNames: demo.sessionNames,
        sessionBranches: demo.sessionBranches,
        generatedAt: Date.UTC(2026, 11, 20),
        maxEvents: demo.config.scale.maxEvents,
        cliPath: '/tmp/cli/main.ts',
        eventsRoot: dir,
        pipelineDir: dir,
        demo: true,
      })
      expect(html).toContain('<title>Tracemill Report</title>')
      expect(html).toMatch(/default-src 'none'; script-src 'sha256-[^']+'/)
      expect(html).not.toContain('</script><script>alert(1)</script>')
      expect(html).toContain('\\u003c/script>')
      expect(html).not.toMatch(/\b(fetch|XMLHttpRequest|sendBeacon)\s*\(/)
      expect(OldTabScan.find(html)).toEqual([])
      expect(html.length).toBeLessThan(3_000_000)
      const dataMatch = /<script id="data" type="application\/json">([\s\S]*?)<\/script>/.exec(html)
      expect(dataMatch).not.toBeNull()
      const parsed = JSON.parse(dataMatch![1])
      expect(parsed.dbStats).toBeNull()
      expect(parsed.demo).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('with no judge running the report says the judge is off, not that Claude is in use', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tm-rb-'))
    try {
      const demo = DemoData.build()
      const data = await ReportBuilder.collect({
        caseName: 'p', periodLabel: 'last 30 days', dbPath: join(dir, 'missing.db'), events: demo.events, config: demo.config, dismissed: [],
        sessionNames: demo.sessionNames, sessionBranches: demo.sessionBranches, generatedAt: Date.UTC(2026, 11, 20),
        maxEvents: demo.config.scale.maxEvents, cliPath: '/tmp/cli/main.ts', eventsRoot: dir, pipelineDir: dir, demo: false,
      })
      expect([data.judge.active, data.judge.activeLabel]).toEqual(['', 'Off'])
      // every judge that can be chosen has a row
      expect(data.judge.rows.map((r) => r.id)).toEqual(['local', 'claude', 'agy', 'jev', 'hosted', 'endpoint'])
      expect(data.judge.rows.map((r) => r.name).join()).not.toContain('AI check')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('report health lists failure notices and is absent when there are none', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tm-rb-'))
    try {
      const demo = DemoData.build()
      const input = {
        caseName: 'p', periodLabel: 'last 30 days', dbPath: join(dir, 'missing.db'), events: demo.events, config: demo.config, dismissed: [],
        sessionNames: demo.sessionNames, sessionBranches: demo.sessionBranches, generatedAt: Date.UTC(2026, 11, 20),
        maxEvents: demo.config.scale.maxEvents, cliPath: '/tmp/cli/main.ts', eventsRoot: dir, pipelineDir: dir, demo: false,
      }
      expect((await ReportBuilder.collect(input)).health).toBeUndefined()
      await new FailureReporter(dir, () => 1).report('judge', new Error('judge refused'))
      expect((await ReportBuilder.collect(input)).health?.notices).toEqual([{ source: 'judge', at: 1, message: 'judge refused' }])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a failure mode counts its tasks from the whole database, not the events the report keeps', async () => {
    const db = new Database(':memory:')
    db.run('CREATE TABLE step_file (step_id TEXT, path TEXT)')
    const text = ['id', 'case_name', 'session_id', 'task_id', 'stage', 'event_type', 'tool', 'cmd_head', 'cmd_sub', 'outcome', 'actor_kind', 'agent_type', 'model', 'friction_kind', 'failure_mode_id', 'commit_sha', 'src_file']
    const numbers = ['ts', 'tokens_in', 'tokens_out', 'cache_read', 'cache_write', 'duration_ms', 'src_offset']
    db.run(`CREATE TABLE step (${[...text.map((c) => `${c} TEXT DEFAULT ''`), ...numbers.map((c) => `${c} INTEGER DEFAULT 0`)].join(', ')})`)
    for (const [id, session, task] of [['a', 's1', 't1'], ['b', 's1', 't1'], ['c', 's2', 't1']]) {
      db.run("INSERT INTO step (id, case_name, session_id, task_id, event_type, failure_mode_id) VALUES (?, 'p', ?, ?, 'tool_call', 'loop')", [id!, session!, task!])
    }
    const collect = (ReportBuilder as unknown as { collectFailureModes: (...a: unknown[]) => Promise<{ tasksHit?: number }[]> }).collectFailureModes
    const events = [['a', 's1'], ['b', 's1'], ['c', 's2']].map(([id, session_id]) => ({ ...DemoData.build().events[0]!, id, session_id, task_id: 't1' }))
    const modes = await collect.call(ReportBuilder, db, events, () => null)
    expect(modes.map((m) => m.tasksHit)).toEqual([2])
    db.close()
  })
})
