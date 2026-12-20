import type { TestReport } from '../event'

const LIMIT = 200000
const TAIL = 20000
const BUN_PASS = /^\s*(\d+) pass$/
const BUN_FAIL = /^\s*(\d+) fail$/
const BUN_SKIP = /^\s*(\d+) skip$/
const VITEST = /Tests\s+.*?(\d+) passed/
const JEST = /^\s*Tests:\s/
const PYTEST = /^\W*((?:\d+ \w+(?:, )?)+) in \d+(?:\.\d+)?s\b/

/** Reads the counts of a test summary in a command's output. Never records the output itself. */
export class TestReportReader {
  static parse(output: string): TestReport | null {
    try {
      if (typeof output !== 'string' || output === '') return null
      const text = output.length > LIMIT ? output.slice(-TAIL) : output
      const lines = text.split('\n').map((l) => l.replace(/\r$/, ''))
      return TestReportReader.bun(lines) ?? TestReportReader.vitest(lines) ?? TestReportReader.jest(lines) ?? TestReportReader.pytest(lines)
    } catch {
      return null
    }
  }

  private static last(lines: string[], re: RegExp): RegExpExecArray | null {
    for (let i = lines.length - 1; i >= 0; i--) {
      const m = re.exec(lines[i]!)
      if (m) return m
    }
    return null
  }

  private static count(m: RegExpExecArray | null): number {
    return m ? Number(m[1]) : 0
  }

  private static bun(lines: string[]): TestReport | null {
    const pass = TestReportReader.last(lines, BUN_PASS)
    const fail = TestReportReader.last(lines, BUN_FAIL)
    if (!pass || !fail) return null
    return { framework: 'bun', passed: TestReportReader.count(pass), failed: TestReportReader.count(fail), skipped: TestReportReader.count(TestReportReader.last(lines, BUN_SKIP)) }
  }

  private static vitest(lines: string[]): TestReport | null {
    if (!lines.some((l) => /Test Files/.test(l))) return null
    const line = lines.findLast((l) => VITEST.test(l))
    if (!line) return null
    return TestReportReader.words(line, 'vitest')
  }

  private static jest(lines: string[]): TestReport | null {
    if (!lines.some((l) => /Test Suites:/.test(l))) return null
    const line = lines.findLast((l) => JEST.test(l))
    return line ? TestReportReader.words(line, 'jest') : null
  }

  private static pytest(lines: string[]): TestReport | null {
    const m = TestReportReader.last(lines, PYTEST)
    if (!m) return null
    const report = TestReportReader.words(m[1]!, 'pytest')
    return report.passed + report.failed + report.skipped > 0 ? report : null
  }

  private static words(text: string, framework: string): TestReport {
    const n = (word: string): number => Number(new RegExp(`(\\d+) ${word}`).exec(text)?.[1] ?? 0)
    return { framework, passed: n('passed'), failed: n('failed'), skipped: n('skipped') }
  }
}
