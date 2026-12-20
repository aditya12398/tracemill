import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'
import { MemoryFileStore } from '../../../hooks/process/fixtures/memory-file-store'
import { JsonlIngestor } from '../jsonl-ingestor'
import { SessionTaskIndexer } from '../session-task-indexer'
import { SqliteTrajectoryStore } from '../sqlite-trajectory-store'
import { CASE, ROOT, ev, folderPath, logOf, task } from '../task-fixture'
import { BaselineRecorder } from './baseline-recorder'
import type { DetectorChecks } from './detector-checks'

/** test helper: a temp database, an in-memory event log, and the ingest and index steps */
export class BaselineFixture {
  readonly files = new MemoryFileStore()
  readonly store = new SqliteTrajectoryStore()

  private constructor(readonly dir: string) {}

  static async create(): Promise<BaselineFixture> {
    const fx = new BaselineFixture(await mkdtemp(join(tmpdir(), 'tm-base-')))
    fx.store.open(join(fx.dir, 't.db'))
    return fx
  }

  async close(): Promise<void> {
    this.store.close()
    await rm(this.dir, { recursive: true, force: true })
  }

  /** writes the log of a session (replacing it) and indexes steps and tasks */
  async put(events: ProcessEvent[], session = 's1', caseName = CASE): Promise<void> {
    await this.files.write(folderPath(session).replace(`/${CASE}/`, `/${caseName}/`), logOf(events))
    await new JsonlIngestor(this.files, this.store, ROOT, new SessionTaskIndexer(this.files, this.store, ROOT, DEFAULT_CONFIG)).ingestAll()
  }

  recorder(checks?: DetectorChecks, now: () => number = () => 1234): BaselineRecorder {
    return new BaselineRecorder(this.files, this.store, ROOT, checks, DEFAULT_CONFIG, now)
  }

  /** the line of the log that starts at a byte offset */
  async lineAt(file: string, offset: number): Promise<string> {
    const text = (await this.files.read(file))!
    const bytes = new TextEncoder().encode(text).slice(offset)
    return new TextDecoder().decode(bytes).split('\n')[0]!
  }

  /** 3 tasks: T-1 clean, T-2 with 2 corrections (and an agent one), T-3 a 3-run failing test loop and a stage return */
  static threeTasks(session = 's1'): ProcessEvent[] {
    const base = { session_id: session }
    const t1 = task({ session, task: 'T-1', prompt: 'add a thing', edits: 2, t0: 1000 })
    const t2 = [
      ...task({ session, task: 'T-2', prompt: 'add another thing', edits: 6, t0: 100_000 }),
      ev({ ...base, task_id: 'T-2', id: `${session}:c1`, ts: 120_000, event_type: 'user_prompt', raw_tool: '', prompt_tag: 'correction', intent: 'no' }),
      ev({ ...base, task_id: 'T-2', id: `${session}:c2`, ts: 121_000, event_type: 'user_prompt', raw_tool: '', prompt_tag: 'correction', intent: 'no again' }),
      ev({ ...base, task_id: 'T-2', id: `${session}:c3`, ts: 122_000, event_type: 'user_prompt', raw_tool: '', prompt_tag: 'correction', intent: 'agent says', actor: { kind: 'agent' } }),
    ]
    const test = (i: number): ProcessEvent => ev({
      ...base, task_id: 'T-3', id: `${session}:t${i}`, ts: 201_000 + i * 1000, raw_tool: 'Bash', command_head: 'bun', command_sub: 'test',
      outcome: { status: 'fail' }, duration_ms: 40, tokens: { input: 3, output: 4, cache_read: 1, cache_write: 2 },
    })
    const move = (id: string, ts: number, stage: string): ProcessEvent =>
      ev({ ...base, task_id: 'T-3', id: `${session}:${id}`, ts, event_type: 'stage_move', raw_tool: '', stage })
    const t3 = [
      ...task({ session, task: 'T-3', prompt: 'fix the failing test', t0: 200_000 }),
      move('mA', 200_500, 'Plan'), move('mB', 200_600, 'Build'), test(1), test(2), test(3), move('mA2', 210_000, 'Plan'),
    ]
    return [...t1, ...t2, ...t3]
  }
}
