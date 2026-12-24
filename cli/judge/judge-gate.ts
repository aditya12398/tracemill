import type { JudgeSettings } from '../../hooks/process/settings/judge-settings'
import { SendPolicy } from './send-policy'

export interface GateSplit<T> {
  send: T[]
  held: T[]
  /** held steps by the harness that recorded them ('' = not known yet) */
  heldBy: Record<string, number>
}

/** the one place that decides which steps and tasks the AI check may read; every judge run goes through it */
export class JudgeGate {
  static split<T extends { harness?: string }>(jobs: T[], settings: JudgeSettings): GateSplit<T> {
    const send: T[] = []
    const held: T[] = []
    const heldBy: Record<string, number> = {}
    for (const job of jobs) {
      const harness = job.harness ?? ''
      if (SendPolicy.decide(harness, settings).send) send.push(job)
      else {
        held.push(job)
        heldBy[harness] = (heldBy[harness] ?? 0) + 1
      }
    }
    return { send, held, heldBy }
  }

  /** what a judge test prints about the marked steps or tasks it may not send */
  static heldMarksNotice(held: number, what: 'step' | 'task', settings: JudgeSettings): string {
    const head = `${held} marked ${held === 1 ? `${what} was` : `${what}s were`} not sent: recorded by another company's agent, or by one not known yet.`
    const allow = JudgeGate.allowCommand(settings)
    return allow === null ? head : `${head} To test on them too: tracemill ${allow}`
  }

  /** the command that lets the chosen judge read the held steps too, or null where no such yes exists */
  static allowCommand(settings: JudgeSettings): string | null {
    if (settings.kind === 'claude' || settings.kind === 'agy') return `config judge.allow ${settings.kind} --confirm-send-data`
    if (settings.kind === 'jev') return 'config judge jev --confirm-send-data'
    if (settings.kind === 'hosted' || settings.kind === 'endpoint') return `config judge ${settings.kind} <address> --confirm-send-data`
    return null
  }
}
