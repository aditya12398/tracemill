import { ConfigLoader } from '../hooks/process/config'
import type { ProcessConfig } from '../hooks/process/config'
import type { FileStore } from '../hooks/process/file-store'

const INVALID = 'config invalid: using defaults'

export class ConfigFile {
  static async load(files: FileStore, path: string): Promise<{ config: ProcessConfig; warning: string | null }> {
    let text: string | null
    try {
      text = await files.read(path)
    } catch {
      return { config: ConfigLoader.merge(null), warning: INVALID }
    }
    if (text === null) return { config: ConfigLoader.merge(null), warning: null }
    try {
      return { config: ConfigLoader.merge(JSON.parse(text)), warning: null }
    } catch {
      return { config: ConfigLoader.merge(null), warning: INVALID }
    }
  }
}
