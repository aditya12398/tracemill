import { FactsFile } from '../report/facts/facts-file'
import { ReportDate } from '../report/facts/report-date'
import { ReportExporter } from '../report/report-exporter'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { CliArgs } from '../commands/cli-args'
import type { CliEnv } from '../commands/cli-env'
import { FailureModeAssigner } from '../failure-modes/failure-mode-assigner'
import { NodeFileStore } from '../node-file-store'
import { ReportBuilder } from '../report/report-builder'
import type { ReportBuildInput } from '../report/report-data'
import { ReportMarkdown } from '../report/report-markdown'
import { JsonlIngestor } from '../trajectory/jsonl-ingestor'
import { SessionTaskIndexer } from '../trajectory/session-task-indexer'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import { ReportFile } from '../viewer/report-file'
import { DemoHistory } from './demo-history'
import { DemoJudge } from './demo-judge'

const USAGE = 'usage: demo [--out <file>]'

/** Builds the v0.9 report and Markdown export from made-up data, offline and with zero stray files. */
export class DemoCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    if (args.includes('--help') || args.includes('-h')) {
      env.out(USAGE)
      return 0
    }
    const wrong = args[0] !== '--out' ? args[0] : args.length === 1 ? '--out without a file' : args[2]
    if (wrong !== undefined) {
      env.err(`demo does not know ${wrong}. ${USAGE}`)
      return 2
    }
    const demo = DemoHistory.build()
    const path = new CliArgs(args).flag('--out') ?? `${env.pipelineDir}/viewer/${demo.caseName}.html`
    const tmpDir = mkdtempSync(join(tmpdir(), 'tm-demo-'))
    const eventsRoot = join(tmpDir, 'events')
    const dbPath = join(tmpDir, 'trajectories.db')

    try {
      const nodeFiles = new NodeFileStore()
      const bySession = new Map<string, typeof demo.events>()
      for (const e of demo.events) {
        const list = bySession.get(e.session_id)
        if (list) list.push(e)
        else bySession.set(e.session_id, [e])
      }

      const caseDir = join(eventsRoot, demo.caseName)
      for (const [sessionId, evs] of bySession) {
        const lines = evs.map((e) => JSON.stringify(e)).join('\n') + '\n'
        await nodeFiles.write(join(caseDir, `${sessionId}.jsonl`), lines)
      }

      const store = new SqliteTrajectoryStore()
      store.open(dbPath)
      try {
        const indexer = new SessionTaskIndexer(nodeFiles, store, eventsRoot, demo.config)
        await new JsonlIngestor(nodeFiles, store, eventsRoot, indexer).ingestAll()
        new FailureModeAssigner(store, demo.config).assignAll([...bySession.keys()])
      } finally {
        store.close()
      }

      const input: ReportBuildInput = {
        caseName: demo.caseName,
        periodLabel: 'all history',
        dbPath,
        events: demo.events,
        config: demo.config,
        dismissed: [],
        applied: demo.applied,
        sessionNames: demo.sessionNames,
        sessionBranches: demo.sessionBranches,
        generatedAt: ReportDate.of(demo.events, () => env.now()),
        maxEvents: demo.config.scale.maxEvents,
        cliPath: 'cli/main.ts',
        eventsRoot: '/demo/events',
        pipelineDir: '~/.claude/pipeline',
        demo: true,
        judgeRun: DemoJudge.run,
      }

      await ReportExporter.writeHtml(env, path, input, (html) => html.replaceAll(tmpDir, '/demo'))
      const data = await ReportBuilder.collect(input)
      const mdPath = ReportFile.path(path)
      const md = ReportMarkdown.build(data).replaceAll(tmpDir, '/demo')
      await env.files.write(mdPath, md)

      env.out(`wrote ${path}`)
      env.out(`${demo.events.length} events, all made up`)
      env.out(`report ${mdPath}`)
      env.out(`figures ${FactsFile.path(path)}`)
      return 0
    } finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  }
}
