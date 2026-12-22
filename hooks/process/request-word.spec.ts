import { expect, test } from 'bun:test'

import { EventLine } from './event'
import { RequestWord } from './request-word'

const pad = 'please look at the menu and then '.repeat(8)

test('a prompt that is kept whole, or whose kept part names the work, needs no word', () => {
  expect(RequestWord.beyond('take card payments', 200)).toBe('')
  expect(RequestWord.beyond(`fix the menu ${pad} add a page`, 200)).toBe('')
})
test('the first word after the kept part is found, wherever its kind stands in the list', () => {
  expect(RequestWord.beyond(`${pad} add a page and fix the menu`, 200)).toBe('add')
  expect(RequestWord.beyond(`${pad} nothing more`, 200)).toBe('')
})
test('a word far down a long paste is not taken', () => {
  expect(RequestWord.beyond(`${pad.repeat(5)} fix the menu`, 200)).toBe('')
})
test('only a word from the list survives in a log line', () => {
  const line = (request_word: unknown) => JSON.stringify({ id: 'a', ts: 1, event_type: 'user_prompt', session_id: 's', intent: 'x', request_word })
  expect(EventLine.parse(line('add'))!.request_word).toBe('add')
  for (const bad of ['my secret plan', 3, null]) expect('request_word' in EventLine.parse(line(bad))!).toBe(false)
  const e = EventLine.parse(line('add'))!
  expect(EventLine.parse(EventLine.serialize(e))!.request_word).toBe('add')
  expect(EventLine.serialize({ ...e, request_word: 'my secret plan' })).not.toContain('secret')
})
