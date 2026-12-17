/** Which tool a session ran in. Claude Code events carry no name, so old logs stay as they are. */
export class Harness {
  static readonly DEFAULT = 'claude-code'
  private static readonly NAME = /^[a-z0-9][a-z0-9._-]{0,39}$/

  static of(e: { harness?: string }): string {
    return e.harness ?? Harness.DEFAULT
  }

  static valid(name: unknown): name is string {
    return typeof name === 'string' && Harness.NAME.test(name)
  }
}
