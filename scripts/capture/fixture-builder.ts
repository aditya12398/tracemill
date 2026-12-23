import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { DemoCommand } from '../../cli/demo/demo-command'
import { DemoData } from '../../cli/demo/demo-data'
import { DemoHistory } from '../../cli/demo/demo-history'
import { NodeFileStore } from '../../cli/node-file-store'
import { ReportBuilder } from '../../cli/report/report-builder'
import type { ReportBuildInput } from '../../cli/report/report-data'
import { ConfigLoader } from '../../hooks/process/config'
import type { ProcessEvent } from '../../hooks/process/event'
import type { Fixture } from './capture-page'

export interface BuiltFixture {
  file: string
  events: number
  buildMs: number
}

const FIXED_NOW = Date.UTC(2026, 11, 15, 12, 0, 0)

export class FixtureBuilder {
  private readonly fixturesDir: string
  private readonly cache = new Map<Fixture, BuiltFixture>()

  constructor(private readonly outDir: string) {
    this.fixturesDir = join(outDir, 'fixtures')
    mkdirSync(this.fixturesDir, { recursive: true })
  }

  async build(fixture: Fixture): Promise<BuiltFixture> {
    const cached = this.cache.get(fixture)
    if (cached) return cached

    const start = performance.now()
    const file = join(this.fixturesDir, `${fixture}.html`)
    if (fixture === 'demo') {
      const tmp = mkdtempSync(join(tmpdir(), 'tm-cap-demo-'))
      try {
        await DemoCommand.run(['--out', file], {
          pipelineDir: tmp,
          eventsRoot: join(tmp, 'events'),
          out: () => {},
          err: () => {},
          files: new NodeFileStore(),
          now: () => FIXED_NOW,
        })
      } finally {
        rmSync(tmp, { recursive: true, force: true })
      }
      const demo = DemoHistory.build()
      const built: BuiltFixture = {
        file,
        events: demo.events.length,
        buildMs: Math.round(performance.now() - start),
      }
      this.cache.set(fixture, built)
      return built
    }
    const input = this.makeInput(fixture)
    const html = await new ReportBuilder().build(input)
    writeFileSync(file, html, 'utf8')

    const built: BuiltFixture = {
      file,
      events: input.events.length,
      buildMs: Math.round(performance.now() - start),
    }
    this.cache.set(fixture, built)
    return built
  }

  private baseInput(overrides: Partial<ReportBuildInput> = {}): ReportBuildInput {
    const demo = DemoData.build()
    return {
      caseName: demo.caseName,
      periodLabel: 'last 30 days',
      dbPath: '',
      events: demo.events,
      config: demo.config,
      dismissed: [],
      applied: demo.applied,
      sessionNames: demo.sessionNames,
      sessionBranches: demo.sessionBranches,
      generatedAt: FIXED_NOW,
      maxEvents: demo.config.scale.maxEvents,
      cliPath: join(import.meta.dir, '..', '..', 'cli', 'main.ts'),
      eventsRoot: join(this.outDir, 'events'),
      pipelineDir: join(this.outDir, 'pipeline'),
      demo: true,
      ...overrides,
    }
  }

  private makeInput(fixture: Fixture): ReportBuildInput {
    switch (fixture) {
      case 'demo':
      case 'storage_blocked':
      case 'no_judge':
      case 'no_database':
      case 'benchmarks_missing':
      case 'no_axis_data':
      case 'few_tasks':
      case 'zero_friction':
      case 'no_loops':
        return this.baseInput()

      case 'empty':
        return this.baseInput({
          caseName: 'empty-project',
          events: [],
          sessionNames: {},
          sessionBranches: {},
          applied: [],
          demo: false,
        })

      case 'unreadable_log':
        return this.baseInput({
          caseName: 'unreadable-project',
          events: [],
          sessionNames: {},
          sessionBranches: {},
          applied: [],
          demo: false,
          health: { logUnreadable: 'events.jsonl could not be read (permission denied)' },
        })

      case 'recorder_off':
        return this.baseInput({
          caseName: 'recorder-off-project',
          events: [],
          sessionNames: {},
          sessionBranches: {},
          applied: [],
          demo: false,
          health: { recorderOff: true },
        })

      case 'log_gap':
        return this.baseInput({
          caseName: 'log-gap-project',
          events: [],
          sessionNames: {},
          sessionBranches: {},
          applied: [],
          demo: false,
          health: { logGap: { from: FIXED_NOW - 86_400_000 * 3, to: FIXED_NOW - 86_400_000 } },
        })

      case 'one_session': {
        const demo = DemoData.build()
        const firstId = demo.events[0]?.session_id
        return this.baseInput({
          events: demo.events.filter((e) => e.session_id === firstId),
          sessionNames: firstId ? { [firstId]: demo.sessionNames[firstId] ?? 'Session 1' } : {},
          sessionBranches: firstId ? { [firstId]: demo.sessionBranches[firstId] ?? 'main' } : {},
        })
      }

      case 'no_tasks': {
        const demo = DemoData.build()
        return this.baseInput({
          events: demo.events.map((e) => ({ ...e, task_id: undefined })),
        })
      }

      case 'long_name':
        return this.baseInput({
          caseName: 'very-long-project-name-'.repeat(9).slice(0, 200),
        })

      case 'hostile': {
        const demo = DemoData.build()
        const xss = '<script>alert(1)</script></script><img src="x" onerror="alert(1)"><svg onload="alert(1)"></svg>'
        const hostileEvents: ProcessEvent[] = demo.events.slice(0, 12).map((e, i) => ({
          ...e,
          event_id: `hostile-${i}`,
          summary: `${xss} '); DROP TABLE step;-- =cmd|' /C calc'!A0 \u202eRTL`,
          file: `src/a\nb/${i}.ts`,
          detail: `sk-ant-api03-HOSTILEKEY1234567890abcdef ${'x'.repeat(200)}`,
        }))
        return this.baseInput({
          caseName: `hostile-${'p'.repeat(40)}`,
          events: hostileEvents,
          sessionNames: { [hostileEvents[0]?.session_id ?? 's1']: `${xss} hostile session` },
        })
      }

      case 'many_sessions': {
        const events: ProcessEvent[] = []
        const sessionNames: Record<string, string> = {}
        const sessionBranches: Record<string, string> = {}
        for (let s = 0; s < 40; s++) {
          const sid = `sess-${String(s).padStart(3, '0')}`
          sessionNames[sid] = `Session ${s + 1}`
          sessionBranches[sid] = 'main'
          for (let i = 0; i < 4; i++) {
            events.push({
              event_id: `${sid}-${i}`,
              session_id: sid,
              case_id: 'many-sessions',
              ts: FIXED_NOW - (40 - s) * 60_000 + i * 1000,
              kind: 'tool',
              stage: i % 2 === 0 ? 'Build' : 'Test',
              tool: 'Edit',
              outcome: 'ok',
              duration_ms: 1200,
            } as ProcessEvent)
          }
        }
        return this.baseInput({
          caseName: 'many-sessions',
          events,
          sessionNames,
          sessionBranches,
        })
      }

      case 'big': {
        const demo = DemoData.build()
        const events: ProcessEvent[] = []
        for (let i = 0; i < 2000; i++) {
          const src = demo.events[i % demo.events.length]
          events.push({
            ...src,
            event_id: `big-${i}`,
            ts: FIXED_NOW - (2000 - i) * 500,
          })
        }
        return this.baseInput({
          caseName: 'big-project',
          events,
          config: ConfigLoader.merge({
            stageOrder: demo.config.stageOrder,
            allowedSkips: demo.config.allowedSkips,
            allowedLoops: demo.config.allowedLoops,
          }),
          maxEvents: 1500,
        })
      }

      case 'big_graph': {
        const events: ProcessEvent[] = []
        for (let i = 0; i < 120; i++) {
          events.push({
            event_id: `bg-${i}`,
            session_id: 'bg-1',
            case_id: 'big-graph',
            ts: FIXED_NOW - (120 - i) * 1000,
            kind: 'tool',
            stage: `Stage${i % 12}`,
            tool: `Tool${i % 10}`,
            outcome: 'ok',
            duration_ms: 500,
          } as ProcessEvent)
        }
        return this.baseInput({
          caseName: 'big-graph',
          events,
          sessionNames: { 'bg-1': 'Large graph session' },
          sessionBranches: { 'bg-1': 'main' },
        })
      }
    }
  }
}
