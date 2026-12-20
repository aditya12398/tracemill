import { describe, expect, test } from 'bun:test'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { OldTabScan } from '../evidence/old-tab-scan'

const OLD_TAB_NAMES = ['Graph', 'Timeline', 'Variants', 'Flags', 'Checks', 'Agent runs', 'Usage', 'Proposals', 'Hotspots']
const OLD_TAB_PHRASE = new RegExp(`\\b(${OLD_TAB_NAMES.join('|')})\\s+tab\\b`, 'i')

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.(ts|tsx)$/.test(name) && !/\.(spec|test)\.(ts|tsx)$/.test(name)) out.push(full)
  }
  return out
}

describe('OldTabScan smoke check (L-09 support)', () => {
  test('catches a link labelled Timeline and passes a link labelled Tasks', () => {
    const bad = '<nav><a href="#timeline">Timeline</a></nav>'
    const badHits = OldTabScan.find(bad)
    expect(badHits.length).toBeGreaterThan(0)
    expect(badHits.some((h) => h.name === 'Timeline')).toBe(true)

    const good = '<nav><a href="#work/tasks">Tasks</a></nav>'
    expect(OldTabScan.find(good)).toEqual([])
  })

  test('no shipping file under cli/report mentions "<old name> tab"', () => {
    const reportDir = join(import.meta.dir, '..', 'report')
    const hits: string[] = []
    for (const file of walk(reportDir)) {
      const lines = readFileSync(file, 'utf8').split('\n')
      lines.forEach((line, i) => {
        if (OLD_TAB_PHRASE.test(line)) hits.push(`${file}:${i + 1}: ${line.trim()}`)
      })
    }
    expect(hits).toEqual([])
  })
})
