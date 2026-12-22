import { JsonlProposalOutcomeStore } from '../fixes/jsonl-proposal-outcome-store'
import type { Decision, ProposalOutcome } from '../fixes/proposal-outcome'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: fix <option-id> accept|edit|reject [--text "<text>"] [--note "<text>"] | fix outcomes'

const DECIDES = new Set(['accept', 'edit', 'reject'])

/** records the user's choice for a fix option; applies nothing */
export class FixCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const a = new CliArgs(args)
    const store = new JsonlProposalOutcomeStore(env.files, `${env.pipelineDir}/proposal-outcomes.jsonl`, env.now)
    // the report prints the choice first
    const [first, decision] = DECIDES.has(a.positional[0] ?? '') ? [a.positional[1], a.positional[0]] : a.positional
    if (first === 'outcomes' && a.positional.length === 1) {
      const outcomes = await store.list()
      if (outcomes.length === 0) env.out('no outcomes recorded')
      for (const o of outcomes) env.out(FixCommand.outcomeLine(o))
      return 0
    }
    if (first === undefined || decision === undefined || a.positional.length !== 2) {
      env.err(USAGE)
      return 2
    }
    if (decision === 'edit' && a.flag('--text') === undefined) {
      env.err(USAGE)
      return 2
    }
    try {
      const saved = await store.record({
        option_id: first,
        decision: decision as Decision,
        edited_text: a.flag('--text'),
        note: a.flag('--note'),
      })
      const emptied = decision === 'edit' && saved.decision === 'reject'
      env.out(`recorded ${saved.decision} for ${first}${emptied ? ' (edited to empty)' : ''}`)
      return 0
    } catch (e) {
      env.err((e as Error).message)
      return 2
    }
  }

  /** the command the report shows for recording a choice; nothing is run */
  static recordCommand(optionId: string, decision: Decision, text?: string): string {
    const base = `tracemill fix ${optionId} ${decision}`
    if (text === undefined) return base
    return `${base} --text '${text.replace(/'/g, "'\\''")}'`
  }

  private static outcomeLine(o: ProposalOutcome): string {
    return `${new Date(o.ts).toISOString()} | ${o.option_id} | ${o.decision} | ${o.edited_text === '' ? '-' : o.edited_text}`
  }
}
