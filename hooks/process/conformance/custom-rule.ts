import type { ActivityMapper } from '../activity-map'
import type { ProcessEvent } from '../event'
import type { Rule } from './rule'

/** what the user writes in the config: before doing `before`, `needs` must have happened in the task */
export interface CustomRuleSetting { name: string; before: string; needs: string }

export class CustomRule implements Rule {
  readonly builtIn = false
  readonly id: string
  readonly name: string

  constructor(private readonly setting: CustomRuleSetting) {
    this.name = setting.name
    this.id = `custom:${setting.name}`
  }

  check(task: ProcessEvent[], _session: ProcessEvent[], mapper: ActivityMapper): string | null {
    let met = false
    let applies = false
    for (const e of task) {
      const { group } = mapper.map(e)
      if (group === this.setting.needs) met = true
      if (group === this.setting.before) {
        if (!met) return `reached ${this.setting.before} with no ${this.setting.needs} first`
        applies = true
      }
    }
    return applies ? '' : null
  }
}
