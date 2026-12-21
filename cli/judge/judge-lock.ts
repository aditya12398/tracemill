import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const STALE_MS = 2 * 60 * 60 * 1000

/** one background judge per project: a lock file with the process id; a dead or very old holder is taken over */
export class JudgeLock {
  constructor(private readonly path: string, private readonly now: () => number = Date.now, private readonly alive: (pid: number) => boolean = JudgeLock.isAlive) {}

  static pathFor(pipelineDir: string, caseName: string): string {
    return `${pipelineDir}/judge-${caseName.replace(/[^A-Za-z0-9._-]/g, '_')}.lock`
  }

  held(): boolean {
    if (!existsSync(this.path)) return false
    try {
      const { pid, at } = JSON.parse(readFileSync(this.path, 'utf8')) as { pid: number; at: number }
      return this.alive(pid) && this.now() - at < STALE_MS
    } catch {
      return false
    }
  }

  /** false when someone else holds it */
  acquire(pid: number = process.pid): boolean {
    if (this.held()) return false
    writeFileSync(this.path, JSON.stringify({ pid, at: this.now() }), { mode: 0o600 })
    return true
  }

  release(): void {
    try { rmSync(this.path, { force: true }) } catch { /* nothing to release */ }
  }

  private static isAlive(pid: number): boolean {
    try { process.kill(pid, 0); return true } catch { return false }
  }
}
