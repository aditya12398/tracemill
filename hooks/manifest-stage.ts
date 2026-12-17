export const NAMES = [
  'Requirements', 'Visual scope', 'Specs+lookup', 'Backend', 'Proof list', 'Plan+build',
  'Test loop', 'Approvals', 'Beta', 'Release', 'Record',
]

// what a manifest's Stage line may start with, old names included
const ALIASES: [string, number][] = [
  ['look back', 0], ['requirements', 0], ['seed', 0], ['visual', 1], ['specs', 2], ['backend', 3],
  ['design', 3], ['proof', 4], ['plan', 5], ['build', 5], ['execute', 5], ['test', 6], ['approval', 7],
  ['verify', 7], ['refine', 7], ['beta', 8], ['release', 9], ['record', 10],
]

/** The stage a project's PROJECT_MANIFEST.md names, followed so recorded events can say which stage they were in. */
export class ManifestStage {
  private stage: number | null = null

  static stageOf(manifest: string): number | null {
    const line = /^Stage:\s*(.+)$/m.exec(manifest)?.[1]?.toLowerCase()
    return ALIASES.find(([name]) => line?.startsWith(name))?.[1] ?? null
  }

  /** True when the stage differs from the last one seen. The first one seen is not a move. */
  see(stage: number): boolean {
    const moved = this.stage !== null && stage !== this.stage
    this.stage = stage
    return moved
  }

  get name(): string {
    return NAMES[this.stage ?? 0]!
  }
}
