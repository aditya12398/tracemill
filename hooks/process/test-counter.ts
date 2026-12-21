type Counts = { passed: number; failed: number }

const VITEST = /Tests\s+(?:(\d+) failed \| )?(\d+) passed/
const JEST = /Tests:\s+(?:(\d+) failed, )?(?:\d+ \w+, )?(\d+) passed/
const BUN_SUMMARY = /Ran \d+ tests? across \d+ files?/
const BUN_PASS = /^\s*(\d+) pass\s*$/
const BUN_FAIL = /^\s*(\d+) fail\s*$/
const PASSED = /(\d+) passed/
const FAILED = /(\d+) failed/

export class TestCounter {
  static count(output: string): Counts | null {
    const lines = output.split('\n')
    const bun = TestCounter.bunSummary(lines)
    if (bun) return bun
    for (let i = lines.length - 1; i >= 0; i--) {
      const counts = TestCounter.line(lines[i])
      if (counts) return counts
    }
    return null
  }

  private static bunSummary(lines: string[]): Counts | null {
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!BUN_SUMMARY.test(lines[i])) continue
      let passed = 0
      let failed = 0
      let seen = false
      for (let j = i - 1; j >= Math.max(0, i - 6); j--) {
        const p = BUN_PASS.exec(lines[j])
        const f = BUN_FAIL.exec(lines[j])
        if (p) { passed = Number(p[1]); seen = true }
        if (f) { failed = Number(f[1]); seen = true }
      }
      if (seen) return { passed, failed }
    }
    return null
  }

  private static line(line: string): Counts | null {
    const framework = VITEST.exec(line) ?? JEST.exec(line)
    if (framework) return { passed: Number(framework[2]), failed: Number(framework[1] ?? 0) }
    const passed = PASSED.exec(line)
    const failed = FAILED.exec(line)
    if (!passed && !failed) return null
    return { passed: Number(passed?.[1] ?? 0), failed: Number(failed?.[1] ?? 0) }
  }
}
