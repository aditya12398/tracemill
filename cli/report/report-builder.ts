import { createHash } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { BenchmarkLoader } from '../benchmarks/benchmark-loader'
import { HotspotRanker } from '../hotspots/hotspot-ranker'
import { SqliteHotspotSource } from '../hotspots/sqlite-hotspot-source'
import { QueryServiceFactory } from '../query/query-service-factory'
import { ReadOnlyDatabase } from '../query/read-only-database'
import type { QueryAnswer } from '../query/query-types'
import { EventCodec, type Packed } from '../viewer/client/event-codec'
import { STYLE } from '../viewer/client/style'
import { Theme } from '../viewer/client/theme'
import { REPORT_STYLE } from './client/report-style'
import type { JudgeStatusSnapshot, ReportBuildInput, ReportData, ReportDbStats } from './report-data'

const EMPTY_FAILURES: QueryAnswer = {
  kind: 'failures',
  columns: ['mode', 'name', 'steps', 'sessions', 'last_time'],
  rows: [],
  total: 0,
  cut: false,
  note: 'no data yet',
  content: 'off',
  notices: [],
}

export class ReportBuilder {
  async build(input: ReportBuildInput): Promise<string> {
    const data = await ReportBuilder.collect(input)
    const packed: Omit<ReportData, 'events' | 'other'> & { events: Packed; other?: { caseName: string; events: Packed } } = {
      ...data,
      events: EventCodec.encode(data.events),
      other: data.other ? { caseName: data.other.caseName, events: EventCodec.encode(data.other.events) } : undefined,
    }
    const json = JSON.stringify(packed).replace(/</g, '\\u003c')
    const client = await ReportBuilder.bundle()
    return [
      '<!doctype html>',
      '<html lang="en">',
      '<head>',
      '<meta charset="utf-8">',
      `<meta http-equiv="Content-Security-Policy" content="${ReportBuilder.policy(client)}">`,
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      '<title>Tracemill Report and Eval</title>',
      `<style>${STYLE}\n${REPORT_STYLE}\n${Theme.css()}</style>`,
      '</head>',
      '<body>',
      '<div id="app"></div>',
      `<script id="data" type="application/json">${json}</script>`,
      `<script>${client}</script>`,
      '</body>',
      '</html>',
      '',
    ].join('\n')
  }

  static policy(script: string): string {
    const hash = createHash('sha256').update(script).digest('base64')
    return `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'`
  }

  static async collect(input: ReportBuildInput): Promise<ReportData> {
    const { events, truncated } = ReportBuilder.window(input.events, input.maxEvents)
    const emptyHotspot = (w: 'all' | '30d') => ({
      case_name: input.caseName,
      window: w,
      generatedAt: input.generatedAt,
      totalFiles: 0,
      rankedFiles: 0,
      files: [],
      signalsMissing: [],
    })
    let failures: QueryAnswer = EMPTY_FAILURES
    let hotspots = { all: emptyHotspot('all'), d30: emptyHotspot('30d') }
    let dbStats: ReportDbStats | null = null

    if (input.dbPath && existsSync(input.dbPath)) {
      try {
        const sizeBytes = statSync(input.dbPath).size
        const service = QueryServiceFactory.open(input.dbPath, false)
        try {
          failures = service.failures({ project: input.caseName, limit: 50 })
        } finally {
          service.close()
        }
        const db = ReadOnlyDatabase.open(input.dbPath)
        try {
          const hs = new SqliteHotspotSource(db)
          hotspots = {
            all: HotspotRanker.rank(hs, input.caseName, 'all', input.generatedAt),
            d30: HotspotRanker.rank(hs, input.caseName, '30d', input.generatedAt),
          }
          const stepRow = db.query('SELECT COUNT(*) AS c FROM step').get() as { c: number }
          const sessRow = db.query('SELECT COUNT(DISTINCT session_id) AS c FROM step').get() as { c: number }
          const taskRow = db.query('SELECT COUNT(DISTINCT task_id) AS c FROM step WHERE task_id IS NOT NULL AND task_id <> \'\'').get() as { c: number }
          dbStats = {
            path: input.dbPath,
            sizeBytes,
            steps: stepRow.c,
            tasks: taskRow.c,
            sessions: sessRow.c,
            migratedFrom080: stepRow.c > 0,
          }
        } finally {
          db.close()
        }
      } catch {
        dbStats = null
      }
    }

    const loaded = new BenchmarkLoader().load()
    const judge: JudgeStatusSnapshot = {
      active: 'claude',
      activeLabel: 'Your Claude (Haiku)',
      localFound: null,
      tokensUsed: 0,
      rows: [
        { id: 'local', name: 'Local open model', subtitle: 'Selene Mini 8B or Flow Judge 3.8B, through Ollama or LM Studio', licence: 'Apache-2.0', runsWhere: 'Your machine. Nothing leaves it.', cost: 'Free. Slower.', testedRight: null, testedOf: 30 },
        { id: 'claude', name: 'Your Claude', subtitle: 'Haiku by default, Sonnet to explain', licence: 'Your Claude plan', runsWhere: 'Your steps go to Anthropic, as in normal use.', cost: 'About 14k tokens per 4 sessions.', testedRight: null, testedOf: 30 },
        { id: 'hosted', name: 'Hosted decision judge', subtitle: 'JEV or another vendor judge, with your own key', licence: 'Vendor terms', runsWhere: 'Step text goes to the vendor. Opt in.', cost: 'Vendor price. Fast.', testedRight: null, testedOf: 30 },
        { id: 'endpoint', name: 'Your own endpoint', subtitle: 'Any OpenAI-compatible server', licence: 'Your choice', runsWhere: 'Where you point it.', cost: 'Yours.', testedRight: null, testedOf: 30 },
      ],
    }

    return {
      caseName: input.caseName,
      periodLabel: input.periodLabel,
      generatedAt: input.generatedAt,
      cliPath: input.cliPath,
      eventsRoot: input.eventsRoot,
      pipelineDir: input.pipelineDir,
      events,
      other: input.other,
      config: input.config,
      dismissed: input.dismissed,
      applied: input.applied,
      sessionNames: input.sessionNames,
      sessionBranches: input.sessionBranches,
      truncated,
      score: null,
      scoresByMode: { build: null, fix: null, research: null, ops: null },
      scoresByScope: { session: {}, week: {} },
      usualScore: null,
      hotspots,
      failures,
      failureModes: [],
      benchmarks: loaded.file,
      judge,
      dbStats,
      health: input.health,
      demo: input.demo === true,
      evidenceAudit: { shown: 0, total: 0, missing: [] },
      contentOn: input.config.signals?.content === true,
    }
  }

  private static window(events: ReportBuildInput['events'], max: number): { events: ReportBuildInput['events']; truncated: ReportData['truncated'] } {
    if (events.length <= max) return { events, truncated: null }
    const kept = events.slice().sort((a, b) => a.ts - b.ts).slice(-max)
    return { events: kept, truncated: { shown: kept.length, total: events.length } }
  }

  private static async bundle(): Promise<string> {
    const result = await Bun.build({
      entrypoints: [join(import.meta.dir, 'client', 'main.ts')],
      target: 'browser',
      minify: true,
    })
    if (!result.success) throw new Error(result.logs.map(String).join('\n'))
    return await result.outputs[0].text()
  }
}
