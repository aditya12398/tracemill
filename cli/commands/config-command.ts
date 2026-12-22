import { resolve } from 'node:path'

import { AtomicConfigWriter } from '../config/atomic-config-writer'
import { ConfigArgs } from '../../hooks/process/settings/config-args'
import { ConfigKeys } from '../../hooks/process/settings/config-keys'
import { FailureReporter } from '../monitoring/failure-reporter'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: config [<key> [<value>] [--key-env NAME] [--model NAME] [--confirm-send-data]]'

export class ConfigCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const a = ConfigArgs.parse(args)
    if (a.error !== null) {
      env.err(`${a.error}\n${USAGE}`)
      return 2
    }
    const cli = `bun ${resolve(import.meta.dir, '..', 'main.ts')}`
    const writer = new AtomicConfigWriter(env.files, `${env.pipelineDir}/process-config.json`, cli)
    const [key, ...rest] = a.words
    const noOptions = a.options.keyEnv === undefined && a.options.model === undefined
    if (key === undefined && noOptions) {
      for (const line of await writer.show(null)) env.out(line)
      return 0
    }
    if (key === undefined) {
      env.err(USAGE)
      return 2
    }
    if (rest.length === 0 && noOptions) {
      if (ConfigKeys.find(key) === null) return ConfigCommand.unknown(key, env)
      for (const line of await writer.show(key)) env.out(line)
      return 0
    }
    const r = await writer.apply({ key, args: rest, options: a.options, confirmSendData: a.confirmSendData, via: 'terminal' })
    if (r.ok) {
      // an old failure says nothing about the judge just chosen, and with the check off nothing else would clear it
      if (key === 'judge') await new FailureReporter(env.pipelineDir, env.now).clear('judge')
      env.out(r.message)
      return 0
    }
    env.err(r.message)
    return r.message.startsWith('Could not write') ? 1 : 2
  }

  private static unknown(key: string, env: CliEnv): number {
    try {
      ConfigKeys.plan(key, [], {})
    } catch (e) {
      env.err(`${(e as Error).message}\n${USAGE}`)
    }
    return 2
  }
}
