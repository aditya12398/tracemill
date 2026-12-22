/** the file calls the first-use questions need */
export interface FirstUseFiles {
  read(path: string): Promise<unknown>
  /** entry names in a folder */
  list(dir: string): Promise<string[]>
}

/** Reads the settings file for the questions asked once on first use. */
export class FirstUseConfig {
  readonly path: string

  constructor(private readonly host: FirstUseFiles, home: string) {
    this.path = `${home}/.claude/pipeline/process-config.json`
  }

  /** The config object, {} when there is no file, null when the file must not be touched. */
  async load(): Promise<Record<string, unknown> | null> {
    let text: string
    try {
      text = String(await this.host.read(this.path))
    } catch {
      return (await this.names()).includes('process-config.json') ? null : {}
    }
    try {
      const parsed: unknown = JSON.parse(text)
      return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null
    } catch {
      return null
    }
  }

  private async names(): Promise<string[]> {
    try {
      return await this.host.list(this.path.slice(0, this.path.lastIndexOf('/')))
    } catch {
      return []
    }
  }
}
