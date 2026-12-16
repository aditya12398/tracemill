const COMMIT = /\[[^\]\s]+ ([0-9a-f]{7,40})\]/

export class CommitExtractor {
  static sha(output: string): string {
    return COMMIT.exec(output)?.[1] ?? ''
  }
}
