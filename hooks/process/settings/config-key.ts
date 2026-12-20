export interface ConfigSet { path: string[]; value: string | number | boolean }
export interface SendNotice { what: string; where: string }
export interface ConfigOptions { keyEnv?: string; model?: string }
export interface ConfigPlan { sets: ConfigSet[]; send: SendNotice | null; summary: string }

export interface ConfigKey {
  /** as typed, e.g. 'judge', 'thresholds.loopCount' */
  readonly name: string
  /** one line: what it does and the allowed values */
  readonly help: string
  /** throws ConfigError */
  plan(args: string[], options: ConfigOptions): ConfigPlan
}
