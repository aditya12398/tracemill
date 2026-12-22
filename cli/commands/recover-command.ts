import { BackupCopier } from '../trajectory/backup-copier'
import { MissingCommitFinder } from '../recover/missing-commit-finder'
import type { MissingCommit } from '../recover/missing-commit-finder'
import { TranscriptCommits } from '../recover/transcript-commits'
import { EventEnricher } from '../../hooks/process/event-enricher'
import type { ProcessEvent } from '../../hooks/process/event'
import { EventStore } from '../../hooks/process/event-store'
import { CaseData } from './case-data'
import { CliArgs } from './cli-args'
import type { CliEnv } from './cli-env'

const USAGE = 'usage: recover commits [<case>] [--apply] [--root <eventsRoot>]'
const KNOWN_FLAGS = ['--root']

interface Plan { name: string; stored: ProcessEvent[]; missing: MissingCommit[]; gone: number }

/** adds commit events that old versions failed to record, from the transcripts still on disk */
export class RecoverCommand {
  static async run(args: string[], env: CliEnv, projectsDir: string): Promise<number> {
    const apply = args.includes('--apply')
    const rest = args.filter((a) => a !== '--apply')
    const a = new CliArgs(rest)
    const [verb, caseName] = a.positional
    const unknown = rest.some((x) => x.startsWith('--') && !KNOWN_FLAGS.includes(x))
    if (verb !== 'commits' || a.positional.length > 2 || unknown || (caseName ?? '').startsWith('--')) {
      env.err(USAGE)
      return 2
    }
    const root = a.flag('--root') ?? env.eventsRoot
    const { config, warning } = await CaseData.config(env)
    if (warning !== null) env.err(warning)
    const warnings: string[] = []
    const store = new EventStore({ files: env.files, root, config, warn: (m) => warnings.push(m) })
    const transcripts = new TranscriptCommits(projectsDir, config)
    const plan: Plan[] = []
    for (const name of caseName === undefined ? await store.cases() : [caseName]) {
      const stored = await store.readCase(name)
      const read = await transcripts.read([...new Set(stored.map((e) => e.session_id))])
      const missing = MissingCommitFinder.find(stored, read.events, name)
      if (missing.length > 0 || read.missing.length > 0) plan.push({ name, stored, missing, gone: read.missing.length })
    }
    const total = plan.reduce((n, p) => n + p.missing.length, 0)
    if (total === 0) {
      const gone = plan.reduce((n, p) => n + p.gone, 0)
      env.out('No missing commits found.')
      if (gone > 0) env.out(`${gone} sessions could not be checked: their transcripts are gone.`)
      return 0
    }
    for (const p of plan) {
      const sessions = new Set(p.missing.map((m) => m.sessionId)).size
      env.out(`${p.name}: ${p.missing.length} commits missing in ${sessions} sessions; ${p.gone} sessions have no transcript left`)
    }
    if (!apply) {
      env.out('Nothing was changed. To add them: tracemill recover commits --apply')
      return 0
    }
    let backup: { path: string; files: number; bytes: number }
    try {
      backup = await new BackupCopier(env.now).copy(root, `${env.pipelineDir}/backups`)
    } catch (e) {
      env.err(`Backup failed, so nothing was changed: ${e instanceof Error ? e.message : String(e)}`)
      return 1
    }
    env.out(`backup: ${backup.path} (${backup.files} files, ${backup.bytes} bytes)`)
    let added = 0
    for (const p of plan) {
      const enricher = new EventEnricher({ caseName: p.name, manifest: null, stages: { stageAt: () => '' }, source: 'backfill', approximate: false })
      for (const [sessionId, list] of RecoverCommand.bySession(p.missing)) {
        const events = list.map((m) => RecoverCommand.enrich(enricher, m, p.stored))
        await store.append(p.name, sessionId, events)
        if (warnings.length > 0) {
          for (const w of warnings) env.err(w)
          env.err(`Backup kept at ${backup.path}`)
          return 1
        }
        added += events.length
      }
    }
    env.out(`added ${added} commits`)
    env.out('Now run: tracemill migrate')
    return 0
  }

  private static bySession(missing: MissingCommit[]): Map<string, MissingCommit[]> {
    const out = new Map<string, MissingCommit[]>()
    for (const m of missing) out.set(m.sessionId, [...(out.get(m.sessionId) ?? []), m])
    return out
  }

  /** the task, run and stage of the latest stored event of the session at or before the commit; else the earliest one */
  private static enrich(enricher: EventEnricher, m: MissingCommit, stored: ProcessEvent[]): ProcessEvent {
    const own = stored.filter((e) => e.session_id === m.sessionId).sort((x, y) => x.ts - y.ts)
    const from = own.filter((e) => e.ts <= m.event.ts).pop() ?? own[0]
    return { ...enricher.complete(m.event), task_id: from.task_id, run_id: from.run_id, stage: from.stage }
  }
}
