import { describe, expect, test } from 'bun:test'
import { JudgeGate } from './judge-gate'
import type { JudgeJob } from './judge-runner'
import type { JudgeSettings } from '../../hooks/process/settings/judge-settings'

const job = (id: string, harness?: string): JudgeJob => ({
  goal: 'g', harness,
  step: { id, stage: 's', tool: 'Bash', cmd_head: 'ls', cmd_sub: '', outcome: 'ok', files: [], context: { taskType: '', stepsInTask: 1, failedInTask: 0 } },
} as JudgeJob)
const claude: JudgeSettings = { kind: 'claude', url: null, keyEnv: null, model: null, budgetTokens: 1000, agyConsent: false, sendConsent: null, sendConsentUrl: null }

describe('JudgeGate', () => {
  test('a Claude Code and opencode mix judged by Claude sends only the Claude Code steps', () => {
    const r = JudgeGate.split([job('a', 'claude-code'), job('b', 'opencode'), job('c', 'claude-code'), job('d', '')], claude)
    expect(r.send.map((j) => j.step.id)).toEqual(['a', 'c'])
    expect(r.held.map((j) => j.step.id)).toEqual(['b', 'd'])
    expect(r.heldBy).toEqual({ opencode: 1, '': 1 })
  })
  test('with the yes for Claude, every step goes', () => {
    const r = JudgeGate.split([job('a', 'claude-code'), job('b', 'opencode')], { ...claude, sendConsent: 'claude' })
    expect(r.held).toEqual([])
  })
  test('the allow command names the chosen judge', () => {
    expect(JudgeGate.allowCommand(claude)).toBe('config judge.allow claude --confirm-send-data')
    expect(JudgeGate.allowCommand({ ...claude, kind: 'local' })).toBeNull()
  })
})
