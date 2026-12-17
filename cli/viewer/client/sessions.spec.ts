import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { CompareView } from './compare-view'
import { SavedGroups } from './saved-groups'
import { SessionList } from './session-list'
import { Shell, type ShellData } from './shell'
import { ViewState } from './state'
import { FakeDocument, type FakeNode } from '../fixtures/fake-dom'
import { DEFAULT_CONFIG } from '../../../hooks/process/config'
import type { ProcessEvent } from '../../../hooks/process/event'

const MIN = 60000
const DAY = Date.UTC(2026, 11, 14, 9)

function ev(session: string, minute: number, over: Partial<ProcessEvent> = {}): ProcessEvent {
  return {
    v: 1, id: `${session}:${minute}`, ts: DAY + minute * MIN, run_id: 'app:run-1', session_id: session, task_id: 'T-1', case: 'app', stage: 'Build',
    event_type: 'tool_call', raw_tool: 'Edit', command_head: '', command_sub: '', file_paths: [], actor: { kind: 'main' }, intent: '',
    outcome: { status: 'ok' }, tokens: { input: 0, output: 10, cache_read: 0, cache_write: 0 }, duration_ms: 0, commit_sha: '', source: 'live', approximate: false,
    ...over,
  }
}

const events = [ev('s1', 0), ev('s1', 5), ev('s1', 90), ev('s2', 100), ev('s2', 104), ev('s3', 2000)]
const data = (): ShellData => ({
  caseName: 'app', events, config: DEFAULT_CONFIG, truncated: null,
  sessionNames: { s1: 'Add shares', s2: 'Fix rounding' }, sessionBranches: { s1: 'feature/shares', s2: 'feature/shares' },
})

class Storage {
  private readonly map = new Map<string, string>()
  getItem(key: string): string | null { return this.map.get(key) ?? null }
  setItem(key: string, value: string): void { this.map.set(key, value) }
}

const all = (n: FakeNode, out: FakeNode[] = []): FakeNode[] => {
  out.push(n)
  for (const c of n.children) all(c, out)
  return out
}
const control = (root: FakeNode, name: string): FakeNode => all(root).find((n) => n.attributes['data-control'] === name)!
const has = (root: FakeNode, name: string): boolean => all(root).some((n) => n.attributes['data-control'] === name)
const tick = (root: FakeNode, name: string): void => {
  const box = control(root, name) as FakeNode & { checked: boolean }
  box.checked = !box.checked
  box.dispatch('change')
}
const subtitle = (root: FakeNode): string => all(root).find((n) => n.attributes.class === 'subtitle')!.textContent

const saved = globalThis as unknown as { document?: unknown; localStorage?: unknown }
let before: [unknown, unknown]
beforeEach(() => {
  before = [saved.document, saved.localStorage]
  saved.document = new FakeDocument([])
  saved.localStorage = new Storage()
})
afterEach(() => { [saved.document, saved.localStorage] = before })

const page = (input = data()): FakeNode => {
  const root = (saved.document as FakeDocument).createElement('div')
  Shell.render(root as unknown as HTMLElement, input)
  return root
}

describe('SessionList', () => {
  test('one row per session in start order, with active time that leaves out idle gaps', () => {
    const rows = SessionList.rows(events, data().sessionNames, data().sessionBranches, DEFAULT_CONFIG.thresholds.idleMs)
    expect(rows.map((r) => [r.id, r.name, r.branch, r.ms / MIN, r.events])).toEqual([
      ['s1', 'Add shares', 'feature/shares', 5, 3],
      ['s2', 'Fix rounding', 'feature/shares', 4, 2],
      ['s3', 's3', '', 0, 1],
    ])
  })
})

describe('SavedGroups', () => {
  test('keeps named groups per case, and a repeated name replaces the old one', () => {
    new SavedGroups('app').save('Feature', ['s1'])
    new SavedGroups('app').save('Feature', ['s1', 's2'])
    expect(new SavedGroups('app').all()).toEqual({ Feature: ['s1', 's2'] })
    expect(new SavedGroups('other').all()).toEqual({})
  })

  test('works without browser storage, and ignores damaged text', () => {
    saved.localStorage = { getItem: () => '{ not json', setItem: () => { throw new Error('full') } }
    expect(new SavedGroups('app').all()).toEqual({})
    new SavedGroups('app').save('x', ['s1'])
    saved.localStorage = undefined
    expect(new SavedGroups('app').all()).toEqual({})
  })
})

describe('session picker', () => {
  test('is absent with one session', () => {
    expect(has(page({ ...data(), events: [ev('s1', 0)] }), 'sessions')).toBe(false)
  })

  test('ticking a branch and applying shows only those sessions, on every tab until cleared', () => {
    const root = page()
    expect(control(root, 'sessions').textContent).toContain('All 3')
    control(root, 'sessions').dispatch('click')
    tick(root, 'group:feature/shares')
    expect(control(root, 'picked').textContent).toContain('2 sessions · 5 events · 9m')
    control(root, 'apply').dispatch('click')
    expect(control(root, 'sessions').textContent).toContain('Merged: 2 of 3')
    expect(subtitle(root)).toContain('2 of 3 sessions')
    control(root, 'sessions').dispatch('click')
    control(root, 'clear').dispatch('click')
    control(root, 'apply').dispatch('click')
    expect(control(root, 'sessions').textContent).toContain('All 3')
  })

  test('the choice survives a change of tab', () => {
    const root = page()
    control(root, 'sessions').dispatch('click')
    tick(root, 'session:s3')
    control(root, 'apply').dispatch('click')
    Shell.render(root as unknown as HTMLElement, data())
    expect(control(root, 'sessions').textContent).toContain('Merged: 1 of 3')
  })

  test('search hides what does not match the name or branch', () => {
    const root = page()
    control(root, 'sessions').dispatch('click')
    const search = control(root, 'search')
    search.value = 'round'
    search.dispatch('input')
    const rows = all(root).filter((n) => n.attributes['data-session'] !== undefined)
    expect(rows.map((r) => [r.attributes['data-session'], r.attributes.hidden !== undefined])).toEqual([['s1', true], ['s2', false], ['s3', true]])
  })

  test('a group is saved under the name typed', () => {
    const root = page()
    control(root, 'sessions').dispatch('click')
    tick(root, 'session:s1')
    control(root, 'save').dispatch('click')
    control(root, 'group-name').value = 'Shares'
    control(root, 'save-name').dispatch('click')
    expect(new SavedGroups('app').all()).toEqual({ Shares: ['s1'] })
  })

  test('the button that opens the name box makes way for it, and comes back after saving', () => {
    const root = page()
    control(root, 'sessions').dispatch('click')
    tick(root, 'session:s1')
    control(root, 'save').dispatch('click')
    expect(control(root, 'save').attributes.hidden).toBe('')
    control(root, 'group-name').value = 'Shares'
    control(root, 'save-name').dispatch('click')
    expect(control(root, 'save').attributes.hidden).toBeUndefined()
  })
})

describe('Compare with sessions', () => {
  test('offers saved groups and branches beside runs, and compares them', () => {
    new SavedGroups('app').save('Rounding', ['s2'])
    const root = (saved.document as FakeDocument).createElement('div')
    const state = new ViewState()
    state.set({ compareA: 'branch:feature/shares', compareB: 'group:Rounding' })
    new CompareView(state, data()).render(root as unknown as HTMLElement)
    const options = all(control(root, 'run-a')).filter((n) => n.nodeName === 'option').map((o) => o.textContent)
    expect(options).toEqual(['Rounding (1 session)', 'feature/shares (2 sessions)', 'app, 14 Dec'])
    const headings = all(control(root, 'run-a')).filter((n) => n.nodeName === 'optgroup').map((g) => g.attributes.label)
    expect(headings).toEqual(['Saved groups', 'Branches', 'Runs'])
    const stats = all(root).find((n) => n.attributes.class === 'compare-stats')!.textContent
    expect(stats).toContain('20')
    expect(stats).toContain('-60%')
  })
})
