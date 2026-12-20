import { HandCheckRunner } from '../handcheck/hand-check-runner'
import { HandCheck } from '../handcheck/hand-check'
import { JsonlExperimentLog } from '../handcheck/jsonl-experiment-log'
import { JsonlHandCheckLog } from '../handcheck/jsonl-hand-check-log'
import { SAMPLE_SIZE, type HandCheckResult } from '../handcheck/hand-check-types'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: handcheck draw|run|status|experiments ...'
const BARS = 'precision >= 90% and Wilson lower >= 80%'

export class HandCheckCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const a = new CliArgs(args)
    const [sub, detector] = a.positional
    try {
      const runner = new HandCheckRunner({ files: env.files, pipelineDir: env.pipelineDir, now: env.now })
      if (sub === 'draw' && detector !== undefined && a.flag('--outputs') !== undefined) {
        const drawn = await runner.draw(detector, a.flag('--outputs')!, a.flag('--out') ?? null)
        env.out(`drew ${drawn.count} samples: ${drawn.path}; mark each "expected" then run: tracemill handcheck run ${detector}`)
        return 0
      }
      if (sub === 'run' && detector !== undefined) {
        const result = await runner.run(detector, a.flag('--set') ?? null, a.flag('--outputs') ?? null)
        env.out(HandCheckCommand.line(result))
        return 0
      }
      if (sub === 'status' && args.length === 1) {
        const results = await new JsonlHandCheckLog(env.files, `${env.pipelineDir}/handchecks.jsonl`).all()
        if (results.length === 0) env.out('no hand-checks recorded')
        for (const r of results) {
          env.out(`${r.detector} | ${r.correct}/${SAMPLE_SIZE} | ${pct(r.precision)} | ${pct(r.wilson_lower)} | ${r.verdict === 'pass' ? 'pass' : 'low confidence'} | ${new Date(r.at).toISOString()}`)
        }
        return 0
      }
      if (sub === 'experiments' && args.length === 1) {
        const rows = await new JsonlExperimentLog(env.files, `${env.pipelineDir}/experiments.jsonl`, env.now).list()
        if (rows.length === 0) env.out('no experiments recorded')
        for (const r of rows) env.out(`${r.id} | ${r.status} | ${r.claim} | ${r.failure_reason} | ${r.next_approach}`)
        return 0
      }
    } catch (error) {
      env.err((error as Error).message)
      return 2
    }
    env.err(USAGE)
    return 2
  }

  private static line(r: HandCheckResult): string {
    const head = `handcheck ${r.detector}: ${r.correct} of ${SAMPLE_SIZE} right, precision ${pct(r.precision)}, Wilson lower ${pct(r.wilson_lower)}`
    if (r.verdict === 'pass') return `${head} -> pass`
    return `${head} -> low confidence (needs ${BARS}, that is ${HandCheck.needed(SAMPLE_SIZE)} of ${SAMPLE_SIZE})`
  }
}

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`
