import type { ProcessEvent } from '../../event'
import { ADVICE_TARGET, count, inProject, type Draft } from './draft'

const FAILURES = 3
const MOST = 2
/** these end in failure when they merely find nothing, or are only the way into another command */
const QUIET = new Set(['cd', 'cat', 'ls', 'grep', 'rg', 'find', 'sed', 'awk', 'echo', 'head', 'tail', 'test', 'diff', 'which'])
/** alone, each run is a different script */
const RUNNERS = new Set(['python', 'python3', 'node', 'bun', 'bash', 'sh', 'ruby', 'perl', 'npx'])
const PLAIN = /^[A-Za-z][\w.+-]{0,29}$/

/** A command that keeps failing in this project. */
export class CommandAdvice {
  static drafts(events: ProcessEvent[]): Draft[] {
    const failed = new Map<string, ProcessEvent[]>()
    for (const e of events) {
      if (e.event_type !== 'tool_call' || e.raw_tool !== 'Bash' || e.outcome.status !== 'fail') continue
      if (!PLAIN.test(e.command_head) || QUIET.has(e.command_head)) continue
      if (e.command_sub === '' && RUNNERS.has(e.command_head)) continue
      const command = e.command_sub === '' ? e.command_head : `${e.command_head} ${e.command_sub}`
      failed.set(command, [...(failed.get(command) ?? []), e])
    }
    return [...failed]
      .filter(([, list]) => list.length >= FAILURES)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, MOST)
      .map(([command, list]) => ({
        target: ADVICE_TARGET,
        text: `${inProject(list[0]!)}, \`${command}\` keeps failing. When it does, show the error and fix the cause before running it again.`,
        finding: `\`${command}\` failed ${list.length} times in ${count(new Set(list.map((e) => e.session_id)).size, 'session')}.`,
        desc: `${list.length} failed runs of ${command}`,
        flags: [],
        evidence: list.map((e) => e.id),
      }))
  }
}
