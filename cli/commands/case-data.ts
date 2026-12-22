import type { ProcessConfig } from '../../hooks/process/config'
import type { ProcessEvent } from '../../hooks/process/event'
import { EventStore } from '../../hooks/process/event-store'
import { StageInferrer } from '../../hooks/process/stages/stage-inferrer'
import { ConfigFile } from '../config-file'
import type { CliEnv } from './cli-env'

const DISMISSED_INVALID = 'proposals-dismissed.json invalid: ignoring'

export class CaseData {
  static config(env: CliEnv): Promise<{ config: ProcessConfig; warning: string | null }> {
    return ConfigFile.load(env.files, `${env.pipelineDir}/process-config.json`)
  }

  /** The case's events, with stages inferred for sessions that recorded none. */
  static async events(env: CliEnv, caseName: string, config: ProcessConfig): Promise<ProcessEvent[]> {
    const events = await new EventStore({ files: env.files, root: env.eventsRoot, config, warn: env.err }).readCase(caseName)
    return StageInferrer.apply(events, config)
  }

  /** says that a project has no logs, and which ones have */
  static async unknown(env: CliEnv, caseName: string): Promise<void> {
    env.err(`no events found for ${caseName}.${await CaseData.known(env)}`)
  }

  /** the projects that have logs, as a sentence to put after a message; empty when there are none */
  static async known(env: CliEnv): Promise<string> {
    const known = (await env.files.list(env.eventsRoot)).filter((x) => !x.includes('.')).sort()
    return known.length === 0 ? '' : ` Projects here: ${known.slice(0, 12).join(', ')}${known.length > 12 ? ` and ${known.length - 12} more` : ''}`
  }

  static async dismissed(env: CliEnv): Promise<string[]> {
    const text = await env.files.read(`${env.pipelineDir}/proposals-dismissed.json`)
    if (text === null) return []
    try {
      const parsed: unknown = JSON.parse(text)
      if (Array.isArray(parsed) && parsed.every((x) => typeof x === 'string')) return parsed
    } catch {
      /* reported below */
    }
    env.err(DISMISSED_INVALID)
    return []
  }
}
