import type { CliEnv } from '../commands/cli-env'
import { ReportBuilder } from './report-builder'
import type { ReportBuildInput, ReportData } from './report-data'
import { ReportMarkdown } from './report-markdown'

/** Writes the single-file static HTML report and its Markdown companion using the env's file store. */
export class ReportExporter {
  static async writeHtml(env: CliEnv, path: string, input: ReportBuildInput): Promise<void> {
    const html = await new ReportBuilder().build(input)
    await env.files.write(path, html)
  }

  static async writeMarkdown(env: CliEnv, path: string, data: ReportData): Promise<void> {
    const md = ReportMarkdown.build(data)
    await env.files.write(path, md)
  }
}
