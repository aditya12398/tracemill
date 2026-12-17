import { Dom } from './dom'
import { Format } from './format'
import type { SavedGroups } from './saved-groups'
import type { SessionRow } from './session-list'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const BY: [PickerGrouping, string][] = [['branch', 'Branch'], ['day', 'Day']]
const NO_BRANCH = 'No branch recorded'

export type PickerGrouping = 'branch' | 'day'
interface Box { el: HTMLInputElement; ids: string[] }

/** The Sessions control of the filter bar and the list it opens. Ticks are a draft until applied. */
export class SessionPicker {
  private readonly draft: Set<string>
  private grouping: PickerGrouping = 'branch'
  private query = ''
  private open = false
  private boxes: Box[] = []
  private picked: HTMLElement | null = null

  /** `chosen` is the applied selection; empty means every session */
  constructor(
    private readonly rows: SessionRow[],
    private readonly chosen: string[],
    private readonly saved: SavedGroups,
    private readonly onApply: (ids: string[]) => void,
    private readonly onOpen: () => void = () => {},
  ) {
    this.draft = new Set(chosen)
  }

  /** returns how to close the list from outside, saying whether it was open */
  render(bar: HTMLElement, host: HTMLElement): () => boolean {
    const text = this.chosen.length ? `Merged: ${this.chosen.length} of ${this.rows.length}` : `All ${this.rows.length}`
    const button = Dom.el('button', { type: 'button', class: 'sessions-button', 'data-control': 'sessions' },
      Dom.el('span', { class: 'ctl-label' }, 'Sessions'), ` ${text} ▾`)
    const panel = Dom.el('div', { class: 'sessions-panel', hidden: '' })
    button.addEventListener('click', () => {
      this.open = !this.open
      if (this.open) this.onOpen()
      if (this.open) panel.removeAttribute('hidden')
      else panel.setAttribute('hidden', '')
      Dom.clear(panel)
      if (this.open) this.fill(panel)
    })
    bar.appendChild(button)
    host.appendChild(panel)
    return () => {
      if (!this.open) return false
      this.open = false
      panel.setAttribute('hidden', '')
      return true
    }
  }

  private fill(panel: HTMLElement): void {
    const list = Dom.el('div', { class: 'sessions-list' })
    const search = Dom.el('input', { type: 'search', placeholder: 'Search by name or branch', 'data-control': 'search' }) as HTMLInputElement
    search.value = this.query
    search.addEventListener('input', () => {
      this.query = search.value
      this.fillList(list)
    })
    const by = Dom.el('select', { 'data-control': 'group-by' }, ...BY.map(([v, label]) => Dom.el('option', { value: v }, label))) as HTMLSelectElement
    by.value = this.grouping
    by.addEventListener('change', () => {
      this.grouping = by.value as PickerGrouping
      this.fillList(list)
    })
    panel.appendChild(search)
    panel.appendChild(Dom.el('div', { class: 'sessions-tools' },
      Dom.el('span', { class: 'ctl-label' }, 'Group by'), by,
      this.link('select-all', 'Select all', () => this.tickAll(true)),
      this.link('clear', 'Clear', () => this.tickAll(false))))
    panel.appendChild(list)
    panel.appendChild(this.footer())
    this.fillList(list)
  }

  private fillList(list: HTMLElement): void {
    Dom.clear(list)
    this.boxes = []
    const groups = new Map<string, SessionRow[]>()
    for (const row of this.rows) {
      const key = this.grouping === 'branch' ? row.branch || NO_BRANCH : SessionPicker.day(row.start)
      groups.set(key, [...(groups.get(key) ?? []), row])
    }
    const needle = this.query.trim().toLowerCase()
    for (const [name, rows] of groups) {
      const shown = rows.filter((r) => `${r.name} ${r.branch}`.toLowerCase().includes(needle))
      list.appendChild(Dom.el('label', { class: 'sessions-group', ...(shown.length ? {} : { hidden: '' }) },
        this.box(`group:${name}`, rows.map((r) => r.id)), Dom.el('span', {}, name),
        Dom.el('span', { class: 'sessions-meta' }, SessionPicker.count(rows.length))))
      for (const row of rows) {
        list.appendChild(Dom.el('label', { class: 'sessions-row', 'data-session': row.id, ...(shown.includes(row) ? {} : { hidden: '' }) },
          this.box(`session:${row.id}`, [row.id]), Dom.el('span', { class: 'sessions-name', title: row.name }, row.name),
          Dom.el('span', { class: 'sessions-meta' }, `${SessionPicker.day(row.start)} · ${Format.duration(row.ms)} · ${row.events} events`)))
      }
    }
    this.sync()
  }

  private box(name: string, ids: string[]): HTMLInputElement {
    const el = Dom.el('input', { type: 'checkbox', 'data-control': name }) as HTMLInputElement
    el.addEventListener('change', () => {
      for (const id of ids) el.checked ? this.draft.add(id) : this.draft.delete(id)
      this.sync()
    })
    this.boxes.push({ el, ids })
    return el
  }

  private footer(): HTMLElement {
    this.picked = Dom.el('div', { class: 'sessions-picked', 'data-control': 'picked' })
    const name = Dom.el('input', { type: 'text', placeholder: 'Group name', 'data-control': 'group-name' }) as HTMLInputElement
    const save = this.link('save', 'Save as group', () => {
      naming.removeAttribute('hidden')
      save.setAttribute('hidden', '')
    })
    const naming: HTMLElement = Dom.el('div', { class: 'sessions-naming', hidden: '' }, name, this.link('save-name', 'Save', () => {
      const title = name.value.trim()
      if (!title || this.draft.size === 0) return
      this.saved.save(title, [...this.draft])
      naming.setAttribute('hidden', '')
      save.removeAttribute('hidden')
    }))
    const apply = Dom.el('button', { type: 'button', class: 'sessions-apply', 'data-control': 'apply' }, 'Show as one process')
    apply.addEventListener('click', () => this.onApply(this.draft.size === this.rows.length ? [] : [...this.draft]))
    return Dom.el('div', { class: 'sessions-footer' },
      Dom.el('div', {}, this.picked, Dom.el('div', { class: 'sessions-meta' }, 'Saved groups stay in this browser')),
      naming, save, apply)
  }

  private link(name: string, label: string, act: () => void): HTMLElement {
    const el = Dom.el('button', { type: 'button', class: 'sessions-link', 'data-control': name }, label)
    el.addEventListener('click', act)
    return el
  }

  private tickAll(on: boolean): void {
    for (const row of this.rows) on ? this.draft.add(row.id) : this.draft.delete(row.id)
    this.sync()
  }

  /** ticks and the footer's totals follow the draft */
  private sync(): void {
    for (const { el, ids } of this.boxes) el.checked = ids.every((id) => this.draft.has(id))
    const rows = this.rows.filter((r) => this.draft.has(r.id))
    const sum = (of: (r: SessionRow) => number): number => rows.reduce((n, r) => n + of(r), 0)
    if (this.picked) {
      this.picked.textContent = rows.length === 0
        ? 'Nothing ticked: all sessions are shown'
        : `${SessionPicker.count(rows.length)} · ${sum((r) => r.events)} events · ${Format.duration(sum((r) => r.ms))}`
    }
  }

  private static count(n: number): string {
    return n === 1 ? '1 session' : `${n} sessions`
  }

  private static day(ts: number): string {
    const d = new Date(ts)
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
  }
}
