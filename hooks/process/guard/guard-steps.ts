import { EventLine } from '../event'
import { ShellChain } from '../shell-chain'
import type { GuardCall } from './guard-history'

export interface GuardStep { step: Omit<GuardCall, 'ok'>; before: string }

/** git's own options before its command: `git -C dir commit`, `git --no-pager commit` */
const GIT_OPTIONS = /(\bgit)(?:\s+(?:-[Cc]\s+\S+|--?[\w-]+(?:=\S+)?))+(?=\s)/

/** the steps of one live call: a shell chain gives one per command, any other tool gives one */
export class GuardSteps {
  static of(tool: string, input: unknown): GuardStep[] {
    const fields = typeof input === 'object' && input !== null ? input as Record<string, unknown> : {}
    if (tool !== 'Bash' || typeof fields.command !== 'string') {
      const path = [fields.file_path, fields.notebook_path].find((p): p is string => typeof p === 'string' && p !== '')
      return [{ step: { tool, head: '', sub: '', files: path === undefined ? [] : [path] }, before: '' }]
    }
    return ShellChain.parts(fields.command)
      .map((p) => ({ step: { tool, head: EventLine.commandHead(p.text), sub: EventLine.commandSub(GuardSteps.plain(p.text)), files: [] }, before: p.before }))
      .filter((s) => s.step.head !== '' && s.step.head !== 'cd')
  }

  private static plain(command: string): string {
    return command.replace(GIT_OPTIONS, '$1')
  }
}
