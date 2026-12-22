/** exact one-sided sign test: P(Bin(wins + losses, 1/2) >= wins), summed in log space */
export class SignTest {
  private static logFact: number[] = [0]

  static p(wins: number, losses: number): number {
    if (!Number.isInteger(wins) || !Number.isInteger(losses) || wins < 0 || losses < 0) {
      throw new Error('wins and losses must be non-negative integers')
    }
    const n = wins + losses
    SignTest.grow(n)
    const logs: number[] = []
    for (let k = wins; k <= n; k++) {
      logs.push(SignTest.logFact[n] - SignTest.logFact[k] - SignTest.logFact[n - k] - n * Math.LN2)
    }
    const top = Math.max(...logs)
    const sum = logs.reduce((acc, x) => acc + Math.exp(x - top), 0)
    return Math.min(1, Math.exp(top) * sum)
  }

  private static grow(n: number): void {
    for (let i = SignTest.logFact.length; i <= n; i++) SignTest.logFact.push(SignTest.logFact[i - 1] + Math.log(i))
  }
}
