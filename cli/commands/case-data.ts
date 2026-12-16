import type { ProcessConfig } from '../../hooks/process/config'
import type { ProcessEvent } from '../../hooks/process/event'
import { EventStore } from '../../hooks/process/event-store'
import { ConfigFile } from '../config-file'
import type { CliEnv } from './cli-env'

const DISMISSED_INVALID = 'proposals-dismissed.json invalid: ignoring'

export class CaseData {
  static config(env: CliEnv): Promise<{ config: ProcessConfig; warning: string | null }> {
    return ConfigFile.load(env.files, `${env.pipelineDir}/process-config.json`)
  }

  static events(env: CliEnv, caseName: string, config: ProcessConfig): Promise<ProcessEvent[]> {
    return new EventStore({ files: env.files, root: env.eventsRoot, config, warn: env.err }).readCase(caseName)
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
