import { describe, expect, test } from 'bun:test'

import { ManifestStage } from './manifest-stage'

describe('manifest stage', () => {
  test('the stage is read, old names included', () => {
    const cases: [string, number | null][] = [
      ['Stage: Requirements (not started; needs Opus)', 0],
      ['# X\n\nStage: Specs and lookup\n', 2],
      ['Stage: Plan and build', 5],
      ['Stage: Verify', 7],
      ['Stage: Record', 10],
      ['no stage here', null],
    ]
    for (const [text, index] of cases) expect(ManifestStage.stageOf(text)).toBe(index)
  })

  test('the first stage seen is not a move; a different one later is', () => {
    const stage = new ManifestStage()
    expect(stage.see(2)).toBe(false)
    expect(stage.see(2)).toBe(false)
    expect(stage.see(4)).toBe(true)
    expect(stage.name).toBe('Proof list')
  })
})
