import { expect, test } from 'bun:test'

import { QueryFormatter } from './query-formatter'
import type { QueryAnswer } from './query-types'

const KEY = `sk-ant-api03-${'a'.repeat(20)}`
function answer(over: Partial<QueryAnswer> = {}): QueryAnswer {
  return {
    kind: 'steps', columns: ['id', 'command'], total: 7, cut: true, note: 'showing 1 of 7; add --limit or a filter', content: 'off', notices: ['careful'],
    rows: [{ fields: { id: 'a', command: null }, evidence: [{ step_id: 'a', src_file: '/l/x.jsonl', src_offset: 42 }], evidence_total: 4 }],
    ...over,
  }
}

test('text layout: header, columns, rows, evidence with more, notices, note, content line; null is -', () => {
  expect(QueryFormatter.text(answer()).split('\n')).toEqual([
    'steps: 1 of 7', 'id | command', 'a | -', '  evidence: /l/x.jsonl@42 (step a) (+3 more)', 'notice: careful',
    'note: showing 1 of 7; add --limit or a filter',
    'content: off (prompt text and thinking are left out; they appear only when content capture is on)',
  ])
  const on = QueryFormatter.text(answer({ content: 'on', note: null, notices: [] }))
  expect(on).not.toContain('content: off')
})

test('hostile values: no control characters, redacted, 200 characters', () => {
  const a = answer({ rows: [{ fields: { id: `x\u001b[2J\nline\u202e ${KEY}`, command: 'z'.repeat(5000) }, evidence: [], evidence_total: 0 }] })
  const out = QueryFormatter.text(a)
  expect(out).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029\u202e]/)
  expect(out).toContain('[redacted]')
  expect(out).not.toContain('sk-ant')
  const row = out.split('\n')[2]!.split(' | ')
  expect(row[1]!.length).toBe(200)
})

test('json: parseable, redacted, documented keys', () => {
  const a = answer({ rows: [{ fields: { id: KEY, command: 'ok' }, evidence: [{ step_id: 's', src_file: 'f', src_offset: 1 }], evidence_total: 1 }] })
  const text = QueryFormatter.json(a)
  expect(text.endsWith('\n')).toBe(true)
  const doc = JSON.parse(text)
  expect(Object.keys(doc)).toEqual(['kind', 'total', 'shown', 'cut', 'note', 'content', 'notices', 'columns', 'rows'])
  expect(doc.shown).toBe(1)
  expect(doc.rows[0].id).toBe('[redacted]')
  expect(doc.rows[0].evidence[0]).toEqual({ step_id: 's', src_file: 'f', src_offset: 1 })
  expect(text).not.toContain('sk-ant')
})
