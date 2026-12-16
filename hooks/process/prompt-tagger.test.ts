import { expect, test } from 'claude-code/testing'

import { DEFAULT_CONFIG } from './config'
import { PromptTagger } from './prompt-tagger'

const tagger = new PromptTagger(DEFAULT_CONFIG.tagger)
const tag = (text: string) => tagger.tag(text)

test('approval: yes with a request', () => {
  expect(tag('yes apply all five')).toBe('approval')
})

test('approval: go', () => {
  expect(tag('go')).toBe('approval')
})

test('approval: continue', () => {
  expect(tag('continue')).toBe('approval')
})

test('correction: Isn\'t this already discussed', () => {
  expect(tag("Isn't this already discussed and decided on the pipeline to fix problems?")).toBe('correction')
})

test('correction: why dos it say one agent is running', () => {
  expect(tag('why dos it say one agent is running and working on record?')).toBe('correction')
})

test('new_request: process graph question', () => {
  expect(tag('can we generate a process graph for the project')).toBe('new_request')
})

test('new_request: empty text', () => {
  expect(tag('')).toBe('new_request')
})

test('new_request: 500-character approval-looking text', () => {
  expect(tag('yes ' + 'a'.repeat(496))).toBe('new_request')
})

test('new_request: invalid regex rules never throw', () => {
  const bad = new PromptTagger({ approval: '(', correction: '(' })
  expect(bad.tag('yes apply all five')).toBe('new_request')
  expect(bad.tag('why are we here')).toBe('new_request')
})

test('correction wins over approval start', () => {
  expect(tag('yes add @types/node as dev dependency, question for you, why are we discussing what needs to be corrected')).toBe('correction')
})

test('approval: unicode text after approval word', () => {
  expect(tag('yes 👍 café')).toBe('approval')
})

test('new_request: 10,000 characters', () => {
  expect(tag('x'.repeat(10000))).toBe('new_request')
})
