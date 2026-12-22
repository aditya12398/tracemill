import { describe, expect, test } from 'bun:test'

import { JsonLinesUsageReader } from './json-lines-usage-reader'

describe('JsonLinesUsageReader', () => {
  test('sums tokens of each assistant message once, counts model steps, and lists failed tool results', () => {
    const stdout = [
      '{"type":"message_end","message":{"id":"m1","role":"assistant","usage":{"input":100,"output":20}}}',
      'not json at all',
      '{"type":"message_end","message":{"id":"m1","role":"assistant","usage":{"input":100,"output":20}}}',
      '{"type":"assistant","message":{"id":"m2","usage":{"input_tokens":30,"output_tokens":5}}}',
      '{"type":"assistant","id":"m3","usage":{"input":1,"output":1}}',
      '{"type":"tool_result","toolName":"bash","isError":true}',
      '{"type":"tool_result","toolName":"edit","is_error":false}',
      '{"type":"tool_result","toolName":"read","is_error":true}',
    ].join('\n')
    const u = new JsonLinesUsageReader().read(stdout)
    expect(u.tokens).toBe(120 + 35 + 2)
    expect(u.modelSteps).toBe(3)
    expect(u.codeSteps).toBe(0)
    expect(u.mistakes).toEqual(['failed|bash', 'failed|read'])
  })

  test('empty output gives zeros', () => {
    expect(new JsonLinesUsageReader().read('')).toEqual({ tokens: 0, modelSteps: 0, codeSteps: 0, mistakes: [] })
  })
})
