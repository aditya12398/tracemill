import { describe, expect, test } from 'bun:test'

import { Mulberry32 } from '../../../cli/hotspots/mulberry32'
import { GuardProposer } from '../../../cli/guards/guard-proposer'
import type { MistakePattern } from '../../../cli/mining/mistake-miner'
import { GuardEngine } from './guard-engine'
import { GuardHistory } from './guard-history'

const TOOLS = ['Read', 'Edit', 'Write', 'MultiEdit', 'Bash']
const FILES = ['src/a.ts', 'src/b.ts', 'docs/c.md']
const ODD = ['', 'a|b', '\u0000x', '🙂', '  ', 'Edit\u001b[2J', 'git commit', 'mcp__x__y']
const OUTCOMES: (boolean | null)[] = [true, false, null]

const editMistake: MistakePattern = {
  signature: 'failed|Edit|||ts',
  kind: 'failed',
  label: 'Edit on .ts files failed',
  occurrences: 3, tasksHit: 2, sessionsHit: 1, firstSeen: 0, lastSeen: 1, tokensSpent: 10,
  evidence: [], tasks: [],
}

function pick<T>(rng: Mulberry32, list: T[]): T {
  return list[Math.floor(rng.next() * list.length)]
}

function randomFiles(rng: Mulberry32): string[] {
  const n = Math.floor(rng.next() * 3)
  return Array.from({ length: n }, () => pick(rng, FILES))
}

describe('read-before-edit guarantee', () => {
  test('500 seeded histories: no Edit runs unless its file was read or written before', () => {
    const rules = GuardProposer.propose([editMistake], [])
    expect(rules.map((r) => r.id)).toEqual(['read-before-edit'])
    const engine = new GuardEngine(rules)
    const rng = new Mulberry32(20261222)
    for (let run = 0; run < 500; run++) {
      const h = new GuardHistory()
      for (let i = 0; i < 40; i++) {
        const next = { tool: pick(rng, TOOLS), head: '', sub: '', files: randomFiles(rng) }
        const verdict = engine.decide(next, h)
        if (verdict !== null && verdict.action === 'deny') continue
        if (next.tool === 'Edit') {
          const covered = h.calls().some((c) => c.ok === true && ['Read', 'Write', 'Edit'].includes(c.tool) && next.files.length > 0 && next.files.every((f) => c.files.includes(f)))
          expect(covered).toBe(true)
        }
        const ok: boolean | null = pick(rng, OUTCOMES)
        h.add({ ...next, ok })
      }
    }
  })
})

describe('decide', () => {
  test('is deterministic for the same input and history', () => {
    const rules = GuardProposer.propose([editMistake], [])
    const engine = new GuardEngine(rules)
    const rng = new Mulberry32(7)
    const h = new GuardHistory()
    for (let i = 0; i < 100; i++) {
      const next = { tool: pick(rng, TOOLS), head: '', sub: '', files: randomFiles(rng) }
      expect(engine.decide(next, h)).toEqual(engine.decide(next, h))
      h.add({ ...next, ok: pick(rng, OUTCOMES) })
    }
  })

  test('never throws on random calls with odd strings', () => {
    const rules = GuardProposer.propose([editMistake], [])
    const engine = new GuardEngine(rules)
    const rng = new Mulberry32(99)
    const h = new GuardHistory()
    for (let i = 0; i < 2000; i++) {
      const next = { tool: pick(rng, ODD), head: pick(rng, ODD), sub: pick(rng, ODD), files: [pick(rng, ODD), pick(rng, ODD)] }
      expect(() => engine.decide(next, h)).not.toThrow()
      h.add({ ...next, ok: pick(rng, OUTCOMES) })
    }
  })
})
