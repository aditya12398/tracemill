import { ReportDate } from '../report/facts/report-date'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { EventExport } from '../../hooks/process/analysis/event-export'
import { AppliedFile } from '../applied-file'
import { ReportBuilder } from '../report/report-builder'
import type { ReportBuildInput } from '../report/report-data'
import { ReportExporter } from '../report/report-exporter'
import { CaseData } from './case-data'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: export <case> --format csv|xes|md|html [--with-text] [--out <file>] [--root <eventsRoot>]'
const TEXT = '--with-text'
const FORMATS = new Set(['csv', 'xes', 'md', 'html'])
const XES = [['Concept', 'concept'], ['Time', 'time'], ['Organizational', 'org']]
  .map(([name, prefix]) => `<extension name="${name}" prefix="${prefix}" uri="http://www.xes-standard.org/${prefix}.xesext"/>`)

export class ExportCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    // the switch takes no value, so it is set aside before the flags that do
    const withText = args.includes(TEXT)
    const a = new CliArgs(args.filter((x) => x !== TEXT))
    const [name] = a.positional
    const format = a.flag('--format')
    if (name === undefined || a.positional.length !== 1 || format === undefined || !FORMATS.has(format)) {
      env.err(USAGE)
      return 2
    }
    const { config, warning } = await CaseData.config(env)
    if (warning !== null) env.err(warning)
    const events = await CaseData.events(env, name, config)
    const safeName = name.replace(/[^A-Za-z0-9._-]/g, '_')
    const path = a.flag('--out') ?? `${env.pipelineDir}/viewer/${safeName}.${format}`

    if (format === 'csv' || format === 'xes') {
      if (events.length === 0) {
        env.err(`no events found for ${name}`)
        return 1
      }
      await env.files.write(path, format === 'csv' ? EventExport.csv(events, config, withText) : EventExport.xes(events, config, withText, XES))
      env.out(`wrote ${path}`)
      if (withText) env.out('it includes what you typed and ran: read it before you share it')
      return 0
    }

    const dismissed = await CaseData.dismissed(env)
    const applied = await AppliedFile.read(env)
    const ids = [...new Set(events.map((e) => e.session_id))]
    const sessionNames = await env.sessionNames?.(ids)
    const sessionBranches = await env.sessionBranches?.(ids)
    const dbPath = join(env.pipelineDir, 'trajectories.db')
    const input: ReportBuildInput = {
      caseName: name,
      periodLabel: 'all history',
      dbPath: existsSync(dbPath) ? dbPath : '',
      events,
      config,
      dismissed,
      applied,
      sessionNames,
      sessionBranches,
      generatedAt: ReportDate.of(events, () => env.now()),
      maxEvents: config.scale.maxEvents,
      cliPath: join(import.meta.dir, '..', 'main.ts'),
      eventsRoot: env.eventsRoot,
      pipelineDir: env.pipelineDir,
      judgeRun: env.judgeRun,
    }
    if (format === 'html') {
      await ReportExporter.writeHtml(env, path, input)
    } else {
      const data = await ReportBuilder.collect(input)
      await ReportExporter.writeMarkdown(env, path, data)
    }
    env.out(`wrote ${path}`)
    return 0
  }
}
