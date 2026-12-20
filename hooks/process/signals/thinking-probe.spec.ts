import { describe, expect, test } from 'bun:test'

import { ThinkingProbe } from './thinking-probe'

describe('ThinkingProbe', () => {
  test('none', () => expect(new ThinkingProbe().outcome()).toBe('none'))
  test('empty', () => {
    const p = new ThinkingProbe()
    p.seen(); p.text(false, false)
    expect(p.outcome()).toBe('empty')
  })
  test('works, with captured only when stored', () => {
    const p = new ThinkingProbe()
    p.seen(); p.text(true, false)
    p.seen(); p.text(true, true)
    p.seen(); p.text(false, true)
    expect(p.outcome()).toBe('works')
    expect(JSON.parse(p.json(42))).toEqual({ thinking: { seen: 3, empty: 1, available: 2, captured: 1, outcome: 'works', updated: 42 } })
  })
  test('json text is exact', () => {
    expect(new ThinkingProbe().json(1)).toBe('{"thinking":{"seen":0,"empty":0,"available":0,"captured":0,"outcome":"none","updated":1}}')
  })
})
