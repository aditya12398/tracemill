import { describe, expect, test } from 'bun:test'
import { StepWords } from './step-words'

describe('StepWords', () => {
  test('internal records read as plain words; real tools keep their names', () => {
    expect(StepWords.tool('model_turn')).toBe('Agent reply')
    expect(StepWords.tool('stage_move')).toBe('Moved to another stage')
    expect(StepWords.tool('Bash')).toBe('Bash')
  })
  test('outcomes: passed, failed, and no result for anything else', () => {
    expect(StepWords.outcome('ok')).toBe('passed')
    expect(StepWords.outcome('fail')).toBe('failed')
    expect(StepWords.outcome('unknown')).toBe('no result')
  })
})
