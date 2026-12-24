import type { ConfigPlan } from '../../../hooks/process/settings/config-key'
import { JudgeKey } from '../../../hooks/process/settings/judge-key'

/** What the config command would do with a judge command as a page prints it; throws when it would refuse it. */
export class ConfigPlanner {
  static judge(command: string): ConfigPlan {
    const args = command.replace(/^(npx tracemill@beta config|\/tracemill) judge /, '').split(' ').filter((a) => a !== '--confirm-send-data')
    return new JudgeKey().plan(args, {})
  }
}
