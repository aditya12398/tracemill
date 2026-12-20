import { expect, test } from 'bun:test'

import { DEFAULT_CONFIG } from './process/config'
import { EventLine, type ProcessEvent } from './process/event'
import { TranscriptFixture } from './process/fixtures/transcript-fixture'
import { PromptTagger } from './process/prompt-tagger'
import { CallNotes } from './process/signals/call-notes'
import { SignalSettings } from './process/signals/signal-settings'
import { ThinkingProbe } from './process/signals/thinking-probe'
import { TranscriptReader } from './process/transcript-reader'

const at = (s: number) => new Date(Date.UTC(2026, 11, 15, 10, 0, s)).toISOString()
const stamp = (): number => performance.now()

test('X-04: signal capture in the sync path: mean under 10 ms per event over 100,000 events', () => {
  const signals = SignalSettings.DEFAULTS
  const notes = new CallNotes(signals, 200)
  const reader = new TranscriptReader({ sessionId: 'b', tagger: new PromptTagger(DEFAULT_CONFIG.tagger), actor: { kind: 'main' }, intentMax: 200, emitStart: false, notes, signals, probe: new ThinkingProbe() })
  const usage = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 5, cache_creation_input_tokens: 0 }
  let events = 0
  let spent = 0
  const batches = 1000
  for (let b = 0; b < batches; b++) {
    const fx = new TranscriptFixture()
    for (let i = 0; i < 100; i++) {
      const id = `t${b}-${i}`
      const n = b * 100 + i
      notes.checked(n, id, { decision: 'ask', hook: 'PreToolUse' })
      notes.ran(n + 1, id)
      fx.assistant({ msgId: `m${id}`, ts: at(n % 50), tools: [{ id, name: i % 2 ? 'Bash' : 'mcp__srv__tool', input: { command: 'bun test' } }], usage })
        .toolResult({ id, ts: at(n % 50), content: ' 12 pass\n 0 fail\n' })
    }
    const text = `${fx}`
    const t = stamp()
    for (const e of reader.feed(text)) {
      EventLine.serialize({ ...e, v: 1, run_id: 'r', task_id: 'T', case: 'c', stage: 'Build', source: 'live', approximate: false } as ProcessEvent)
      events += 1
    }
    spent += stamp() - t
  }
  const mean = spent / events
  console.log(`BENCH signals sync mean=${mean.toFixed(4)}ms events=${events}`)
  expect(events).toBeGreaterThanOrEqual(100_000)
  expect(mean).toBeLessThan(10)
}, 120000)
