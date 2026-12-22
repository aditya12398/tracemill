import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { FakeDocument, FakeNode } from '../../viewer/fixtures/fake-dom'
import { OverviewTopProblems, type TopProblem } from './overview-top-problems'

const g = globalThis as unknown as Record<string, unknown>
let saved: unknown

function all(n: FakeNode, f: (m: FakeNode) => boolean, out: FakeNode[] = []): FakeNode[] {
  if (f(n)) out.push(n)
  n.children.forEach((c) => all(c, f, out))
  return out
}
const cls = (n: FakeNode, c: string) => all(n, (m) => String(m.attributes.class ?? '').split(' ').includes(c))

const item = (id: string, over: Partial<TopProblem> = {}): TopProblem => ({
  id, title: `Title ${id}`, detail: 'rule text', stat: '3 times · 33s lost', href: `#problems/causes/${id}`,
  example: '14:58 Bash pytest · fail', fix: 'Add a syntax check hook', ...over,
})

beforeEach(() => { saved = g.document; g.document = new FakeDocument(['app']) })
afterEach(() => { g.document = saved })

describe('OverviewTopProblems', () => {
  test('shows at most three problems, each with what happened, its cost and its fix', () => {
    const root = OverviewTopProblems.render([item('a'), item('b'), item('c'), item('d')], 8) as unknown as FakeNode
    const rows = cls(root, 'tm-otp-row')
    expect(rows).toHaveLength(3)
    expect(rows[0].textContent).toContain('Title a')
    expect(rows[0].textContent).toContain('14:58 Bash pytest · fail')
    expect(rows[0].textContent).toContain('3 times · 33s lost')
    const fix = all(rows[0], (n) => n.nodeName === 'a')[0]
    expect(fix.textContent).toBe('Fix: Add a syntax check hook ›')
    expect(fix.attributes.href).toBe('#problems/causes/a')
    expect(root.textContent).toContain('See all 8 findings')
  })

  test('the rule text is not shown as if it were what happened', () => {
    const root = OverviewTopProblems.render([item('a')], 1) as unknown as FakeNode
    expect(root.textContent).not.toContain('rule text')
  })

  test('with no example and no installable fix, it says so plainly', () => {
    const root = OverviewTopProblems.render([item('a', { example: null, fix: null })], 1) as unknown as FakeNode
    const row = cls(root, 'tm-otp-row')[0]
    expect(row.textContent).toContain('rule text')
    expect(all(row, (n) => n.nodeName === 'a')[0].textContent).toBe('See the fixes ›')
  })

  test('nothing found: one calm line, no list', () => {
    const root = OverviewTopProblems.render([], 0) as unknown as FakeNode
    expect(cls(root, 'tm-otp-row')).toHaveLength(0)
    expect(root.textContent).toContain('No recurring failure modes')
  })
})
