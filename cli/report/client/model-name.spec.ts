import { describe, expect, test } from 'bun:test'
import { ModelName } from './model-name'

describe('ModelName', () => {
  test('a Claude model id reads as its family and version', () => {
    expect(ModelName.of('claude-sonnet-5-5')).toBe('Sonnet 5.5')
    expect(ModelName.of('claude-opus-4-6')).toBe('Opus 4.6')
    expect(ModelName.of('claude-haiku-5-5-20261001')).toBe('Haiku 5.5')
  })

  test('any other name is kept as it is', () => {
    expect(ModelName.of('gemini-3-pro')).toBe('gemini-3-pro')
  })

  test('ids inside a sentence are replaced', () => {
    expect(ModelName.inText('several models, mostly claude-sonnet-5-5')).toBe('several models, mostly Sonnet 5.5')
  })
})
