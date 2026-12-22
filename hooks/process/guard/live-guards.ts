import type { GuardRule } from './guard-rule'
import { GuardEngine } from './guard-engine'
import type { GuardMode, LiveGuard } from './guard-file'
import { GuardHistory } from './guard-history'
import { GuardSteps, type GuardStep } from './guard-steps'

/** one line of a session's record: a rule fired on a call; ok says how the call then went, null when it did not run or nobody knows */
export interface GuardFire { v: 1; ts: number; rule: string; mode: GuardMode; action: GuardRule['action']; tool: string; ok: boolean | null }

export interface LiveDecision { deny: string | null; ask: string | null; hints: string[]; fired: LiveGuard[] }

const MAX_ASKS = 100

/** runs the user's rules on live calls: a rule that is only watched never changes a call */
export class LiveGuards {
  private readonly engines: { guard: LiveGuard; engine: GuardEngine }[]
  private readonly histories = new Map<string, GuardHistory>()
  private readonly asks = new Map<string, string>()

  constructor(guards: LiveGuard[]) {
    this.engines = guards.map((guard) => ({ guard, engine: new GuardEngine([guard.rule]) }))
  }

  get active(): boolean {
    return this.engines.length > 0
  }

  /** what the rules say about a call that is about to run */
  before(tool: string, input: unknown, agent: string, toolUseId?: string): LiveDecision {
    const steps = GuardSteps.of(tool, input)
    const fired = this.engines.filter(({ engine }) => steps.some((s, i) => engine.decide(s.step, this.upTo(agent, steps, i)) !== null)).map((x) => x.guard)
    const text = (action: GuardRule['action']): string[] => fired.filter((g) => g.mode === 'on' && g.rule.action === action).map((g) => g.rule.message)
    const ask = text('ask')[0] ?? null
    if (ask !== null && toolUseId !== undefined) {
      if (this.asks.size >= MAX_ASKS) this.asks.delete(this.asks.keys().next().value!)
      this.asks.set(toolUseId, ask)
    }
    return { deny: text('deny')[0] ?? null, ask, hints: text('hint'), fired }
  }

  /** the reason a person should be asked about this call, once; null when no rule wants it */
  takeAsk(toolUseId: string | undefined): string | null {
    if (toolUseId === undefined) return null
    const reason = this.asks.get(toolUseId) ?? null
    this.asks.delete(toolUseId)
    return reason
  }

  /** remembers a call that ran. When a chain fails, which part failed is not known */
  after(tool: string, input: unknown, agent: string, ok: boolean): void {
    const steps = GuardSteps.of(tool, input)
    const history = this.histories.get(agent) ?? new GuardHistory()
    this.histories.set(agent, history)
    steps.forEach((s, i) => history.add({ ...s.step, ok: ok ? LiveGuards.certain(steps, i, steps.length - 1) : steps.length === 1 ? false : null }))
  }

  /** the history as step `i` of a chain meets it: the steps before it worked for certain only when `&&` joins them */
  private upTo(agent: string, steps: GuardStep[], i: number): GuardHistory {
    const past = this.histories.get(agent) ?? new GuardHistory()
    if (i === 0) return past
    const history = new GuardHistory()
    for (const c of past.calls()) history.add(c)
    for (let k = 0; k < i; k++) history.add({ ...steps[k]!.step, ok: LiveGuards.certain(steps, k, i) })
    return history
  }

  /** true when step `to` can only succeed after step `k` did; else null, not known */
  private static certain(steps: GuardStep[], k: number, to: number): true | null {
    return steps.slice(k + 1, to + 1).every((s) => s.before === '&&') ? true : null
  }
}
