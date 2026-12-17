import { EventExport } from '../../hooks/process/analysis/event-export'
import { CaseData } from './case-data'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: export <case> --format csv|xes [--with-text] [--out <file>] [--root <eventsRoot>]'
const TEXT = '--with-text'
const XES = [['Concept', 'concept'], ['Time', 'time'], ['Organizational', 'org']]
  .map(([name, prefix]) => `<extension name="${name}" prefix="${prefix}" uri="http://www.xes-standard.org/${prefix}.xesext"/>`)

export class ExportCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    // the switch takes no value, so it is set aside before the flags that do
    const withText = args.includes(TEXT)
    const a = new CliArgs(args.filter((x) => x !== TEXT))
    const [name] = a.positional
    const format = a.flag('--format')
    if (name === undefined || a.positional.length !== 1 || (format !== 'csv' && format !== 'xes')) {
      env.err(USAGE)
      return 2
    }
    const { config, warning } = await CaseData.config(env)
    if (warning !== null) env.err(warning)
    const events = await CaseData.events(env, name, config)
    if (events.length === 0) {
      env.err(`no events found for ${name}`)
      return 1
    }
    const path = a.flag('--out') ?? `${env.pipelineDir}/viewer/${name.replace(/[^A-Za-z0-9._-]/g, '_')}.${format}`
    await env.files.write(path, format === 'csv' ? EventExport.csv(events, config, withText) : EventExport.xes(events, config, withText, XES))
    env.out(`wrote ${path}`)
    if (withText) env.out('it includes what you typed and ran: read it before you share it')
    return 0
  }
}
