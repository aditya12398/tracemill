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
import { ListMemory } from './list-memory'
import { ListStoryPage } from './list-story-page'
import type { AnswerSpec, BigNumber, BrowseSpec, ListStorySpec, Scope } from './template-types'

let saved: unknown
let savedLocation: unknown
let panelHost: FakeNode

const at = (hash: string): void => {
  ;(globalThis as { location?: unknown }).location = { hash }
}

beforeEach(() => {
  savedLocation = (globalThis as { location?: unknown }).location
  at('#problems/evidence')
  ListMemory.clear()
  saved = (globalThis as { document?: unknown }).document
  ;(globalThis as { document?: unknown }).document = new FakeDocument(['app'])
  panelHost = new FakeNode('div')
  SidePanel.attach(panelHost as unknown as HTMLElement)
})

afterEach(() => {
  SidePanel.attach(null)
  ;(globalThis as { document?: unknown }).document = saved
  ;(globalThis as { location?: unknown }).location = savedLocation
  for (const name of Object.keys(LAYOUT)) delete (FakeNode.prototype as unknown as Record<string, unknown>)[name]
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
// A list 400 high with rows 40 high, so the fake DOM can say what is in view.
const LAYOUT: Record<string, (node: FakeNode) => number> = {
  clientHeight: () => 400,
  scrollHeight: (n) => all(n, (x) => hasClass(x, 'tm-t2-item') || hasClass(x, 'tm-t3-item')).length * 40,
  offsetHeight: () => 40,
  offsetTop: (n) => (n.parentNode?.children.indexOf(n) ?? 0) * 40,
}
const fakeLayout = (): void => {
  for (const [name, read] of Object.entries(LAYOUT)) {
    Object.defineProperty(FakeNode.prototype, name, { configurable: true, get(this: FakeNode) { return read(this) } })
  }
}
type Scrolled = FakeNode & { scrollTop?: number }
const inView = (list: Scrolled, row: FakeNode): boolean => {
  const top = LAYOUT.offsetTop(row)
  return top >= (list.scrollTop ?? 0) && top + 40 <= (list.scrollTop ?? 0) + 400
}
const many = (count: number) => Array.from({ length: count }, (_, i) => item(`n${i}`))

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

test('BrowsePage draws `initial` rows of a group first, then 50 more at a time', () => {
  const h = host()
  BrowsePage.render(asHost(h), browse({ initial: 5, groups: [{ tag: 'Big', tone: 'muted', items: many(124) }] }))
  expect(byClass(h, 'tm-t3-item').length).toBe(5)
  expect(byClass(h, 'tm-more-rows')[0].textContent).toBe(PAGE_WORDS.showOther(119))
  byClass(h, 'tm-more-rows')[0].dispatch('click')
  expect(byClass(h, 'tm-t3-item').length).toBe(55)
})

test('the node and accent tones have a dot colour', () => {
  expect(rule(TEMPLATES_STYLE, '.tm-tone-dot.node')).toContain('var(--node-outline)')
  expect(TEMPLATES_STYLE).toContain('.tm-tone-dot.accent { background: var(--accent); }')
  expect(TEMPLATES_STYLE).toContain('.tm-tone-dot.plain { background: var(--muted); }')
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

test('a long list draws 50 rows and offers the rest, 50 at a time, without a redraw', () => {
  for (const [page, list, row] of [['t2', 'tm-t2-rail', 'tm-t2-item'], ['t3', 'tm-t3-list', 'tm-t3-item']] as const) {
    const h = host()
    let details = 0
    const renderDetail = (): HTMLElement => (details++, el('p'))
    if (page === 't2') ListStoryPage.render(asHost(h), story({ items: many(20000), renderDetail }))
    else BrowsePage.render(asHost(h), browse({ groups: [{ tag: 'Big', tone: 'bad', items: many(20000) }], renderDetail }))
    expect(byClass(h, row).length).toBe(50)
    const more = byClass(h, 'tm-more-rows')[0]
    expect(more.textContent).toBe('Show the other 19,950 ›')
    more.dispatch('click')
    expect(byClass(h, row).map((r) => r.attributes.href.split('/').pop()).slice(48, 52)).toEqual(['n48', 'n49', 'n50', 'n51'])
    expect(byClass(h, row).length).toBe(100)
    expect(more.textContent).toBe('Show the other 19,900 ›')
    expect(byClass(h, list)[0].children.at(-1)).toBe(page === 't2' ? more : byClass(h, 'tm-t3-group')[0])
    expect(details).toBe(1)
  }
})

test('the count of rows left comes from total where given', () => {
  const a = host()
  ListStoryPage.render(asHost(a), story({ items: many(60), total: 124 }))
  expect(byClass(a, 'tm-more-rows')[0].textContent).toBe('Show the other 74 ›')
  const b = host()
  BrowsePage.render(asHost(b), browse({ groups: [{ tag: 'Big', tone: 'bad', items: many(60), total: 124 }] }))
  expect(byClass(b, 'tm-t3-count')[0].textContent).toBe('124')
  expect(byClass(b, 'tm-more-rows')[0].textContent).toBe('Show the other 74 ›')
})

test('rows the page did not hand over are counted, not offered as a link', () => {
  const h = host()
  ListStoryPage.render(asHost(h), story({ items: many(50), total: 124 }))
  expect(byClass(h, 'tm-more-rows').length).toBe(0)
  expect(byClass(h, 'tm-rows-left')[0].textContent).toBe('74 more not listed')
})

test('a selected item past the cap is drawn, in view, and kept in order as more rows come', () => {
  fakeLayout()
  for (const page of ['t2', 't3'] as const) {
    ListMemory.clear()
    const h = host()
    if (page === 't2') ListStoryPage.render(asHost(h), story({ items: many(20000), selectedId: 'n10000' }))
    else BrowsePage.render(asHost(h), browse({ groups: [{ tag: 'Big', tone: 'bad', items: many(20000) }], selectedId: 'n10000' }))
    const row = `tm-${page}-item`
    expect(byClass(h, row).length).toBe(51)
    const selected = byClass(h, 'selected')[0]
    expect(selected.attributes.href.endsWith('/n10000')).toBe(true)
    expect(inView(byClass(h, 'tm-scroll-own')[0], selected)).toBe(true)
    byClass(h, 'tm-more-rows')[0].dispatch('click')
    const ids = byClass(h, row).map((r) => r.attributes.href.split('/').pop())
    expect(ids.length).toBe(101)
    expect(ids.slice(-2)).toEqual(['n99', 'n10000'])
  }
})

test('a redraw keeps the rows already asked for', () => {
  const first = host()
  ListStoryPage.render(asHost(first), story({ items: many(200) }))
  byClass(first, 'tm-more-rows')[0].dispatch('click')
  const second = host()
  ListStoryPage.render(asHost(second), story({ items: many(200), selectedId: 'n60' }))
  expect(byClass(second, 'tm-t2-item').length).toBe(100)
})

test('a deep link scrolls the list to the selected row', () => {
  fakeLayout()
  const h = host()
  ListStoryPage.render(asHost(h), story({ items: many(40), selectedId: 'n30' }))
  const rail = byClass(h, 'tm-t2-rail')[0] as Scrolled
  expect(rail.scrollTop).toBe(1200)
  expect(inView(rail, byClass(h, 'selected')[0])).toBe(true)
})

test('a restored scroll gives way when it would hide the selected row', () => {
  fakeLayout()
  const first = host()
  ListStoryPage.render(asHost(first), story({ items: many(40) }))
  const before = byClass(first, 'tm-t2-rail')[0] as Scrolled
  before.scrollTop = 80
  before.dispatch('scroll')
  const second = host()
  ListStoryPage.render(asHost(second), story({ items: many(40), selectedId: 'n35' }))
  const rail = byClass(second, 'tm-t2-rail')[0] as Scrolled
  expect(inView(rail, byClass(second, 'selected')[0])).toBe(true)
})

test('the scroll memory belongs to the route tab and section, not to the first item', () => {
  const scrolled = (items: string[]): Scrolled => {
    const h = host()
    ListStoryPage.render(asHost(h), story({ items: items.map((i) => item(i)) }))
    return byClass(h, 'tm-t2-rail')[0] as Scrolled
  }
  const first = scrolled(['a', 'b'])
  first.scrollTop = 120
  first.dispatch('scroll')
  at('#problems/evidence/b?more=x')
  expect(scrolled(['new', 'a']).scrollTop).toBe(120)
  at('#problems/files')
  expect(scrolled(['a', 'b']).scrollTop).toBeUndefined()
})

test('the key number uses the hero size, and the grade draws only when given', () => {
  const h = host()
  AnswerPage.render(asHost(h), answer({ numbers: [num('score', { value: '90', size: 'key', grade: 'A' }), num('runs'), num('lost', { size: 'key', grade: 'B', missing: true })] }))
  const [key, plain, missing] = byClass(h, 'tm-num')
  expect(hasClass(key, 'key')).toBe(true)
  expect(byClass(key, 'tm-grade').map((g) => g.textContent)).toEqual(['A'])
  expect(hasClass(plain, 'key')).toBe(false)
  expect(byClass(plain, 'tm-grade').length).toBe(0)
  expect(missing.textContent).toBe(PAGE_WORDS.notMeasured)
  expect(rule(TEMPLATES_STYLE, '.tm-num.key')).toContain('font-size: var(--fs-hero)')
  expect(rule(TEMPLATES_STYLE, '.tm-grade')).toContain('color: var(--accent)')
  expect(rule(TEMPLATES_STYLE, '.tm-grade')).toContain('font-weight: 400')
})

test('T2 has a narrow-width rule so its three columns are never cut from 1280 up', () => {
  const block = TEMPLATES_STYLE.match(/@media \(min-width: 1201px\) and \(max-width: (\d+)px\) \{([\s\S]*?)\n\}/)!
  expect(Number(block[1])).toBeGreaterThanOrEqual(1365)
  expect(block[2]).toContain('.tm-t2, .tm-locked > .tm-t2 { grid-template-columns: 240px minmax(0, 1fr);')
  expect(block[2]).toContain('.tm-t2-cols { grid-template-columns: minmax(180px, 0.8fr) minmax(0, 1.8fr) minmax(230px, 1fr);')
  expect(TEMPLATES_STYLE).toContain('(min-height: 700px)')
  expect(rule(TEMPLATES_STYLE, '.tm-t2 .tm-t2-cols .tm-term-line')).toContain('white-space: pre-wrap')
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

test('ComparePage takes a control above, a picker and line per side, and a right pane', () => {
  const h = host()
  ComparePage.render(asHost(h), {
    answer: answer(), above: el('p', 'by'), aside: el('aside', 'pane'),
    sides: [{ name: 'A', numbers: [], control: el('select', 'pick'), sub: '1 Dec, 6 tasks' }], rows: [el('div', 'row')],
  })
  const split = byClass(h, 'tm-t4-split')[0]
  expect(split.children.map((c) => c.textContent)).toEqual(['byApick1 Dec, 6 tasksrow', 'pane'])
  expect(byClass(h, 'tm-t4-sub')[0].textContent).toBe('1 Dec, 6 tasks')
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

test('BrowsePage as a table: fixed heads over flat rows the page draws, a foot after the last row, tools by the answer', () => {
  const h = host()
  BrowsePage.render(asHost(h), browse({
    groups: [{ tag: 'File', tone: 'muted', items: many(60) }],
    tools: el('div', 'tools'),
    table: { head: el('div', 'heads'), row: (it, selected) => el('p', `${selected ? '*' : ''}${it.id}`), foot: el('p', 'foot') },
  }))
  expect(all(h, (n) => n.nodeName === 'summary' || n.nodeName === 'details').length).toBe(0)
  const list = byClass(h, 'tm-t3-list')[0]!
  expect(byClass(h, 'tm-t3-side')[0]!.children[0]!.textContent).toBe('heads')
  expect(list.textContent.startsWith('*n0n1')).toBe(true)
  expect(list.textContent).toContain(PAGE_WORDS.showOther(10))
  expect(list.children[list.children.length - 1]!.textContent).toBe('foot')
  expect(byClass(h, 'tm-page-top')[0]!.textContent).toContain('tools')
})

test('ListStoryPage draws list filters above the rail, the active one marked', () => {
  const h = host()
  ListStoryPage.render(asHost(h), story({
    filters: [
      { id: 'all', label: 'All', count: 2, href: '#x?state=all', active: true },
      { id: 'tested', label: 'Tested', count: 0, href: '#x?state=tested', active: false },
    ],
  }))
  const links = byClass(h, 'tm-t2-filter')
  expect(links.map((l) => l.textContent)).toEqual(['All 2', 'Tested 0'])
  expect(links.map((l) => l.attributes.href)).toEqual(['#x?state=all', '#x?state=tested'])
  expect(links.map((l) => l.attributes['aria-current'])).toEqual(['true', 'false'])
  const left = byClass(h, 'tm-t2-left')[0]
  expect(left.children.map((c) => String(c.attributes.class))).toEqual(['tm-t2-filters', 'tm-t2-rail tm-scroll-own'])
})

test('ListStoryPage without filters keeps the rail as the first column', () => {
  const h = host()
  ListStoryPage.render(asHost(h), story())
  expect(byClass(h, 'tm-t2-filters').length).toBe(0)
  expect(byClass(h, 'tm-t2')[0].children[0].attributes.class).toBe('tm-t2-rail tm-scroll-own')
})

test('ListStoryPage with no items says the empty sentence in place of the story, and names its filters', () => {
  const h = host()
  ListStoryPage.render(asHost(h), story({ items: [], empty: 'Nothing here yet.', filtersLabel: 'Show items', filters: [{ id: 'all', label: 'All', count: 0, href: '#x', active: true }] }))
  expect(byClass(h, 'tm-t2-detail')[0].textContent).toBe('Nothing here yet.')
  expect(byClass(h, 'tm-t2-filters')[0].attributes['aria-label']).toBe('Show items')
})
