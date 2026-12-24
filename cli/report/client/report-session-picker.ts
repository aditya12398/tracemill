import { Dom } from '../../viewer/client/dom'
import { Format } from '../../viewer/client/format'
import { SavedGroups } from '../../viewer/client/saved-groups'
import type { SessionRow } from '../../viewer/client/session-list'
import type { ReportState } from './report-state'

export class ReportSessionPicker {
  constructor(
    private readonly rows: SessionRow[],
    private readonly chosen: string[],
    private readonly caseName: string,
    private readonly state: ReportState,
    private readonly onApply: (ids: string[]) => void,
  ) {}

  render(panel: HTMLElement): void {
    Dom.clear(panel)
    const groups = new SavedGroups(this.caseName)
    const selected = new Set(this.chosen.length ? this.chosen : this.rows.map((r) => r.id))
    let query = ''

    const tabs = Dom.el('div', { class: 'tm-pop-tabs', role: 'tablist' })
    const body = Dom.el('div')
    const tabSessions = Dom.el('button', { type: 'button', role: 'tab', class: this.state.sessionsTab === 'sessions' ? 'tm-pop-tab active' : 'tm-pop-tab' }, 'Sessions')
    const tabSaved = Dom.el('button', { type: 'button', role: 'tab', class: this.state.sessionsTab === 'saved' ? 'tm-pop-tab active' : 'tm-pop-tab' }, 'Saved groups')
    tabSessions.addEventListener('click', () => {
      this.state.set({ sessionsTab: 'sessions' })
      this.render(panel)
    })
    tabSaved.addEventListener('click', () => {
      this.state.set({ sessionsTab: 'saved' })
      this.render(panel)
    })
    tabs.appendChild(tabSessions)
    tabs.appendChild(tabSaved)
    panel.appendChild(tabs)
    panel.appendChild(body)

    if (this.state.sessionsTab === 'saved') {
      const saved = Object.entries(groups.all())
      body.appendChild(Dom.el('p', { class: 'tm-pop-title' }, 'Saved groups'))
      if (saved.length === 0) {
        body.appendChild(Dom.el('p', { class: 'tm-pop-note' }, 'No saved groups yet. Saved groups stay in this browser.'))
      } else {
        for (const [name, ids] of saved) {
          const btn = Dom.el('button', { type: 'button', class: 'tm-pop-link' },
            Dom.el('span', {}, name),
            Dom.el('span', { class: 'tm-muted' }, `${ids.length} sessions`))
          btn.addEventListener('click', () => this.onApply(ids))
          body.appendChild(btn)
        }
      }
      const branches = [...new Set(this.rows.map((r) => r.branch).filter(Boolean))]
      if (branches.length > 0) {
        body.appendChild(Dom.el('p', { class: 'tm-pop-title' }, 'Branches'))
        for (const b of branches) {
          const matching = this.rows.filter((r) => r.branch === b).map((r) => r.id)
          const btn = Dom.el('button', { type: 'button', class: 'tm-pop-link' },
            Dom.el('span', {}, b),
            Dom.el('span', { class: 'tm-muted' }, `${matching.length} ${matching.length === 1 ? 'session' : 'sessions'}`))
          btn.addEventListener('click', () => this.onApply(matching))
          body.appendChild(btn)
        }
      }
      return
    }

    const search = Dom.el('input', { type: 'search', class: 'tm-pop-input', placeholder: 'Search by name or branch' }) as HTMLInputElement
    const tools = Dom.el('div', { class: 'tm-pop-row' })
    const selectAll = Dom.el('button', { type: 'button', class: 'tm-btn-link', 'data-control': 'select-all' }, 'Select all')
    const clearAll = Dom.el('button', { type: 'button', class: 'tm-btn-link', 'data-control': 'clear-all' }, 'Clear')
    tools.appendChild(Dom.el('span', { class: 'tm-muted' }, 'Group by Branch'))
    tools.appendChild(Dom.el('span', {}, selectAll, Dom.el('span', {}, '   '), clearAll))
    const list = Dom.el('div', { class: 'sessions-list' })
    const footer = Dom.el('div', { class: 'tm-pop-row' })
    const summary = Dom.el('span', { class: 'tm-muted' })
    const saveName = Dom.el('input', { type: 'text', class: 'tm-pop-input', placeholder: 'Group name (optional)' }) as HTMLInputElement
    const saveBtn = Dom.el('button', { type: 'button', class: 'tm-btn-subtle' }, 'Save as group')
    const applyBtn = Dom.el('button', { type: 'button', class: 'tm-btn-primary' }, 'Show as one process')

    const updateSummary = (): void => {
      const picked = this.rows.filter((r) => selected.has(r.id))
      const events = picked.reduce((s, r) => s + r.events, 0)
      const ms = picked.reduce((s, r) => s + r.ms, 0)
      summary.textContent = `${picked.length} ${picked.length === 1 ? 'session' : 'sessions'} · ${Format.count(events)} events · active for ${Format.duration(ms)}`
      // nothing picked has nothing to show
      if (picked.length === 0) applyBtn.setAttribute('disabled', '')
      else applyBtn.removeAttribute('disabled')
    }

    const drawList = (): void => {
      Dom.clear(list)
      const needle = query.trim().toLowerCase()
      const filtered = needle
        ? this.rows.filter((r) => r.name.toLowerCase().includes(needle) || r.branch.toLowerCase().includes(needle))
        : this.rows
      const byBranch = new Map<string, SessionRow[]>()
      for (const r of filtered) {
        const key = r.branch || 'No branch recorded'
        const arr = byBranch.get(key)
        if (arr) arr.push(r)
        else byBranch.set(key, [r])
      }
      for (const [branch, items] of byBranch) {
        list.appendChild(Dom.el('div', { class: 'sessions-group' }, `${branch} · ${items.length} ${items.length === 1 ? 'session' : 'sessions'}`))
        for (const r of items) {
          const check = Dom.el('input', { type: 'checkbox' }) as HTMLInputElement
          if (selected.has(r.id)) check.setAttribute('checked', 'checked')
          check.addEventListener('change', () => {
            if (check.checked) selected.add(r.id)
            else selected.delete(r.id)
            updateSummary()
          })
          // the row is a label: a click anywhere on it changes the box, which sends the change above
          const row = Dom.el('label', { class: 'sessions-row' },
            check,
            Dom.el('span', { class: 'sessions-name' }, r.name),
            Dom.el('span', { class: 'sessions-meta' }, `${Format.duration(r.ms)} · ${r.events} events`))
          list.appendChild(row)
        }
      }
      updateSummary()
    }

    search.addEventListener('input', () => {
      query = search.value ?? ''
      drawList()
    })
    selectAll.addEventListener('click', () => {
      for (const r of this.rows) selected.add(r.id)
      drawList()
    })
    clearAll.addEventListener('click', () => {
      selected.clear()
      drawList()
    })
    saveBtn.addEventListener('click', () => {
      const name = (saveName.value ?? '').trim() || `Group ${Object.keys(groups.all()).length + 1}`
      groups.save(name, [...selected])
      saveName.value = ''
    })
    applyBtn.addEventListener('click', () => {
      if (selected.size === 0) return
      const ids = selected.size === this.rows.length ? [] : [...selected]
      this.onApply(ids)
    })

    footer.appendChild(summary)
    footer.appendChild(applyBtn)
    body.appendChild(search)
    body.appendChild(tools)
    body.appendChild(list)
    body.appendChild(saveName)
    body.appendChild(Dom.el('div', { class: 'tm-pop-row' },
      Dom.el('span', { class: 'tm-muted' }, 'Saved groups stay in this browser'),
      saveBtn))
    body.appendChild(footer)
    drawList()
  }
}
