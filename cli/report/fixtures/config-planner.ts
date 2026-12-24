import { ConfigArgs } from '../../../hooks/process/settings/config-args'
import type { ConfigPlan } from '../../../hooks/process/settings/config-key'
import { JudgeKey } from '../../../hooks/process/settings/judge-key'

/** What the config command would do with a judge command as a page prints it; throws when it would refuse it. */
export class ConfigPlanner {
  static judge(command: string): ConfigPlan {
    const args = command.replace(/^(npx tracemill@beta config|\/tracemill) judge /, '').split(' ')
    const { words, options, error } = ConfigArgs.parse(args)
    if (error !== null) throw new Error(error)
    return new JudgeKey().plan(words, options)
  }
}
