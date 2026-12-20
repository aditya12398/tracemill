import type { StatusInput, StatusView } from './status-view'

const BASE_MAX = 40
// C0, DEL, C1 and the bidirectional override marks
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g

/** turns what is known into the one line shown; pure */
export class StatusLineModel {
  static view(input: StatusInput): StatusView {
    if (!input.recorderOn) return { state: 'recorder-off', text: 'Tracemill: recorder off' }
    const f = `friction ${input.friction === null ? '?' : input.friction}`
    const { file, cache } = input
    if (file === null) return { state: 'no-history', text: `${f} · no file yet` }
    if (cache.kind !== 'ok') return { state: 'no-history', text: `${f} · no hotspot history yet` }
    const base = StatusLineModel.base(file)
    const entry = cache.entry
    if (entry === null) return { state: 'no-history', text: `${f} · ${base} has no history` }
    if (entry.low || entry.rank === null) return { state: 'low-confidence', text: `${f} · ${base} low confidence (needs 3 sessions, 5 touches)` }
    return { state: 'working', text: `${f} · ${base} hotspot #${entry.rank} of ${cache.ranked}` }
  }

  private static base(path: string): string {
    const last = path.split(/[\\/]/).pop() ?? ''
    const clean = Array.from(last.replace(UNSAFE, ''))
    if (clean.length === 0) return 'file'
    return clean.length > BASE_MAX ? `${clean.slice(0, BASE_MAX).join('')}…` : clean.join('')
  }
}
