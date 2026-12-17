import { describe, expect, test } from 'bun:test'
import { PassThrough } from 'node:stream'

import { TerminalQuestion } from './terminal-question.mjs'

/** what the question answers when the user types `typed` */
async function ask(typed: string | null, isTTY = true) {
  const input = Object.assign(new PassThrough(), { isTTY })
  const output = new PassThrough()
  const answer = new TerminalQuestion(input, output).yes('Install it?')
  if (typed === null) input.end()
  else input.write(typed)
  return answer
}

describe('TerminalQuestion', () => {
  test('Enter and y mean yes', async () => {
    expect(await ask('\n')).toBe(true)
    expect(await ask('y\n')).toBe(true)
    expect(await ask('Yes\n')).toBe(true)
  })

  test('anything else means no', async () => {
    expect(await ask('n\n')).toBe(false)
    expect(await ask('wait\n')).toBe(false)
  })

  test('no terminal, or input closed unanswered, means no', async () => {
    expect(await ask('y\n', false)).toBe(false)
    expect(await ask(null)).toBe(false)
  })
})
