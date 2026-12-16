export class RunResolver {
  /** True for the `case:YYYY-MM-DD` id given to work with no manifest. */
  static isDated(runId: string): boolean {
    return /:\d{4}-\d{2}-\d{2}$/.test(runId)
  }

  static resolve(caseName: string, manifest: string | null, ts: number): string {
    if (manifest === null) return `${caseName}:${new Date(ts).toISOString().slice(0, 10)}`
    const word = /^Run:[ \t]*(\S+)[ \t]*$/m.exec(manifest)?.[1]
    return `${caseName}:${word ?? 'run-1'}`
  }
}
