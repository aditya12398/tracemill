import type { FileStore } from '../../hooks/process/file-store'
import { EventLine } from '../../hooks/process/event'
import { FailureModeTaxonomy } from '../failure-modes/failure-mode-taxonomy'
import type { Decision, OutcomeInput, ProposalOutcome } from './proposal-outcome'
import type { ProposalOutcomeStore } from './proposal-outcome-store'

const OPTION_ID = /^[a-z_]{1,40}:(tool|hook|guard|claude_md):[0-9]{1,3}$/
const DECISIONS: Decision[] = ['accept', 'edit', 'reject']
const TEXT_MAX = 500

/** records what the user chose for each fix option; appends one JSON line per outcome and changes nothing else */
export class JsonlProposalOutcomeStore implements ProposalOutcomeStore {
  constructor(private readonly files: FileStore, private readonly path: string, private readonly now: () => number) {}

  async record(input: OutcomeInput): Promise<ProposalOutcome> {
    if (!OPTION_ID.test(input.option_id)) throw new Error('bad option id')
    const modeId = input.option_id.split(':')[0]
    if (FailureModeTaxonomy.byId(modeId) === null) throw new Error('unknown mode in option id')
    if (!DECISIONS.includes(input.decision)) throw new Error('decision must be accept, edit or reject')

    let decision = input.decision
    let editedText = input.decision === 'edit' ? EventLine.cut(input.edited_text ?? '', TEXT_MAX) : ''
    let note = EventLine.cut(input.note ?? '', TEXT_MAX)
    if (decision === 'edit' && editedText.trim() === '') {
      // a blank edit is a rejection; it is kept so nothing is lost
      decision = 'reject'
      editedText = ''
      note = note === '' ? 'edited to empty' : `edited to empty; ${note}`
    }

    const existing = (await this.files.read(this.path)) ?? ''
    const count = existing.split('\n').filter((line) => line.trim() !== '').length
    const outcome: ProposalOutcome = {
      id: `o${this.now().toString(36)}-${count + 1}`,
      ts: this.now(),
      option_id: input.option_id,
      mode_id: modeId,
      decision,
      edited_text: editedText,
      note,
    }
    // a half-written last line must not swallow the new one
    const separator = existing !== '' && !existing.endsWith('\n') ? '\n' : ''
    await this.files.append(this.path, `${separator}${JSON.stringify(outcome)}\n`)
    return outcome
  }

  async list(): Promise<ProposalOutcome[]> {
    const text = (await this.files.read(this.path)) ?? ''
    return text.split('\n').flatMap((line): ProposalOutcome[] => {
      if (line.trim() === '') return []
      try {
        const parsed: unknown = JSON.parse(line)
        return JsonlProposalOutcomeStore.isOutcome(parsed) ? [parsed] : []
      } catch {
        return []
      }
    })
  }

  async latestFor(optionId: string): Promise<ProposalOutcome | null> {
    const matching = (await this.list()).filter((o) => o.option_id === optionId)
    return matching[matching.length - 1] ?? null
  }

  private static isOutcome(value: unknown): value is ProposalOutcome {
    if (typeof value !== 'object' || value === null) return false
    const o = value as Record<string, unknown>
    return typeof o.id === 'string' && typeof o.ts === 'number' && typeof o.option_id === 'string'
      && typeof o.mode_id === 'string' && DECISIONS.includes(o.decision as Decision)
      && typeof o.edited_text === 'string' && typeof o.note === 'string'
  }
}
