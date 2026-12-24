import { existsSync } from 'node:fs'

import { FileTaskMarkStore } from '../judge/file-task-mark-store'
import { ContentSwitch } from '../query/content-switch'
import { QueryBootstrap } from '../query/query-bootstrap'
import { QueryErrors } from '../query/query-errors'
import { QueryFormatter } from '../query/query-formatter'
import type { QueryService } from '../query/query-service'
import { QueryServiceFactory } from '../query/query-service-factory'
import type { QueryAnswer, QueryKind, QueryOptions } from '../query/query-types'
import { TaskSettlingSource } from '../report/task-settling-source'
import type { TaskSettler } from '../score/task-settler'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: query score|failures|hotspots|steps [--project P] [--session S] [--file F] [--mode M] [--scope session|project|week] [--window all|30d] [--limit N] [--json] [--refresh]'
const KINDS: QueryKind[] = ['score', 'failures', 'hotspots', 'steps']
const VALUE_FLAGS = new Set(['--project', '--session', '--file', '--mode', '--scope', '--window', '--limit', '--root'])
const DEFAULT_LIMIT = 50
const MAX_LIMIT = 1000

export interface QueryCommandDeps {
  open?: (dbPath: string, contentOn: boolean, settler?: TaskSettler) => QueryService
}

/** `query`: read-only answers from the trajectory database, as text or JSON; builds the database on first use */
export class QueryCommand {
  static async run(args: string[], env: CliEnv, deps?: QueryCommandDeps): Promise<number> {
    const json = args.includes('--json')
    const refresh = args.includes('--refresh')
    const rest = args.filter((a) => a !== '--json' && a !== '--refresh')
    const parsed = QueryCommand.parse(rest)
    if (typeof parsed === 'string') {
      env.err(USAGE)
      return 2
    }
    const dbPath = `${env.pipelineDir}/trajectories.db`
    let service: QueryService | null = null
    try {
      await new QueryBootstrap(env.files, env.eventsRoot, dbPath).ensure({ refresh }, (done, total) => env.err(`building the database: ${done} of ${total} files`))
      const contentOn = await ContentSwitch.isOn(env.files, `${env.pipelineDir}/process-config.json`)
      // the user's marks count here as they do in the report; no judge is set up for queries
      const settler = parsed.kind === 'score' && existsSync(dbPath)
        ? (await TaskSettlingSource.open(dbPath, new FileTaskMarkStore(env.files, FileTaskMarkStore.pathFor(env.pipelineDir)), null)).settler
        : undefined
      service = (deps?.open ?? QueryServiceFactory.open)(dbPath, contentOn, settler)
      const answer = QueryCommand.ask(service, parsed.kind, parsed.options)
      env.out(json ? QueryFormatter.json(answer).trimEnd() : QueryFormatter.text(answer))
      return 0
    } catch (e) {
      env.err(QueryErrors.plain(e, dbPath))
      return 1
    } finally {
      service?.close()
    }
  }

  private static ask(service: QueryService, kind: QueryKind, o: QueryOptions): QueryAnswer {
    if (kind === 'score') return service.score(o)
    if (kind === 'failures') return service.failures(o)
    if (kind === 'hotspots') return service.hotspots(o)
    return service.steps(o)
  }

  /** a string result means a usage error */
  private static parse(args: string[]): { kind: QueryKind; options: QueryOptions } | string {
    if (args.some((a) => a.startsWith('--') && !VALUE_FLAGS.has(a))) return 'unknown flag'
    const a = new CliArgs(args)
    const kind = a.positional[0] as QueryKind | undefined
    if (a.positional.length !== 1 || kind === undefined || !KINDS.includes(kind)) return 'kind'
    const limitText = a.flag('--limit') ?? String(DEFAULT_LIMIT)
    const limit = /^[0-9]{1,4}$/.test(limitText) ? Number(limitText) : 0
    if (limit < 1 || limit > MAX_LIMIT) return 'limit'
    const scope = a.flag('--scope')
    const window = a.flag('--window')
    if (scope !== undefined && scope !== 'session' && scope !== 'project' && scope !== 'week') return 'scope'
    if (window !== undefined && window !== 'all' && window !== '30d') return 'window'
    const options: QueryOptions = { limit }
    for (const key of ['project', 'session', 'file', 'mode'] as const) {
      const v = a.flag(`--${key}`)
      if (v !== undefined) options[key] = v
    }
    if (scope !== undefined) options.scope = scope
    if (window !== undefined) options.window = window
    return { kind, options }
  }
}
