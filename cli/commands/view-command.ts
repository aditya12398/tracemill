import { join } from 'node:path'

import { AppliedFile } from '../applied-file'
import { ReportFile } from '../viewer/report-file'
import { ViewerBuilder } from '../viewer/viewer-builder'
import { CaseData } from './case-data'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: view <case> [--out <file>] [--compare <case2>] [--root <eventsRoot>]'

export class ViewCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const a = new CliArgs(args)
    const [name] = a.positional
    if (name === undefined || a.positional.length !== 1) {
      env.err(USAGE)
      return 2
    }
    const { config, warning } = await CaseData.config(env)
    if (warning !== null) env.err(warning)
    const events = await CaseData.events(env, name, config)
    const dismissed = await CaseData.dismissed(env)
    const applied = await AppliedFile.read(env)
    const compare = a.flag('--compare')
    const other = compare === undefined ? undefined : { caseName: compare, events: await CaseData.events(env, compare, config) }
    const ids = [...new Set(events.map((e) => e.session_id))]
    const sessionNames = await env.sessionNames?.(ids)
    const sessionBranches = await env.sessionBranches?.(ids)
    const html = await new ViewerBuilder().build({
      caseName: name,
      events,
      config,
      dismissed,
      applied,
      generatedAt: env.now(),
      maxEvents: config.scale.maxEvents,
      other,
      sessionNames,
      sessionBranches,
      apply: { cli: join(import.meta.dir, '..', 'main.ts'), caseName: name, root: env.eventsRoot },
    })
    const path = a.flag('--out') ?? `${env.pipelineDir}/viewer/${ViewCommand.fileName(name)}.html`
    await env.files.write(path, html)
    env.out(`wrote ${path}`)
    env.out(`${events.length} events`)
    if (events.length === 0) env.out(`no events found for ${name}`)
    else await ReportFile.write(env, path, { caseName: name, events, config, dismissed, applied, sessionNames, sessionBranches })
    if (events.length > config.scale.maxEvents) {
      env.out(`warning: viewer shows a subset, the last ${config.scale.maxEvents} of ${events.length} events`)
    }
    return 0
  }

  private static fileName(caseName: string): string {
    return caseName.replace(/[^A-Za-z0-9._-]/g, '_')
  }
}
