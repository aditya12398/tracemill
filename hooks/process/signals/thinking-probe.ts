/** Counts the thinking blocks a transcript holds, to learn whether their text can be captured. */
export class ThinkingProbe {
  private met = 0
  private empty = 0
  private available = 0
  private captured = 0

  seen(): void {
    this.met += 1
  }

  text(hasText: boolean, stored: boolean): void {
    if (hasText) this.available += 1
    else this.empty += 1
    if (hasText && stored) this.captured += 1
  }

  count(): number {
    return this.met
  }

  outcome(): 'works' | 'empty' | 'none' {
    return this.available > 0 ? 'works' : this.met > 0 ? 'empty' : 'none'
  }

  json(ts: number): string {
    return JSON.stringify({ thinking: { seen: this.met, empty: this.empty, available: this.available, captured: this.captured, outcome: this.outcome(), updated: ts } })
  }
}
