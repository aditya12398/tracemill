import { describe, expect, test } from 'bun:test'
import { DEFAULT_CONFIG } from '../../../../hooks/process/config'
import { WorkFlowModel } from '../work-flow-model'
import { HarnessSample } from './harness-sample'
import { ProcessCompare } from './process-compare'

const sample = HarnessSample.data()
const build = (ev: NonNullable<typeof sample.processBefore>['events']) => WorkFlowModel.build(ev, DEFAULT_CONFIG)
const aligned = ProcessCompare.align(build(sample.processBefore!.events), build(sample.processAfter!.events))

describe('ProcessCompare', () => {
  test('align gives equal step ids in equal order', () => {
    expect(aligned.before.steps.map((s) => s.id)).toEqual(aligned.after.steps.map((s) => s.id))
  })

  test('a step only in before appears in after with count 0', () => {
    const before = build(sample.processBefore!.events)
    const after = build(sample.processAfter!.events)
    after.steps = after.steps.filter((s) => s.id !== 'Fixes')
    const a = ProcessCompare.align(before, after)
    expect(a.after.steps.find((s) => s.id === 'Fixes')?.count).toBe(0)
    expect(a.before.steps.find((s) => s.id === 'Fixes')!.count).toBeGreaterThan(0)
  })

  test('loopShare comes from loopBand, null without one', () => {
    expect(aligned.loopShare.before).toBe(build(sample.processBefore!.events).loopBand!.sharePct)
    const none = ProcessCompare.align(build([]), build([]))
    expect(none.loopShare).toEqual({ before: null, after: null })
  })

  test('vanished lists the Fixes to Runs tests loop for the sample', () => {
    const v = aligned.vanished.find((x) => x.from === 'Fixes' && x.to === 'Runs tests')
    expect(v).toBeDefined()
    expect(v!.before).toBeGreaterThan(v!.after * 2)
  })

  test('codeSteps: the sample test runner is code, a refusal or a proposal is not', () => {
    const steps = ['Reads code', 'Edits code', 'Runs tests', 'Commits']
    expect(ProcessCompare.codeSteps(sample.fixes, steps)).toContain('Runs tests')
    expect(ProcessCompare.codeSteps(sample.fixes, steps)).not.toContain('Reads code')
    const f = sample.fixes.find((x) => x.id === 'one-test')!
    expect(ProcessCompare.codeSteps([{ ...f, status: 'proposed' }], steps)).toEqual([])
    expect(ProcessCompare.codeSteps([{ ...f, level: 2 }], steps)).toEqual([])
    expect(ProcessCompare.codeSteps([{ ...f, gap: 'context' }], steps)).toEqual([])
    expect(ProcessCompare.codeSteps(sample.fixes, steps)).not.toContain('Edits code')
    expect(ProcessCompare.codeSteps([{ ...f, gap: 'guard' }], steps)).toEqual([])
    expect(ProcessCompare.codeSteps([{ ...f, title: 'Guard: no edits to tests' }], steps)).toEqual([])
  })
})
