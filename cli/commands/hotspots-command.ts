import { existsSync } from 'node:fs'

import { HotspotFormatter } from '../hotspots/hotspot-formatter'
import { HotspotRanker } from '../hotspots/hotspot-ranker'
import { HotspotStability } from '../hotspots/hotspot-stability'
import type { HotspotWindow } from '../hotspots/hotspot-types'
import { SqliteHotspotSource } from '../hotspots/sqlite-hotspot-source'
import { JsonlIngestor } from '../trajectory/jsonl-ingestor'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: hotspots <case> [--root <eventsRoot>] [--window all|30d] [--limit <n>] [--format text|json] [--check stability] [--db <path>]'
const DEFAULT_LIMIT = 20
const MAX_LIMIT = 1000

/** ranks the files of a case by trouble per touch, or checks that the top five are stable */
export class HotspotsCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const a = new CliArgs(args)
    const [name] = a.positional
    if (name === undefined || a.positional.length !== 1) {
      env.err(USAGE)
      return 2
    }
    const window = a.flag('--window') ?? 'all'
    const format = a.flag('--format') ?? 'text'
    const check = a.flag('--check')
    const limitText = a.flag('--limit') ?? String(DEFAULT_LIMIT)
    const limit = /^\d{1,4}$/.test(limitText) ? Number(limitText) : 0
    if (window !== 'all' && window !== '30d') return HotspotsCommand.bad(env, `--window must be all or 30d, got ${window}`)
    if (limit < 1 || limit > MAX_LIMIT) return HotspotsCommand.bad(env, `--limit must be an integer from 1 to ${MAX_LIMIT}, got ${limitText}`)
    if (format !== 'text' && format !== 'json') return HotspotsCommand.bad(env, `--format must be text or json, got ${format}`)
    if (check !== undefined && check !== 'stability') return HotspotsCommand.bad(env, `--check must be stability, got ${check}`)
    try {
      return await HotspotsCommand.report(name, window, limit, format, check !== undefined, a.flag('--db') ?? `${env.pipelineDir}/trajectories.db`, a.flag('--root'), env)
    } catch (e) {
      env.err(`hotspots failed: ${e instanceof Error ? e.message : String(e)}`)
      return 1
    }
  }

  private static async report(
    name: string, window: HotspotWindow, limit: number, format: string, stability: boolean, dbPath: string, root: string | undefined, env: CliEnv,
  ): Promise<number> {
    await HotspotsCommand.ingest(dbPath, root ?? env.eventsRoot, env)
    const source = new SqliteHotspotSource(dbPath)
    try {
      const now = env.now()
      const report = HotspotRanker.rank(source, name, window, now, limit)
      if (stability) {
        const result = HotspotStability.check(source, name, now, { window })
        if (format === 'json') env.out(JSON.stringify(result, null, 2))
        else if (report.totalFiles === 0) env.out(`No hotspots yet for ${name}: nothing recorded.`)
        else env.out(`Stability: mean top-5 overlap ${Math.round(result.meanOverlap * 100)}% over ${result.resamples} resamples (${result.passed ? 'passed' : 'below 80%'})${result.reason === null ? '' : ` - ${result.reason}`}`)
        return result.passed ? 0 : 1
      }
      if (format === 'json') env.out(HotspotFormatter.json(report))
      else if (report.totalFiles === 0) env.out(`No hotspots yet for ${name}: nothing recorded.`)
      else for (const line of HotspotFormatter.text(report, limit)) env.out(line)
      return 0
    } finally {
      source.close()
    }
  }

  /** brings the database up to date with the event logs; progress is shown only on the first build */
  private static async ingest(dbPath: string, root: string, env: CliEnv): Promise<void> {
    const fresh = !existsSync(dbPath)
    const store = new SqliteTrajectoryStore()
    store.open(dbPath)
    try {
      await new JsonlIngestor(env.files, store, root).ingestAll(fresh ? (done, total) => env.err(`building the trajectory database: ${done}/${total} files`) : undefined)
    } finally {
      store.close()
    }
  }

  private static bad(env: CliEnv, message: string): number {
    env.err(message)
    return 2
  }
}
