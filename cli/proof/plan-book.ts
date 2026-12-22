import { createHash } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'

import type { FileStore } from '../../hooks/process/file-store'
import { GuardFile } from '../../hooks/process/guard/guard-file'
import { RunLedger } from '../harness/run-ledger'

interface PlanEntry { v: 1; at: number; fixId: string; path: string; name: string; hash: string; /** too much of it broke to give a verdict, so another plan may take its place */ void?: true }

/** the plans made to test a rule, written down before any run, in ~/.claude/pipeline/proofs/<case>.plans.jsonl: tasks chosen after a look at the results would prove nothing */
export class PlanBook {
  private readonly path: string

  constructor(private readonly files: FileStore, pipelineDir: string, caseName: string, private readonly now: () => number) {
    this.path = GuardFile.path(pipelineDir, caseName).replace(/\/guards\/([^/]+)\.json$/, '/proofs/$1.plans.jsonl')
  }

  async add(fixId: string, planPath: string, name: string, text: string): Promise<void> {
    const entry: PlanEntry = { v: 1, at: this.now(), fixId, path: resolve(planPath), name, hash: PlanBook.hash(text) }
    await this.files.append(this.path, `${JSON.stringify(entry)}\n`)
  }

  async setAside(fixId: string, planPath: string): Promise<void> {
    const e = (await this.of(fixId)).findLast((x) => x.path === resolve(planPath))
    if (e !== undefined) await this.files.append(this.path, `${JSON.stringify({ ...e, at: this.now(), void: true })}\n`)
  }

  /** true when this is, word for word, the plan written down last for the rule, in the same place */
  async holds(fixId: string, planPath: string, text: string): Promise<boolean> {
    const last = (await this.of(fixId)).at(-1)
    return last !== undefined && last.void !== true && last.path === resolve(planPath) && last.hash === PlanBook.hash(text)
  }

  /** the plan of this rule that already has results; its result is the one that counts */
  async started(fixId: string): Promise<string | null> {
    const all = await this.of(fixId)
    for (const [i, e] of all.entries()) {
      // set aside: this entry and the ones before it at the same place, not a later plan there
      if (all.slice(i).some((x) => x.void === true && x.path === e.path)) continue
      const { runs } = await new RunLedger(this.files, join(dirname(e.path), `${e.name}.runs.jsonl`)).read()
      if (runs.some((r) => r.passed !== null)) return e.path
    }
    return null
  }

  /** true when a plan of this name next to this path has runs already */
  async hasRuns(planPath: string, name: string): Promise<boolean> {
    return (await new RunLedger(this.files, join(dirname(planPath), `${name}.runs.jsonl`)).read()).runs.length > 0
  }

  private async of(fixId: string): Promise<PlanEntry[]> {
    return ((await this.files.read(this.path)) ?? '').split('\n').flatMap((line): PlanEntry[] => {
      try {
        const e = JSON.parse(line) as PlanEntry | null
        return e !== null && e.v === 1 && e.fixId === fixId && typeof e.path === 'string' && typeof e.name === 'string' ? [e] : []
      } catch {
        return []
      }
    })
  }

  /** of what the plan says, not of its spaces */
  private static hash(text: string): string {
    return createHash('sha256').update(JSON.stringify(JSON.parse(text))).digest('hex')
  }
}
