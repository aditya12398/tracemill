export interface GuardCall { tool: string; head: string; sub: string; files: string[]; ok: boolean | null }

const MAX_CALLS = 500

/** the calls one agent made in a session, oldest first, at most 500 */
export class GuardHistory {
  private readonly items: GuardCall[] = []

  add(c: GuardCall): void {
    this.items.push({ ...c, files: [...c.files] })
    if (this.items.length > MAX_CALLS) this.items.shift()
  }

  calls(): readonly GuardCall[] {
    return this.items
  }
}
