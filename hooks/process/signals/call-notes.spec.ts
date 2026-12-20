import { describe, expect, test } from 'bun:test'

import { CallNotes } from './call-notes'
import { SignalSettings } from './signal-settings'

const notes = (over = {}, max = 200) => new CallNotes({ ...SignalSettings.DEFAULTS, ...over }, max)
const refused = { isError: true, text: "The user doesn't want to proceed with this tool use.", ts: 9000 }

describe('CallNotes', () => {
  test('ask then run gives allow with the delay', () => {
    const n = notes()
    n.checked(1000, 't1', { decision: 'ask' })
    n.ran(5000, 't1')
    expect(n.forCall('t1', { isError: false, text: 'ok', ts: 6000 })).toEqual({ permission: { by: 'mode', answer: 'allow', delay_ms: 4000 } })
  })
  test('ask then a refusal gives deny', () => {
    const n = notes()
    n.checked(1000, 't1', { decision: 'ask', rule: 'Bash(rm:*)' })
    expect(n.forCall('t1', refused)).toEqual({ permission: { by: 'rule', answer: 'deny', delay_ms: 8000 } })
  })
  test('ask then no result gives unknown, delay 0', () => {
    const n = notes()
    n.checked(1000, 't1', { decision: 'ask', hook: 'PreToolUse' })
    expect(n.forCall('t1', null)).toEqual({ permission: { by: 'hook', answer: 'unknown', delay_ms: 0 }, hook_decision: { hook: 'PreToolUse', decision: 'ask' } })
  })
  test('an ordinary error is not a denial', () => {
    const n = notes()
    n.checked(1000, 't1', { decision: 'ask' })
    expect(n.forCall('t1', { isError: true, text: 'exit 1', ts: 2000 })?.permission?.answer).toBe('unknown')
  })
  test('delay is never negative', () => {
    const n = notes()
    n.checked(5000, 't1', { decision: 'ask' })
    n.ran(1000, 't1')
    expect(n.forCall('t1', null)?.permission?.delay_ms).toBe(0)
  })
  test('hook verdict gives hook_decision without reason by default', () => {
    const n = notes()
    n.checked(1, 't1', { decision: 'allow', hook: 'PreToolUse', reason: 'because' })
    expect(n.forCall('t1', null)).toEqual({ hook_decision: { hook: 'PreToolUse', decision: 'allow' } })
  })
  test('content on includes rule and reason, redacted and cut', () => {
    const n = notes({ content: true }, 20)
    n.checked(1, 't1', { decision: 'ask', hook: 'PreToolUse', reason: 'x'.repeat(100), rule: 'Bash(curl -H "Authorization: Bearer abcdef123456" x)' })
    const got = n.forCall('t1', null)
    expect(got?.hook_decision?.reason).toBe('x'.repeat(20))
    expect(got?.permission?.rule).not.toContain('abcdef123456')
    expect(Array.from(got?.permission?.rule ?? '').length).toBeLessThanOrEqual(20)
  })
  test('permissions off gives no permission', () => {
    const n = notes({ permissions: false })
    n.checked(1, 't1', { decision: 'ask' })
    expect(n.forCall('t1', null)).toBeUndefined()
  })
  test('hooks off gives no hook_decision', () => {
    const n = notes({ hooks: false })
    n.checked(1, 't1', { decision: 'ask', hook: 'PreToolUse' })
    expect(n.forCall('t1', null)?.hook_decision).toBeUndefined()
  })
  test('no id, no note', () => {
    const n = notes()
    n.checked(1, undefined, { decision: 'ask' })
    n.ran(2, undefined)
    expect(n.forCall('', null)).toBeUndefined()
  })
  test('a note is returned once', () => {
    const n = notes()
    n.checked(1, 't1', { decision: 'ask' })
    expect(n.forCall('t1', null)).toBeDefined()
    expect(n.forCall('t1', null)).toBeUndefined()
  })
  test('a plain allow with no hook leaves no note', () => {
    const n = notes()
    n.checked(1, 't1', { decision: 'allow' })
    expect(n.forCall('t1', null)).toBeUndefined()
  })
  test('the 501st note drops the oldest', () => {
    const n = notes()
    for (let i = 0; i <= 500; i++) n.checked(i, `t${i}`, { decision: 'ask' })
    expect(n.forCall('t0', null)).toBeUndefined()
    expect(n.forCall('t1', null)).toBeDefined()
    expect(n.forCall('t500', null)).toBeDefined()
  })
  test('memory stays bounded over many checks', () => {
    const n = notes()
    for (let i = 0; i < 20000; i++) n.checked(i, `t${i}`, { decision: 'ask' })
    expect(n.size()).toBe(500)
  })
  test('session fields', () => {
    const n = notes()
    expect(n.forSessionStart()).toBeUndefined()
    n.setSession({ git_branch: 'main' })
    expect(n.forSessionStart()).toEqual({ git_branch: 'main' })
  })
  test('awaitsRun is true only for a call that was asked about and has not run yet', () => {
    const n = notes()
    expect(n.awaitsRun('t1')).toBe(false)
    expect(n.awaitsRun(undefined)).toBe(false)
    n.checked(1000, 't1', { decision: 'allow' })
    expect(n.awaitsRun('t1')).toBe(false)
    n.checked(1000, 't2', { decision: 'ask' })
    expect(n.awaitsRun('t2')).toBe(true)
    n.ran(2000, 't2')
    expect(n.awaitsRun('t2')).toBe(false)
  })
})
