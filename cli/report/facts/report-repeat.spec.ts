import { describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { DemoData } from '../../demo/demo-data'
import { ReportBuilder } from '../report-builder'
import type { ReportBuildInput } from '../report-data'
import { FactsFile } from './facts-file'
import { ReportDate } from './report-date'
import { SchemaValidator } from './schema-validator'
import schema from './facts.schema.json'

function input(dir: string): ReportBuildInput {
  const demo = DemoData.build()
  return {
    caseName: 'demo', periodLabel: 'last 30 days', dbPath: join(dir, 'missing.db'), events: demo.events, config: demo.config, dismissed: [],
    sessionNames: demo.sessionNames, sessionBranches: demo.sessionBranches, generatedAt: ReportDate.of(demo.events, () => 1),
    maxEvents: demo.config.scale.maxEvents, cliPath: '/tmp/cli/main.ts', eventsRoot: dir, pipelineDir: dir, demo: true,
  }
}

describe('repeatable output', () => {
  test('the same inputs build byte-identical HTML and facts.json', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tm-repeat-'))
    try {
      const a = await new ReportBuilder().render(input(dir))
      const b = await new ReportBuilder().render(input(dir))
      expect(a.html === b.html).toBe(true)
      expect(FactsFile.text(a.facts)).toBe(FactsFile.text(b.facts))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('facts.json is valid against the schema and carries its input stamp', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tm-repeat-'))
    try {
      const { facts } = await new ReportBuilder().render(input(dir))
      const parsed = JSON.parse(FactsFile.text(facts))
      expect(SchemaValidator.errors(parsed, schema)).toEqual([])
      expect(parsed.stamp.eventsHash).toMatch(/^[0-9a-f]{64}$/)
      expect(parsed.stamp.reportDate).toBe(Math.max(...DemoData.build().events.map((e) => e.ts)))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('the report date comes from the input: the last event, and the clock only when nothing was recorded', () => {
    const events = DemoData.build().events
    expect(ReportDate.of(events, () => 7)).toBe(Math.max(...events.map((e) => e.ts)))
    expect(ReportDate.of([], () => 7)).toBe(7)
  })

  test('facts.json sits beside the page', () => {
    expect(FactsFile.path('/out/demo-report.html')).toBe('/out/demo-report.facts.json')
    expect(FactsFile.path('/out/demo')).toBe('/out/demo.facts.json')
  })
})
