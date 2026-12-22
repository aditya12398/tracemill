import { expect, test } from 'bun:test'

import { StepSignature } from './step-signature'
import { call } from './mining-test-data'

test('step: a tool call is tool, head, sub and lower case extension', () => {
  expect(StepSignature.of(call({ tool: 'Edit', path: 'src/App.TS' }))).toBe('Edit|||ts')
  expect(StepSignature.of(call({ tool: 'Bash', head: 'bun', sub: 'test' }))).toBe('Bash|bun|test|')
})

test('step: a path with no extension has an empty extension', () => {
  expect(StepSignature.of(call({ tool: 'Edit', path: 'Makefile' }))).toBe('Edit|||')
})

test('step: the path itself never appears in the signature', () => {
  const sig = StepSignature.of(call({ tool: 'Read', path: '/home/client-acme/secret.md' }))
  expect(sig).toBe('Read|||md')
  expect(sig).not.toContain('client-acme')
})

test('step: events that are not tool calls have no signature', () => {
  expect(StepSignature.of({ ...call({ tool: 'Edit' }), event_type: 'commit' })).toBe('')
})

test('step: a label is plain words, without the path', () => {
  expect(StepSignature.label('Edit|||ts')).toBe('Edit .ts')
  expect(StepSignature.label('Bash|bun|test|')).toBe('bun test')
})
