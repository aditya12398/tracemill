import { SignalColumns } from '../trajectory/signal-columns'
import { SourceSampler } from '../trajectory/source-sampler'
import { SqliteTrajectoryStore } from '../trajectory/sqlite-trajectory-store'
import type { StepRow } from '../trajectory/step-row'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const DEFAULT_COUNT = 10
const COUNT_MAX = 100
const DEFAULT_SEED = 1

/** prints stored steps next to their source log line, for the person to read (proof row H-08) */
export class SamplesCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const a = new CliArgs(args)
    const wrong = ['--count', '--seed'].find((f) => a.flag(f) !== undefined && !/^-?\d+$/.test(a.flag(f)!.trim()))
    if (wrong !== undefined) {
      env.err(`${wrong} must be a whole number`)
      return 2
    }
    const count = Math.min(COUNT_MAX, Math.max(1, SamplesCommand.int(a.flag('--count'), DEFAULT_COUNT)))
    const seed = SamplesCommand.int(a.flag('--seed'), DEFAULT_SEED)
    const store = new SqliteTrajectoryStore()
    try {
      try {
        store.open(`${env.pipelineDir}/trajectories.db`, { readonly: true })
      } catch {
        env.err('no database: run migrate')
        return 2
      }
      const results = await new SourceSampler(env.files, store).check(count, seed)
      const rows = new Map(store.sampleSteps(count, seed).map((r) => [r.id, r]))
      let different = 0
      results.forEach((r, i) => {
        env.out(`sample ${i + 1} of ${results.length}: ${r.step_id}`)
        env.out(`source: ${r.src_file} at byte ${r.src_offset}`)
        env.out(`raw: ${r.raw}`)
        env.out(`stored: ${SamplesCommand.stored(rows.get(r.step_id))}`)
        if (!r.found) {
          env.out('SOURCE MISSING')
          different++
        } else if (r.mismatches.length === 0) env.out('match')
        else {
          different++
          for (const m of r.mismatches) env.out(`MISMATCH ${m.field}: stored ${m.stored}, source ${m.source}`)
        }
      })
      env.out(`${results.length} samples, ${different} with differences`)
      return different === 0 ? 0 : 1
    } catch (e) {
      env.err(e instanceof Error ? e.message : String(e))
      return 1
    } finally {
      store.close()
    }
  }

  private static int(text: string | undefined, fallback: number): number {
    const n = Number(text)
    return text !== undefined && text.trim() !== '' && Number.isFinite(n) ? Math.trunc(n) : fallback
  }

  private static stored(r: StepRow | undefined): string {
    if (!r) return ''
    const base = `tool=${r.tool} cmd=${r.cmd_head} ${r.cmd_sub} outcome=${r.outcome} tokens=${r.tokens_in}/${r.tokens_out} duration_ms=${r.duration_ms} files=${r.files.length}`
    const defaults = SignalColumns.defaults() as unknown as Record<string, unknown>
    const signals = r.signals as unknown as Record<string, unknown> | undefined
    const set = SignalColumns.NAMES.filter((n) => signals && signals[n] !== defaults[n]).map((n) => `${n}=${signals![n]}`)
    return [base, ...set].join(' ')
  }
}

