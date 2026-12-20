import type { ConfigOptions } from '../../hooks/process/settings/config-key'

export interface ConfigRequest {
  key: string
  args: string[]
  options: ConfigOptions
  confirmSendData: boolean
  via: 'terminal' | 'slash'
}

/** message: plain text for the user */
export interface ConfigResult { ok: boolean; changed: boolean; message: string }

export interface ConfigWriter {
  apply(request: ConfigRequest): Promise<ConfigResult>
  /** lines for the user: every key with its current value and whether it is the default; one key if given */
  show(key: string | null): Promise<string[]>
}
