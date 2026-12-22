/** Two-sided exact test for a 2x2 table, on log factorials. */
export class FisherExact {
  private static readonly logFacts: number[] = [0]

  /** two-sided exact p for the table [[a, b], [c, d]] */
  static p(a: number, b: number, c: number, d: number): number {
    const r1 = a + b
    const r2 = c + d
    const col = a + c
    const n = r1 + r2
    const logP = (x: number): number => FisherExact.logChoose(r1, x) + FisherExact.logChoose(r2, col - x) - FisherExact.logChoose(n, col)
    const observed = logP(a)
    let total = 0
    for (let x = Math.max(0, col - r2); x <= Math.min(r1, col); x++) {
      const lp = logP(x)
      // a table no less likely than the observed one counts, with a little room for rounding
      if (lp <= observed + 1e-7) total += Math.exp(lp)
    }
    return Math.min(1, total)
  }

  private static logChoose(n: number, k: number): number {
    return FisherExact.logFactorial(n) - FisherExact.logFactorial(k) - FisherExact.logFactorial(n - k)
  }

  private static logFactorial(n: number): number {
    const table = FisherExact.logFacts
    while (table.length <= n) table.push(table[table.length - 1] + Math.log(table.length))
    return table[n]
  }
}
