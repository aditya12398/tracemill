import { describe, expect, test } from 'bun:test'

import { FakeDocument } from './fixtures/fake-dom'
import { ViewerBuilder, type ViewerInput } from './viewer-builder'
import { EventCodec } from './client/event-codec'
import { STYLE } from './client/style'
import { DEFAULT_CONFIG } from '../../hooks/process/config'
import type { ProcessEvent } from '../../hooks/process/event'

function event(i: number, intent = `step ${i}`): ProcessEvent {
  return {
    v: 1,
    id: `s:${i}`,
    ts: 1000 + i,
    run_id: 'r',
    session_id: 's',
    task_id: 't',
    case: 'demo',
    stage: 'Build',
    event_type: 'tool_call',
    raw_tool: 'Bash',
    command_head: 'ls',
    command_sub: '',
    file_paths: [],
    actor: { kind: 'main' },
    intent,
    outcome: { status: 'ok' },
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
    duration_ms: 0,
    commit_sha: '',
    source: 'live',
    approximate: false,
  }
}

function input(events: ProcessEvent[], overrides: Partial<ViewerInput> = {}): ViewerInput {
  return {
    caseName: 'demo',
    events,
    config: DEFAULT_CONFIG,
    dismissed: [],
    generatedAt: 1,
    maxEvents: 200000,
    ...overrides,
  }
}

function dataJson(html: string): { caseName: string; events: ProcessEvent[]; truncated: { shown: number; total: number } | null } {
  const m = /<script id="data" type="application\/json">([\s\S]*?)<\/script>/.exec(html)
  if (!m) throw new Error('no data tag')
  const data = JSON.parse(m[1])
  return { ...data, events: EventCodec.decode(data.events) }
}

function renderInFakeDom(html: string): FakeDocument {
  const bundle = /<script>([\s\S]*?)<\/script>/.exec(html)
  if (!bundle) throw new Error('no client script')
  const data = /<script id="data" type="application\/json">([\s\S]*?)<\/script>/.exec(html)
  const doc = new FakeDocument(['app'], data?.[1] ?? '')
  new Function('document', bundle[1])(doc)
  return doc
}

const builder = new ViewerBuilder()

describe('viewer shell', () => {
  test('output contains no http or https URL', async () => {
    const html = await builder.build(input([event(1)]))
    const SVG_NS = 'http://www.w3.org/2000/svg'
    expect(html.split(SVG_NS).join('')).not.toMatch(/https?:\/\//)
  })

  test('event text cannot close the data script (P42)', async () => {
    const intent = '</script><script>window.pwned=1</script>'
    const html = await builder.build(input([event(1, intent)]))
    expect(html).not.toContain('<script>window.pwned')
    expect(dataJson(html).events[0].intent).toBe(intent)
  })

  test('non-ASCII text round-trips through the data tag', async () => {
    const intent = 'Ünïcode ✓ 日本語'
    const html = await builder.build(input([event(1, intent)]))
    expect(dataJson(html).events[0].intent).toBe(intent)
  })

  test('empty log renders "No events for <case> yet." in the fake DOM', async () => {
    const html = await builder.build(input([]))
    const doc = renderInFakeDom(html)
    expect(doc.getElementById('app')!.textContent).toContain('No events for demo yet.')
  })

  test('one event renders without throwing', async () => {
    const html = await builder.build(input([event(1)]))
    const doc = renderInFakeDom(html)
    expect(doc.getElementById('app')!.textContent).toContain('demo')
  })

  test('200,001 events are truncated to 200,000 in data, log not modified', async () => {
    const events = Array.from({ length: 200001 }, (_, i) => event(i, ''))
    const html = await builder.build(input(events, { maxEvents: 200000 }))
    const data = dataJson(html)
    expect(data.truncated).toEqual({ shown: 200000, total: 200001 })
    expect(data.events.length).toBe(200000)
    expect(events.length).toBe(200001)
  }, 60000)

  test('style has no uppercase transform and no border on number class', () => {
    expect(STYLE).not.toContain('text-transform')
    expect(STYLE).not.toContain('uppercase')
    const num = /\.num\s*\{([^}]*)\}/.exec(STYLE)
    expect(num).not.toBeNull()
    expect(num![1]).not.toContain('border')
  })

  test('same input builds identical bytes except generatedAt', async () => {
    const a = await builder.build(input([event(1)], { generatedAt: 1 }))
    const b = await builder.build(input([event(1)], { generatedAt: 2 }))
    expect(a.replace('"generatedAt":1', '"generatedAt":2')).toBe(b)
    expect(await builder.build(input([event(1)], { generatedAt: 1 }))).toBe(a)
  })
})
