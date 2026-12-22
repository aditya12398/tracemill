import { AppliedFile } from '../applied-file'
import { InstallLog } from '../installs/install-log'
import type { Install } from '../installs/install-record'
import { Undoer } from '../installs/undoer'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: undo [<id>] [--case <case>]'

/** undo lists what Tracemill installed on the user's word; undo <id> takes the latest install of that id back */
export class UndoCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    const a = new CliArgs(args)
    const [id] = a.positional
    if (a.positional.length > 1) {
      env.err(USAGE)
      return 2
    }
    const log = new InstallLog(env.files, env.pipelineDir, env.now)
    const standing = await log.standing()
    if (id === undefined) {
      env.out(standing.length === 0 ? 'Nothing installed that can be undone.' : ['Installed, latest first. Take one back with: undo <id>', ...[...standing].reverse().map(UndoCommand.line)].join('\n'))
      return 0
    }
    const name = a.flag('--case')
    const fits = standing.filter((i) => i.id === id && (name === undefined || (i.kind === 'guards' && i.caseName === name)))
    const last = fits.at(-1)
    if (last === undefined) {
      env.err(`Nothing called ${id} is installed. Run undo for the list. A rule added by hand, or before this list was kept, is taken out by hand.`)
      return 1
    }
    const cases = new Set(fits.map((i) => (i.kind === 'guards' ? i.caseName : '')))
    if (cases.size > 1) {
      env.err(`${id} is installed in ${[...cases].join(', ')}. Say which with --case <case>.`)
      return 1
    }
    const r = await new Undoer(env.files).undo(last, await log.history())
    if (!r.ok) {
      env.err(`Nothing changed: ${r.reason}.`)
      return 1
    }
    await log.undone(last.key)
    if (last.kind === 'text') await AppliedFile.remove(env, last.id)
    env.out(`Undone: ${UndoCommand.what(last)}.`)
    env.out(r.exact ? `${last.path} is exactly as it was before.` : `${last.path} changed since, so only this was taken back and the rest was kept.`)
    if (last.kind === 'guards') env.out('It counts from the next session.')
    return 0
  }

  private static line(i: Install): string {
    return `${new Date(i.ts).toISOString().slice(0, 16).replace('T', ' ')} | ${i.id} | ${UndoCommand.what(i)}`
  }

  private static what(i: Install): string {
    return i.kind === 'text' ? `the line "${i.bullet}" in ${i.path}` : `${i.what} in ${i.caseName}`
  }
}
