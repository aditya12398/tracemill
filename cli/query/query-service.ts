import type { QueryAnswer, QueryOptions } from './query-types'

/** the whole read-only surface; the wave 2 MCP server wraps exactly this: no write, config, ingest or setting method */
export interface QueryService {
  score(options: QueryOptions): QueryAnswer
  failures(options: QueryOptions): QueryAnswer
  hotspots(options: QueryOptions): QueryAnswer
  steps(options: QueryOptions): QueryAnswer
  close(): void
}
