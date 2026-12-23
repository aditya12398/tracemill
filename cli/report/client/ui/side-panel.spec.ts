import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { DemoData } from '../../../demo/demo-data'
import { FakeDocument, FakeNode } from '../../../viewer/fixtures/fake-dom'
import type { ReportData } from '../../report-data'
import type { PageRegistry } from '../page-registry'
import { REPORT_STYLE } from '../report-style'
import { ReportShell } from '../report-shell'
import { SIDE_PANEL_STYLE } from '../styles/side-panel-style'
import { SidePanel } from './side-panel'

const demo = DemoData.build()
const data = {
  caseName: 'demo-shop', periodLabel: 'all history', generatedAt: Date.UTC(2026, 11, 20), events: demo.events,
  config: demo.config, sessionNames: demo.sessionNames, sessionBranches: demo.sessionBranches, truncated: null, demo: false,
} as unknown as ReportData

const registry: PageRegistry = {
  get: () => (host) => {
    host.appendChild(SidePanel.trigger('method', undefined, () => ({ title: 'How this is worked out', body: body('the method') })))
    host.appendChild(SidePanel.trigger('lost time', 'Lost time ›', () => ({ title: 'Lost time', body: body('the lost time') })))
  },
}

function body(text: string): HTMLElement {
  const p = document.createElement('p')
  p.textContent = text
  return p
}

type Globals = { document?: unknown; location?: unknown; window?: unknown; history?: unknown; matchMedia?: unknown; localStorage?: unknown }
const g = globalThis as Globals
const proto = FakeNode.prototype as unknown as { focus?: () => void }
let saved: Globals
let focused: FakeNode | null
let entries: string[]
let root: FakeNode

beforeEach(() => {
  saved = { document: g.document, location: g.location, window: g.window, history: g.history, matchMedia: g.matchMedia, localStorage: g.localStorage }
  g.document = new FakeDocument(['app'])
  g.localStorage = undefined
  g.matchMedia = undefined
  g.window = { onkeydown: null, onhashchange: null }
  focused = null
  proto.focus = function (this: FakeNode) { focused = this }
})

afterEach(() => {
  Object.assign(g, saved)
  delete proto.focus
})

const all = (n: FakeNode, pred: (x: FakeNode) => boolean): FakeNode[] => [...(pred(n) ? [n] : []), ...n.children.flatMap((c) => all(c, pred))]
const cls = (name: string): FakeNode[] => all(root, (n) => (n.attributes.class ?? '').split(' ').includes(name))
const control = (name: string): FakeNode => all(root, (n) => n.attributes['data-control'] === name)[0]
const trigger = (id: string): FakeNode => all(root, (n) => n.attributes['data-more'] === id)[0]
const hash = (): string => (g.location as { hash: string }).hash
const win = (): { onkeydown: (e: { key: string }) => void; onhashchange: () => void } => g.window as never

function goTo(next: string): void {
  ;(g.location as { hash: string }).hash = next
  win().onhashchange()
}

function start(at: string): void {
  g.location = { hash: at }
  entries = [at]
  const states: unknown[] = [null]
  const set = (url: string): void => { (g.location as { hash: string }).hash = url }
  g.history = {
    get state() { return states[states.length - 1] },
    pushState: (s: unknown, _t: string, url: string) => { entries.push(url); states.push(s); set(url) },
    replaceState: (s: unknown, _t: string, url: string) => { entries[entries.length - 1] = url; states[states.length - 1] = s; set(url) },
    back: () => { entries.pop(); states.pop(); goTo(entries[entries.length - 1]) },
  }
  root = (g.document as FakeDocument).createElement('div')
  ReportShell.render(root as unknown as HTMLElement, data, registry)
}

describe('SidePanel', () => {
  test('a trigger is a link-styled button labelled More by default', () => {
    start('#overview')
    expect(trigger('method').nodeName).toBe('button')
    expect(trigger('method').textContent).toBe('More ›')
    expect(trigger('method').attributes.class).toBe('tm-panel-more')
    expect(trigger('lost time').textContent).toBe('Lost time ›')
    expect(SidePanel.isOpen()).toBe(false)
    expect(cls('tm-side-panel').length).toBe(0)
  })

  test('opens with title and body and sets more= in the hash', () => {
    start('#overview')
    trigger('method').dispatch('click')

    const panel = cls('tm-side-panel')[0]
    expect(SidePanel.isOpen()).toBe(true)
    expect(panel.nodeName).toBe('aside')
    expect(panel.attributes.role).toBe('dialog')
    expect(panel.attributes['aria-modal']).toBe('false')
    expect(panel.attributes['aria-label']).toBe('How this is worked out')
    expect(cls('tm-side-panel-title')[0].textContent).toBe('How this is worked out')
    expect(cls('tm-side-panel-body')[0].textContent).toBe('the method')
    expect(control('close-side-panel').textContent).toBe('Close ✕')
    expect(focused).toBe(control('close-side-panel'))
    expect(hash()).toBe('#overview?more=method')
  })

  test('keeps the rest of the query, and encodes the id', () => {
    start('#problems/evidence?tag=loop')
    trigger('lost time').dispatch('click')
    expect(hash()).toBe('#problems/evidence?tag=loop&more=lost%20time')
    control('close-side-panel').dispatch('click')
    expect(hash()).toBe('#problems/evidence?tag=loop')
  })

  test('Esc closes and returns focus to the trigger', () => {
    start('#overview')
    const opener = trigger('method')
    opener.dispatch('click')
    win().onkeydown({ key: 'Escape' })

    expect(SidePanel.isOpen()).toBe(false)
    expect(cls('tm-side-panel').length).toBe(0)
    expect(hash()).toBe('#overview')
    expect(entries).toEqual(['#overview'])
    expect(focused).toBe(opener)
    expect(trigger('method')).toBe(opener)
  })

  test('click outside closes', () => {
    start('#overview')
    const opener = trigger('method')
    opener.dispatch('click')
    cls('tm-side-panel-scrim')[0].dispatch('click')

    expect(SidePanel.isOpen()).toBe(false)
    expect(cls('tm-side-panel-scrim').length).toBe(0)
    expect(hash()).toBe('#overview')
    expect(focused).toBe(opener)
  })

  test('hash without more= closes an open panel and leaves the page as it was', () => {
    start('#overview')
    const opener = trigger('method')
    opener.dispatch('click')
    ;(g.history as { back(): void }).back()

    expect(SidePanel.isOpen()).toBe(false)
    expect(focused).toBe(opener)
    expect(trigger('method')).toBe(opener)
  })

  test('opening one panel closes the other', () => {
    start('#overview')
    trigger('method').dispatch('click')
    goTo('#overview?more=lost%20time')

    expect(cls('tm-side-panel').length).toBe(1)
    expect(cls('tm-side-panel-title')[0].textContent).toBe('Lost time')
    SidePanel.open('other', 'Another', body('x') )
    expect(cls('tm-side-panel').length).toBe(1)
    expect(cls('tm-side-panel-title')[0].textContent).toBe('Another')
  })

  test('a deep link opens the panel; closing it stays on the page and focuses the trigger', () => {
    start('#overview?more=method')
    expect(cls('tm-side-panel-title')[0].textContent).toBe('How this is worked out')

    control('close-side-panel').dispatch('click')
    expect(hash()).toBe('#overview')
    expect(entries).toEqual(['#overview'])
    expect(focused).toBe(trigger('method'))
  })

  test('closing a panel reached by a link never steps back to another page', () => {
    start('#overview')
    trigger('method').dispatch('click')
    goTo('#work/flow')
    ;(g.history as { replaceState(s: unknown, t: string, u: string): void }).replaceState(null, '', '#overview?more=method')
    win().onhashchange()
    control('close-side-panel').dispatch('click')
    expect(hash()).toBe('#overview')
  })

  test('closing from the hash leaves history and the back link alone', () => {
    start('#work/flow')
    const back = (): string | undefined => control('back-link')?.textContent
    const before = back()
    trigger('method').dispatch('click')
    goTo('#work/flow?more=method')
    control('close-side-panel').dispatch('click')
    expect(back()).toBe(before)
    expect(entries).toEqual(['#work/flow'])
  })

  test('an unknown id in the hash opens nothing', () => {
    start('#overview?more=nothing')
    expect(SidePanel.isOpen()).toBe(false)
  })

  test('a move to another page closes the panel', () => {
    start('#overview')
    trigger('method').dispatch('click')
    goTo('#work/flow')
    expect(SidePanel.isOpen()).toBe(false)
    expect(cls('tm-side-panel').length).toBe(0)
  })

  test('slides in on a click only', () => {
    start('#overview')
    trigger('method').dispatch('click')
    expect(cls('tm-side-panel-in').length).toBe(1)

    start('#overview?more=method')
    expect(cls('tm-side-panel').length).toBe(1)
    expect(cls('tm-side-panel-in').length).toBe(0)
  })

  test('reduced motion: no transition class', () => {
    g.matchMedia = () => ({ matches: true })
    start('#overview')
    trigger('method').dispatch('click')
    expect(cls('tm-side-panel').length).toBe(1)
    expect(cls('tm-side-panel-in').length).toBe(0)
  })

  test('the report carries the panel style, sized as the board', () => {
    expect(REPORT_STYLE).toContain(SIDE_PANEL_STYLE)
    expect(SIDE_PANEL_STYLE).toContain('width: min(520px, 92vw)')
    expect(SIDE_PANEL_STYLE).toContain('border-left: 1px solid var(--hairline)')
  })
})
