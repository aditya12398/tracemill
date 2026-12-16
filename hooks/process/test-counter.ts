type Counts = { passed: number; failed: number }

const VITEST = /Tests\s+(?:(\d+) failed \| )?(\d+) passed/
const JEST = /Tests:\s+(?:(\d+) failed, )?(?:\d+ \w+, )?(\d+) passed/
const PASSED = /(\d+) passed/
const FAILED = /(\d+) failed/

export class TestCounter {
  static count(output: string): Counts | null {
    const lines = output.split('\n')
    for (let i = lines.length - 1; i >= 0; i--) {
      const counts = TestCounter.line(lines[i])
      if (counts) return counts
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
