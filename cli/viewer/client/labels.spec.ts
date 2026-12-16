import { expect, test } from 'bun:test'

import { GraphView } from './graph-view'

test('runs of underscores show as one space', () => {
  expect(GraphView.words('Claude_artifacts/run__tests')).toBe('Claude artifacts/run tests')
})

test('other text is unchanged', () => {
  expect(GraphView.words('Edit code-file/Read-x')).toBe('Edit code-file/Read-x')
})
