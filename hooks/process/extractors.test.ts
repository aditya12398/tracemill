import { expect, test } from 'claude-code/testing'

import { CommitExtractor } from './commit-extractor'
import { DecisionExtractor } from './decision-extractor'
import { FrictionClassifier } from './friction-classifier'
import { TestCounter } from './test-counter'

test('pytest: failed and passed summary', () => {
  expect(TestCounter.count('===== 3 failed, 136 passed in 4.2s =====')).toEqual({ passed: 136, failed: 3 })
})

test('pytest: passed only', () => {
  expect(TestCounter.count('===== 139 passed =====')).toEqual({ passed: 139, failed: 0 })
})

test('vitest: passed only', () => {
  expect(TestCounter.count('Tests  99 passed (99)')).toEqual({ passed: 99, failed: 0 })
})

test('vitest: failed and passed', () => {
  expect(TestCounter.count('Tests  2 failed | 97 passed (99)')).toEqual({ passed: 97, failed: 2 })
})

test('jest: failed and passed', () => {
  expect(TestCounter.count('Tests:       1 failed, 4 passed, 5 total')).toEqual({ passed: 4, failed: 1 })
})

test('bun test: summary block before Ran N tests', () => {
  expect(TestCounter.count(' 42 pass\n 1 fail\n 120 expect() calls\nRan 43 tests across 4 files. [1.2s]')).toEqual({ passed: 42, failed: 1 })
  expect(TestCounter.count(' 9 pass\n 0 fail\nRan 9 tests across 1 file. [80ms]')).toEqual({ passed: 9, failed: 0 })
})

test('test counter: no summary', () => {
  expect(TestCounter.count('compiled 12 files with no tests run')).toBeNull()
})

test('commit: sha from git commit output', () => {
  expect(CommitExtractor.sha('[main fa70b88] Add seed')).toBe('fa70b88')
})

test('commit: no match', () => {
  expect(CommitExtractor.sha('nothing committed')).toBe('')
})

test('friction: user declined a tool use', () => {
  expect(FrictionClassifier.classify(true, "The user doesn't want to proceed with this tool use")).toBe('permission_denial')
})

test('friction: pre-tool hook blocked', () => {
  expect(FrictionClassifier.classify(true, 'PreToolUse hook blocked this')).toBe('hook_block')
})

test('friction: generic error', () => {
  expect(FrictionClassifier.classify(true, 'Error: ENOENT')).toBe('tool_error')
})

test('friction: not an error', () => {
  expect(FrictionClassifier.classify(false, 'denied')).toBeNull()
})

test('decision: two questions become two entries with labels', () => {
  const input = {
    questions: [
      {
        question: 'Which fix?',
        header: 'Fix',
        options: [
          { label: 'guard in handler', description: 'add a check' },
          { label: 'disable button', description: 'grey it out' },
        ],
        multiSelect: false,
      },
      {
        question: 'Which tests?',
        header: 'Tests',
        options: [{ label: 'unit', description: '' }],
        multiSelect: true,
      },
    ],
  }
  expect(DecisionExtractor.questions(input)).toEqual([
    { question: 'Which fix?', options: ['guard in handler', 'disable button'] },
    { question: 'Which tests?', options: ['unit'] },
  ])
})

test('decision: null input gives no questions', () => {
  expect(DecisionExtractor.questions(null)).toEqual([])
})

test('decision: empty object gives no questions', () => {
  expect(DecisionExtractor.questions({})).toEqual([])
})

test('decision: chosen option label is extracted from answer text', () => {
  const q = { question: 'Which fix?', options: ['guard in handler', 'disable button'] }
  const answer = 'User has answered: "Which fix?"="guard in handler"'
  expect(DecisionExtractor.choice(q, answer, 200)).toBe('guard in handler')
})

test('decision: free-text answer is kept', () => {
  const q = { question: 'Which fix?', options: ['guard in handler', 'disable button'] }
  expect(DecisionExtractor.choice(q, 'something else', 200)).toBe('something else')
})

test('decision: free-text answer is cut to max code points', () => {
  const q = { question: 'Which fix?', options: ['guard in handler'] }
  expect(DecisionExtractor.choice(q, 'a'.repeat(300), 50)).toBe('a'.repeat(50))
})
