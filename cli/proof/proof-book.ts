import { createHash } from 'node:crypto'

import type { FileStore } from '../../hooks/process/file-store'
import type { LiveGuard } from '../../hooks/process/guard/guard-file'
import { GuardFile } from '../../hooks/process/guard/guard-file'
import type { GuardRule } from '../../hooks/process/guard/guard-rule'
import { FixLedger } from '../harness/fix-ledger'
import type { FixTransition } from '../harness/fix-record'
import type { FixStatus } from '../harness/harness-data'
import { ReuseGate, type GateState } from '../harness/reuse-gate'

/** runs the work while nobody else changes the file at this path */
export type Lock = <T>(path: string, work: () => Promise<T>) => Promise<T>

/** held while a command changes which guards are on, or takes a change back */
export const changeLock = (pipelineDir: string): string => `${pipelineDir}/installs.lock`

export interface ProofVerdict { accepted: boolean; p: number; threshold: number }

/** one rule is tested at a time, fixed for good: the gate's budget counts with it */
const PER_ROUND = 1

/** which guards of a project passed a test, in ~/.claude/pipeline/proofs/<case>.jsonl; every test spends from one error budget for the project */
export class ProofBook {
  private readonly path: string
  private readonly ledger: FixLedger
  private readonly gate = new ReuseGate(PER_ROUND)

  constructor(files: FileStore, pipelineDir: string, caseName: string, private readonly now: () => number, private readonly lock: Lock = (_, work) => work()) {
    this.path = GuardFile.path(pipelineDir, caseName).replace(/\/guards\/([^/]+)\.json$/, '/proofs/$1.jsonl')
    this.ledger = new FixLedger(files, this.path)
  }

  /** a proof is for what the rule does: another match, condition, action or message is another rule */
  static fixId(r: GuardRule): string {
    return `${r.id}@${createHash('sha256').update(JSON.stringify([r.on, r.condition, r.action, r.message])).digest('hex').slice(0, 12)}`
  }

  static proven(s: FixStatus | null): boolean {
    return s === 'proven' || s === 'enforced'
  }

  async status(rule: GuardRule): Promise<FixStatus | null> {
    return this.ledger.status(ProofBook.fixId(rule))
  }

  /** the verdict a rule already has; null when it was not tested */
  async verdict(rule: GuardRule): Promise<ProofVerdict | null> {
    const g = (await this.ledger.history(ProofBook.fixId(rule))).find((t) => t.gate !== undefined)?.gate
    return g ?? null
  }

  /** true when a line of the record cannot be read: a failed test may be in it */
  async damaged(): Promise<boolean> {
    return (await this.ledger.read()).damaged
  }

  /** the verdict the rule has, or a new one; asked twice at once, one test is spent and both get its verdict */
  async settle(rule: GuardRule, wins: number, losses: number): Promise<ProofVerdict> {
    return this.lock(`${this.path}.lock`, async () => (await this.verdict(rule)) ?? this.decide(rule, wins, losses))
  }

  /** the fewest tasks the next rule must win, with none lost */
  async winsNeeded(): Promise<number> {
    return this.gate.winsNeeded(await this.state())
  }

  async decide(rule: GuardRule, wins: number, losses: number): Promise<ProofVerdict> {
    const fixId = ProofBook.fixId(rule)
    const state = await this.state()
    const round = state.round + 1
    const from = await this.ledger.status(fixId)
    const step = (to: FixStatus, note: string, gate?: FixTransition['gate']): Promise<FixTransition> =>
      this.ledger.move({ fixId, at: this.now(), to, round, note, ...(gate === undefined ? {} : { gate }) })
    // a test cut off half way goes on from where it was
    if (from === null) await step('proposed', 'found in the logs')
    if (from === null || from === 'proposed') await step('trial', 'tested in the lab')
    const d = this.gate.decide(state, [{ fixId, wins, losses }])
    const gate = { accepted: d.accepted === fixId, p: d.p[fixId]!, threshold: d.threshold }
    await step(gate.accepted ? 'proven' : 'rejected', `${wins} won, ${losses} lost`, gate)
    return gate
  }

  /** a proven rule that acts is enforced, and one that does not is proven again; an untested rule stays without a status */
  async sync(live: LiveGuard[]): Promise<void> {
    if ((await this.transitions()).length === 0) return
    await this.lock(`${this.path}.lock`, () => this.follow(live))
  }

  private async follow(live: LiveGuard[]): Promise<void> {
    const acting = new Set(live.filter((g) => g.mode === 'on').map((g) => ProofBook.fixId(g.rule)))
    const { round } = ProofBook.stateOf(await this.transitions())
    const last = new Map((await this.transitions()).map((t) => [t.fixId, t.to]))
    for (const [fixId, status] of last) {
      if (status === 'proven' && acting.has(fixId)) await this.ledger.move({ fixId, at: this.now(), to: 'enforced', round, note: 'switched on' })
      if (status === 'enforced' && !acting.has(fixId)) await this.ledger.move({ fixId, at: this.now(), to: 'proven', round, note: 'switched off' })
    }
  }

  private async state(): Promise<GateState> {
    const { all, damaged } = await this.ledger.read()
    if (damaged) {
      throw new Error(`${this.path} is damaged, so it is not known how many tests were done before. Put it back from a copy`)
    }
    return ProofBook.stateOf(all)
  }

  private transitions(): Promise<FixTransition[]> {
    return this.ledger.all()
  }

  /** every verdict used a round; every accepted one is a promotion */
  private static stateOf(all: FixTransition[]): GateState {
    const verdicts = all.filter((t) => t.from === 'trial' && t.gate !== undefined)
    return { round: verdicts.length, promotions: verdicts.filter((t) => t.gate!.accepted).length }
  }
}
