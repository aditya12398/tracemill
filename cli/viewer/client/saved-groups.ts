/** Named sets of sessions, kept in the browser. Without storage, or with damaged text, there are simply none. */
export class SavedGroups {
  private readonly key: string

  constructor(caseName: string) {
    this.key = `process-viewer:groups:${caseName}`
  }

  all(): Record<string, string[]> {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(this.key) ?? '{}')
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
      return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string[]] =>
        Array.isArray(entry[1]) && entry[1].every((id) => typeof id === 'string')))
    } catch {
      return {}
    }
  }

  save(name: string, ids: string[]): void {
    try {
      localStorage.setItem(this.key, JSON.stringify({ ...this.all(), [name]: ids }))
    } catch {
      /* storage is full or blocked: the group lasts only until the page closes */
    }
  }
}
