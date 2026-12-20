import { Redactor } from '../../hooks/process/redactor'
import type { EvidenceRef, FieldValue, QueryAnswer } from './query-types'

const VALUE_MAX = 200
/** C0 and C1 controls, line and paragraph separators, bidi overrides: stored text must not move, recolour or retitle the terminal */
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g

/** text and JSON output; every stored value is redacted, and in text also stripped of control characters */
export class QueryFormatter {
  static text(answer: QueryAnswer): string {
    const lines = [`${answer.kind}: ${answer.rows.length} of ${answer.total}`, answer.columns.join(' | ')]
    for (const row of answer.rows) {
      lines.push(answer.columns.map((c) => QueryFormatter.cell(row.fields[c])).join(' | '))
      if (row.evidence.length > 0) {
        const more = row.evidence_total > row.evidence.length ? ` (+${row.evidence_total - row.evidence.length} more)` : ''
        lines.push(`  evidence: ${row.evidence.map((e) => QueryFormatter.ref(e)).join(', ')}${more}`)
      }
    }
    for (const n of answer.notices) lines.push(`notice: ${QueryFormatter.clean(n)}`)
    if (answer.note !== null) lines.push(`note: ${QueryFormatter.clean(answer.note)}`)
    if (answer.content === 'off') lines.push('content: off (prompt text and thinking are left out; they appear only when content capture is on)')
    return lines.join('\n')
  }

  static json(answer: QueryAnswer): string {
    const doc = {
      kind: answer.kind, total: answer.total, shown: answer.rows.length, cut: answer.cut, note: answer.note, content: answer.content,
      notices: answer.notices.map((n) => Redactor.text(n)), columns: answer.columns,
      rows: answer.rows.map((r) => ({
        ...Object.fromEntries(Object.entries(r.fields).map(([k, v]) => [k, typeof v === 'string' ? Redactor.text(v) : v])),
        evidence: r.evidence.map((e) => ({ step_id: Redactor.text(e.step_id), src_file: Redactor.text(e.src_file), src_offset: e.src_offset })),
        evidence_total: r.evidence_total,
      })),
    }
    return `${JSON.stringify(doc)}\n`
  }

  private static ref(e: EvidenceRef): string {
    return `${QueryFormatter.clean(e.src_file)}@${e.src_offset} (step ${QueryFormatter.clean(e.step_id)})`
  }

  private static cell(v: FieldValue | undefined): string {
    return v === null || v === undefined ? '-' : QueryFormatter.clean(String(v))
  }

  private static clean(text: string): string {
    // redact before and after stripping: removing a newline must not glue a key to the word before it, nor hide one split by a control character
    return Redactor.text(Redactor.text(text).replace(CONTROL, '')).slice(0, VALUE_MAX)
  }
}
