import { afterEach, beforeEach, expect, test } from 'bun:test'

import { FakeDocument, FakeNode } from '../../../../viewer/fixtures/fake-dom'
import { REPORT_STYLE } from '../../report-style'
import { LAYOUT_STYLE } from '../../styles/layout-style'
import { TEMPLATES_STYLE } from '../../styles/templates-style'
import { PAGE_WORDS } from '../../words/page-words'
import { SidePanel } from '../side-panel'
import { AnswerPage } from './answer-page'
import { BrowsePage } from './browse-page'
import { ComparePage } from './compare-page'
import { ListStoryPage } from './list-story-page'
import type { AnswerSpec, BigNumber, BrowseSpec, ListStorySpec, Scope } from './template-types'

let saved: unknown
let panelHost: FakeNode

beforeEach(() => {
  saved = (globalThis as { document?: unknown }).document
  ;(globalThis as { document?: unknown }).document = new FakeDocument(['app'])
  panelHost = new FakeNode('div')
  SidePanel.attach(panelHost as unknown as HTMLElement)
})

afterEach(() => {
  SidePanel.attach(null)
  ;(globalThis as { document?: unknown }).document = saved
})

const all = (n: FakeNode, pred: (x: FakeNode) => boolean): FakeNode[] => [...(pred(n) ? [n] : []), ...n.children.flatMap((c) => all(c, pred))]
const hasClass = (n: FakeNode, c: string): boolean => String(n.attributes.class ?? '').split(/\s+/).includes(c)
const byClass = (r: FakeNode, c: string): FakeNode[] => all(r, (n) => hasClass(n, c))
const el = (tag: string, text = ''): HTMLElement => {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}
const host = (): FakeNode => new FakeNode('div')
const asHost = (n: FakeNode): HTMLElement => n as unknown as HTMLElement
const num = (label: string, extra: Partial<BigNumber> = {}): BigNumber => ({ value: '12', label, hint: `How ${label} is made.`, ...extra })
const answer = (extra: Partial<AnswerSpec> = {}): AnswerSpec => ({ question: 'How is it?', answer: 'Fine.', numbers: [], ...extra })
const item = (id: string, title = id) => ({ id, title, meta: `meta ${id}`, tone: 'bad' as const })
const story = (extra: Partial<ListStorySpec> = {}): ListStorySpec => ({
  scope: 'project', answer: answer(), items: [item('a'), item('b')], selectedId: null,
  renderDetail: (id) => el('p', `detail ${id}`), linkFor: (id) => `#x/${id}`, ...extra,
})
const browse = (extra: Partial<BrowseSpec> = {}): BrowseSpec => ({
  answer: answer(),
  groups: [{ tag: 'Out of order', tone: 'muted', items: [item('a'), item('b')] }, { tag: 'Rework', tone: 'warn', items: [item('c')] }],
  selectedId: null, renderDetail: (id) => el('p', `detail ${id}`), linkFor: (id) => `#e/${id}`, ...extra,
})
const rule = (css: string, selector: string): string => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return [...css.matchAll(new RegExp(`(?:^|\\n)\\s*${escaped} \\{[^}]*\\}`, 'g'))].map((m) => m[0]).join('\n')
}

test('AnswerPage shows question, answer, hero and next links', () => {
  const h = host()
  AnswerPage.render(asHost(h), answer({ numbers: [num('calls')], hero: el('figure', 'picture'), next: [el('a', 'Files ›')] }))
  expect(byClass(h, 'tm-answer-q')[0].textContent).toBe('How is it?')
  expect(byClass(h, 'tm-answer-h')[0].textContent).toBe('Fine.')
  expect(h.textContent).toContain('picture')
  expect(byClass(h, 'tm-next-row')[0].textContent).toBe('Files ›')
})

test('AnswerPage shows at most 4 numbers and puts more behind a trigger', () => {
  const h = host()
  AnswerPage.render(asHost(h), answer({ numbers: ['one', 'two', 'three', 'four', 'five', 'six'].map((l) => num(l)) }))
  expect(byClass(h, 'tm-stat').length).toBe(4)
  expect(h.textContent).not.toContain('five')
  const trigger = byClass(h, 'tm-panel-more')
  expect(trigger.length).toBe(1)
  trigger[0].dispatch('click')
  expect(panelHost.textContent).toContain('five')
  expect(panelHost.textContent).toContain('How six is made.')
})

test('extra numbers join the page detail when there is one, behind one trigger', () => {
  const h = host()
  const more = { id: 'method', title: 'How this is worked out', body: () => el('p', 'the method') }
  AnswerPage.render(asHost(h), answer({ more, numbers: ['one', 'two', 'three', 'four', 'five'].map((l) => num(l)) }))
  const trigger = byClass(h, 'tm-panel-more')
  expect(trigger.map((t) => t.textContent)).toEqual(['How this is worked out ›'])
  trigger[0].dispatch('click')
  expect(panelHost.textContent).toContain('the method')
  expect(panelHost.textContent).toContain('five')
})

test('a missing number reads not measured, never 0', () => {
  const h = host()
  AnswerPage.render(asHost(h), answer({ numbers: [num('tokens lost', { value: '0', missing: true, tone: 'bad' })] }))
  const value = byClass(h, 'tm-num')[0]
  expect(value.textContent).toBe(PAGE_WORDS.notMeasured)
  expect(PAGE_WORDS.notMeasured).toBe('not measured')
  expect(hasClass(value, 'missing')).toBe(true)
  expect(hasClass(value, 'bad')).toBe(false)
})

test('every big number shows its hint on hover and focus', () => {
  const h = host()
  AnswerPage.render(asHost(h), answer({ numbers: [num('calls'), num('runs')] }))
  const stats = byClass(h, 'tm-stat')
  const tips = byClass(h, 'tm-hint')
  expect(tips.length).toBe(2)
  expect(all(h, (n) => 'title' in n.attributes).length).toBe(0)
  for (const [i, stat] of stats.entries()) {
    const tip = tips[i]
    expect(tip.attributes.role).toBe('tooltip')
    expect(stat.attributes['aria-describedby']).toBe(tip.attributes.id)
    expect(stat.attributes.tabindex).toBe('0')
    for (const [on, off] of [['mouseenter', 'mouseleave'], ['focus', 'blur']]) {
      expect('hidden' in tip.attributes).toBe(true)
      stat.dispatch(on)
      expect('hidden' in tip.attributes).toBe(false)
      stat.dispatch(off)
    }
  }
  expect(tips[0].attributes.id).not.toBe(tips[1].attributes.id)
  expect(rule(TEMPLATES_STYLE, '.tm-hint')).toContain('150ms')
})

test('numbers are regular weight', () => {
  const blocks = [...(LAYOUT_STYLE + TEMPLATES_STYLE).matchAll(/([^{}]+)\{([^}]*)\}/g)].filter((b) => /\.tm-num(?![\w-])/.test(b[1]))
  expect(blocks.length).toBeGreaterThan(0)
  for (const b of blocks) for (const w of b[2].matchAll(/font(?:-weight)?:\s*(\d{3}|bold)/g)) expect(Number(w[1])).toBeLessThanOrEqual(500)
})

test('ListStoryPage passes its scope to renderDetail', () => {
  const seen: Array<[string, Scope]> = []
  const renderDetail = (id: string, scope: Scope): HTMLElement => {
    seen.push([id, scope])
    return el('p', id)
  }
  ListStoryPage.render(asHost(host()), story({ renderDetail }))
  ListStoryPage.render(asHost(host()), story({ renderDetail, scope: 'harness', selectedId: 'b' }))
  expect(seen).toEqual([['a', 'project'], ['b', 'harness']])
})

test('ListStoryPage links every item and marks the selected one', () => {
  const h = host()
  ListStoryPage.render(asHost(h), story({ selectedId: 'b' }))
  const items = byClass(h, 'tm-t2-item')
  expect(items.map((i) => i.attributes.href)).toEqual(['#x/a', '#x/b'])
  expect(items.map((i) => i.attributes['aria-current'])).toEqual(['false', 'true'])
  expect(hasClass(items[1], 'selected')).toBe(true)
  expect(byClass(h, 'tm-t2-detail')[0].textContent).toBe('detail b')
})

test('ListStoryPage with no items draws no detail', () => {
  const h = host()
  let calls = 0
  ListStoryPage.render(asHost(h), story({ items: [], renderDetail: () => (calls++, el('p')) }))
  expect(calls).toBe(0)
  expect(byClass(h, 'tm-t2-item').length).toBe(0)
})

test('ListStoryPage rail and BrowsePage list scroll on their own', () => {
  const a = host()
  ListStoryPage.render(asHost(a), story())
  const b = host()
  BrowsePage.render(asHost(b), browse())
  for (const [h, list] of [[a, 'tm-t2-rail'], [b, 'tm-t3-list']] as const) {
    expect(hasClass(h.children[0], 'tm-locked')).toBe(true)
    expect(byClass(h, 'tm-scroll-own').map((n) => n.attributes.class)).toEqual([`${list} tm-scroll-own`])
  }
  expect(rule(TEMPLATES_STYLE, '.tm-scroll-own')).toContain('overflow-y: auto')
  expect(TEMPLATES_STYLE).toContain('.tm-content:has(.tm-locked) { height: calc(100vh - var(--hdr-h));')
})

test('a redraw keeps the list where the reader scrolled it', () => {
  const first = host()
  ListStoryPage.render(asHost(first), story({ items: [item('keep'), item('keep2')] }))
  const rail = byClass(first, 'tm-t2-rail')[0] as FakeNode & { scrollTop?: number }
  rail.scrollTop = 240
  rail.dispatch('scroll')
  const second = host()
  ListStoryPage.render(asHost(second), story({ items: [item('keep'), item('keep2')], selectedId: 'keep2' }))
  expect((byClass(second, 'tm-t2-rail')[0] as FakeNode & { scrollTop?: number }).scrollTop).toBe(240)
})

test('BrowsePage groups show tag, dot and count, collapsed beyond the first', () => {
  const h = host()
  BrowsePage.render(asHost(h), browse())
  const groups = byClass(h, 'tm-t3-group')
  expect(byClass(h, 'tm-t3-tag').map((n) => n.textContent)).toEqual(['Out of order', 'Rework'])
  expect(byClass(h, 'tm-t3-count').map((n) => n.textContent)).toEqual(['2', '1'])
  expect(byClass(h, 'tm-tone-dot').map((n) => n.attributes.class)).toEqual(['tm-tone-dot muted', 'tm-tone-dot warn'])
  expect(groups.map((g) => 'open' in g.attributes)).toEqual([true, false])
  expect(byClass(h, 'tm-t3-detail')[0].textContent).toBe('detail a')
})

test('BrowsePage opens the group that holds the selected item', () => {
  const h = host()
  BrowsePage.render(asHost(h), browse({ selectedId: 'c' }))
  expect(byClass(h, 'tm-t3-group').map((g) => 'open' in g.attributes)).toEqual([false, true])
  expect(byClass(h, 'tm-t3-detail')[0].textContent).toBe('detail c')
})

test('ComparePage draws the side names and the page rows', () => {
  const h = host()
  ComparePage.render(asHost(h), { answer: answer(), sides: [{ name: 'Languages', numbers: [] }, { name: 'Cart', numbers: [num('tasks')] }], rows: [el('div', 'row one'), el('div', 'row two')] })
  expect(byClass(h, 'tm-t4-name').map((n) => n.textContent)).toEqual(['Languages', 'Cart'])
  expect(byClass(h, 'tm-t4-rows')[0].children.map((c) => c.textContent)).toEqual(['row one', 'row two'])
  expect(byClass(h, 'tm-hint').length).toBe(1)
  expect(byClass(h, 'tm-locked').length).toBe(0)
})

test('long labels wrap', () => {
  const long = 'x'.repeat(120)
  const a = host()
  ListStoryPage.render(asHost(a), story({ items: [item('a', long)] }))
  const b = host()
  BrowsePage.render(asHost(b), browse({ groups: [{ tag: long, tone: 'bad', items: [item('a', long)] }] }))
  const c = host()
  ComparePage.render(asHost(c), { answer: answer({ answer: long }), sides: [{ name: long, numbers: [] }], rows: [] })
  for (const h of [a, b, c]) {
    const titled = all(h, (n) => n.textContent === long && n.nodeName !== '#text' && hasClass(n, 'tm-wrap'))
    expect(titled.length).toBeGreaterThan(0)
  }
  expect(rule(TEMPLATES_STYLE, '.tm-wrap')).toContain('overflow-wrap: anywhere')
  expect(TEMPLATES_STYLE).not.toContain('white-space: nowrap')
})

test('the hollow dot takes no margin from the global .muted rule', () => {
  expect(rule(TEMPLATES_STYLE, '.tm-tone-dot.muted')).toContain('margin: 0')
})

test('the report style includes the template styles', () => {
  expect(REPORT_STYLE).toContain(TEMPLATES_STYLE)
})
