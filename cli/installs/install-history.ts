import type { Install, InstallRecord, Standing } from './install-record'

/** what installs.jsonl says, read in order */
export class InstallHistory {
  /** `damaged`: why it cannot be trusted whole, or null */
  constructor(private readonly records: InstallRecord[], readonly damaged: string | null) {}

  /** what is installed now, oldest first */
  standing(): Standing[] {
    return InstallHistory.after(this.records)
  }

  /** the text installs since this file last had none, undone ones included */
  run(path: string): Extract<Install, { kind: 'text' }>[] {
    const open = new Set<string>()
    let run: Extract<Install, { kind: 'text' }>[] = []
    for (const r of this.records) {
      if (r.op === 'install' && r.kind === 'text' && r.path === path) {
        if (open.size === 0) run = []
        open.add(r.key)
        run.push(r)
      } else if (r.op === 'undo') open.delete(r.key)
    }
    return run
  }

  private static after(records: InstallRecord[]): Standing[] {
    const now = new Map<string, Standing>()
    for (const r of records) {
      if (r.op === 'install') now.set(r.key, { install: r, cut: 'install' })
      else if (r.op === 'undo') now.delete(r.key)
      else if (now.has(r.key)) now.set(r.key, { install: now.get(r.key)!.install, cut: r.op === 'undoing' ? 'undo' : null, to: r.to })
    }
    return [...now.values()]
  }
}
