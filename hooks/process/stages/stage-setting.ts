/** A file whose last line starting with `prefix` names the current stage. */
export interface StageTracker { file: string; prefix: string; names: string[] }

/** The `stages` key of the config. Its presence means the user was already asked. */
export interface StageSetting {
  detect: 'done' | 'infer'
  tracker?: StageTracker
  /** command or skill name -> the stage it starts */
  commands: Record<string, string>
}

const NAME_MAX = 40
const NAMES_MAX = 20

/** Reads a stage setting from untrusted data (a hand-edited config or a model reply). Never throws. */
export class StageSettings {
  static parse(value: unknown): StageSetting {
    const o = StageSettings.record(value)
    const commands: Record<string, string> = {}
    for (const [key, stage] of Object.entries(StageSettings.record(o.commands)).slice(0, NAMES_MAX)) {
      if (typeof stage === 'string' && stage) commands[key.replace(/^\//, '')] = stage.slice(0, NAME_MAX)
    }
    const tracker = StageSettings.tracker(o.tracker)
    return { detect: o.detect === 'done' ? 'done' : 'infer', ...(tracker ? { tracker } : {}), commands }
  }

  /** A relative path inside the project and a literal prefix; anything else is dropped. */
  private static tracker(value: unknown): StageTracker | undefined {
    const { file, prefix, names } = StageSettings.record(value)
    if (typeof file !== 'string' || !file || /^[/~\\]|^[A-Za-z]:|(^|[/\\])\.\.([/\\]|$)/.test(file)) return undefined
    if (typeof prefix !== 'string' || !prefix.trim()) return undefined
    const list = Array.isArray(names) ? names.filter((n): n is string => typeof n === 'string' && n !== '') : []
    return { file, prefix: prefix.slice(0, NAME_MAX), names: list.slice(0, NAMES_MAX).map((n) => n.slice(0, NAME_MAX)) }
  }

  private static record(v: unknown): Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  }
}
