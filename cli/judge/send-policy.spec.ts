import { describe, expect, test } from 'bun:test'
import { SendPolicy } from './send-policy'
import type { JudgeSettings } from '../../hooks/process/settings/judge-settings'

function settings(over: Partial<JudgeSettings>): JudgeSettings {
  return { kind: 'claude', url: null, keyEnv: null, model: null, budgetTokens: 1000, agyConsent: false, sendConsent: null, sendConsentUrl: null, ...over }
}

describe('SendPolicy', () => {
  test('a local judge may read every step: nothing leaves the machine', () => {
    const s = settings({ kind: 'local' })
    for (const h of ['claude-code', 'agy', 'opencode', '']) expect(SendPolicy.decide(h, s).send).toBe(true)
  })

  test('Claude may read Claude Code steps: Anthropic already holds them', () => {
    expect(SendPolicy.decide('claude-code', settings({ kind: 'claude' }))).toEqual({ send: true, reason: 'same-vendor' })
  })

  test('Claude holds back steps of other harnesses, and of an unknown harness, without a saved yes', () => {
    for (const h of ['agy', 'opencode', 'codex', '']) {
      const d = SendPolicy.decide(h, settings({ kind: 'claude' }))
      expect(d.send).toBe(false)
      expect(d.reason).toBe('needs-consent')
    }
  })

  test('a saved yes for Claude lets it read the other harnesses too', () => {
    expect(SendPolicy.decide('agy', settings({ kind: 'claude', sendConsent: 'claude' })).send).toBe(true)
  })

  test('a saved yes for another judge kind does not count', () => {
    expect(SendPolicy.decide('agy', settings({ kind: 'claude', sendConsent: 'agy' })).send).toBe(false)
  })

  test('agy reads agy steps; Claude Code steps go to Google only with the agy yes', () => {
    expect(SendPolicy.decide('agy', settings({ kind: 'agy' })).send).toBe(true)
    expect(SendPolicy.decide('claude-code', settings({ kind: 'agy' })).send).toBe(false)
    expect(SendPolicy.decide('claude-code', settings({ kind: 'agy', agyConsent: true, sendConsent: 'agy' })).send).toBe(true)
  })

  test('hosted and endpoint judges need a yes saved for the exact address in use', () => {
    const url = 'https://judge.example.com/v1'
    expect(SendPolicy.decide('claude-code', settings({ kind: 'hosted', url })).send).toBe(false)
    expect(SendPolicy.decide('claude-code', settings({ kind: 'hosted', url, sendConsent: 'hosted', sendConsentUrl: url })).send).toBe(true)
    // the address was changed by hand after the yes: hold
    expect(SendPolicy.decide('claude-code', settings({ kind: 'hosted', url: 'https://other.example.com/v1', sendConsent: 'hosted', sendConsentUrl: url })).send).toBe(false)
    expect(SendPolicy.decide('claude-code', settings({ kind: 'endpoint', url, sendConsent: 'endpoint', sendConsentUrl: url })).send).toBe(true)
  })

  test('off or never answered sends nothing', () => {
    expect(SendPolicy.decide('claude-code', settings({ kind: 'off' })).send).toBe(false)
    expect(SendPolicy.decide('claude-code', settings({ kind: null })).send).toBe(false)
  })

  test('vendors: each harness maps to the company that runs it, or none', () => {
    expect(SendPolicy.harnessVendor('claude-code')).toBe('anthropic')
    expect(SendPolicy.harnessVendor('agy')).toBe('google')
    expect(SendPolicy.harnessVendor('codex')).toBe('openai')
    expect(SendPolicy.harnessVendor('copilot')).toBe('microsoft')
    expect(SendPolicy.harnessVendor('opencode')).toBe(null)
    expect(SendPolicy.harnessVendor('')).toBe(null)
  })

  test('an endpoint on this machine counts as local', () => {
    expect(SendPolicy.decide('agy', settings({ kind: 'endpoint', url: 'http://127.0.0.1:8080/v1' })).reason).toBe('local')
  })
})
