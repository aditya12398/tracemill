import { ReportDigest } from './client/report-digest'
import type { ViewerData } from './client/graph-view'
import type { CliEnv } from '../commands/cli-env'

/** The written report, kept beside the page it describes. */
export class ReportFile {
  static path(page: string): string {
    return `${page.replace(/\.html?$/i, '')}.md`
  }

  static async write(env: CliEnv, page: string, data: ViewerData): Promise<void> {
    const path = ReportFile.path(page)
    await env.files.write(path, ReportDigest.markdown(data))
    env.out(`report ${path}`)
  }
}
