import type { Fact, FactId } from '../facts/fact'
import { FactCatalogue } from '../facts/fact-catalogue'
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

/** a facts map holding only the findings count */
function findings(n: number): Map<FactId, Fact> {
  const e = FactCatalogue.entry('findings.total')
  return new Map([['findings.total', { id: 'findings.total', value: n, unit: e.unit, base: e.base, n: 1, rule: e.rule, template: e.template }]])
}

describe('OverviewTopProblems', () => {
  test('shows at most three problems, each with what happened, its cost and its fix', () => {
    const root = OverviewTopProblems.render([item('a'), item('b'), item('c'), item('d')], findings(8)) as unknown as FakeNode
    const rows = cls(root, 'tm-otp-row')
    expect(rows).toHaveLength(3)
    expect(rows[0].textContent).toContain('Title a')
    expect(rows[0].textContent).toContain('14:58 Bash pytest · fail')
    expect(rows[0].textContent).toContain('3 times · 33s lost')
    const fix = all(rows[0], (n) => n.nodeName === 'a')[0]
    expect(fix.textContent).toBe('Fix: Add a syntax check hook ›')
    expect(fix.attributes.href).toBe('#problems/causes/a')
    expect(root.textContent).toContain('See all 8 steps with a problem')
  })

  test('the dot colours are explained in one line, only for the colours shown', () => {
    const both = (OverviewTopProblems.render([item('loop'), item('wrong_file')], findings(2)) as unknown as FakeNode).textContent
    expect(both).toContain('Red: steps that failed or were redone. Amber: a likely cause to look at, not a failure by itself.')
    const red = (OverviewTopProblems.render([item('loop')], findings(1)) as unknown as FakeNode).textContent
    expect(red).toContain('Red: steps that failed or were redone.')
    expect(red).not.toContain('Amber')
  })

  test('the rule text is not shown as if it were what happened', () => {
    const root = OverviewTopProblems.render([item('a')], findings(1)) as unknown as FakeNode
    expect(root.textContent).not.toContain('rule text')
  })

  test('with no example and no installable fix, it says so plainly', () => {
    const root = OverviewTopProblems.render([item('a', { example: null, fix: null })], findings(1)) as unknown as FakeNode
    const row = cls(root, 'tm-otp-row')[0]
    expect(row.textContent).toContain('rule text')
    expect(all(row, (n) => n.nodeName === 'a')[0].textContent).toBe('See the fixes ›')
  })

  test('nothing found: one calm line, no list', () => {
    const root = OverviewTopProblems.render([], findings(0)) as unknown as FakeNode
    expect(cls(root, 'tm-otp-row')).toHaveLength(0)
    expect(root.textContent).toContain('No recurring failure modes')
  })
})

describe('OverviewTopProblems: fixes first, what each saves, nothing cut off', () => {
  test('the rows come before the test-loop note, and the note is one short line after them', () => {
    const facts = findings(5)
    const e = FactCatalogue.entry('time.loopShare')
    facts.set('time.loopShare', { id: 'time.loopShare', value: 16, unit: e.unit, base: e.base, n: 1, rule: e.rule, template: e.template })
    const root = OverviewTopProblems.render([item('a'), item('b')], facts, false, true) as unknown as FakeNode
    const kids = root.children.map((c) => String(c.attributes.class ?? ''))
    const firstRow = kids.findIndex((c) => c.includes('tm-otp-row'))
    const note = kids.findIndex((c) => c.includes('tm-otp-note'))
    expect(firstRow).toBeGreaterThan(-1)
    expect(note).toBeGreaterThan(firstRow)
    expect(OverviewTopProblems.LOOP_NOTE.split('. ').length).toBeLessThanOrEqual(2)
  })

  test('each row says what fixing it would save, with not measured where it is not', () => {
    const root = OverviewTopProblems.render([item('a', { saves: 'Could save up to 33s; tokens are logged per reply, not per step' })], findings(1)) as unknown as FakeNode
    expect(cls(root, 'tm-otp-saves')[0]!.textContent).toBe('Could save up to 33s; tokens are logged per reply, not per step')
  })
})

test('the example and the fix wrap; neither is cut off with an ellipsis', async () => {
  const css = (await import('./styles/overview-flow-style')) as Record<string, unknown>
  const text = Object.values(css).map(String).join('\n')
  for (const c of ['.tm-otp-example', '.tm-otp-fix']) {
    const rule = text.slice(text.indexOf(c)).split('}')[0]!
    expect(rule).not.toContain('ellipsis')
    expect(rule).not.toContain('nowrap')
  }
})
