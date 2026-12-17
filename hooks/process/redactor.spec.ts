import { describe, expect, test } from 'bun:test'

import { EventLine } from './event'
import { Redactor } from './redactor'

// built in pieces so no secret scanner mistakes these made-up values for real ones
const fake = (...parts: string[]): string => parts.join('')
const BODY = 'Ab3'.repeat(12)

describe('Redactor', () => {
  const secrets = [
    fake('sk', '-ant-', BODY), fake('sk', '-live-123456'), fake('sk', '_live_', BODY), fake('gh', 'p_', BODY), fake('github', '_pat_', BODY),
    fake('npm', '_', BODY), fake('hf', '_', BODY), fake('xox', 'b-', '1234567890-abcdef'), fake('AK', 'IA', 'ABCDEFGHIJKLMNOP'),
    fake('AI', 'za', BODY), fake('gl', 'pat-', BODY), fake('ey', 'JhbGciOi.', 'eyJzdWIiOiIx.', 'SflKxwRJSMeKKF2QT4'),
  ]

  test('replaces known key shapes and keeps the words around them', () => {
    for (const s of secrets) expect(Redactor.text(`use ${s} now`)).toBe('use [redacted] now')
  })

  test('replaces named values, bearer tokens, passwords in addresses and private keys', () => {
    expect(Redactor.text('export API_KEY=abc123def')).toBe('export API_KEY=[redacted]')
    expect(Redactor.text('DB_PASSWORD="hunter2"')).toBe('DB_PASSWORD="[redacted]"')
    expect(Redactor.text('the password: hunter2 works')).toBe('the password: [redacted] works')
    expect(Redactor.text('Authorization: Bearer abc.def-123456')).toBe('Authorization: Bearer [redacted]')
    expect(Redactor.text(fake('postgres://me', ':s3cret@', 'host/db'))).toBe('postgres://me:[redacted]@host/db')
    expect(Redactor.text(fake('-----BEGIN RSA ', 'PRIVATE KEY-----\nMIIE\n-----END RSA ', 'PRIVATE KEY-----'))).toBe('[redacted]')
    expect(Redactor.text(fake('-----BEGIN ', 'PRIVATE KEY----- MIIE cut off'))).toBe('[redacted]')
  })

  test('leaves ordinary writing alone', () => {
    for (const s of [
      'fix the task-management-system page', 'the token: count is wrong', 'tokens: 1500 used', 'set max_tokens=2000', 'why is the password field empty',
      'add a secret santa feature', 'open https://example.com/a:b@c', 'ask-me-anything-session', 'src/auth/token.ts: fix it',
    ]) expect(Redactor.text(s)).toBe(s)
  })
})

describe('events', () => {
  const key = fake('sk', '-ant-', BODY)
  const base = { id: 'a', ts: 1, event_type: 'user_prompt', session_id: 's', file_paths: [] }

  test('a secret is gone before the text is cut, so no part of it survives', () => {
    expect(EventLine.cut(`${'x'.repeat(20)} ${key}`, 30)).toBe(`${'x'.repeat(20)} [redacted`)
  })

  test('what is written holds no secret, in the text, the task or a question', () => {
    const line = EventLine.serialize({ ...base, intent: key, agent_task: `use ${key}`, decision: { question: key, options: [key], choice: key } } as never)
    expect(line).not.toContain(key)
  })

  test('what an older log already holds is redacted when read', () => {
    const e = EventLine.parse(JSON.stringify({ ...base, intent: `key ${key}`, agent_task: key, command_sub: fake('sk', '-live-123456'), decision: { question: key, options: [key], choice: key } }))
    expect(JSON.stringify(e)).not.toContain(key)
    expect(e?.command_sub).toBe('')
  })

  test('a key is not kept as the second word of a command', () => {
    expect(EventLine.commandSub(`echo ${fake('sk', '-live-123456')}`)).toBe('')
    expect(EventLine.commandSub('git push origin')).toBe('push')
  })
})



describe('event fields', () => {
  test('a key in a tool name, command word, path or model name is not stored', () => {
    const key = fake('sk', '-ant-', BODY)
    const line = EventLine.serialize({
      v: 1, id: 's:1', ts: 1, run_id: '', session_id: 's', task_id: '', case: 'c', stage: '', event_type: 'tool_call',
      raw_tool: `mcp__${'x'}__ ${key}`, command_head: key, command_sub: '', file_paths: [`/tmp/${key}`],
      actor: { kind: 'agent', model: key, agent_type: key }, intent: '', outcome: { status: 'ok' },
      tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '', source: 'live', approximate: false,
    })
    expect(line).not.toContain(BODY)
  })
})
