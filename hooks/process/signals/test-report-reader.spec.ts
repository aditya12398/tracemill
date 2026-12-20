import { describe, expect, test } from 'bun:test'

import { TestReportReader } from './test-report-reader'

describe('TestReportReader', () => {
  test('bun', () => {
    const out = 'bun test v1.2\n\n 621 pass\n 2 skip\n 0 fail\nRan 623 tests across 40 files. [4.00s]\n'
    expect(TestReportReader.parse(out)).toEqual({ framework: 'bun', passed: 621, failed: 0, skipped: 2 })
  })
  test('bun with failures, no skip', () => {
    expect(TestReportReader.parse(' 5 pass\n 3 fail\n')).toEqual({ framework: 'bun', passed: 5, failed: 3, skipped: 0 })
  })
  test('vitest', () => {
    const out = ' Test Files  2 passed (2)\n      Tests  1 failed | 7 passed | 1 skipped (9)\n'
    expect(TestReportReader.parse(out)).toEqual({ framework: 'vitest', passed: 7, failed: 1, skipped: 1 })
  })
  test('jest', () => {
    const out = 'Test Suites: 1 failed, 2 passed, 3 total\nTests:       2 failed, 1 skipped, 10 passed, 13 total\n'
    expect(TestReportReader.parse(out)).toEqual({ framework: 'jest', passed: 10, failed: 2, skipped: 1 })
  })
  test('pytest', () => {
    expect(TestReportReader.parse('====\n3 failed, 5 passed, 2 skipped in 0.52s\n')).toEqual({ framework: 'pytest', passed: 5, failed: 3, skipped: 2 })
    expect(TestReportReader.parse('== 5 passed in 1.20s ==')).toEqual({ framework: 'pytest', passed: 5, failed: 0, skipped: 0 })
  })
  test('a build log, empty, junk give null', () => {
    expect(TestReportReader.parse('compiling...\nbuilt 12 files in 3s')).toBeNull()
    expect(TestReportReader.parse('')).toBeNull()
  })
  test('5 MB output with the summary at the end parses fast', () => {
    const out = 'noise line\n'.repeat(500_000) + ' 12 pass\n 1 fail\n'
    const t = performance.now()
    expect(TestReportReader.parse(out)).toEqual({ framework: 'bun', passed: 12, failed: 1, skipped: 0 })
    expect(performance.now() - t).toBeLessThan(200)
  })
  test('over 200,000 chars with the summary outside the last 20,000 gives null', () => {
    expect(TestReportReader.parse(' 12 pass\n' + 'x\n'.repeat(150_000))).toBeNull()
  })
  test('never throws', () => {
    expect(TestReportReader.parse(undefined as unknown as string)).toBeNull()
  })
})
