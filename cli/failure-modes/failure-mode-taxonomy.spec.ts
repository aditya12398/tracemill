import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { FailureModeTaxonomy } from './failure-mode-taxonomy'
import { FailureModeContext } from './failure-mode-context'
import { StepFixture } from './step-fixture'

const DOC = join(import.meta.dir, '../../docs/failure-modes.md')
const IDS = ['syntax_edit', 'permission_denial', 'hook_block', 'tool_error', 'wrong_file', 'loop', 'rework']
const PLACEHOLDERS = new Set(['{count}', '{tool}', '{target}', '{label}'])

describe('FailureModeTaxonomy', () => {
  test('D-01: seven modes in priority order, each complete', () => {
    expect(FailureModeTaxonomy.MODES.map((m) => m.id)).toEqual(IDS)
    for (const m of FailureModeTaxonomy.MODES) {
      expect(m.name).not.toBe('')
      expect(m.rule).not.toBe('')
      expect(m.example).not.toBe('')
      expect(m.handcheck_id).toBe(`mode:${m.id}`)
      expect(m.why_template.length).toBe(5)
    }
    expect(FailureModeTaxonomy.rules().map((r) => r.mode.id)).toEqual(IDS)
  })

  test('every placeholder in a why template is one of the four allowed', () => {
    for (const m of FailureModeTaxonomy.MODES) {
      for (const line of m.why_template) {
        for (const found of line.match(/\{[a-z_]+\}/g) ?? []) expect(PLACEHOLDERS.has(found)).toBe(true)
      }
    }
  })

  test('label: unknown and empty ids are Unclassified, a known id gives its name', () => {
    expect(FailureModeTaxonomy.label('')).toBe('Unclassified')
    expect(FailureModeTaxonomy.label('nope')).toBe('Unclassified')
    expect(FailureModeTaxonomy.label('loop')).toBe('Repeated failing step (retries)') // "loop" is kept for the test, fix, test loop on Work
    expect(FailureModeTaxonomy.byId('nope')).toBeNull()
  })

  test('docs/failure-modes.md lists each mode with its name and why lines, and one Hand-check line per mode', () => {
    const doc = readFileSync(DOC, 'utf8')
    for (const m of FailureModeTaxonomy.MODES) {
      expect(doc).toContain(m.id)
      expect(doc).toContain(m.name)
      for (const line of m.why_template) expect(doc).toContain(line)
    }
    expect(doc.split('Hand-check:').length - 1).toBe(FailureModeTaxonomy.MODES.length)
  })

  test('spend is not a failure mode: heavy spend gets no mode from any rule', () => {
    const rows = [1, 2, 3, 4, 5, 6].map(() => StepFixture.row({ tool: 'Bash', cmd_head: 'node', tokens_in: 10000 }))
    const ctx = FailureModeContext.build(rows)
    for (const rule of FailureModeTaxonomy.rules()) expect(rule.find(rows, ctx).map((h) => h.mode_id)).not.toContain('cost')
    expect(FailureModeTaxonomy.byId('cost')).toBeNull()
  })
})

describe('why lines read as sentences with the report reason filled in', () => {
  test('no why line repeats the mode name or reads "The work <name>"', async () => {
    const { TemplateWhy } = await import('../why/template-why')
    for (const m of FailureModeTaxonomy.MODES) {
      const why = await new TemplateWhy().write({ mode: m, steps: [], hit_reason: `${m.name}: 70 steps across 6 sessions` })
      for (const line of why.chain) expect(line).not.toContain(m.name)
    }
  })
})

test('repeated failing step names how it differs from the test loop on Work', () => {
  const { FailureModeTaxonomy } = require('./failure-mode-taxonomy')
  const mode = FailureModeTaxonomy.MODES.find((m: { name: string }) => m.name.startsWith('Repeated failing step'))
  // the rule text says what the code checks: no check that nothing changed between runs
  expect(mode.rule).toBe('The same step ran 3 times or more in one task and failed at least twice. Each failed run counts once, here or under a pattern higher in this list. The test loop on Work counts every test run after a failure instead.')
})
