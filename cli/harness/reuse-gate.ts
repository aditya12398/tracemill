import { SignTest } from './sign-test'

export interface GateState { round: number; promotions: number }        // rounds already used, promotions so far
export interface GateCandidate { fixId: string; wins: number; losses: number }  // discordant held-out tasks against the current harness
export interface GateDecision { accepted: string | null; threshold: number; p: Record<string, number>; next: GateState }

/** acceptance rule of Sun et al., REUSE (arXiv 2609.33180), Algorithm 1 with gamma = 0: a candidate passes when its sign-test p is within a budget that spends alpha over rounds and promotions */
export class ReuseGate {
  /** `perRound`: the most candidates any round of this run may test. Fixed before round 1: the theorem counts possible histories with it */
  constructor(private readonly perRound: number, private readonly alpha = 0.05, private readonly rho = 0.5) {
    if (!Number.isInteger(perRound) || perRound < 1) throw new Error('perRound must be a whole number, 1 or more')
    if (!(alpha > 0 && alpha < 1) || !(rho > 0 && rho < 1)) throw new Error('alpha and rho must be in (0, 1)')
  }

  /** alpha * w_t * v_p / (C(t-1, p) * K^(p+1)), w_t = 1/(t(t+1)), v_p = 1/((p+1)(p+2)), K = perRound */
  budget(round: number, promotions: number): number {
    // an impossible history has no budget; without this check its budget would be infinite and accept anything
    const whole = [round, promotions].every(Number.isInteger)
    if (!whole || round < 1 || promotions < 0 || promotions > round - 1) {
      throw new Error(`no such gate state: round ${round}, ${promotions} promotions`)
    }
    const w = 1 / (round * (round + 1))
    const v = 1 / ((promotions + 1) * (promotions + 2))
    return (this.alpha * w * v) / (ReuseGate.choose(round - 1, promotions) * this.perRound ** (promotions + 1))
  }

  decide(state: GateState, candidates: GateCandidate[]): GateDecision {
    if (candidates.length === 0) throw new Error('no candidates to decide on')
    if (candidates.length > this.perRound) throw new Error(`${candidates.length} candidates, but this run allows ${this.perRound} a round`)
    if (new Set(candidates.map((c) => c.fixId)).size !== candidates.length) throw new Error('two candidates have the same id')
    const t = state.round + 1
    const threshold = this.rho * this.budget(t, state.promotions)
    const p: Record<string, number> = {}
    for (const c of candidates) p[c.fixId] = SignTest.p(c.wins, c.losses)
    const passing = candidates.filter((c) => p[c.fixId] <= threshold)
    passing.sort((a, b) => {
      const byGain = (b.wins - b.losses) - (a.wins - a.losses)
      if (byGain !== 0) return byGain
      if (p[a.fixId] !== p[b.fixId]) return p[a.fixId] - p[b.fixId]
      return a.fixId < b.fixId ? -1 : a.fixId > b.fixId ? 1 : 0
    })
    const accepted = passing.length > 0 ? passing[0].fixId : null
    return {
      accepted,
      threshold,
      p,
      next: { round: t, promotions: state.promotions + (accepted === null ? 0 : 1) },
    }
  }

  /** fewest wins with no loss that would pass now */
  winsNeeded(state: GateState): number {
    const threshold = this.rho * this.budget(state.round + 1, state.promotions)
    // with no losses the sign test p is 2^-wins, so the smallest passing win count is the ceiling of -log2
    return Math.max(0, Math.ceil(-Math.log2(threshold)))
  }

  private static choose(n: number, k: number): number {
    if (k < 0 || k > n) return 0
    let c = 1
    for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i
    return c
  }
}
