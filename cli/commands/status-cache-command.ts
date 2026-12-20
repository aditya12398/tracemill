import { HotspotRankCacheFile } from '../hotspots/hotspot-rank-cache-file'
import { HotspotRanker } from '../hotspots/hotspot-ranker'
import { SqliteHotspotSource } from '../hotspots/sqlite-hotspot-source'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'
import { HotspotsCommand } from './hotspots-command'

const USAGE = 'usage: statuscache <case> [--root <eventsRoot>] [--db <path>]'

/** writes the file ranks the status line shows */
export class StatusCacheCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const a = new CliArgs(args)
    const [name] = a.positional
    if (name === undefined || a.positional.length !== 1) {
      env.err(USAGE)
      return 2
    }
    try {
      const db = a.flag('--db') ?? `${env.pipelineDir}/trajectories.db`
      await HotspotsCommand.ingest(db, a.flag('--root') ?? env.eventsRoot, env)
      const source = new SqliteHotspotSource(db)
      let cache
      try {
        cache = HotspotRankCacheFile.build(HotspotRanker.rank(source, name, 'all', env.now()))
      } finally {
        source.close()
      }
      const path = HotspotRankCacheFile.path(env.pipelineDir, name)
      await env.files.write(path, JSON.stringify(cache))
      env.out(`wrote ${path} (${Object.keys(cache.files).length} files)`)
      return 0
    } catch (e) {
      env.err(`statuscache failed: ${e instanceof Error ? e.message : String(e)}`)
      return 1
    }
  }
}
