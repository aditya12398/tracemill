import type { Database } from 'bun:sqlite'

import type { ContentReader } from './content-reader'
import type { FailureSource } from './failure-source'
import type { HotspotSource } from './hotspot-source'
import type { QueryService } from './query-service'
import type { QueryAnswer, QueryKind, QueryOptions, QueryRow } from './query-types'
import type { ScoreSource } from './score-source'
import type { StepSource } from './step-source'

const MAX_LIMIT = 1000
const SCORE_AXES = ['success', 'reliability', 'focus', 'efficiency', 'autonomy', 'quality']
const COLUMNS: Record<Exclude<QueryKind, 'steps'>, string[]> = {
  failures: ['mode', 'name', 'steps', 'sessions', 'last_time'],
  hotspots: ['file', 'touches', 'trouble_events', 'per_touch', 'sessions', 'confidence'],
  score: ['scope', 'scope_id', 'mode', 'composite', 'grade', 'confidence', 'label', 'judge', 'curve_version', ...SCORE_AXES],
}
const STEP_COLUMNS = ['id', 'time', 'session', 'project', 'stage', 'tool', 'command', 'outcome', 'tokens', 'failure_mode', 'files']

/** the read-only query surface: four questions, one close; it holds no other method that touches the database */
export class ReadOnlyQueryService implements QueryService {
  constructor(
    private readonly db: Database,
    private readonly sources: { steps: StepSource; failures: FailureSource; hotspots: HotspotSource; scores: ScoreSource },
    private readonly content: ContentReader,
  ) {}

  score(options: QueryOptions): QueryAnswer {
    const o = clamp(options)
    const r = this.sources.scores.scores(this.db, o.options)
    return build(this.db, this.content, 'score', COLUMNS.score, r, o)
  }

  failures(options: QueryOptions): QueryAnswer {
    const o = clamp(options)
    const r = this.sources.failures.failures(this.db, o.options)
    return build(this.db, this.content, 'failures', COLUMNS.failures, { ...r, notices: [] }, o)
  }

  hotspots(options: QueryOptions): QueryAnswer {
    const o = clamp(options)
    const r = this.sources.hotspots.hotspots(this.db, o.options)
    return build(this.db, this.content, 'hotspots', COLUMNS.hotspots, r, o)
  }

  steps(options: QueryOptions): QueryAnswer {
    const o = clamp(options)
    const r = this.sources.steps.steps(this.db, o.options, this.content)
    const columns = [...STEP_COLUMNS]
    if (this.content.enabled && this.content.promptAvailable) columns.push('prompt_head')
    if (this.content.enabled && this.content.thinkingAvailable) columns.push('thinking')
    return build(this.db, this.content, 'steps', columns, { ...r, notices: [] }, o)
  }

  close(): void {
    this.db.close()
  }
}

function clamp(options: QueryOptions): { options: QueryOptions; limited: boolean } {
  const wanted = Number.isFinite(options.limit) ? Math.floor(options.limit) : 50
  const limit = Math.min(MAX_LIMIT, Math.max(1, wanted))
  return { options: { ...options, limit }, limited: wanted > MAX_LIMIT }
}

type Clamped = { options: QueryOptions; limited: boolean }

function filterText(o: QueryOptions): string {
  const parts: string[] = []
  for (const key of ['project', 'session', 'file', 'mode'] as const) if (o[key] !== undefined) parts.push(`${key} ${o[key]}`)
  return parts.join(', ')
}

function build(
  db: Database, content: ContentReader, kind: QueryKind, columns: string[],
  r: { rows: QueryRow[]; total: number; notices: string[] }, c: Clamped,
): QueryAnswer {
  const cut = r.rows.length < r.total
  const notes: string[] = []
  if (c.limited) notes.push('limit cut to 1000')
  if (cut) notes.push(`showing ${r.rows.length} of ${r.total}; add --limit or a filter`)
  else if (db.query('SELECT 1 AS x FROM step LIMIT 1').get() === null) notes.push('no data yet')
  else if (r.total === 0 && filterText(c.options) !== '') notes.push(`nothing found for ${filterText(c.options)}`)
  return {
    kind, columns, rows: r.rows, total: r.total, cut, note: notes.length === 0 ? null : notes.join('; '),
    content: content.enabled ? 'on' : 'off', notices: r.notices,
  }
}
