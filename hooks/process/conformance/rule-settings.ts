import type { CustomRuleSetting } from './custom-rule'

export interface RuleSetting { off: string[]; custom: CustomRuleSetting[] }

/** The `rules` entry of the config file: built-in rules switched off, and the user's own. */
export class RuleSettings {
  static parse(value: unknown): RuleSetting {
    const o = (typeof value === 'object' && value !== null ? value : {}) as { off?: unknown; custom?: unknown }
    const text = (v: unknown): v is string => typeof v === 'string' && v !== ''
    return {
      off: Array.isArray(o.off) ? o.off.filter(text) : [],
      custom: Array.isArray(o.custom)
        ? o.custom.filter((r): r is CustomRuleSetting => typeof r === 'object' && r !== null && text(r.name) && text(r.before) && text(r.needs))
          .map(({ name, before, needs }) => ({ name, before, needs }))
        : [],
    }
  }
}
