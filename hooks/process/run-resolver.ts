export class RunResolver {
  static resolve(caseName: string, manifest: string | null, ts: number): string {
    if (manifest === null) return `${caseName}:${new Date(ts).toISOString().slice(0, 10)}`
    const word = /^Run:[ \t]*(\S+)[ \t]*$/m.exec(manifest)?.[1]
    return `${caseName}:${word ?? 'run-1'}`
  }
}
