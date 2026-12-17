import { DemoData } from './demo-data'
import { CliArgs } from '../commands/cli-args'
import type { CliEnv } from '../commands/cli-env'
import { ReportFile } from '../viewer/report-file'
import { ViewerBuilder } from '../viewer/viewer-builder'

/** Builds the viewer from made-up data, to try the tool before anything is recorded. */
export class DemoCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const demo = DemoData.build()
    const html = await new ViewerBuilder().build({
      ...demo,
      dismissed: [],
      generatedAt: env.now(),
      maxEvents: demo.config.scale.maxEvents,
    })
    const path = new CliArgs(args).flag('--out') ?? `${env.pipelineDir}/viewer/${demo.caseName}.html`
    await env.files.write(path, html)
    env.out(`wrote ${path}`)
    env.out(`${demo.events.length} events, all made up`)
    await ReportFile.write(env, path, { ...demo, dismissed: [] })
    return 0
  }
}
