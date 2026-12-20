import type { SignalSetting } from './signal-setting'

/** The `signals` entry of the config file. */
export class SignalSettings {
  static readonly DEFAULTS: SignalSetting = {
    permissions: true,
    hooks: true,
    mcp: true,
    cache: true,
    timing: true,
    git: true,
    tests: true,
    content: false,
    thinking: false,
  }

  /** Never throws: a key counts only when it is a boolean. */
  static parse(value: unknown): SignalSetting {
    const o = (typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {}) as Record<string, unknown>
    const out = { ...SignalSettings.DEFAULTS }
    for (const key of Object.keys(out) as (keyof SignalSetting)[]) {
      const v = o[key]
      if (typeof v === 'boolean') out[key] = v
    }
    return out
  }
}
