import type { Database } from 'bun:sqlite'

import { SignalColumns } from './signal-columns'
import type { StepRow } from './step-row'

/** turns raw rows of the step table into StepRows: files attached, signal columns folded into `signals` */
export class StepReader {
  private readonly files

  constructor(db: Database) {
    this.files = db.query('SELECT path FROM step_file WHERE step_id = ? ORDER BY rowid')
  }

  rows(raw: Record<string, unknown>[]): StepRow[] {
    return raw.map((r) => ({
      ...(SignalColumns.attach(r) as unknown as StepRow),
      files: (this.files.all(r.id as string) as { path: string }[]).map((f) => f.path),
    }))
  }
}
