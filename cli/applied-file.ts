import { RuleEffect, type AppliedRule } from '../hooks/process/analysis/rule-effect'
import type { CliEnv } from './commands/cli-env'

/** ~/.claude/pipeline/proposals-applied.json: which guardrails were applied, and when. */
export class AppliedFile {
  static async read(env: CliEnv): Promise<AppliedRule[]> {
    return (await AppliedFile.load(env)) ?? []
  }

  /** false when the file is damaged: it is reported and not written over */
  static async record(env: CliEnv, rule: AppliedRule): Promise<boolean> {
    const have = await AppliedFile.load(env)
    if (have === null) return false
    const next = [...have.filter((r) => r.id !== rule.id), rule]
    await env.files.write(AppliedFile.path(env), `${JSON.stringify(next, null, 2)}\n`)
    return true
  }

  /** after an undo: the entry goes, or names the earlier text that still stands */
  static async undone(env: CliEnv, id: string, still: { text: string; ts: number } | null): Promise<void> {
    const have = await AppliedFile.load(env)
    if (have === null || !have.some((r) => r.id === id)) return
    const next = have.flatMap((r) => (r.id !== id ? [r] : still === null ? [] : [{ ...r, ...still }]))
    await env.files.write(AppliedFile.path(env), `${JSON.stringify(next, null, 2)}\n`)
  }

  private static async load(env: CliEnv): Promise<AppliedRule[] | null> {
    const rules = RuleEffect.parse(await env.files.read(AppliedFile.path(env)))
    if (rules === null) env.err('proposals-applied.json is not valid JSON: left as it is')
    return rules
  }

  private static path(env: CliEnv): string {
    return `${env.pipelineDir}/proposals-applied.json`
  }
}
