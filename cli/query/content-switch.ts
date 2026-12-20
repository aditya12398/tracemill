import type { FileStore } from '../../hooks/process/file-store'

/** whether content capture is on: true only for an exact `true` at the key */
export class ContentSwitch {
  static readonly KEY = 'capture.content'

  static async isOn(files: FileStore, configPath: string): Promise<boolean> {
    try {
      const text = await files.read(configPath)
      if (text === null) return false
      let node: unknown = JSON.parse(text)
      for (const part of ContentSwitch.KEY.split('.')) {
        if (typeof node !== 'object' || node === null) return false
        node = (node as Record<string, unknown>)[part]
      }
      return node === true
    } catch {
      return false
    }
  }
}
