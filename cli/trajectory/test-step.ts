const RUNNERS = new Set(['pytest', 'vitest', 'jest'])
const PACKAGE_MANAGERS = new Set(['bun', 'npm', 'pnpm', 'yarn'])
const PYTHONS = new Set(['python', 'python3'])

/** says whether a command is a test run; SQL is the same rule over the columns cmd_head and cmd_sub */
export class TestStep {
  static isTest(head: string, sub: string): boolean {
    if (RUNNERS.has(head)) return true
    if (PACKAGE_MANAGERS.has(head)) return sub === 'test'
    if (head === 'npx') return sub === 'vitest'
    if (PYTHONS.has(head)) return sub === 'pytest'
    return false
  }

  static readonly SQL: string =
    "(cmd_head IN ('pytest', 'vitest', 'jest')" +
    " OR (cmd_head IN ('bun', 'npm', 'pnpm', 'yarn') AND cmd_sub = 'test')" +
    " OR (cmd_head = 'npx' AND cmd_sub = 'vitest')" +
    " OR (cmd_head IN ('python', 'python3') AND cmd_sub = 'pytest'))"
}
