import type { ProcessEvent } from '../../../hooks/process/event'

/**
 * Compact form of a list of events, embedded in the viewer page.
 * Each row is [mask, ...cells]: bit i of mask is set when column i is present (not its default),
 * and one cell follows per set bit, in column order. The last bit holds the optional keys.
 * Strings and JSON texts of objects are interned in `strings` and `values`.
 */
export interface Packed {
  strings: string[]
  values: string[]
  rows: unknown[][]
}

type Column =
  | { key: string; kind: 'num' | 'bool' | 'str'; def: number | boolean | string }
  | { key: string; kind: 'json'; def: () => unknown; defText: string }

const json = (key: string, def: () => unknown): Column => ({ key, kind: 'json', def, defText: JSON.stringify(def()) })

const COLUMNS: Column[] = [
  { key: 'v', kind: 'num', def: 1 },
  { key: 'id', kind: 'str', def: '' },
  { key: 'ts', kind: 'num', def: 0 },
  { key: 'run_id', kind: 'str', def: '' },
  { key: 'session_id', kind: 'str', def: '' },
  { key: 'task_id', kind: 'str', def: '' },
  { key: 'case', kind: 'str', def: '' },
  { key: 'stage', kind: 'str', def: '' },
  { key: 'event_type', kind: 'str', def: '' },
  { key: 'raw_tool', kind: 'str', def: '' },
  { key: 'command_head', kind: 'str', def: '' },
  { key: 'command_sub', kind: 'str', def: '' },
  json('file_paths', () => []),
  json('actor', () => ({ kind: 'main' })),
  { key: 'intent', kind: 'str', def: '' },
  json('outcome', () => ({ status: 'ok' })),
  json('tokens', () => ({ input: 0, output: 0, cache_read: 0, cache_write: 0 })),
  { key: 'duration_ms', kind: 'num', def: 0 },
  { key: 'commit_sha', kind: 'str', def: '' },
  { key: 'source', kind: 'str', def: 'live' },
  { key: 'approximate', kind: 'bool', def: false },
]

const CORE = new Set(COLUMNS.map((c) => c.key))
const EXTRA_BIT = COLUMNS.length

export class EventCodec {
  static encode(events: ProcessEvent[]): Packed {
    const strings: string[] = []
    const stringIndex = new Map<string, number>()
    const values: string[] = []
    const valueIndex = new Map<string, number>()
    const str = (s: string): number => EventCodec.intern(s, strings, stringIndex)
    const rows = events.map((e) => {
      const source = e as unknown as Record<string, unknown>
      const cells: unknown[] = []
      let mask = 0
      COLUMNS.forEach((c, bit) => {
        const v = source[c.key]
        if (v === undefined) return
        if (c.kind === 'json') {
          const text = JSON.stringify(v)
          if (text === c.defText) return
          mask |= 1 << bit
          cells.push(EventCodec.intern(text, values, valueIndex))
          return
        }
        if (v === c.def) return
        mask |= 1 << bit
        cells.push(c.kind === 'str' ? str(v as string) : v)
      })
      const extra: Record<string, unknown> = {}
      for (const key of Object.keys(source)) {
        if (!CORE.has(key) && source[key] !== undefined) extra[key] = source[key]
      }
      if (Object.keys(extra).length > 0) {
        mask |= 1 << EXTRA_BIT
        cells.push(EventCodec.intern(JSON.stringify(extra), values, valueIndex))
      }
      return [mask, ...cells]
    })
    return { strings, values, rows }
  }

  static decode(packed: Packed): ProcessEvent[] {
    return packed.rows.map((row) => {
      const mask = row[0] as number
      let k = 1
      const e: Record<string, unknown> = {}
      for (let bit = 0; bit < COLUMNS.length; bit++) {
        const c = COLUMNS[bit]!
        if (!(mask & (1 << bit))) {
          e[c.key] = c.kind === 'json' ? c.def() : c.def
          continue
        }
        const cell = row[k++]
        if (c.kind === 'str') e[c.key] = packed.strings[cell as number]
        else if (c.kind === 'json') e[c.key] = JSON.parse(packed.values[cell as number])
        else e[c.key] = cell
      }
      if (mask & (1 << EXTRA_BIT)) Object.assign(e, JSON.parse(packed.values[row[k] as number]))
      return e as unknown as ProcessEvent
    })
  }

  private static intern(text: string, table: string[], index: Map<string, number>): number {
    const have = index.get(text)
    if (have !== undefined) return have
    const at = table.length
    table.push(text)
    index.set(text, at)
    return at
  }

}
