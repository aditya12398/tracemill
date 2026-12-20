export class TokenBudget {
  private spent = 0
  private readonly cap: number

  constructor(limit: number) {
    if (typeof limit !== 'number' || Number.isNaN(limit) || limit < 0) throw new Error('budget must be a non-negative number')
    this.cap = limit
  }

  limit(): number { return this.cap }
  used(): number { return this.spent }
  remaining(): number { return Math.max(0, this.cap - this.spent) }
  canSpend(n: number): boolean { return n <= this.remaining() }
  spend(n: number): void { this.spent += Math.max(0, n) }
}
