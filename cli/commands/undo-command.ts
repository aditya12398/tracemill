import { GuardFile } from '../../hooks/process/guard/guard-file'
import { AppliedFile } from '../applied-file'
import type { InstallHistory } from '../installs/install-history'
import { InstallLog } from '../installs/install-log'
import type { Install } from '../installs/install-record'
import { Undoer } from '../installs/undoer'
import { PlanBook } from '../proof/plan-book'
import { changeLock, ProofBook } from '../proof/proof-book'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: undo [<id>] [--case <case>]'

/** undo lists what Tracemill installed on the user's word; undo <id> takes the latest install of that id back */
export class UndoCommand {
  static async run(args: string[], env: CliEnv): Promise<number> {
    if (env.lock === undefined || new CliArgs(args).positional.length === 0) return UndoCommand.act(args, env)
    try {
      return await env.lock(changeLock(env.pipelineDir), () => UndoCommand.act(args, env))
    } catch (e) {
      env.err(`Not finished: ${e instanceof Error ? e.message : String(e)}`)
      return 1
    }
  }

  private static async act(args: string[], env: CliEnv): Promise<number> {
    const a = new CliArgs(args)
    const [id] = a.positional
    if (a.positional.length > 1) {
      env.err(USAGE)
      return 2
    }
    const log = new InstallLog(env.files, env.pipelineDir, env.now)
    const history = await log.read()
    if (id === undefined) {
      const all = history.standing().map((s) => s.install).reverse()
      env.out(all.length === 0 ? 'Nothing installed that can be undone.' : ['Installed, latest first. Take one back with: undo <id>', ...UndoCommand.lines(all)].join('\n'))
      if (history.damaged !== null) env.err(`${history.damaged}, so this list may not be complete.`)
      return 0
    }
    if (history.damaged !== null) {
      env.err(`Nothing changed: ${history.damaged}, so it is not certain what was installed last. Take that line out of it, or change the rule by hand.`)
      return 1
    }
    const name = a.flag('--case')
    const fits = history.standing().filter(({ install: i }) => i.id === id && (name === undefined || i.kind === 'text' || i.caseName === name))
    const cases = new Set(fits.map(({ install: i }) => (i.kind === 'guards' ? i.caseName : '')))
    if (cases.size > 1) {
      env.err(`${id} is installed in ${[...cases].join(', ')}. Say which with --case <case>.`)
      return 1
    }
    const undoer = new Undoer(env.files)
    for (const s of fits.reverse()) {
      const plan = await undoer.plan(s, history)
      if (plan.do === 'refuse') {
        env.err(`Nothing changed: ${plan.reason}.`)
        return 1
      }
      if (plan.do === 'gone') {
        await log.mark(s.install.key, 'undo')
        if (s.cut === 'install') continue
        await UndoCommand.follow(s.install, await log.read(), env)
        env.out(`Already undone: ${UndoCommand.what(s.install)}. The last undo was cut off after it; the list is right again.`)
        return 0
      }
      const barred = s.install.kind === 'guards' ? await UndoCommand.barred(s.install, plan.to, env) : null
      if (barred !== null) {
        env.err(`Nothing changed: ${barred}`)
        return 1
      }
      await log.mark(s.install.key, 'undoing', Undoer.hash(plan.to ?? ''))
      try {
        await undoer.carryOut(s.install.path, plan)
      } catch (e) {
        await log.mark(s.install.key, 'kept')
        env.err(`Nothing changed: ${e instanceof Error ? e.message : String(e)}`)
        return 1
      }
      await log.mark(s.install.key, 'undo')
      await UndoCommand.report(s.install, plan.exact, await log.read(), env)
      return 0
    }
    env.err(`Nothing called ${id} is installed. Run undo for the list. A rule added by hand, or before this list was kept, is taken out by hand.`)
    return 1
  }

  /** why this text may not come back: it would switch on a guard that failed its test, or whose tests cannot be read */
  private static async barred(i: Install & { kind: 'guards' }, to: string | null, env: CliEnv): Promise<string | null> {
    const acting = new Set(GuardFile.parse(await env.files.read(i.path)).filter((g) => g.mode === 'on').map((g) => ProofBook.fixId(g.rule)))
    const book = new ProofBook(env.files, env.pipelineDir, i.caseName, env.now)
    for (const g of GuardFile.parse(to)) {
      if (g.mode !== 'on' || acting.has(ProofBook.fixId(g.rule))) continue
      const status = await book.status(g.rule)
      if (status === 'rejected') return `this would switch ${g.rule.id} on again, and its test did not show that it helps.`
      if (await book.damaged()) return `this would switch ${g.rule.id} on again, and the record of its tests is damaged. Put it back from a copy.`
      const plan = status === null ? await new PlanBook(env.files, env.pipelineDir, i.caseName, env.now).started(ProofBook.fixId(g.rule)) : null
      if (plan !== null) return `this would switch ${g.rule.id} on again, and its test has results but no verdict. Get it with: prove ${i.caseName} ${g.rule.id} --plan ${plan}`
    }
    return null
  }

  /** the list of applied rules follows what still stands */
  private static async follow(i: Install, left: InstallHistory, env: CliEnv): Promise<void> {
    if (i.kind === 'guards') return new ProofBook(env.files, env.pipelineDir, i.caseName, env.now, env.lock).sync(GuardFile.parse(await env.files.read(i.path)))
    const still = left.standing().map((s) => s.install).filter((o) => o.kind === 'text' && o.id === i.id).at(-1)
    await AppliedFile.undone(env, i.id, still?.kind === 'text' ? { text: still.bullet.slice(2), ts: still.ts } : null)
  }

  private static async report(i: Install, exact: boolean, left: InstallHistory, env: CliEnv): Promise<void> {
    await UndoCommand.follow(i, left, env)
    env.out(`Undone: ${UndoCommand.what(i)}.`)
    env.out(exact ? `${i.path} is exactly as it was before.` : `${i.path} has other changes too: only this was taken back, the rest was kept.`)
    if (i.kind === 'guards') env.out('It counts from the next session.')
  }

  /** one line for each thing undo can take back now: the latest change of an id, and how many older ones wait under it */
  private static lines(latestFirst: Install[]): string[] {
    const groups = new Map<string, Install[]>()
    for (const i of latestFirst) {
      const key = JSON.stringify([i.id, i.kind === 'guards' ? i.caseName : null])
      groups.set(key, [...(groups.get(key) ?? []), i])
    }
    return [...groups.values()].map(([top, ...older]) => {
      const more = older.length === 0 ? '' : ` (${older.length} older ${older.length === 1 ? 'change' : 'changes'} of it can be undone after this)`
      return `${UndoCommand.line(top!)}${more}`
    })
  }

  private static line(i: Install): string {
    return `${new Date(i.ts).toISOString().slice(0, 16).replace('T', ' ')} UTC | ${i.id} | ${UndoCommand.what(i)}`
  }

  private static what(i: Install): string {
    return i.kind === 'text' ? `the line "${i.bullet}" in ${i.path}` : `${i.what} in ${i.caseName}`
  }
}
