import { AppliedView } from './applied-view'
import { FlagsView } from './flags-view'
import { Dom } from './dom'
import type { ApplyTarget, ViewerData } from './graph-view'
import type { ViewState } from './state'
import { ProposalMaker, type Proposal } from '../../../hooks/process/analysis/proposals'

const DISMISSED_KEY = 'process-dismissed'
const EDITS_KEY = 'process-edits:'
const NOTHING = 'Write the rule first: there is nothing to apply.'
const APPLIED = 'Run this in a terminal to apply.'
const COPY_FAILED = 'Copy failed. Select the command and copy it.'
const PANE_NOTE = (id: string): string => `Run it in a terminal, then type APPLY ${id} to confirm.`

export class ProposalsView {
  constructor(private readonly state: ViewState, private readonly data: ViewerData) {}

  render(into: HTMLElement): void {
    const events = this.state.run === null ? this.data.events : this.data.events.filter((e) => e.run_id === this.state.run)
    const flags = FlagsView.findings(events, this.data.config)
    const open = ProposalMaker.make(flags, events, ProposalsView.dismissed(this.data.dismissed), this.data.config).filter((p) => p.status === 'open')
    this.list(into, open.filter((p) => !this.done(p.id)))
  }

  list(into: HTMLElement, proposals: Proposal[]): void {
    Dom.clear(into)
    const applied = AppliedView.section(this.data)
    for (const section of applied) into.appendChild(section)
    if (applied.length && proposals.length) into.appendChild(Dom.el('h3', { class: 'muted' }, 'Open'))
    if (proposals.length === 0 && !applied.length) into.appendChild(Dom.el('p', { class: 'empty' }, 'No proposals.'))
    for (const p of proposals) into.appendChild(this.card(into, proposals, p))
    if (!ProposalsView.hidden()) return
    const restore = Dom.el('button', { type: 'button', class: 'link', 'data-control': 'restore' }, 'Restore dismissed proposals')
    restore.addEventListener('click', () => {
      localStorage.setItem(DISMISSED_KEY, '[]')
      this.render(into)
    })
    into.appendChild(restore)
  }

  private done(id: string): boolean {
    return (this.data.applied ?? []).some((r) => r.id === id)
  }

  /** whether this browser has dismissed any */
  static hidden(): boolean {
    return ProposalsView.dismissed().length > 0
  }

  /** with a target the command runs from any folder and reads the case this viewer was built from */
  static applyCommand(id: string, text: string, target?: ApplyTarget): string {
    const q = ProposalsView.quote
    const command = `bun ${target ? q(target.cli) : 'cli/main.ts'} apply ${id} --text ${q(text)}`
    if (!target) return command
    // bun obeys a bunfig.toml where it starts, so the command leaves the folder it is pasted in first
    const home = target.cli.slice(0, target.cli.lastIndexOf('/')) || '/'
    return `cd ${q(home)} && ${command} --case ${q(target.caseName)} --root ${q(target.root)}`
  }

  static quote(text: string): string {
    return `'${text.replace(/'/g, `'\\''`)}'`
  }

  private card(into: HTMLElement, all: Proposal[], p: Proposal): HTMLElement {
    const area = Dom.el('textarea', { class: 'proposal-text', rows: '4' }) as HTMLTextAreaElement
    area.value = ProposalsView.edited(p)
    area.addEventListener('input', () => ProposalsView.keep(p.id, area.value))
    const note = Dom.el('p', { class: 'muted' })
    const copy = Dom.el('button', { type: 'button', class: 'link' }, 'Copy apply command')
    const dismiss = Dom.el('button', { type: 'button', class: 'link' }, 'Dismiss')
    copy.addEventListener('click', () => {
      if (area.value.trim() === '') {
        note.textContent = NOTHING
        return
      }
      const command = ProposalsView.applyCommand(p.id, area.value, this.data.apply)
      try {
        navigator.clipboard.writeText(command).then(undefined, () => ProposalsView.copyFailed(note, command))
        note.textContent = APPLIED
      } catch {
        ProposalsView.copyFailed(note, command)
      }
    })
    dismiss.addEventListener('click', () => {
      ProposalsView.dismiss(p.id)
      this.list(into, all.filter((x) => x.id !== p.id))
    })
    const saving = p.saving.basis === '' ? 'No measured saving.' : `Measured: ${p.saving.basis}.`
    const log = this.data.log ?? this.data.events
    return Dom.el('details', { class: 'section proposal' },
      Dom.el('summary', {}, Dom.el('span', { class: 'proposal-say' }, p.text), Dom.el('span', { class: 'muted-note' }, p.finding)),
      FlagsView.evidence(p.evidence, FlagsView.positions(log), FlagsView.says(log)),
      Dom.el('p', { class: 'num muted' }, p.target),
      area,
      Dom.el('p', { class: 'muted' }, saving),
      Dom.el('div', { class: 'actions' }, copy, dismiss),
      note,
    )
  }

  /** the Flags board's proposal pane: the same command, edit and dismiss as the Proposals tab */
  static pane(p: Proposal, onChange: () => void, target?: ApplyTarget): HTMLElement {
    const area = Dom.el('textarea', { class: 'proposal-text', rows: '4' }) as HTMLTextAreaElement
    area.value = ProposalsView.edited(p)
    area.addEventListener('input', () => ProposalsView.keep(p.id, area.value))
    const note = Dom.el('p', { class: 'muted' })
    const approve = Dom.el('button', { type: 'button', class: 'primary' }, 'Copy apply command')
    const edit = Dom.el('button', { type: 'button', class: 'link' }, 'Edit text')
    const dismiss = Dom.el('button', { type: 'button', class: 'link' }, 'Dismiss')
    approve.addEventListener('click', () => {
      if (area.value.trim() === '') {
        note.textContent = NOTHING
        return
      }
      const command = ProposalsView.applyCommand(p.id, area.value, target)
      try {
        navigator.clipboard.writeText(command).then(undefined, () => ProposalsView.copyFailed(note, command))
        note.textContent = PANE_NOTE(p.id)
      } catch {
        ProposalsView.copyFailed(note, command)
      }
    })
    edit.addEventListener('click', () => area.focus())
    dismiss.addEventListener('click', () => {
      ProposalsView.dismiss(p.id)
      onChange()
    })
    return Dom.el('div', { class: 'proposal-pane' },
      Dom.el('p', { class: 'muted' }, `Measured in this run: ${p.saving.basis === '' ? 'no measured saving' : p.saving.basis}.`),
      Dom.el('p', { class: 'num muted' }, p.target),
      area,
      Dom.el('div', { class: 'actions' }, edit, dismiss),
      approve,
      note,
    )
  }

  /** the rule as last typed in this browser, else as proposed */
  private static edited(p: Proposal): string {
    return (typeof localStorage === 'undefined' ? null : localStorage.getItem(EDITS_KEY + p.id)) ?? p.text
  }

  private static keep(id: string, text: string): void {
    if (typeof localStorage !== 'undefined') localStorage.setItem(EDITS_KEY + id, text)
  }

  static copyFailed(note: HTMLElement, command: string): void {
    note.textContent = COPY_FAILED
    note.appendChild(Dom.el('br'))
    note.appendChild(Dom.el('code', { class: 'num' }, command))
  }

  /** ids dismissed in this browser, plus the saved list the viewer was built with */
  static dismissed(saved: string[] = []): string[] {
    const local = JSON.parse((typeof localStorage === 'undefined' ? null : localStorage.getItem(DISMISSED_KEY)) ?? '[]') as string[]
    return [...new Set([...saved, ...local])]
  }

  static dismiss(id: string): void {
    const ids = new Set(ProposalsView.dismissed())
    ids.add(id)
    localStorage.setItem(DISMISSED_KEY, JSON.stringify([...ids]))
  }
}
