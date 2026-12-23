import { expect, test } from 'bun:test'
import { OverviewWords } from './overview-words'

test('savings read as a sentence: both, one, or none measured', () => {
  expect(OverviewWords.saves('33s', '14k')).toBe('Could save up to 33s and 14k tokens')
  // tokens are logged on the agent's replies, not on single steps, so a step's own tokens are not known
  expect(OverviewWords.saves('33s', null)).toBe("Could save up to 33s; tokens are logged per reply, not per step")
  expect(OverviewWords.saves(null, '14k')).toBe('Could save 14k tokens; time not measured')
  expect(OverviewWords.saves(null, null)).toBe('Savings not measured')
})

test('a rule that stops after two failures saves only the runs after the second; with none, it says so', () => {
  expect(OverviewWords.retrySaves('7s')).toBe('Could save 7s: the failed runs after the second in each task')
  expect(OverviewWords.retrySaves(null)).toBe('No task failed more than twice at one step, so a stop-after-two rule saves no time here yet')
})
